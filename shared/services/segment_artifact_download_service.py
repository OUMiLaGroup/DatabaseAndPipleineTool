from pathlib import Path

from db.enums import CameraType
from db.models.segment import Segment
from services.frame_artifact_downloader_service import FrameArtifactDownloaderService
from services.frame_service import FrameService


class SegmentArtifactDownloadService:
    def __init__(
        self,
        frame_service: FrameService,
        frame_artifact_downloader_service: FrameArtifactDownloaderService
    ):
        self.frame_artifact_downloader_service = frame_artifact_downloader_service
        self.frame_service = frame_service

    async def download_segment_frames(self, segment: Segment, dest_path: Path, camera: CameraType) -> list[Path]:
        """
        dest_path is a relative folder path for the segment

        returns
            list of paths of downloaded images

        """
        frames = await self.frame_service.get_frames_by_route_segment(
            route_id=segment.route_id, segment_id=segment.segment_id, camera=camera
        )
        return await self.frame_artifact_downloader_service.download_frames(
            frames=frames,
            dest_dir=dest_path,
        )
