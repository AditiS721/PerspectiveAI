from pydantic import BaseModel
from .geometry import Edit, Edge
from .detect import Options


class Created(BaseModel):
    id: str


class Project(Created):
    name: str
    modified: float
    status: str
    current: str | None
    latest: str | None = None


class Status(Project):
    history: list[str]


class Listing(Project):
    model: str | None


class Dashboard(BaseModel):
    limit: int
    items: list[Listing]


class Job(BaseModel):
    job: str


class Measurement(Edge):
    status: str
    error: float | None
    length: float
    orientation: float
    assignment: float
    vp: int | None
    suggestion: list[float] | None
    graphResidual: float | None = None


class Analysis(BaseModel):
    analysis: str
    revision: str | None = None
    size: tuple[int, int]
    scale: list[float]
    options: Options
    backend: str
    lines: list[Measurement]
    vps: list[list[float]]
    model: str
    support: list[int]
    reference: str
    metrics: dict[str, float | str | None]
    horizon: dict | None
    warnings: list[str]
    notes: list[str]
    edit: Edit
    seeds: list[list[float]]
