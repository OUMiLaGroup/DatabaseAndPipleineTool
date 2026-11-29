import { Component, type ErrorInfo, type ReactNode } from "react";

// If the page crashed again within this long after an automatic reload, stop
// reloading (the bug is not temporary) and show a message instead.
const RELOAD_LOOP_WINDOW_MS = 60_000;
const STORAGE_KEY = "mila.lastCrashReload";

function lastAutoReload(): number {
  try {
    return Number(window.sessionStorage.getItem(STORAGE_KEY) ?? 0);
  } catch {
    return 0;
  }
}

function rememberAutoReload(now: number): boolean {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, String(now));
    return true;
  } catch {
    // Without storage we can't detect a reload loop, so don't reload automatically
    return false;
  }
}

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches a crash while drawing a page (CS4273_S2_Ticket 8). The first crash
 * reloads the page automatically; if it crashes again right away, it shows the
 * error with a Reload button instead of reloading forever.
 */
export default class CrashRecovery extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Dashboard crashed", error, info.componentStack);
    const now = Date.now();
    if (now - lastAutoReload() > RELOAD_LOOP_WINDOW_MS && rememberAutoReload(now)) {
      window.location.reload();
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          margin: "var(--space-8) auto",
          maxWidth: 640,
          padding: "var(--space-6)",
          border: "1px solid var(--accent-alert)",
          backgroundColor: "var(--status-alert-bg)",
          color: "var(--text-primary)",
        }}
      >
        <h2 style={{ fontSize: "var(--text-lg)", fontWeight: 700, marginBottom: "var(--space-2)" }}>
          This page stopped working
        </h2>
        <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-3)" }}>
          The dashboard already reloaded once and the problem came back. Reload to try again, or go back to Routes.
        </p>
        <pre
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "var(--text-xs)",
            whiteSpace: "pre-wrap",
            marginBottom: "var(--space-4)",
            color: "var(--status-alert-text)",
          }}
        >
          {error.message}
        </pre>
        <div style={{ display: "flex", gap: "var(--space-2)" }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ padding: "6px 14px", backgroundColor: "var(--bg-inverse)", color: "var(--text-on-inverse)", cursor: "pointer" }}
          >
            Reload
          </button>
          <a
            href="/routes"
            style={{ padding: "6px 14px", border: "1px solid var(--border-strong)", color: "var(--text-primary)" }}
          >
            Back to Routes
          </a>
        </div>
      </div>
    );
  }
}
