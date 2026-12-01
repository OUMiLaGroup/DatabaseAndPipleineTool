import logging

import pytest

from utilities.pipeline_metrics import measure_stage


def test_measure_stage_logs_elapsed_cpu_and_peak_memory(caplog):
    with caplog.at_level(logging.INFO):
        with measure_stage(logging.getLogger("test.pipeline"), "sample", route_id="demo"):
            pass

    assert "pipeline.performance stage=sample outcome=succeeded" in caplog.text
    assert "elapsed_seconds=" in caplog.text
    assert "cpu_cores=" in caplog.text
    assert "process_tree_peak_rss_mib=" in caplog.text
    assert "route_id=demo" in caplog.text


def test_measure_stage_logs_failure_without_swallowing_exception(caplog):
    with caplog.at_level(logging.INFO):
        with pytest.raises(ValueError, match="bad stage"):
            with measure_stage(logging.getLogger("test.pipeline"), "sample"):
                raise ValueError("bad stage")

    assert "pipeline.performance stage=sample outcome=failed" in caplog.text
