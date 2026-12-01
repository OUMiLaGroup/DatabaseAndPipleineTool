# MiLa pipeline performance evaluation

Measured on 2026-11-30 using the local Docker stack and the uploaded route
`d34c14daa88a1e86|000000ca--7c5d326170`. Docker log timestamps are UTC.

## Scope and environment

The route is already uploaded. Segment 0 contains 85 `front_regular` frames
(195,774,883 bytes). To avoid queueing all 16 route segments or creating
persistent job records, the benchmark measured the complete frame-download path
for segment 0, then exercised depth generation and CVAT detection/annotation
with one real frame. Inference ran on CPU in Docker containers with a 7.628 GiB
memory limit. This is a stage benchmark, not a full-route run.

Route metadata lookup, replay/extraction, and frame/log uploads were not
re-run: the route is already in MinIO, and no historical timings are available.
The workers now log these stages for future downloads and uploads.

## Measurements

| Stage | Workload | Wall time | Process CPU | Peak RSS | Result |
| --- | --- | ---: | ---: | ---: | --- |
| Frame download, serial baseline | 85 frames / 195.8 MB | 2.691 s | 0.23 cores | 102.7 MiB | Passed |
| Frame download, batched | Same 85 frames | 1.682 s | 0.70 cores | 111.3 MiB | Passed; 1.60x faster |
| DA3 model load | First use, including weight retrieval | 185.787 s | 0.27 cores | 3,086.8 MiB | Passed |
| Depth generation | One 1928 x 1208 frame, including model load | 188.810 s | 0.32 cores | 3,086.8 MiB | Map generated and validated |
| RT-DETR model load | First use | 28.613 s | 0.20 cores | 915.0 MiB | Passed |
| CVAT readiness check | One-frame task | 2.688 s | 0.00 cores | 915.0 MiB | Passed |
| CVAT task upload/creation | One frame | 7.248 s | 0.00 cores | 915.0 MiB | Passed |
| Object detection and annotation | One frame | 3.574 s | 2.00 cores | 1,143.2 MiB | Passed |
| Annotation export | One frame | 6.581 s | 0.00 cores | 1,143.2 MiB | Passed |
| CVAT task cleanup | One frame | 0.212 s | 0.01 cores | 1,143.2 MiB | Passed |
| Detection-to-export round trip | One frame, excluding model load | 20.306 s | 0.35 cores | 1,143.2 MiB | Passed |
| Depth artifact upload | One-frame depth archive | 0.225 s | 0.17 cores | 3,086.8 MiB | Failed: MinIO returned `XMinioStorageFull` |

CPU is expressed as average cores used (`1.0` means one fully occupied core).
RSS is the process-tree high-water mark since process start, not a per-stage
memory delta. A `docker stats` sample during the DA3 cold load showed 47.33% CPU,
2.628 GiB resident memory, and 1.54 GB network I/O. The depth stage's peak RSS
was 3.09 GiB.

## Bottlenecks and changes

- **Serial frame retrieval:** the old path made two database lookups and one
  blocking MinIO download per frame. The replacement performs two batched
  database queries and uses four bounded concurrent MinIO downloads. On this
  local 85-frame sample it reduced download time from 2.691 s to 1.682 s
  (1.60x); it used 8.6 MiB more peak RSS.
- **Repeated model downloads:** DA3's first load took 185.787 s and transferred
  about 1.54 GB. A second cold run took 179.243 s because the Compose volume was
  malformed and the Hugging Face cache was not mounted. The Compose entry is
  corrected and verified to mount `mila_model_cache` at
  `/root/.cache/huggingface`; the next model load should reuse downloaded
  weights. The warm-load time was not measured.
- **CPU inference:** after model loading, one depth frame took about 3 s for
  inference and map/archive work. Detection/annotation used about two CPU cores
  for its 3.574 s inference phase. The code now uses `torch.inference_mode()`
  for detection and emits wall-time, CPU, and memory metrics for model load,
  route metadata/replay, per-camera frame upload and retrieval, inference,
  annotation, export, segment-log upload, and cleanup.
- **Unmeasured ingestion uploads:** the upload worker currently uploads frames
  sequentially and commits each frame separately. This route was already
  uploaded, so changing that behavior without a representative measurement
  would be risky. Per-camera upload timings are now available for a future
  benchmark.
- **Worker startup:** the CVAT worker was stopped by a missing `CameraType`
  import; its job processor also referenced missing job context. Those runtime
  errors are fixed, and the annotation-completion regression test passes.
- **Artifact persistence:** MinIO rejected the depth output because its storage
  backend is below the minimum-free-space threshold. The generated depth map
  was validated locally, but the complete artifact-upload step did not finish.
  Free MinIO storage before running full jobs.

The initial detection model load also emitted an unauthenticated Hugging Face
rate-limit warning. CVAT reported an SDK/server version mismatch (SDK 2.82.0,
server 2.81.1); the one-frame task nevertheless completed and was deleted.

## Validation

- 85-frame serial-vs-batched MinIO download comparison: passed.
- One-frame RT-DETR detection, CVAT annotation, export, and cleanup: passed.
- One-frame DA3 inference and depth-map validation: passed; output upload was
  blocked by MinIO storage capacity.
- Focused downloader/metrics tests: 4 passed.
- Worker annotation-completion regression: passed.

A full-route job was not run. The whole route has 16 segments, and the
measurements above do not establish full-route throughput or storage capacity.
