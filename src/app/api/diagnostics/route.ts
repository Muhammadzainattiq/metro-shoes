import { logDiagnostic } from "@/lib/services/diagnostics";

/** Receives browser-side errors (queued in localStorage while offline). */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { records?: { message?: string; stack?: string; path?: string; at?: string }[] };
    for (const r of (body.records ?? []).slice(0, 50)) {
      await logDiagnostic({ level: "ERROR", source: "browser", message: String(r.message ?? "Unknown browser error"), stack: r.stack ?? null, path: r.path ?? null, context: { reportedAt: r.at } });
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
}
