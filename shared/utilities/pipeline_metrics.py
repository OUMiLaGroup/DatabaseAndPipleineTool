import logging
import os
import sys
import time
from contextlib import contextmanager
from typing import Iterator

# The `measure_stage` context manager is designed to measure and log performance 
# metrics for a specific stage of a pipeline. It captures the elapsed time, 
# CPU usage, and peak memory usage during the execution of the code block 
# it wraps. The context manager also logs whether the stage succeeded or 
# failed based on whether an exception was raised.
def _process_usage() -> tuple[float, float | None]:
    try:
        import resource
    except ImportError:
        times = os.times()
        return (
            times.user + times.system + times.children_user + times.children_system,
            None,
        )

    process = resource.getrusage(resource.RUSAGE_SELF)
    children = resource.getrusage(resource.RUSAGE_CHILDREN)
    cpu_seconds = (
        process.ru_utime
        + process.ru_stime
        + children.ru_utime
        + children.ru_stime
    )
    peak_rss = max(process.ru_maxrss, children.ru_maxrss)
    bytes_per_unit = 1 if sys.platform == "darwin" else 1024
    return cpu_seconds, peak_rss * bytes_per_unit / (1024 * 1024)

# The `measure_stage` context manager is a utility for measuring the 
# performance of a specific stage in a pipeline. It logs the elapsed time, 
# CPU usage, and peak memory usage, along with any additional fields provided. 
# It also handles exceptions, logging whether the stage succeeded or failed.
@contextmanager
def measure_stage(
    logger: logging.Logger,
    stage: str,
    **fields: object,
) -> Iterator[None]:
    started = time.perf_counter()
    cpu_started, _ = _process_usage()
    outcome = "succeeded"
    try:
        yield
    except BaseException:
        outcome = "failed"
        raise
    finally:
        elapsed = time.perf_counter() - started
        cpu_finished, peak_rss_mib = _process_usage()
        cpu_cores = (cpu_finished - cpu_started) / elapsed if elapsed > 0 else 0.0
        peak_memory = (
            "unavailable"
            if peak_rss_mib is None
            else f"{peak_rss_mib:.1f}"
        )
        field_values = " ".join(f"{key}={value}" for key, value in fields.items())
        logger.info(
            "pipeline.performance stage=%s outcome=%s elapsed_seconds=%.3f "
            "cpu_cores=%.2f process_tree_peak_rss_mib=%s %s",
            stage,
            outcome,
            elapsed,
            cpu_cores,
            peak_memory,
            field_values,
        )
