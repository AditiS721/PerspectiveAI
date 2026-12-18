import cv2, numpy as np
from PIL import Image


def rectify(im, points):
    p = np.array(points, np.float32).reshape(4, 2)
    if (
        (p < 0).any()
        or (p > im.size).any()
        or not cv2.isContourConvex(p)
        or cv2.contourArea(p, oriented=True) < 100
    ):
        raise ValueError("Pick four distinct corners clockwise from top left.")
    w, h = im.size
    q = np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
    matrix = cv2.getPerspectiveTransform(p, q)
    return (
        Image.fromarray(cv2.warpPerspective(np.array(im), matrix, im.size)),
        matrix.tolist(),
    )
