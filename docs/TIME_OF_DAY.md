# Day / night tagging (CS4273_S3_Ticket 2)

Every image is tagged **daytime** or **night_time**, and each segment and route gets a
majority label (**daytime**, **night_time** or **mixed**). The dashboard can filter by it.

## How it works

- **Score:** average brightness (0–255) of the top 40% of the image, which is mostly sky.
- **Rule:** score below `TIME_OF_DAY_SKY_THRESHOLD` (default **40**) → `night_time`, otherwise `daytime`.
- **Segments and routes:** majority vote of their front camera images. If the smaller group is
  at least 20% of the images, the label is `mixed`. A few dark frames do not change the label.
- Images that can't be read are stored as `unknown` and skipped in the vote.

## Where it runs

- **New routes:** `open_pilot_upload_worker` tags each image while uploading it. No extra steps.
- **Routes uploaded before this feature:** when the upload worker has nothing to upload, it tags
  one older segment at a time by reading its images back from MinIO. Existing routes get tagged
  automatically a few minutes after startup.

## Where to see it

- **Dashboard → Routes:** badge on each route card and an **All Times of Day** filter.
- **Route page:** badge on each segment card and the same filter for segments.
- **API:** `GET /time-of-day/frames?time_of_day=night_time&camera=front_regular` lists matching images.
  Routes and segments include `time_of_day` (and routes `time_of_day_counts`).
- **Database:** `frames.time_of_day` and `frames.brightness` (migration `e5a7c19d3b42`).

## Results so far

Measured on our two daytime routes (28 segments, 1,786 front camera images):

| | Value |
|---|---|
| Median sky score | 88 |
| Lowest 1% of sky scores | 52.6 |
| Images tagged daytime | 1,782 of 1,786 (99.8%) |
| Segments tagged daytime | 28 of 28 (100%) |

The 4 images below 40 were all camera warm-up frames from the first second of a recording,
before the camera exposure settled. The segment vote still labels those segments daytime.

## Known issues

- **Not yet tested on real night-time data.** The MiLa night route
  (`2d316dc7e5754b05/00000003--abd4d49a2a`) currently fails to extract. The threshold of 40 may
  need adjusting once night images are available: set `TIME_OF_DAY_SKY_THRESHOLD` for
  `open_pilot_upload_worker`.
- Dusk, dawn and tunnels may be labelled either way.
