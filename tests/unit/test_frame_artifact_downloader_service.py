from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from services.errors import FrameArtifactNotFoundError
from services.frame_artifact_downloader_service import FrameArtifactDownloaderService


@pytest.mark.asyncio
async def test_download_frames_batches_lookups_and_keeps_frame_order(tmp_path):
    frames = [
        SimpleNamespace(frame_pk=11, frame_id=2),
        SimpleNamespace(frame_pk=12, frame_id=1),
    ]
    frame_artifacts = [
        SimpleNamespace(frame_pk=11, artifact_id="artifact-11"),
        SimpleNamespace(frame_pk=12, artifact_id="artifact-12"),
    ]
    artifacts = [
        SimpleNamespace(artifact_id="artifact-11", object_key="frame-2"),
        SimpleNamespace(artifact_id="artifact-12", object_key="frame-1"),
    ]

    class FakeMinio:
        def download_artifact(self, artifact, dest_path):
            dest_path.parent.mkdir(parents=True, exist_ok=True)
            dest_path.write_text(artifact.object_key)

    frame_artifact_service = SimpleNamespace(
        get_frame_artifacts_by_frames=AsyncMock(return_value=frame_artifacts)
    )
    artifact_service = SimpleNamespace(
        get_artifacts_by_ids=AsyncMock(return_value=artifacts)
    )
    downloader = FrameArtifactDownloaderService(
        frame_service=None,
        frame_artifact_service=frame_artifact_service,
        artifact_service=artifact_service,
        minio_service=FakeMinio(),
    )

    image_paths = await downloader.download_frames(frames, tmp_path)

    assert [path.name for path in image_paths] == ["00002.png", "00001.png"]
    assert [path.read_text() for path in image_paths] == ["frame-2", "frame-1"]
    frame_artifact_service.get_frame_artifacts_by_frames.assert_awaited_once()
    artifact_service.get_artifacts_by_ids.assert_awaited_once_with(
        ["artifact-11", "artifact-12"]
    )


@pytest.mark.asyncio
async def test_download_frames_fails_before_download_when_artifact_is_missing(tmp_path):
    frame = SimpleNamespace(frame_pk=11, frame_id=2)
    downloader = FrameArtifactDownloaderService(
        frame_service=None,
        frame_artifact_service=SimpleNamespace(
            get_frame_artifacts_by_frames=AsyncMock(return_value=[])
        ),
        artifact_service=SimpleNamespace(get_artifacts_by_ids=AsyncMock()),
        minio_service=SimpleNamespace(download_artifact=AsyncMock()),
    )

    with pytest.raises(FrameArtifactNotFoundError):
        await downloader.download_frames([frame], tmp_path)

