/** An expected, user-facing business rule failure (shown verbatim to the user). */
export class BusinessError extends Error {
  constructor(
    message: string,
    public readonly code: string = "BUSINESS_RULE",
  ) {
    super(message);
    this.name = "BusinessError";
  }
}

export type Actor = { type: "STAFF" | "CUSTOMER" | "SYSTEM"; id: number | null; label: string };

export const SYSTEM: Actor = { type: "SYSTEM", id: null, label: "System (scheduled job)" };

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };
