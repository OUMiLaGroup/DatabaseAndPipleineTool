"""Tags images, segments and routes as daytime / night time (CS4273_S3_Ticket 2).

Used by open_pilot_upload_worker:
- New routes: every image is tagged while it is uploaded (``tag_frame_from_file``).
- Routes uploaded before this feature existed: when the worker is idle it tags one
  segment at a time by reading the images back from MinIO (``tag_next_untagged_segment``).
"""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path

from db.enums import CameraType
from db.models.frame import Frame
from services.frame_service import FrameService
from services.minio_service import MinioService
from services.route_service import RouteService
from services.segment_service import SegmentService
from utilities.minio_utilities import get_segment_image_object_name
from utilities.time_of_day import UNKNOWN, classify_image, combine_summaries, summarize_labels

logger = logging.getLogger(__name__)


class TimeOfDayService:
    def __init__(
        self,
        frame_service: FrameService,
        segment_service: SegmentService,
        route_service: RouteService,
        minio_service: MinioService | None = None,
    ) -> None:
        self._frame_service = frame_service
        self._segment_service = segment_service
        self._route_service = route_service
        self._minio_service = minio_service

    # ── Single images ──────────────────────────────────────────────────────────

    async def tag_frame_from_file(self, frame: Frame, image_path: Path) -> None:
        """Tag one image from a file on disk. Never raises: a bad image is stored as 'unknown'."""
        try:
            label, brightness = await asyncio.to_thread(classify_image, image_path)
        except Exception:
            logger.warning("Could not read %s for day/night tagging", image_path, exc_info=True)
            label, brightness = UNKNOWN, None
        await self._frame_service.set_time_of_day(frame, label, brightness)

    async def _tag_frame_from_minio(self, frame: Frame) -> None:
        if self._minio_service is None:
            self._minio_service = MinioService()
        object_key = get_segment_image_object_name(frame, frame.camera, frame.frame_id)
        try:
            data = await asyncio.to_thread(self._read_object, object_key)
            label, brightness = await asyncio.to_thread(classify_image, data)
        except Exception:
            logger.warning("Could not read %s for day/night tagging", object_key, exc_info=True)
            label, brightness = UNKNOWN, None
        await self._frame_service.set_time_of_day(frame, label, brightness)

    def _read_object(self, object_key: str) -> bytes:
        assert self._minio_service is not None
        response = self._minio_service.get_object_stream(
            bucket_name=self._minio_service.bucket_name,
            object_key=object_key,
        )
        try:
            return response.read()
        finally:
            response.close()
            response.release_conn()

    # ── Summaries ──────────────────────────────────────────────────────────────

    async def refresh_segment_summary(self, route_id: str, segment_id: int) -> dict | None:
        """Majority vote over the segment's front camera images (all cameras if it has no front camera)."""
        frames = await self._frame_service.get_frames_by_segment_all_cameras(route_id, segment_id)
        front = [f for f in frames if f.camera == CameraType.FRONT_REGULAR]
        summary = summarize_labels(f.time_of_day for f in (front or frames))
        await self._segment_service.set_time_of_day_summary(route_id, segment_id, summary)
        return summary

    async def refresh_route_summary(self, route_id: str) -> dict | None:
        segments = await self._segment_service.get_segments_by_route(route_id=route_id)
        summary = combine_summaries((s.segment_meta or {}).get("time_of_day") for s in segments)
        await self._route_service.set_time_of_day_summary(route_id, summary)
        return summary

    # ── Older routes ───────────────────────────────────────────────────────────

    async def tag_next_untagged_segment(self) -> tuple[str, int] | None:
        """Tag every untagged image in one uploaded segment. Returns the segment, or None if all are tagged."""
        found = await self._frame_service.find_untagged_uploaded_segment()
        if found is None:
            return None
        route_id, segment_id = found
        frames = await self._frame_service.get_frames_by_segment_all_cameras(route_id, segment_id)
        for frame in frames:
            if frame.time_of_day is None:
                await self._tag_frame_from_minio(frame)
        await self.refresh_segment_summary(route_id, segment_id)
        await self.refresh_route_summary(route_id)
        return found
