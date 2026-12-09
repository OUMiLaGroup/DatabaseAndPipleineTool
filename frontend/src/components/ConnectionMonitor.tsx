import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, WifiOff, CheckCircle2 } from "lucide-react";
import { checkBackendHealth } from "../api/cvat";
import {
  getConnectionStatus,
  markBackendReachable,
  retryDelayMs,
  subscribeToConnection,
} from "../utils/connectionStatus";

// After this long offline, also show how to fix it by hand
const SHOW_MANUAL_HINT_AFTER_MS = 60_000;
const RECONNECTED_BANNER_MS = 4_000;

/**
 * Automatic recovery when the backend stops answering (CS4273_S2_Ticket 8).
 *
 * While offline it retries the backend with growing waits (2s, 4s, 8s, then
 * every 15s), and immediately when the window regains focus or the network comes
 * back. Once the backend answers, every query is refetched, so the page refreshes
 * itself without the user reloading.
 */
export default function ConnectionMonitor() {
  const queryClient = useQueryClient();
  const status = useSyncExternalStore(subscribeToConnection, getConnectionStatus);
  const [attempt, setAttempt] = useState(0);
  const [nextTryAt, setNextTryAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showReconnected, setShowReconnected] = useState(false);
  const checking = useRef(false);

  const tryNow = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      await checkBackendHealth();
      markBackendReachable();
    } catch {
      setAttempt((a) => a + 1);
    } finally {
      checking.current = false;
    }
  }, []);

  // Schedule the next retry while offline
  useEffect(() => {
    if (status.state !== "offline") return;
    const delay = retryDelayMs(attempt);
    const at = Date.now() + delay;
    setNextTryAt(at);
    const id = setTimeout(tryNow, delay);
    return () => clearTimeout(id);
  }, [status.state, attempt, tryNow]);

  // Retry at once when the user comes back to the window or the network returns
  useEffect(() => {
    if (status.state !== "offline") return;
    const onWake = () => void tryNow();
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);
    return () => {
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
    };
  }, [status.state, tryNow]);

  // Countdown display
  useEffect(() => {
    if (status.state !== "offline") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status.state]);

  // Back online: refresh every page's data and briefly say so
  useEffect(() => {
    if (status.recoveries === 0) return;
    setAttempt(0);
    setNextTryAt(null);
    void queryClient.invalidateQueries();
    setShowReconnected(true);
    const id = setTimeout(() => setShowReconnected(false), RECONNECTED_BANNER_MS);
    return () => clearTimeout(id);
  }, [status.recoveries, queryClient]);

  if (status.state === "online" && !showReconnected) return null;

  const offline = status.state === "offline";
  const secondsLeft = nextTryAt ? Math.max(0, Math.ceil((nextTryAt - now) / 1000)) : 0;
  const longOutage = offline && status.lostAt !== null && now - status.lostAt > SHOW_MANUAL_HINT_AFTER_MS;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "sticky",
        top: "calc(3px + var(--topbar-height))",
        zIndex: 40,
        margin: "0 calc(-1 * var(--space-8)) var(--space-4)",
        padding: "var(--space-2) var(--space-8)",
        display: "flex",
        alignItems: "center",
        gap: "var(--space-3)",
        flexWrap: "wrap",
        fontSize: "var(--text-sm)",
        backgroundColor: offline ? "var(--status-caution-bg)" : "var(--status-go-bg)",
        borderBottom: `1px solid ${offline ? "var(--accent-caution)" : "var(--accent-go)"}`,
        color: "var(--text-primary)",
      }}
    >
      {offline ? (
        <>
          <WifiOff size={16} aria-hidden="true" />
          <strong>Lost connection to the MiLa backend.</strong>
          <span>
            Reconnecting automatically{secondsLeft > 0 ? ` (next try in ${secondsLeft}s)` : "…"}. The page will
            refresh itself when it's back.
          </span>
          <button
            type="button"
            onClick={() => void tryNow()}
            className="flex items-center gap-1"
            style={{
              marginLeft: "auto",
              padding: "2px 10px",
              border: "1px solid var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
              fontFamily: "var(--font-mono)",
              fontSize: "var(--text-xs)",
              cursor: "pointer",
            }}
          >
            <RefreshCw size={12} aria-hidden="true" /> Try now
          </button>
          {longOutage && (
            <span style={{ flexBasis: "100%", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
              Still not back after a minute. Check it's running: docker compose ps — or restart it: docker compose
              restart backend
            </span>
          )}
        </>
      ) : (
        <>
          <CheckCircle2 size={16} aria-hidden="true" />
          <strong>Reconnected.</strong>
          <span>Data refreshed.</span>
        </>
      )}
    </div>
  );
}
