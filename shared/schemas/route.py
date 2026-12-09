from datetime import datetime

from pydantic import BaseModel, ConfigDict

from db.models.route import RouteStatus


class CreateRouteRequest(BaseModel):
    route_id: str
    status: RouteStatus = RouteStatus.DOWNLOAD_QUEUE


class RouteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    route_id: str
    file_path: str | None
    status: RouteStatus
    created_at: datetime
    download_error: dict[str, str] | None = None
    download_retry: dict[str, int] | None = None
    # Why the route failed, or a warning such as 'some segments failed' (Ticket 9)
    error: str | None = None
    # Day/night summary (S3 Ticket 2): daytime, night_time, mixed, or None if not tagged yet
    time_of_day: str | None = None
    time_of_day_counts: dict[str, int] | None = None
