import { afterAll, describe, expect, it } from "vitest";
import { closeDatabase, compile, db, tx } from "@/lib/db";
import { applyMovement, getStock } from "@/lib/services/inventory";
import { addToCart } from "@/lib/services/cart";
import { placeOrder } from "@/lib/services/checkout";

describe("placeholder translation", () => {
  it("numbers positional and named placeholders and leaves quoted text alone", () => {
    expect(compile("SELECT '?' WHERE a = ? AND b = ?").sql).toBe("SELECT '?' WHERE a = $1 AND b = $2");
    expect(compile("SET a=@x, b=@y WHERE a <> @x")).toEqual({ sql: "SET a=$1, b=$2 WHERE a <> $1", names: ["x", "y"] });
  });
});

// Writes test orders, so it only runs against a disposable seeded database:
//   TEST_DATABASE_URL=postgresql://… npm test
const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("concurrent checkout (A12)", () => {
  if (testUrl) process.env.DATABASE_URL = testUrl;
  afterAll(() => closeDatabase());

  const customer = async (email: string) => {
    const c = (await db().prepare("SELECT c.id, a.id AS address FROM customers c JOIN addresses a ON a.customer_id = c.id WHERE c.email = ? AND a.country = 'PK' ORDER BY a.id LIMIT 1").get(email)) as { id: number; address: number };
    await db().prepare("DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE customer_id = ?)").run(c.id);
    return c;
  };
  const buy = (c: { id: number; address: number }) =>
    placeOrder({ customerId: c.id, actor: { type: "CUSTOMER", id: c.id, label: "test" }, addressId: c.address, paymentMethod: "COD" });
  const setAvailable = async (sku: string, wanted: number) => {
    const { id } = (await db().prepare("SELECT id FROM product_variants WHERE sku = ?").get(sku)) as { id: number };
    const change = wanted - (await getStock(id)).available;
    if (change) await tx(() => applyMovement({ variantId: id, type: "MANUAL_ADJUSTMENT", onHandChange: change, reservedChange: 0, reason: "test", actor: { type: "SYSTEM", id: null, label: "test" } }));
    return id;
  };

  it("sells the last unit to exactly one of two buyers", async () => {
    const variant = await setAvailable("MS-SN-401-WHT-5", 1);
    const [a, b] = [await customer("fatima@example.com"), await customer("mariam@example.com")];
    await addToCart({ customerId: a.id }, variant, 1);
    await addToCart({ customerId: b.id }, variant, 1);
    const results = await Promise.all([buy(a), buy(b)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await getStock(variant)).available).toBe(0);
  });

  it("turns a double submission into one order", async () => {
    const variant = await setAvailable("MS-SN-401-WHT-6", 5);
    const c = await customer("fatima@example.com");
    await addToCart({ customerId: c.id }, variant, 1);
    const results = await Promise.all([buy(c), buy(c), buy(c)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await getStock(variant)).available).toBe(4);
  });
});
