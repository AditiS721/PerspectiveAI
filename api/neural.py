"""Optional upstream inference adapters. No network or user-provided weights."""

import os, threading
from pathlib import Path
import numpy as np, cv2

guard = threading.Lock()


def setup(prefix):
    config = Path(os.environ[prefix + "_CONFIG"])
    ckpt = Path(os.environ[prefix + "_WEIGHTS"])
    if not config.is_file() or not ckpt.is_file():
        raise FileNotFoundError
    import torch

    device = "cuda" if os.getenv("GPU") == "1" and torch.cuda.is_available() else "cpu"
    return (
        torch,
        str(config),
        torch.load(ckpt, map_location="cpu", weights_only=True),
        device,
    )


def hawp(g):
    with guard:
        torch, config, weights, device = setup("HAWP")
        from hawp.fsl.config import cfg
        from hawp.fsl.dataset.build import build_transform
        from hawp.fsl.model.build import build_model

        c = cfg.clone()
        c.merge_from_file(config)
        c.MODEL.DEVICE = device
        net = build_model(c)
        net.load_state_dict(weights["model"])
        net.to(device).eval()
        image = build_transform(c)(cv2.cvtColor(g, cv2.COLOR_GRAY2RGB))
        meta = {
            "filename": ["drawing"],
            "height": torch.tensor([g.shape[0]]),
            "width": torch.tensor([g.shape[1]]),
        }
        with torch.inference_mode():
            out, _ = net(image[None].to(device), [meta])
        return out["lines_pred"][out["lines_score"] > 0.6].cpu().numpy()


def neurvps(g, size):
    with guard:
        torch, config, weights, device = setup("NEURVPS")
        import neurvps.models as models
        from neurvps.config import C, M

        C.update(C.from_yaml(filename=config))
        C.model.im2col_step = 32
        M.update(C.model)
        backbone = models.hg(
            planes=64, depth=M.depth, num_stacks=M.num_stacks, num_blocks=M.num_blocks
        )
        net = models.VanishingNet(backbone, M.output_stride, M.upsample_scale)
        net.load_state_dict(
            {
                k.removeprefix("module."): v
                for k, v in weights["model_state_dict"].items()
            }
        )
        net.to(device).eval()
        t = np.arange(256) + 0.5
        z = t / 256
        r = np.sqrt(1 - z * z)
        a = t * 2.399963
        rays = np.c_[r * np.cos(a), r * np.sin(a), z]
        image = (
            torch.tensor(cv2.resize(g, (512, 512)), dtype=torch.float32)[None, None]
            .repeat(1, 3, 1, 1)
            .to(device)
            / 255
        )
        with torch.inference_mode():
            scores = net(dict(image=image, vpts=rays, test=True))[:, -1].cpu().numpy()
        x, y, z = rays[np.argsort(scores)[-16:]].T
        return np.c_[
            size[0] * (z + x * C.io.focal_length) / 2,
            size[1] * (z - y * C.io.focal_length) / 2,
            z,
        ].tolist()
