from datetime import datetime

from sqlalchemy import CheckConstraint, String, DateTime, func, Integer, JSON
from sqlalchemy.orm import Mapped, mapped_column

from db.base import Base
from db.enums import RouteStatus, route_status_enum



class Route(Base):
    __tablename__ = "routes"

    __table_args__ = (
        CheckConstraint("route_id <> ''", name="ck_routes_route_id_not_empty"),
    )
    route_id: Mapped[str] = mapped_column(
        String,
        primary_key=True,
    )
    file_path: Mapped[str | None] = mapped_column(
        String,
        nullable=True,
    )
    start_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    end_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    num_segments_expected: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )
    status: Mapped[RouteStatus] = mapped_column(
        route_status_enum,
    )
    meta: Mapped[dict | None] = mapped_column(
        JSON,
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )
    # Why this route failed (or a warning, e.g. some segments failed). Shown in the UI.
    error: Mapped[str | None] = mapped_column(
        String,
        nullable=True,
    )
    def __repr__(self):
        return f"Route({self.route_id}, {self.file_path}, {self.status})"

    @property
    def download_error(self) -> dict | None:
        return (self.meta or {}).get('download_error')

    #Added property for download retry attempts
    @property
    def download_retry(self) -> dict | None:
        return (self.meta or {}).get("download_retry")

    @property
    def time_of_day(self) -> str | None:
        """Majority day/night label for the route: daytime, night_time, mixed, or None if not tagged yet."""
        return ((self.meta or {}).get("time_of_day") or {}).get("label")

    @property
    def time_of_day_counts(self) -> dict | None:
        """How many images were tagged daytime / night_time, e.g. {"daytime": 790, "night_time": 4}."""
        summary = (self.meta or {}).get("time_of_day")
        if not summary:
            return None
        return {"daytime": int(summary.get("daytime", 0)), "night_time": int(summary.get("night_time", 0))}

    # status of the intersection labeling for this route, kept in meta by the intersection_worker
    @property
    def intersections(self) -> dict | None:
        return (self.meta or {}).get("intersections")
