import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { getCvatHealth, restartCvat } from "../api/cvat";
import { getConnectionStatus, subscribeToConnection } from "../utils/connectionStatus";
import {
  CHECK_INTERVAL_MS,
  FAILURES_BEFORE_RESTART,
  decideCvatAction,
  loadRestartTimes,
  recordRestart,
  type CvatAction,
} from "../utils/cvatAutoRestart";

type Tone = "go" | "caution" | "alert" | "muted";

const DOT_COLOR: Record<Tone, string> = {
  go: "var(--accent-go-on-inverse)",
  caution: "var(--accent-caution)",
  alert: "var(--accent-alert-on-inverse)",
  muted: "var(--text-on-inverse-muted)",
};

/**
 * CVAT status indicator in the top bar. Replaces the manual "Refresh CVAT"
 * button (CS4273_S2_Ticket 8): it checks CVAT every 15 seconds and restarts it
 * automatically when it stops answering (see utils/cvatAutoRestart.ts for the
 * rules). A manual "Restart CVAT" button appears only if automatic restarts
 * didn't help.
 */
export default function CvatStatus() {
  const connection = useSyncExternalStore(subscribeToConnection, getConnectionStatus);
  const backendOnline = connection.state === "online";
  const failures = useRef(0);
  const [action, setAction] = useState<CvatAction>("none");
  const [lastProblem, setLastProblem] = useState<string | null>(null);

  const health = useQuery({
    queryKey: ["cvat-health"],
    queryFn: getCvatHealth,
    refetchInterval: CHECK_INTERVAL_MS,
    // Keep checking when the window is in the background, so CVAT recovers while nobody watches
    refetchIntervalInBackground: true,
    enabled: backendOnline,
    retry: false,
  });

  const restart = useMutation({
    mutationFn: restartCvat,
    meta: { errorTitle: "Could not restart CVAT" },
    onSettled: () => {
      failures.current = 0;
      void health.refetch();
    },
  });
  const { mutate: startRestart, isPending: restarting } = restart;

  // Evaluate every new health check
  useEffect(() => {
    const check = health.data;
    if (!check || health.isFetching) return;
    if (check.reachable) {
      failures.current = 0;
      setLastProblem(null);
      setAction("none");
      return;
    }
    failures.current += 1;
    setLastProblem(check.detail);
    const next = decideCvatAction(check, failures.current, loadRestartTimes(), Date.now());
    setAction(next);
    if (next === "restart" && !restarting) {
      recordRestart(Date.now());
      startRestart();
    }
    // Run once per completed check (dataUpdatedAt changes on every refetch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health.dataUpdatedAt, health.isFetching]);

  const busy = health.data?.active ?? false;
  const reachable = health.data?.reachable;

  let tone: Tone;
  let label: string;
  let title: string;
  if (!backendOnline || reachable === undefined) {
    tone = "muted";
    label = "CVAT …";
    title = "Checking CVAT";
  } else if (restarting) {
    tone = "caution";
    label = "Restarting CVAT…";
    title = "CVAT stopped responding and is being restarted automatically. This takes about 30 seconds.";
  } else if (reachable) {
    tone = "go";
    label = busy ? "CVAT busy" : "CVAT online";
    title = busy
      ? "CVAT is working on a job run or import."
      : "CVAT is answering. It is checked every 15 seconds and restarted automatically if it stops responding.";
  } else if (action === "give_up") {
    tone = "alert";
    label = "CVAT down";
    title = `CVAT still isn't answering after automatic restarts. ${lastProblem ?? ""}`.trim();
  } else if (action === "wait_busy") {
    tone = "caution";
    label = "CVAT not responding";
    title = "CVAT isn't answering, but a job is running, so it won't be restarted automatically.";
  } else {
    tone = "caution";
    label = action === "wait_cooldown" ? "CVAT starting…" : `CVAT not responding (${failures.current}/${FAILURES_BEFORE_RESTART})`;
    title =
      action === "wait_cooldown"
        ? "CVAT was restarted recently and is still starting up."
        : `CVAT isn't answering (${lastProblem ?? "no reply"}). It will restart automatically if this continues.`;
  }

  const showManualRestart = backendOnline && !restarting && (action === "give_up" || action === "wait_busy");

  const handleManualRestart = () => {
    const warning =
      action === "wait_busy"
        ? "A job run or CVAT import is still in progress. The backend will refuse the restart until it finishes.\n\n"
        : "";
    if (!confirm(`${warning}Restart the CVAT server now?\n\nThis ends active CVAT sessions. Wait ~30 seconds afterwards.`)) return;
    recordRestart(Date.now());
    startRestart();
  };

  return (
    <div className="flex items-center gap-2" style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.05em" }}>
      <span
        role="status"
        aria-live="polite"
        title={title}
        className="flex items-center gap-2 px-3 py-1.5 text-sm rounded border"
        style={{ color: "var(--text-on-inverse)", borderColor: "var(--border-on-inverse-faint)" }}
      >
        {restarting ? (
          <RotateCcw size={12} className="animate-spin" aria-hidden="true" />
        ) : (
          <span
            aria-hidden="true"
            style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: DOT_COLOR[tone], display: "inline-block" }}
          />
        )}
        {label}
      </span>
      {showManualRestart && (
        <button
          type="button"
          onClick={handleManualRestart}
          className="flex items-center gap-2 px-3 py-1.5 text-sm rounded transition-colors border"
          style={{
            color: "var(--bg-inverse)",
            borderColor: "var(--text-on-inverse)",
            backgroundColor: "var(--text-on-inverse)",
            cursor: "pointer",
          }}
        >
          <RotateCcw size={14} aria-hidden="true" />
          Restart CVAT
        </button>
      )}
    </div>
  );
}
