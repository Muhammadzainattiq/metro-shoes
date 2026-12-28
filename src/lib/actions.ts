import "server-only";
import { BusinessError } from "@/lib/errors";
import { logError } from "@/lib/services/diagnostics";
import { snapshotCart, type CartIdentity } from "@/lib/services/cart";

export interface FormState {
  ok?: boolean;
  message?: string;
  error?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
  notices?: { kind: string; message: string }[];
  stamp?: number;
}

/**
 * Wrap a server action body: business errors become friendly messages, anything
 * else is logged (database, or file fallback) with a reference the customer can quote.
 * When a cart identity is given, the cart is snapshotted on failure so it can be restored.
 */
export async function guard(
  source: string,
  fn: () => Promise<FormState> | FormState,
  opts: { cart?: CartIdentity; userType?: "customer" | "staff"; userId?: number | null } = {},
): Promise<FormState> {
  try {
    return { ...(await fn()), stamp: Date.now() };
  } catch (error) {
    // Next.js uses thrown values for redirect()/notFound(); let them through.
    if (error && typeof error === "object" && "digest" in error && String((error as { digest: unknown }).digest).startsWith("NEXT_")) throw error;
    if (error instanceof BusinessError) return { ok: false, error: error.message, stamp: Date.now() };
    const ref = await logError(error, source, { userType: opts.userType ?? null, userId: opts.userId ?? null });
    if (opts.cart) {
      try {
        await snapshotCart(opts.cart, `action-failure:${source}`);
      } catch {
        /* snapshot has its own file fallback */
      }
    }
    return { ok: false, error: `Something went wrong on our side. Your bag has been kept safe. Please try again (reference ${ref}).`, stamp: Date.now() };
  }
}
