import asyncio
from pathlib import Path

from db.enums import ArtifactRole
from db.models.frame import Frame
from services.artifact_service import ArtifactService
from services.errors import ArtifactNotFoundError, FrameArtifactNotFoundError
from services.frame_artifact_service import FrameArtifactService
from services.frame_service import FrameService
from services.minio_service import MinioService


MAX_CONCURRENT_FRAME_DOWNLOADS = 4


class FrameArtifactDownloaderService:
    """
    Service for downloading frames, that takes care of populating the frames, frame artifacts, and artifacts tables.
    """
    def __init__(self, frame_service: FrameService, frame_artifact_service: FrameArtifactService, artifact_service: ArtifactService, minio_service: MinioService):
        self.minio_service = minio_service
        self.frame_service = frame_service
        self.frame_artifact_service = frame_artifact_service
        self.artifact_service = artifact_service

    async def download_frame(self, frame: Frame, dest_path: Path):
        frame_artifact = await self.frame_artifact_service.get_frame_artifact(
            frame_pk=frame.frame_pk,
            role=ArtifactRole.FRAME_IMAGE
        )
        if frame_artifact is None:
            raise FrameArtifactNotFoundError(frame_pk=frame.frame_pk, role=ArtifactRole.FRAME_IMAGE)
        artifact = await self.artifact_service.get_artifact(frame_artifact.artifact_id)
        if artifact is None:
            raise ArtifactNotFoundError(artifact_id=frame_artifact.artifact_id)
        self.minio_service.download_artifact(artifact=artifact, dest_path=dest_path)

    async def download_frames(self, frames: list[Frame], dest_dir: Path) -> list[Path]:
        if not frames:
            return []

        frame_artifacts = await self.frame_artifact_service.get_frame_artifacts_by_frames(
            [frame.frame_pk for frame in frames],
            ArtifactRole.FRAME_IMAGE,
        )
        frame_artifacts_by_pk = {item.frame_pk: item for item in frame_artifacts}
        for frame in frames:
            if frame.frame_pk not in frame_artifacts_by_pk:
                raise FrameArtifactNotFoundError(
                    frame_pk=frame.frame_pk,
                    role=ArtifactRole.FRAME_IMAGE,
                )

        artifact_ids = [item.artifact_id for item in frame_artifacts]
        artifacts = await self.artifact_service.get_artifacts_by_ids(artifact_ids)
        artifacts_by_id = {item.artifact_id: item for item in artifacts}
        for frame_artifact in frame_artifacts:
            if frame_artifact.artifact_id not in artifacts_by_id:
                raise ArtifactNotFoundError(artifact_id=frame_artifact.artifact_id)

        semaphore = asyncio.Semaphore(MAX_CONCURRENT_FRAME_DOWNLOADS)

        async def download(frame: Frame, dest_path: Path) -> None:
            frame_artifact = frame_artifacts_by_pk[frame.frame_pk]
            artifact = artifacts_by_id[frame_artifact.artifact_id]
            async with semaphore:
                await asyncio.to_thread(
                    self.minio_service.download_artifact,
                    artifact=artifact,
                    dest_path=dest_path,
                )

        image_paths = [
            dest_dir / f"{frame.frame_id:05}.png"
            for frame in frames
        ]
        results = await asyncio.gather(
            *(download(frame, path) for frame, path in zip(frames, image_paths)),
            return_exceptions=True,
        )
        for result in results:
            if isinstance(result, BaseException):
                raise result

        return image_paths