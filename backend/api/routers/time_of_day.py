"""Day/night tags (CS4273_S3_Ticket 2): find images by time of day."""
import logging

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies import get_session
from db.enums import CameraType
from repositories.frame_repository import FrameRepository

logger = logging.getLogger(__name__)

time_of_day_router = APIRouter(
    prefix="/time-of-day",
)


@time_of_day_router.get("/frames")
async def search_frames(
    time_of_day: str | None = Query(None, description="daytime, night_time or unknown"),
    route_id: str | None = None,
    camera: CameraType | None = None,
    limit: int = Query(500, ge=1, le=5000),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> list[dict]:
    """List images by day/night tag, e.g. /time-of-day/frames?time_of_day=night_time&camera=front_regular"""
    frames = await FrameRepository(session=session).search(
        time_of_day=time_of_day, route_id=route_id, camera=camera, limit=limit, offset=offset
    )
    return [
        {
            "frame_pk": f.frame_pk,
            "route_id": f.route_id,
            "segment_id": f.segment_id,
            "frame_id": f.frame_id,
            "camera": f.camera,
            "time_of_day": f.time_of_day,
            "brightness": f.brightness,
        }
        for f in frames
    ]
