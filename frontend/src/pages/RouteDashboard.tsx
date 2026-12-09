import { useState, useMemo, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { listRoutes } from "../api/routes";
import { listSegments } from "../api/segments";
import { listJobRuns } from "../api/job_runs";
import type { Segment, JobRun } from "../api/types";
import { ROUTE_TERMINAL_STATUSES, SEGMENT_TERMINAL_STATUSES, JOB_TERMINAL_STATUSES } from "../api/types";
import { getStatusCfg } from "../utils/statusConfig";
import { RouteCard } from "../components/route-dashboard/RouteCard";
import { StatCard } from "../components/route-dashboard/StatCard";
import { LiveDot } from "../components/route-dashboard/LiveDot";
import { getConnectionStatus, subscribeToConnection } from "../utils/connectionStatus";
import { ImportRouteButton } from "../components/route-dashboard/ImportRouteButton";
import { createRoute } from "../api/routes";
import { useQueryClient } from "@tanstack/react-query";
import { ErrorNotice } from "../components/ErrorNotice";
import { TIME_OF_DAY_LABELS } from "../utils/timeOfDay";
import type { TimeOfDay } from "../api/types";
type SortKey = "date" | "status" | "segments";

export default function RouteDashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient(); 
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  // Day/night filter (S3 Ticket 2): all | daytime | night_time | mixed | untagged
  const [timeFilter, setTimeFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("date");

  // ── Queries with live polling ───────────────────────────────────────────────

  const routesQuery = useQuery({
    queryKey: ["routes"],
    queryFn: listRoutes,
    refetchInterval: (query) => {
      const routes = query.state.data ?? [];
      // Active routes poll every 5s; fall back to 30s so newly created routes are detected
      return routes.some((r) => !ROUTE_TERMINAL_STATUSES.includes(r.status)) ? 5000 : 30000;
    },
  });

  const segmentsQuery = useQuery({
    queryKey: ["segments"],
    queryFn: listSegments,
    refetchInterval: (query) => {
      const segs = query.state.data ?? [];
      return segs.some((s) => !SEGMENT_TERMINAL_STATUSES.includes(s.status)) ? 5000 : false;
    },
  });

  const jobRunsQuery = useQuery({
    queryKey: ["jobRuns"],
    queryFn: listJobRuns,
    refetchInterval: (query) => {
      const runs = query.state.data ?? [];
      if (runs.length === 0) return 10000;
      return runs.some((r) => !JOB_TERMINAL_STATUSES.includes(r.status)) ? 3000 : false;
    },
  });

  const routes = useMemo(() => routesQuery.data ?? [], [routesQuery.data]);
  const segments = useMemo(() => segmentsQuery.data ?? [], [segmentsQuery.data]);
  const jobRuns = useMemo(() => jobRunsQuery.data ?? [], [jobRunsQuery.data]);
  const loading = routesQuery.isLoading;
  const error = routesQuery.error ?? null;
  const routeDataUnavailable = Boolean(error && routesQuery.data === undefined);
  const segmentDataUnavailable = Boolean(segmentsQuery.error && segmentsQuery.data === undefined);
  const jobRunDataUnavailable = Boolean(jobRunsQuery.error && jobRunsQuery.data === undefined);
  const isFetching = routesQuery.isFetching || segmentsQuery.isFetching || jobRunsQuery.isFetching;
  // LIVE stays on while connected and auto-updating, instead of flashing only during each fetch
  const connection = useSyncExternalStore(subscribeToConnection, getConnectionStatus);
  const isLive = connection.state === "online" && routesQuery.isSuccess && !routesQuery.isError;

  // ── Computed per-route maps ─────────────────────────────────────────────────

  const segmentsByRoute = useMemo(() => {
    const map: Record<string, Segment[]> = {};
    for (const s of segments) {
      if (!map[s.routeId]) map[s.routeId] = [];
      map[s.routeId].push(s);
    }
    return map;
  }, [segments]);

  const jobRunsByRoute = useMemo(() => {
    const map: Record<string, JobRun[]> = {};
    for (const j of jobRuns) {
      if (!map[j.routeId]) map[j.routeId] = [];
      map[j.routeId].push(j);
    }
    return map;
  }, [jobRuns]);

  // ── Stats ───────────────────────────────────────────────────────────────────

  const stats = useMemo(() => {
    const totalSegments = segments.length;
    const totalUploaded = segments.filter((s) => s.status === "uploaded").length;
    return {
      total: routes.length,
      totalSegments,
      overallPct: totalSegments > 0 ? Math.round((totalUploaded / totalSegments) * 100) : 0,
      pending: routes.filter((r) => r.status === "download queue" || r.status === "upload queue").length,
      inProgress: routes.filter((r) => {
        const routeActive = r.status === "downloading" || r.status === "uploading";
        const jobActive = (jobRunsByRoute[r.id] ?? []).some((j) => j.status === "queued" || j.status === "running");
        return routeActive || jobActive;
      }).length,
      completed: routes.filter((r) => {
        if (r.status !== "uploaded") return false;
        const runs = jobRunsByRoute[r.id] ?? [];
        return runs.length === 0 || runs.every((j) => JOB_TERMINAL_STATUSES.includes(j.status));
      }).length,
      failed: routes.filter((r) => r.status === "failed").length,
    };
  }, [routes, segments, jobRunsByRoute]);

  // ── Filter + sort ───────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = routes.filter((r) => {
      if (q && !r.id.toLowerCase().includes(q)) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (timeFilter === "untagged" ? r.timeOfDay !== null : timeFilter !== "all" && r.timeOfDay !== timeFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case "date":     return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case "status":   return a.status.localeCompare(b.status);
        case "segments": return (segmentsByRoute[b.id]?.length ?? 0) - (segmentsByRoute[a.id]?.length ?? 0);
      }
    });
    return list;
  }, [routes, search, statusFilter, timeFilter, sortBy, segmentsByRoute]);

  return (
    <div style={{ paddingBottom: "var(--space-12)" }}>
      {/* Header */}
      <div style={{ marginBottom: "var(--space-5)", display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontFamily: "var(--font-sans)", fontSize: "var(--text-2xl)", fontWeight: 600, color: "var(--text-primary)" }}>
            Routes
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginTop: "2px" }}>
            Annotation pipeline overview
          </p>
        </div>
        {isLive && <LiveDot updating={isFetching} />}
      <ImportRouteButton
        onImport={async (routeId) => {
          try {
            await createRoute(routeId);
            queryClient.invalidateQueries({ queryKey: ["routes"] });
          } catch (err) {
            console.error("Failed to import route:", err);
            throw err;
          }
        }}
      />
      </div>

      {/* Stat strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: "1px", backgroundColor: "var(--border-subtle)", border: "1px solid var(--border-subtle)", marginBottom: "var(--space-5)" }}>
        <StatCard label="Total Routes" value={loading ? "…" : routeDataUnavailable ? "—" : stats.total} />
        <StatCard label="Segments" value={segmentsQuery.isLoading ? "…" : segmentDataUnavailable ? "—" : stats.totalSegments} />
        <StatCard label="Segments Uploaded" value={segmentsQuery.isLoading ? "…" : segmentDataUnavailable ? "—" : `${stats.overallPct}%`} />
        <StatCard label="Pending" value={loading ? "…" : routeDataUnavailable ? "—" : stats.pending} />
        <StatCard
          label="In Progress"
          value={loading || jobRunsQuery.isLoading ? "…" : routeDataUnavailable || jobRunDataUnavailable ? "—" : stats.inProgress}
          accentColor={stats.inProgress > 0 ? "var(--accent-caution)" : undefined}
        />
        <StatCard
          label="Completed"
          value={loading || jobRunsQuery.isLoading ? "…" : routeDataUnavailable || jobRunDataUnavailable ? "—" : stats.completed}
          accentColor={stats.completed > 0 ? "var(--accent-go)" : undefined}
        />
        <StatCard label="Failed" value={loading ? "…" : routeDataUnavailable ? "—" : stats.failed} accentColor={stats.failed > 0 ? "var(--accent-alert)" : undefined} />
      </div>

      {/* Filter bar */}
      <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-4)", flexWrap: "wrap" }}>
        <input
          type="search"
          aria-label="Search route ID"
          placeholder="Search route ID…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: "200px", padding: "var(--space-2) var(--space-3)", border: "1px solid var(--border-subtle)", backgroundColor: "var(--bg-surface)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "var(--text-primary)", outline: "none" }}
        />
        <select aria-label="Filter routes by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ padding: "var(--space-2) var(--space-3)", border: "1px solid var(--border-subtle)", backgroundColor: "var(--bg-surface)", fontSize: "var(--text-sm)", color: "var(--text-primary)", outline: "none", cursor: "pointer" }}>
          <option value="all">All Statuses</option>
          <option value="download queue">Queued</option>
          <option value="downloading">Downloading</option>
          <option value="upload queue">Upload Queue</option>
          <option value="uploading">Uploading</option>
          <option value="uploaded">Uploaded</option>
          <option value="failed">Failed</option>
        </select>
        <select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value)} aria-label="Filter by time of day" style={{ padding: "var(--space-2) var(--space-3)", border: "1px solid var(--border-subtle)", backgroundColor: "var(--bg-surface)", fontSize: "var(--text-sm)", color: "var(--text-primary)", outline: "none", cursor: "pointer" }}>
          <option value="all">All Times of Day</option>
          <option value="daytime">Daytime</option>
          <option value="night_time">Night time</option>
          <option value="mixed">Day + night</option>
          <option value="untagged">Not tagged yet</option>
        </select>
        <select aria-label="Sort routes" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)} style={{ padding: "var(--space-2) var(--space-3)", border: "1px solid var(--border-subtle)", backgroundColor: "var(--bg-surface)", fontSize: "var(--text-sm)", color: "var(--text-primary)", outline: "none", cursor: "pointer" }}>
          <option value="date">Sort: Date</option>
          <option value="status">Sort: Status</option>
          <option value="segments">Sort: Segments</option>
        </select>
      </div>

      {/* Count */}
      <div style={{ fontSize: "10px", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.09em", fontWeight: 600, marginBottom: "var(--space-4)" }}>
        {loading ? "Loading…" : `${filtered.length} route${filtered.length !== 1 ? "s" : ""}${statusFilter !== "all" ? ` · ${getStatusCfg(statusFilter).label}` : ""}${timeFilter !== "all" ? ` · ${timeFilter === "untagged" ? "Not tagged yet" : TIME_OF_DAY_LABELS[timeFilter as TimeOfDay]}` : ""}`}
      </div>

      {/* Error */}
      {error != null && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <ErrorNotice error={error} title={routesQuery.data !== undefined ? "Could not refresh routes" : "Could not load routes"} />
        </div>
      )}
      {segmentsQuery.error != null && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <ErrorNotice
            error={segmentsQuery.error}
            title={segmentsQuery.data !== undefined ? "Could not refresh segment status" : "Could not load segment status"}
          />
        </div>
      )}
      {jobRunsQuery.error != null && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <ErrorNotice
            error={jobRunsQuery.error}
            title={jobRunsQuery.data !== undefined ? "Could not refresh annotation job status" : "Could not load annotation job status"}
          />
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !error && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "var(--space-4)" }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-subtle)", height: "240px", opacity: 0.4 }} />
          ))}
        </div>
      )}

      {/* Grid */}
      {!loading && (routesQuery.data !== undefined || !error) && (
        filtered.length === 0 ? (
          <div style={{ padding: "var(--space-12)", textAlign: "center", color: "var(--text-muted)", border: "1px dashed var(--border-subtle)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)" }}>
            {routes.length === 0 ? "No routes yet. Import a route to get started." : "No routes match your filters."}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "var(--space-4)" }}>
            {filtered.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                segments={segmentsByRoute[route.id] ?? []}
                jobRuns={jobRunsByRoute[route.id] ?? []}
                onClick={() => navigate(`/routes/${encodeURIComponent(route.id)}`)}
                onDeleted={() => queryClient.invalidateQueries({ queryKey: ["routes"] })}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}
