"""Automatic CVAT monitoring (CS4273_S2_Ticket 8): CVATService.check_reachable and restart_server."""
import asyncio
import os
import time

import httpx
import pytest

# Fake settings so import-time env checks don't fail during test collection
os.environ.setdefault("CVAT_EMAIL", "test@example.com")
os.environ.setdefault("CVAT_PASSWORD", "test-password")
os.environ.setdefault("CVAT_HOST", "http://localhost")
os.environ.setdefault("CVAT_SHARE_ROOT", "/tmp")
os.environ.setdefault("CVAT_PUBLIC_URL", "http://localhost:8080")

from services.cvat_service import CVATService


def _service() -> CVATService:
    return CVATService.__new__(CVATService)


def _transport(handler) -> httpx.MockTransport:
    return httpx.MockTransport(handler)


def test_reachable_when_cvat_answers():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        return httpx.Response(200, json={"name": "Computer Vision Annotation Tool"})

    reachable, problem = asyncio.run(_service().check_reachable(transport=_transport(handler)))
    assert reachable is True
    assert problem is None
    assert seen == ["/api/server/about"]


def test_unreachable_on_error_status():
    reachable, problem = asyncio.run(
        _service().check_reachable(transport=_transport(lambda r: httpx.Response(502)))
    )
    assert reachable is False
    assert "502" in problem


def test_unreachable_when_connection_fails():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    reachable, problem = asyncio.run(_service().check_reachable(transport=_transport(handler)))
    assert reachable is False
    assert "Could not connect" in problem


def test_unreachable_when_cvat_times_out():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("too slow", request=request)

    reachable, problem = asyncio.run(_service().check_reachable(transport=_transport(handler)))
    assert reachable is False
    assert "did not answer" in problem


def test_restart_does_not_freeze_other_requests(monkeypatch: pytest.MonkeyPatch):
    """The container restart runs in a thread, so the backend keeps serving other requests meanwhile."""
    service = _service()

    async def not_active(*_args):
        return False

    monkeypatch.setattr(service, "is_active", not_active)
    monkeypatch.setattr(service, "_restart_container", lambda: time.sleep(0.5))

    async def scenario() -> int:
        ticks = 0

        async def other_requests():
            nonlocal ticks
            for _ in range(5):
                await asyncio.sleep(0.05)
                ticks += 1

        await asyncio.gather(service.restart_server(None, None), other_requests())
        return ticks

    started = time.monotonic()
    ticks = asyncio.run(scenario())
    assert ticks == 5
    assert time.monotonic() - started < 1.0
