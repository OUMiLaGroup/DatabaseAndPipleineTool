from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.enums import CameraType, SegmentStatus
from db.models.frame import Frame
from db.models.segment import Segment
# frame repository is responsible for interacting
#  with the database to perform CRUD operations on Frame objects.

class FrameRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, frame_pk: int) -> Frame | None:
        return await self._session.get(Frame, frame_pk)

    async def list_all(self) -> list[Frame]:
        stmt = select(Frame).order_by(Frame.created_at.desc())
        result = await self._session.scalars(stmt)
        return list(result.all())

    async def get_by_route_segment(self,route_id: str,segment_id: int, camera: CameraType) -> list[Frame]:
        # make sure in the correct order for a given route and segment
        stmt = (
            select(Frame)
            .where(Frame.route_id == route_id)
            .where(Frame.segment_id == segment_id)
            .where(Frame.camera == camera)
            .order_by(Frame.frame_id.asc())
        )
        result = await self._session.scalars(stmt)
        return list(result.all())


    async def get_by_segment_all_cameras(self, route_id: str, segment_id: int) -> list[Frame]:
        stmt = (
            select(Frame)
            .where(Frame.route_id == route_id)
            .where(Frame.segment_id == segment_id)
            .order_by(Frame.camera.asc(), Frame.frame_id.asc())
        )
        result = await self._session.scalars(stmt)
        return list(result.all())

    async def search(
        self,
        time_of_day: str | None = None,
        route_id: str | None = None,
        camera: CameraType | None = None,
        limit: int = 500,
        offset: int = 0,
    ) -> list[Frame]:
        stmt = select(Frame)
        if time_of_day is not None:
            stmt = stmt.where(Frame.time_of_day == time_of_day)
        if route_id is not None:
            stmt = stmt.where(Frame.route_id == route_id)
        if camera is not None:
            stmt = stmt.where(Frame.camera == camera)
        stmt = stmt.order_by(Frame.route_id, Frame.segment_id, Frame.frame_id).limit(limit).offset(offset)
        result = await self._session.scalars(stmt)
        return list(result.all())

    async def find_untagged_uploaded_segment(self) -> tuple[str, int] | None:
        """Return (route_id, segment_id) of one uploaded segment that still has images without a day/night tag."""
        stmt = (
            select(Frame.route_id, Frame.segment_id)
            .join(
                Segment,
                (Segment.route_id == Frame.route_id) & (Segment.segment_id == Frame.segment_id),
            )
            .where(Segment.status == SegmentStatus.UPLOADED)
            .where(Frame.time_of_day.is_(None))
            .limit(1)
        )
        row = (await self._session.execute(stmt)).first()
        return None if row is None else (row[0], row[1])

    async def exists_by_route_camera(
        self,
        route_id: str,
        camera: CameraType,
    ) -> bool:
        stmt = (
            select(Frame.frame_pk)
            .where(Frame.route_id == route_id)
            .where(Frame.camera == camera)
            .limit(1)
        )
        result = await self._session.scalars(stmt)
        return result.first() is not None

    async def create(
        self,
        route_id: str,
        segment_id: int,
        frame_id: int,
        camera: CameraType,
    ) -> Frame:
        frame = Frame(route_id=route_id,segment_id=segment_id,frame_id=frame_id,camera=camera,
        )
        self._session.add(frame)
        await self._session.flush()
        return frame

    async def save(self, frame: Frame) -> Frame:
        self._session.add(frame)
        await self._session.flush()
        return frame

    async def delete(self, frame: Frame) -> None:
        await self._session.delete(frame)
        await self._session.flush()
