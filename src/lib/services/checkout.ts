import { addHours, db, nowIso, tx } from "@/lib/db";
import { BusinessError, type Actor } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { applyMovement } from "@/lib/services/inventory";
import { cartLines, reconcileCart, removeVariantsFromCart, type CartLine, type CartNotice } from "@/lib/services/cart";
import { customerLoyalty } from "@/lib/services/loyalty";
import { checkPromo } from "@/lib/services/promos";
import { chargeCard, recordPayment, validateCard, type CardInput } from "@/lib/services/payments";
import { getValidLock, markLockUsed, type RateLock } from "@/lib/services/exchange";
import { getAddress, type AddressRow } from "@/lib/services/accounts";
import { nextOrderNumber, staffAlertNewOrder, getOrderById, CUSTOMER_MESSAGE } from "@/lib/services/orders";
import { notifyCustomer } from "@/lib/services/notifications";
import { priceOrder, type PaymentMethod, type PromoInput, type Quote } from "@/lib/pricing";
import { currencyForRegion, formatMoney, gbpToPkr } from "@/lib/money";

/**
 * Checkout and order placement – A3 (final stock check), A4 (currency and
 * rate lock), A5 (limits), A6–A8 (pricing), A9 (payment), A10 (placement).
 */

export interface QuoteRequest {
  customerId: number;
  country: "PK" | "UK";
  paymentMethod: PaymentMethod | null;
  promoCode?: string | null;
  lock?: RateLock | null;
  lines?: CartLine[];
}

export interface CheckoutQuote {
  quote: Quote | null;
  lines: CartLine[];
  promoError: string | null;
  promo: PromoInput | null;
  error: string | null;
  allowedPayments: PaymentMethod[];
}

export function allowedPaymentMethods(country: "PK" | "UK"): PaymentMethod[] {
  return country === "PK" ? ["CARD", "COD", "BANK_TRANSFER"] : ["CARD"];
}

export async function buildQuote(req: QuoteRequest): Promise<CheckoutQuote> {
  const s = await getSettings();
  const lines = req.lines ?? await cartLines({ customerId: req.customerId });
  const currency = currencyForRegion(req.country);
  const loyalty = await customerLoyalty(req.customerId);
  let promo: PromoInput | null = null;
  let promoError: string | null = null;
  if (req.promoCode) {
    const check = await checkPromo(req.promoCode, req.customerId);
    if (check.ok) promo = check.input;
    else promoError = check.reason;
  }
  if (currency === "GBP" && !req.lock) {
    return { quote: null, lines, promo, promoError, error: "UK checkout is unavailable because no valid exchange rate is available. Please try again later.", allowedPayments: ["CARD"] };
  }
  const quote = priceOrder(
    lines.map((l) => ({ key: l.variantId, categorySlug: l.categorySlug, pricePkr: l.pricePkr, salePricePkr: l.salePricePkr, quantity: l.quantity })),
    {
      currency,
      rate4: req.lock?.rate4 ?? null,
      loyaltyTier: loyalty.tier,
      loyaltyBp: loyalty.bp,
      promo,
      paymentMethod: req.paymentMethod,
      settings: s,
    },
  );
  if (quote.promoMessage) promoError = quote.promoMessage;
  let error = quote.limitError;
  if (!error && req.paymentMethod === "COD" && quote.orderTotal > s.codMaxOrderPkr)
    error = `Cash on delivery is available for orders up to ${formatMoney(s.codMaxOrderPkr, "PKR")}. Please choose card or bank transfer.`;
  return { quote, lines, promo: quote.promoDiscount > 0 || !quote.promoMessage ? promo : null, promoError, error, allowedPayments: allowedPaymentMethods(req.country) };
}

export interface PlaceOrderInput {
  customerId: number;
  actor: Actor;
  addressId: number;
  paymentMethod: PaymentMethod;
  promoCode?: string | null;
  card?: CardInput | null;
  note?: string | null;
}

export type PlaceOrderResult =
  | { ok: true; orderNumber: string }
  | { ok: false; error: string; notices?: CartNotice[]; fieldErrors?: Record<string, string> };

const bagSignature = (lines: CartLine[]) => lines.map((l) => [l.variantId, l.quantity, l.pricePkr, l.salePricePkr].join(":")).sort().join("|");

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const s = await getSettings();
  const customer = await db().prepare("SELECT id FROM customers WHERE id = ?").get(input.customerId) as { id: number } | undefined;
  if (!customer) return { ok: false, error: "Please sign in again." };

  const address: AddressRow | undefined = await getAddress(input.customerId, input.addressId);
  if (!address) return { ok: false, error: "Choose a delivery address.", fieldErrors: { addressId: "Choose a delivery address." } };
  const country = address.country;
  const currency = currencyForRegion(country);
  if (!allowedPaymentMethods(country).includes(input.paymentMethod))
    return { ok: false, error: "Cash on delivery and bank transfer are available in Pakistan only. Please pay by card." };

  // A3 – stock is checked again at checkout.
  const { lines, notices } = await reconcileCart({ customerId: input.customerId });
  if (notices.length > 0) return { ok: false, error: "Your bag changed because of stock or price updates. Please review it before paying.", notices };
  if (lines.length === 0) return { ok: false, error: "Your bag is empty." };

  // A4 – the rate locked when checkout started (30 minutes).
  let lock: RateLock | null = null;
  if (currency === "GBP") {
    lock = await getValidLock(input.customerId);
    if (!lock) return { ok: false, error: "Your 30-minute exchange-rate lock has expired. We have refreshed the prices – please review your order and place it again." };
  }

  const q = await buildQuote({ customerId: input.customerId, country, paymentMethod: input.paymentMethod, promoCode: input.promoCode, lock, lines });
  if (!q.quote) return { ok: false, error: q.error ?? "Unable to price your order." };
  if (input.promoCode && q.promoError) return { ok: false, error: q.promoError, fieldErrors: { promoCode: q.promoError } };
  if (q.error) return { ok: false, error: q.error };
  const quote = q.quote;

  if (input.paymentMethod === "CARD") {
    if (!input.card) return { ok: false, error: "Enter your card details." };
    const errs = validateCard(input.card);
    if (Object.keys(errs).length) return { ok: false, error: "Please check your card details.", fieldErrors: errs };
  }

  const loyalty = await customerLoyalty(input.customerId);
  const now = new Date();
  const promoId = quote.promoDiscount > 0 && input.promoCode ? (await db().prepare("SELECT id FROM promo_codes WHERE code = ?").get(input.promoCode.trim().toUpperCase()) as { id: number } | undefined)?.id ?? null : null;

  try {
    const orderId = await tx(async () => {
      // The checks above ran before this transaction took the write lock, so make sure a second
      // submission has not already ordered this bag or used the last redemption of the code.
      if (bagSignature(await cartLines({ customerId: input.customerId })) !== bagSignature(lines))
        throw new BusinessError("Your bag changed while the order was being placed. Please review it and try again.", "BAG_CHANGED");
      if (promoId) {
        const promoNow = await checkPromo(input.promoCode!, input.customerId);
        if (!promoNow.ok) throw new BusinessError(promoNow.reason, "PROMO_UNAVAILABLE");
      }
      const orderNumber = await nextOrderNumber(now);
      const confirmHours = input.paymentMethod === "BANK_TRANSFER" ? s.confirmHoursBankTransfer : s.confirmHoursStandard;
      const pkrEquiv = currency === "GBP" && lock ? gbpToPkr(quote.goodsTotal, lock.rate4) : quote.goodsTotal;
      const id = Number(
        (await db()
          .prepare(
            `INSERT INTO orders (order_number, customer_id, status, country, currency, exchange_rate4, exchange_rate_id, margin_bp,
               recipient_name, mobile, line1, line2, city, province, postcode, payment_method, payment_status,
               full_price_total, sale_total, bundle_discount, loyalty_tier, loyalty_bp, loyalty_discount, promo_code_id, promo_code, promo_discount,
               discount_cap_applied, goods_total, delivery_fee, cod_fee, order_total, tax_label, tax_rate_bp, tax_included, goods_total_pkr_equiv,
               confirmation_deadline, payment_deadline, customer_note, placed_at, status_changed_at)
             VALUES (?, ?, 'AWAITING_CONFIRMATION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            orderNumber,
            input.customerId,
            country,
            currency,
            lock?.rate4 ?? null,
            lock?.rate_id ?? null,
            currency === "GBP" ? s.gbpMarginBp : null,
            address.recipient_name,
            address.mobile,
            address.line1,
            address.line2,
            address.city,
            address.province,
            address.postcode,
            input.paymentMethod,
            quote.fullPriceTotal,
            quote.saleTotal,
            quote.bundleDiscount,
            loyalty.tier,
            loyalty.bp,
            quote.loyaltyDiscount,
            promoId,
            promoId ? input.promoCode!.trim().toUpperCase() : null,
            quote.promoDiscount,
            quote.discountCapApplied ? 1 : 0,
            quote.goodsTotal,
            quote.deliveryFee,
            quote.codFee,
            quote.orderTotal,
            quote.taxLabel,
            quote.taxRateBp,
            quote.taxIncluded,
            pkrEquiv,
            nowIso(addHours(now, confirmHours)),
            input.paymentMethod === "BANK_TRANSFER" ? nowIso(addHours(now, s.bankTransferHours)) : null,
            input.note?.trim().slice(0, 500) || null,
            nowIso(now),
            nowIso(now),
          )).lastInsertRowid,
      );

      for (const line of lines) {
        const priced = quote.lines.find((l) => l.key === line.variantId)!;
        // A12: order placed → reserved + q. Conditional update = first order wins the last unit.
        await applyMovement({
          variantId: line.variantId,
          type: "ORDER_PLACED",
          onHandChange: 0,
          reservedChange: line.quantity,
          reason: "Reserved for online order awaiting confirmation",
          orderId: id,
          orderNumber,
          actor: input.actor,
        });
        await db()
          .prepare(
            `INSERT INTO order_items (order_id, variant_id, product_id, product_name, sku, colour, size_label, category_slug, image, quantity,
                                      unit_price, unit_price_pkr, regular_price_pkr, is_sale, line_total, line_discount, is_returnable)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            line.variantId,
            line.productId,
            line.productName,
            line.sku,
            line.colour,
            line.sizeLabel,
            line.categorySlug,
            line.image,
            line.quantity,
            priced.unitPrice,
            priced.unitPricePkr,
            line.pricePkr,
            priced.isSale ? 1 : 0,
            priced.lineTotal,
            priced.lineDiscount,
            (await db().prepare("SELECT is_pierced_jewellery FROM products WHERE id = ?").get(line.productId) as { is_pierced_jewellery: number }).is_pierced_jewellery ? 0 : 1,
          );
      }

      await db()
        .prepare("INSERT INTO order_status_history (order_id, from_status, to_status, actor_type, actor_id, actor_label, note, created_at) VALUES (?, NULL, 'AWAITING_CONFIRMATION', ?, ?, ?, ?, ?)")
        .run(id, input.actor.type, input.actor.id, input.actor.label, "Order placed online; stock reserved", nowIso(now));
      if (promoId) await db().prepare("INSERT INTO promo_redemptions (promo_id, customer_id, order_id, created_at) VALUES (?, ?, ?, ?)").run(promoId, input.customerId, id, nowIso(now));

      // A9 – card payments through the sandbox gateway; only token + last 4 stored.
      if (input.paymentMethod === "CARD" && input.card) {
        const charge = chargeCard(input.card, quote.orderTotal, currency);
        await recordPayment({ orderId: id, kind: "CHARGE", method: "CARD", amount: quote.orderTotal, currency, token: charge.token, last4: charge.last4, brand: charge.brand, reference: charge.reference, recordedBy: "customer" });
        await db().prepare("UPDATE orders SET payment_status = 'PAID' WHERE id = ?").run(id);
      }
      if (lock) await markLockUsed(lock.id);
      await removeVariantsFromCart(input.customerId, lines.map((l) => l.variantId));
      return id;
    });

    const order = (await getOrderById(orderId))!;
    const paymentText =
      order.payment_method === "BANK_TRANSFER"
        ? `\n\nPlease pay ${formatMoney(order.order_total, order.currency)} by bank transfer within ${s.bankTransferHours} hours, quoting ${order.order_number}:\n${s.bankAccountDetails}`
        : order.payment_method === "COD"
          ? `\n\nPlease have ${formatMoney(order.order_total, order.currency)} ready in cash on delivery.`
          : "";
    await notifyCustomer({
      customerId: input.customerId,
      orderId,
      subject: `We have received your order ${order.order_number}`,
      email: `Thank you for shopping with Metro Shoes. ${CUSTOMER_MESSAGE.AWAITING_CONFIRMATION}.\n\nOrder total: ${formatMoney(order.order_total, order.currency)} (including ${order.tax_label} of ${formatMoney(order.tax_included, order.currency)}).${paymentText}`,
      sms: `Order ${order.order_number} received (${formatMoney(order.order_total, order.currency)}). We will contact you to confirm it.`,
    });
    await staffAlertNewOrder(order);
    return { ok: true, orderNumber: order.order_number };
  } catch (e) {
    if (e instanceof BusinessError) {
      if (e.code === "OUT_OF_STOCK") await reconcileCart({ customerId: input.customerId });
      return { ok: false, error: e.code === "OUT_OF_STOCK" ? `${e.message} Another customer has just bought it – your bag has been updated.` : e.message };
    }
    throw e;
  }
}
