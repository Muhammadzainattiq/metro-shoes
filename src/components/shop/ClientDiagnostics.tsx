"use client";

import { useEffect } from "react";

const QUEUE = "ms_diag_queue";

async function send(records: unknown[]) {
  const res = await fetch("/api/diagnostics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ records }), keepalive: true });
  if (!res.ok) throw new Error(String(res.status));
}

/**
 * Browser-side error capture. Errors are posted to the server; when the network
 * fails they are kept in localStorage and re-sent once the connection returns.
 */
export function ClientDiagnostics() {
  useEffect(() => {
    const flush = async () => {
      const queued = JSON.parse(localStorage.getItem(QUEUE) ?? "[]") as unknown[];
      if (!queued.length || !navigator.onLine) return;
      try {
        await send(queued);
        localStorage.removeItem(QUEUE);
      } catch { /* keep for later */ }
    };
    const record = (message: string, stack?: string) => {
      const entry = { message: message.slice(0, 1000), stack: stack?.slice(0, 4000), path: location.pathname, at: new Date().toISOString() };
      send([entry]).catch(() => {
        const queued = JSON.parse(localStorage.getItem(QUEUE) ?? "[]") as unknown[];
        localStorage.setItem(QUEUE, JSON.stringify([...queued, entry].slice(-50)));
      });
    };
    const onError = (e: ErrorEvent) => record(e.message, e.error?.stack);
    const onRejection = (e: PromiseRejectionEvent) => record(String(e.reason?.message ?? e.reason), e.reason?.stack);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("online", flush);
    flush();
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("online", flush);
    };
  }, []);
  return null;
}
