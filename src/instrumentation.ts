import type { Instrumentation } from "next";

/** Starts the background scheduler (auto-cancellations, rate refresh, clean-up) and logs request errors. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DISABLE_JOBS === "1") return;
  const { runScheduledJobs } = await import("@/lib/services/jobs");
  const g = globalThis as unknown as { __msJobs?: NodeJS.Timeout };
  if (g.__msJobs) return;
  const run = () => runScheduledJobs().catch((e: unknown) => console.error("[jobs]", e));
  setTimeout(run, 5_000);
  g.__msJobs = setInterval(run, 60_000);
}

export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/services/diagnostics");
  logError(error, "server.request", { path: request.path });
};
