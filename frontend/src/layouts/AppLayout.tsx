import { Outlet, useLocation } from "react-router-dom";
import TopBar from "../components/TopBar";
import ErrorToaster from "../components/ErrorToaster";
import ConnectionMonitor from "../components/ConnectionMonitor";
import CrashRecovery from "../components/CrashRecovery";

// Total offset = racing stripe (3px) + topbar (48px)
const TOP_OFFSET = "calc(3px + var(--topbar-height))";

export default function AppLayout() {
  const location = useLocation();
  return (
    <div style={{ backgroundColor: "var(--bg-primary)", minHeight: "100vh" }}>
      <TopBar />

      {/* Page content scrolls independently below the fixed topbar */}
      <main
        style={{
          paddingTop: TOP_OFFSET,
          maxWidth: "var(--content-max-w)",
          margin: "0 auto",
          padding: `${TOP_OFFSET} var(--space-8) var(--space-8)`,
        }}
      >
        <ConnectionMonitor />
        {/* Keyed by page so moving to another page clears a crash message */}
        <CrashRecovery key={location.pathname}>
          <Outlet />
        </CrashRecovery>
      </main>
      <ErrorToaster />
    </div>
  );
}
