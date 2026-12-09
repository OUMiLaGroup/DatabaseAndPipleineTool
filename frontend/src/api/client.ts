// ─── API Base Client ──────────────────────────────────────────────────────────
// Reads VITE_API_URL at build time; falls back to same-origin for local dev.

export const API_BASE = ((import.meta.env as Record<string, string>).VITE_API_URL ?? "").replace(/\/$/, "");

/**
 * Shape of every error body returned by the backend (see backend/main.py and
 * shared/services/errors.py). All fields are optional so older/foreign responses
 * still parse.
 */
interface ApiErrorBody {
  detail?: unknown;
  code?: string;
  hint?: string | null;
  context?: Record<string, unknown>;
  request_id?: string;
}

interface ApiErrorOptions {
  code?: string;
  hint?: string | null;
  requestId?: string | null;
  context?: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  /** Stable machine-readable error code, e.g. "ROUTE_NOT_READY". */
  code: string;
  /** Short suggestion on how to fix the problem, when the backend provides one. */
  hint: string | null;
  /** Request ID to search for in the backend logs. */
  requestId: string | null;
  context: Record<string, unknown>;

  constructor(status: number, message: string, opts: ApiErrorOptions = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = opts.code ?? fallbackCode(status);
    this.hint = opts.hint ?? fallbackHint(status);
    this.requestId = opts.requestId ?? null;
    this.context = opts.context ?? {};
  }
}

function fallbackCode(status: number): string {
  if (status === 0) return "NETWORK_ERROR";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 422) return "VALIDATION_ERROR";
  if (status >= 500) return "SERVER_ERROR";
  return "REQUEST_FAILED";
}

function fallbackHint(status: number): string | null {
  if (status === 0)
    return "Make sure the backend is running (docker compose up -d backend) and open http://localhost:8000/health-check to check it responds.";
  if (status === 502 || status === 503 || status === 504)
    return "The backend or a service it depends on (Postgres, MinIO, CVAT) is not responding. Check `docker compose ps` and the backend logs.";
  if (status >= 500) return "Check the backend logs: docker compose logs backend";
  return null;
}

/** FastAPI's `detail` can be a string, or a list of validation problems. */
function detailToMessage(detail: unknown): string | null {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((d) => {
      if (d && typeof d === "object" && "msg" in d) {
        const loc = Array.isArray((d as { loc?: unknown[] }).loc)
          ? (d as { loc: unknown[] }).loc.filter((p) => p !== "body").join(".")
          : "";
        return loc ? `${loc}: ${(d as { msg: string }).msg}` : (d as { msg: string }).msg;
      }
      return String(d);
    });
    return parts.join("; ");
  }
  return null;
}

async function toApiError(res: Response): Promise<ApiError> {
  const raw = await res.text().catch(() => "");
  let body: ApiErrorBody | null = null;
  try {
    body = raw ? (JSON.parse(raw) as ApiErrorBody) : null;
  } catch {
    body = null; // not JSON (e.g. a proxy error page)
  }
  const message =
    detailToMessage(body?.detail) ??
    (raw && raw.length < 300 ? raw : null) ??
    `${res.status} ${res.statusText || "Request failed"}`;

  return new ApiError(res.status, message, {
    code: body?.code,
    hint: body?.hint,
    requestId: body?.request_id ?? res.headers.get("X-Request-ID"),
    context: body?.context,
  });
}

/** A request with no answer after this long counts as a frozen backend (Ticket 8). */
export const DEFAULT_TIMEOUT_MS = 20_000;

export interface ApiFetchInit extends RequestInit {
  /** Give up after this many milliseconds. Default DEFAULT_TIMEOUT_MS. */
  timeoutMs?: number;
}

/** True when the error means the backend could not be reached at all (down, frozen, or a gateway error). */
export function isConnectionError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504);
}

export async function apiFetch<T>(path: string, init?: ApiFetchInit): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...fetchInit } = init ?? {};
  // Abort when the caller cancels (React Query) or when the backend takes too long
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const callerSignal = fetchInit.signal;
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json", ...fetchInit.headers },
      ...fetchInit,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiError(0, `The backend did not respond within ${Math.round(timeoutMs / 1000)} seconds.`, {
        code: "BACKEND_TIMEOUT",
        hint: "The backend may be frozen. The dashboard will keep retrying; if it does not recover, run: docker compose restart backend",
      });
    }
    // Request cancelled by React Query / the caller: not an error to report
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    // fetch only throws for network-level failures: backend down, CORS, DNS...
    throw new ApiError(0, `Could not reach the backend at ${API_BASE || window.location.origin}.`);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
  if (!res.ok) {
    throw await toApiError(res);
  }
  if (res.status === 204 || res.headers.get("content-length") === "0") {
    return undefined as T;
  }
  const contentType = res.headers.get("content-type");
  if (contentType && !contentType.toLowerCase().includes("json")) {
    throw new ApiError(res.status, "The backend returned a non-JSON response to an API request.", {
      code: "INVALID_API_RESPONSE",
      hint: "Check that VITE_API_URL points to the FastAPI backend and that the backend is running.",
    });
  }
  return res.json() as Promise<T>;
}

/** Normalised view of any thrown value, for displaying in the UI. */
export interface ErrorInfo {
  message: string;
  hint: string | null;
  code: string | null;
  requestId: string | null;
}

export function toErrorInfo(err: unknown, fallbackMessage = "Something went wrong."): ErrorInfo {
  if (err instanceof ApiError) {
    return { message: err.message, hint: err.hint, code: err.code, requestId: err.requestId };
  }
  if (err instanceof Error) {
    return { message: err.message || fallbackMessage, hint: null, code: null, requestId: null };
  }
  return { message: typeof err === "string" ? err : fallbackMessage, hint: null, code: null, requestId: null };
}
