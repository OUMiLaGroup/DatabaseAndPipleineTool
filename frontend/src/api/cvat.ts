import { apiFetch } from "./client";

interface RestartCvatResponse {
  status: string;
  elapsed_seconds: number;
}

interface CvatActiveStatusResponse {
  active: boolean;
}

export interface CvatHealthResponse {
  /** CVAT answered its version check. */
  reachable: boolean;
  /** A job run or CVAT import is in progress, so CVAT must not be restarted. */
  active: boolean;
  /** Why CVAT is unreachable, when it is. */
  detail: string | null;
}

export async function restartCvat(): Promise<RestartCvatResponse> {
  // A container restart can take ~30s; don't treat that as a frozen backend
  return apiFetch<RestartCvatResponse>("/cvat/restart", { method: "POST", timeoutMs: 90_000 });
}

export async function getCvatActiveStatus(): Promise<CvatActiveStatusResponse> {
  return apiFetch<CvatActiveStatusResponse>("/cvat/active-status");
}

export async function getCvatHealth(): Promise<CvatHealthResponse> {
  return apiFetch<CvatHealthResponse>("/cvat/health", { timeoutMs: 15_000 });
}

export async function checkBackendHealth(): Promise<void> {
  await apiFetch<unknown>("/health-check", { timeoutMs: 5_000 });
}
