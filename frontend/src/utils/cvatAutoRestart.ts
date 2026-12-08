// ─── Automatic CVAT restart rules (CS4273_S2_Ticket 8) ───────────────────────
// Replaces the manual "Refresh CVAT" button. The dashboard checks CVAT every
// CHECK_INTERVAL_MS; these rules decide when it restarts CVAT by itself.
//
//  - Restart only after CVAT failed FAILURES_BEFORE_RESTART checks in a row
//    (about 45 seconds), so one slow answer never triggers a restart.
//  - Never restart while a job run or CVAT import is in progress.
//  - Wait at least COOLDOWN_MS between restarts (CVAT needs time to boot).
//  - At most MAX_RESTARTS_PER_WINDOW restarts per WINDOW_MS. After that, stop and
//    ask the user, because restarting again is not fixing it.

export const CHECK_INTERVAL_MS = 15_000;
export const FAILURES_BEFORE_RESTART = 3;
export const COOLDOWN_MS = 3 * 60_000;
export const MAX_RESTARTS_PER_WINDOW = 2;
export const WINDOW_MS = 30 * 60_000;

export interface CvatCheck {
  reachable: boolean;
  active: boolean;
}

export type CvatAction =
  | "none" // healthy, or still giving it a chance
  | "wait_busy" // unhealthy, but a job is running: don't restart
  | "wait_cooldown" // restarted recently; give it time to boot
  | "restart" // restart CVAT now
  | "give_up"; // automatic restarts didn't help; ask the user

/**
 * @param consecutiveFailures failed checks in a row, including `check`
 * @param restartTimes when previous automatic restarts happened (ms since epoch)
 */
export function decideCvatAction(
  check: CvatCheck,
  consecutiveFailures: number,
  restartTimes: number[],
  now: number,
): CvatAction {
  if (check.reachable) return "none";
  if (consecutiveFailures < FAILURES_BEFORE_RESTART) return "none";
  if (check.active) return "wait_busy";

  const recent = restartTimes.filter((t) => now - t < WINDOW_MS);
  const last = recent.length ? Math.max(...recent) : null;
  if (last !== null && now - last < COOLDOWN_MS) return "wait_cooldown";
  if (recent.length >= MAX_RESTARTS_PER_WINDOW) return "give_up";
  return "restart";
}

// Restart times are shared between dashboard tabs through localStorage, so two
// open tabs never restart CVAT twice. Storage can be unavailable (private
// window, blocked site data); then each tab just keeps its own list.
const STORAGE_KEY = "mila.cvatAutoRestarts";
let memoryTimes: number[] = [];

export function loadRestartTimes(): number[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) return parsed.filter((t): t is number => typeof t === "number");
  } catch {
    // fall through to the in-memory copy
  }
  return memoryTimes;
}

export function recordRestart(now: number): void {
  const times = [...loadRestartTimes(), now].filter((t) => now - t < WINDOW_MS);
  memoryTimes = times;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(times));
  } catch {
    // in-memory copy is enough
  }
}
