import { json } from "../_shared.js";
import { createStripeSession, isCheckoutSessionId, parseJsonArray, retrieveStripeSession, stripeMode, toCents } from "../_stripe.js";
import { loadShippingOptions } from "../_shipping-options.js";

const MAX_CART_ITEMS = 50;
const MAX_QUANTITY = 50;

function text(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function promotionIsActive(row, now) {
  if (!row || Number(row.active) !== 1) return false;
  const start = Date.parse(row.start_at);
  const end = Date.parse(row.end_at);
  return Number.isFinite(start) && Number.isFinite(end) && now >= start && now < end;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "Checkout is temporarily unavailable." }, 503);
  const paymentMode = stripeMode(env);
  if (!paymentMode) return json({ error: "Secure payment is not configured. Please try again later." }, 503);
  const siteOrigin = paymentMode === "live" ? new URL(env.SITE_URL).origin : new URL(request.url).origin;
  if (paymentMode === "live" && new URL(request.url).origin !== siteOrigin) {
    return json({ error: "Please use the official store address to check out." }, 403);
  }

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > 32768) return json({ error: "Checkout request is too large." }, 413);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid checkout request." }, 400);
  }

  const customerName = text(body?.customer_name, 120);
  const customerEmail = text(body?.customer_email, 254).toLowerCase();
  const requestId = text(body?.request_id, 36).toLowerCase();
  const countryCode = text(body?.country_code, 2).toUpperCase();
  const shippingOptionCode = text(body?.shipping_option_code, 80);
  const shippingLocker = text(body?.shipping_locker, 200);
  const address = {
    line1: text(body?.address?.line1, 200),
    city: text(body?.address?.city, 100),
    postal_code: text(body?.address?.postal_code, 40)
  };
  const requestedItems = body?.items;

  if (!customerName || !validEmail(customerEmail)) {
    return json({ error: "Enter a valid name and email address." }, 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId)) {
    return json({ error: "Refresh the checkout and try again." }, 400);
  }
  if (!/^[A-Z]{2}$/.test(countryCode) || !address.line1 || !address.city || !address.postal_code) {
    return json({ error: "Complete the delivery address." }, 400);
  }
  if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > MAX_CART_ITEMS) {
    return json({ error: "The bag is empty or contains too many items." }, 400);
  }

  const normalizedItems = [];
  for (const item of requestedItems) {
    const productId = text(item?.id, 100);
    const model = text(item?.model, 120);
    const caseType = text(item?.caseType, 80);
    const quantity = Number(item?.qty);
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return json({ error: "The bag contains an invalid product or quantity." }, 400);
    }
    normalizedItems.push({ productId, model, caseType, quantity });
  }

  if (normalizedItems.reduce((sum, item) => sum + item.quantity, 0) > 200) {
    return json({ error: "The bag contains too many items." }, 400);
  }

  const fingerprintInput = JSON.stringify({ customerName, customerEmail, countryCode, address, shippingOptionCode, shippingLocker, items: normalizedItems });
  const fingerprintBytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprintInput)));
  const requestHash = Array.from(fingerprintBytes, byte => byte.toString(16).padStart(2, "0")).join("");

  try {
    const existingOrder = await env.DB.prepare(
      "SELECT id,checkout_request_hash,payment_status,payment_mode,stripe_checkout_session_id FROM orders WHERE checkout_request_id=?"
    ).bind(requestId).first();
    if (existingOrder) {
      if (existingOrder.payment_mode !== paymentMode) {
        return json({ error: "Payment mode changed. Start a new checkout.", restart: true }, 409);
      }
      if (existingOrder.checkout_request_hash !== requestHash) {
        return json({ error: "The checkout details changed. Start a new checkout.", restart: true }, 409);
      }
      if (existingOrder.payment_status === "paid") {
        return json({ already_paid: true, session_id: existingOrder.stripe_checkout_session_id });
      }
      if (!existingOrder.stripe_checkout_session_id) {
        return json({ error: "The previous checkout could not be completed. Start a new checkout.", restart: true }, 409);
      }
      const existingSession = await retrieveStripeSession(env.STRIPE_SECRET_KEY, existingOrder.stripe_checkout_session_id);
      if (existingSession.livemode !== (paymentMode === "live")) return json({ error: "Checkout mode does not match." }, 409);
      if (existingSession.payment_status === "paid") {
        return json({ already_paid: true, session_id: existingOrder.stripe_checkout_session_id });
      }
      if (existingSession.status === "open" && existingSession.url?.startsWith("https://checkout.stripe.com/")) {
        return json({ url: existingSession.url });
      }
      if (existingSession.status === "expired") {
        return json({ error: "The previous Checkout session expired. Start a new checkout.", restart: true }, 409);
      }
      return json({ error: "The previous Checkout session is being confirmed. Please wait and check again." }, 409);
    }

    const [productResult, shippingRate, promotion] = await Promise.all([
      env.DB.prepare("SELECT * FROM products WHERE active=1").all(),
      env.DB.prepare("SELECT country_code,country_name,price_eur FROM shipping_rates WHERE country_code=? AND active=1")
        .bind(countryCode).first(),
      env.DB.prepare("SELECT name,percent_off,start_at,end_at,active FROM store_promotions WHERE id=1").first()
    ]);

    if (!shippingRate) return json({ error: "Shipping is not available for this country." }, 400);
    const options = await loadShippingOptions(env.DB, countryCode);
    const shippingOption = options.find(option => option.option_code === shippingOptionCode && Number(option.active) === 1);
    if ((options.length && !shippingOption) || (!options.length && shippingOptionCode)) {
      return json({ error: "Choose an available shipping method.", restart: true }, 400);
    }
    if (shippingOption?.option_code === "omniva-locker" && !shippingLocker) {
      return json({ error: "Enter the Omniva parcel locker name and address." }, 400);
    }
    const products = new Map((productResult.results || []).map(product => [String(product.id), product]));
    const now = Date.now();
    const activePromotion = promotionIsActive(promotion, now) ? promotion : null;
    const percentOff = activePromotion ? Number(activePromotion.percent_off) : 0;
    if (percentOff && (!Number.isInteger(percentOff) || percentOff < 1 || percentOff > 90)) {
      return json({ error: "The active promotion is not valid." }, 503);
    }

    const lines = [];
    let subtotalCents = 0;
    let discountedSubtotalCents = 0;
    for (const item of normalizedItems) {
      const product = products.get(item.productId);
      if (!product) return json({ error: "A product in the bag is no longer available." }, 409);

      const models = parseJsonArray(product.device_models).map(String);
      const caseTypes = parseJsonArray(product.case_types).map(String);
      if ((models.length && !models.includes(item.model)) || (!models.length && item.model)) {
        return json({ error: `Choose a valid phone model for ${product.name}.` }, 400);
      }
      if ((caseTypes.length && !caseTypes.includes(item.caseType)) || (!caseTypes.length && item.caseType)) {
        return json({ error: `Choose a valid case type for ${product.name}.` }, 400);
      }

      const regularUnitCents = toCents(product.price);
      const saleUnitCents = percentOff
        ? Math.round(regularUnitCents * (100 - percentOff) / 100)
        : regularUnitCents;
      const lineTotalCents = saleUnitCents * item.quantity;
      subtotalCents += regularUnitCents * item.quantity;
      discountedSubtotalCents += lineTotalCents;
      lines.push({
        id: crypto.randomUUID(),
        productId: String(product.id),
        productName: String(product.name),
        model: item.model,
        caseType: item.caseType,
        quantity: item.quantity,
        unitPriceCents: saleUnitCents,
        lineTotalCents
      });
    }

    const shippingCents = toCents(shippingOption ? shippingOption.price_eur : shippingRate.price_eur);
    const discountCents = subtotalCents - discountedSubtotalCents;
    const totalCents = discountedSubtotalCents + shippingCents;
    if (![subtotalCents, discountCents, shippingCents, totalCents].every(Number.isSafeInteger) || totalCents <= 0) {
      return json({ error: "The calculated order total is invalid." }, 400);
    }

    const orderId = crypto.randomUUID();
    const addressJson = JSON.stringify(shippingOption
      ? { ...address, shipping_method: shippingOption.label, shipping_option_code: shippingOption.option_code,
          ...(shippingOption.option_code === "omniva-locker" ? { shipping_locker: shippingLocker } : {}) }
      : address);
    const statements = [env.DB.prepare(`
      INSERT INTO orders
      (id,checkout_request_id,checkout_request_hash,customer_name,customer_email,shipping_country_code,shipping_country_name,shipping_address_json,
       currency,subtotal_cents,discount_cents,shipping_cents,total_cents,promotion_name,promotion_percent_off,payment_mode)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(
      orderId, requestId, requestHash, customerName, customerEmail, countryCode, shippingRate.country_name, addressJson,
      "eur", subtotalCents, discountCents, shippingCents, totalCents,
      activePromotion ? activePromotion.name : null, activePromotion ? percentOff : null, paymentMode
    )];

    for (const line of lines) {
      statements.push(env.DB.prepare(`
        INSERT INTO order_items
        (id,order_id,product_id,product_name,device_model,case_type,quantity,unit_price_cents,line_total_cents)
        VALUES (?,?,?,?,?,?,?,?,?)
      `).bind(
        line.id, orderId, line.productId, line.productName, line.model, line.caseType,
        line.quantity, line.unitPriceCents, line.lineTotalCents
      ));
    }
    await env.DB.batch(statements);

    const params = new URLSearchParams();
    params.set("mode", "payment");
    params.set("allowed_payment_method_types[0]", "card");
    params.set("currency", "eur");
    params.set("customer_email", customerEmail);
    params.set("client_reference_id", orderId);
    params.set("metadata[order_id]", orderId);
    params.set("success_url", `${siteOrigin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
    params.set("cancel_url", `${siteOrigin}/?checkout=cancelled`);

    lines.forEach((line, index) => {
      const variant = [line.model, line.caseType].filter(Boolean).join(" / ");
      const name = variant ? `${line.productName} — ${variant}` : line.productName;
      params.set(`line_items[${index}][price_data][currency]`, "eur");
      params.set(`line_items[${index}][price_data][unit_amount]`, String(line.unitPriceCents));
      params.set(`line_items[${index}][price_data][product_data][name]`, name.slice(0, 250));
      params.set(`line_items[${index}][quantity]`, String(line.quantity));
    });

    const shippingIndex = lines.length;
    params.set(`line_items[${shippingIndex}][price_data][currency]`, "eur");
    params.set(`line_items[${shippingIndex}][price_data][unit_amount]`, String(shippingCents));
    params.set(`line_items[${shippingIndex}][price_data][product_data][name]`, `Shipping — ${shippingOption?.label || shippingRate.country_name}`.slice(0, 250));
    params.set(`line_items[${shippingIndex}][quantity]`, "1");

    const session = await createStripeSession(env.STRIPE_SECRET_KEY, params, `pca-order-${orderId}`);
    if (session.livemode !== (paymentMode === "live") || !isCheckoutSessionId(session.id) ||
        !session.id.startsWith(paymentMode === "live" ? "cs_live_" : "cs_test_") ||
        !session.url?.startsWith("https://checkout.stripe.com/")) {
      return json({ error: "Stripe did not return a valid Checkout session." }, 502);
    }

    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id || null;
    await env.DB.prepare(`
      UPDATE orders SET stripe_checkout_session_id=?,stripe_payment_intent_id=?,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND payment_status='pending'
    `).bind(session.id, paymentIntentId, orderId).run();

    return json({ url: session.url });
  } catch (error) {
    const category = /^Stripe Checkout API HTTP \d{3}\.$/.test(error?.message || "")
      ? error.message : (error?.name === "TypeError" ? "Network or request error." : "Database or checkout error.");
    console.error("Checkout preparation failed:", category);
    return json({ error: error?.message === "Invalid amount." || error?.message === "Amount is too large."
      ? "A product or shipping price is invalid."
      : "Could not prepare secure checkout. Please try again." }, 500);
  }
}
