"""Day/night tagging (CS4273_S3_Ticket 2): utilities/time_of_day.py"""
from io import BytesIO

from PIL import Image

from utilities.time_of_day import (
    DAYTIME,
    MIXED,
    NIGHT_TIME,
    classify_image,
    combine_summaries,
    label_for_brightness,
    summarize_labels,
)


def _png(color, size=(1928, 1208)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, color).save(buf, "PNG")
    return buf.getvalue()


def test_bright_image_is_daytime():
    label, brightness = classify_image(_png((150, 160, 170)))
    assert label == DAYTIME
    assert brightness > 100


def test_dark_image_is_night_time():
    label, brightness = classify_image(_png((10, 10, 15)))
    assert label == NIGHT_TIME
    assert brightness < 40


def test_only_the_sky_region_counts():
    # Bright sky on top, dark road below: still daytime
    img = Image.new("RGB", (1928, 1208), (20, 20, 20))
    img.paste((200, 200, 210), (0, 0, 1928, 400))
    buf = BytesIO()
    img.save(buf, "PNG")
    assert classify_image(buf.getvalue())[0] == DAYTIME


def test_threshold_can_be_changed(monkeypatch):
    assert label_for_brightness(50) == DAYTIME
    monkeypatch.setenv("TIME_OF_DAY_SKY_THRESHOLD", "60")
    assert label_for_brightness(50) == NIGHT_TIME


def test_majority_vote_ignores_a_few_dark_frames():
    summary = summarize_labels([DAYTIME] * 78 + [NIGHT_TIME] * 2 + ["unknown", None])
    assert summary == {"label": DAYTIME, DAYTIME: 78, NIGHT_TIME: 2}


def test_mixed_when_both_are_common():
    assert summarize_labels([DAYTIME] * 6 + [NIGHT_TIME] * 4)["label"] == MIXED


def test_nothing_tagged_gives_none():
    assert summarize_labels([None, "unknown"]) is None


def test_route_summary_adds_segment_counts():
    route = combine_summaries([
        {"label": DAYTIME, DAYTIME: 80, NIGHT_TIME: 0},
        {"label": NIGHT_TIME, DAYTIME: 0, NIGHT_TIME: 5},
        None,
    ])
    assert route == {"label": DAYTIME, DAYTIME: 80, NIGHT_TIME: 5}
