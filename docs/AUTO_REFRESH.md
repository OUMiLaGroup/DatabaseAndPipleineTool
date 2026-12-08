# Automatic refresh and recovery (CS4273_S2_Ticket 8)

The dashboard now notices problems and recovers by itself, so users don't need
to reload the page or press **Refresh CVAT**.

## What it handles

| Problem | What the dashboard does |
|---|---|
| **Backend down** (container stopped or crashed) | Shows a yellow *"Lost connection… Reconnecting automatically"* banner, retries after 2s, 4s, 8s, then every 15s, and retries immediately when the window regains focus. When the backend answers, every page's data is refreshed and a green *"Reconnected"* banner shows briefly. |
| **Backend frozen** (running but not answering, e.g. after the laptop slept) | Requests now give up after 20 seconds (previously they waited forever), which triggers the same reconnect banner. After a minute it also shows how to restart the backend by hand. |
| **CVAT stops responding** | The **Refresh CVAT** button is replaced by a CVAT status indicator in the top bar, checked every 15 seconds. After 3 failed checks in a row (about 45 seconds) CVAT is restarted automatically. |
| **A page crashes** (a bug while drawing the page) | The page reloads itself once. If it crashes again within a minute, it shows the error with **Reload** and **Back to Routes** instead of reloading forever. |

## CVAT automatic restart rules

See `frontend/src/utils/cvatAutoRestart.ts`.

- Restart only after **3 failed checks in a row**, so one slow answer never triggers it.
- **Never** while a job run or CVAT import is in progress (indicator shows *CVAT not responding* and waits).
- At least **3 minutes** between restarts, so CVAT has time to boot.
- At most **2 automatic restarts per 30 minutes**. After that the indicator shows **CVAT down** and a manual **Restart CVAT** button, because restarting again is not fixing it.
- Restart times are shared between open dashboard tabs, so two tabs never restart CVAT twice.

Indicator states: **CVAT online**, **CVAT busy**, **CVAT not responding (n/3)**, **Restarting CVAT…**, **CVAT starting…**, **CVAT down**.

## Backend changes

- `GET /cvat/health` returns `{"reachable", "active", "detail"}`. It asks CVAT for `/api/server/about` with a 5-second timeout.
- `POST /cvat/restart` now restarts the container in a background thread. Before, the restart blocked the whole backend for its duration, so every other request froze.

## Known limitation

The CVAT check runs from inside Docker. If only the browser's way in to CVAT
breaks (the `traefik` container, after a laptop sleep), the indicator can still
say *CVAT online* while the CVAT tab fails to load. Fix: `docker restart traefik`.

## Tests

- `tests/unit/test_cvat_health.py`: health check results, and that a restart no longer blocks other requests.
- Tested in a browser against a backend that was stopped, frozen and restarted, and a CVAT that stopped answering: the dashboard reconnected, refreshed its data, and restarted CVAT automatically each time.
