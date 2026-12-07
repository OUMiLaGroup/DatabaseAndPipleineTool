// ─── Backend connection status (CS4273_S2_Ticket 8) ──────────────────────────
// Any failed request that means "the backend can't be reached" (down, frozen,
// gateway error) marks the connection as lost. components/ConnectionMonitor.tsx
// then retries the backend in the background and refreshes all data once it
// answers again, so users never need to reload the page themselves.

export type ConnectionState = "online" | "offline";

export interface ConnectionStatus {
  state: ConnectionState;
  /** When the connection was lost (ms since epoch), or null while online. */
  lostAt: number | null;
  /** Increases every time the connection comes back; the monitor uses it to refresh data. */
  recoveries: number;
}

let status: ConnectionStatus = { state: "online", lostAt: null, recoveries: 0 };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function markBackendUnreachable() {
  if (status.state === "offline") return;
  status = { ...status, state: "offline", lostAt: Date.now() };
  emit();
}

export function markBackendReachable() {
  if (status.state === "online") return;
  status = { state: "online", lostAt: null, recoveries: status.recoveries + 1 };
  emit();
}

export function getConnectionStatus(): ConnectionStatus {
  return status;
}

export function subscribeToConnection(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Wait before retry number `attempt` (0-based): 2s, 4s, 8s, then every 15s. */
export function retryDelayMs(attempt: number): number {
  return Math.min(2_000 * 2 ** attempt, 15_000);
}
