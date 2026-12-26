import { json } from "../../_shared.js";
import { isCheckoutSessionId, verifyStripeSignature } from "../../_stripe.js";

const HANDLED_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired"
]);

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.STRIPE_WEBHOOK_SECRET) return json({ error: "Webhook is not configured." }, 503);

  const rawBody = await request.text();
  if (rawBody.length > 1024 * 1024) return json({ error: "Webhook is too large." }, 413);
  const signature = request.headers.get("Stripe-Signature");
  let verified = false;
  try {
    verified = await verifyStripeSignature(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    verified = false;
  }
  if (!verified) return json({ error: "Invalid Stripe signature." }, 400);

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid webhook payload." }, 400);
  }
  if (!event?.id || !HANDLED_EVENTS.has(event.type)) return json({ received: true });

  const session = event.data?.object;
  const orderId = session?.metadata?.order_id;
  if (
    session?.object !== "checkout.session" ||
    typeof session.livemode !== "boolean" ||
    session.mode !== "payment" ||
    !isCheckoutSessionId(session.id) ||
    typeof orderId !== "string" ||
    session.client_reference_id !== orderId
  ) {
    return json({ error: "Checkout event is missing its order reference." }, 400);
  }

  try {
    const existingEvent = await env.DB.prepare(
      "SELECT processing_status FROM stripe_events WHERE event_id=?"
    ).bind(event.id).first();
    if (existingEvent?.processing_status === "processed") return json({ received: true, duplicate: true });

    const order = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(orderId).first();
    if (!order) return json({ error: "Order was not found." }, 404);
    const live = order.payment_mode === "live";
    if (!["test", "live"].includes(order.payment_mode) || event.livemode !== live ||
        session.livemode !== live || !session.id.startsWith(live ? "cs_live_" : "cs_test_")) {
      return json({ error: "Checkout mode does not match the order." }, 409);
    }
    if (order.stripe_checkout_session_id && order.stripe_checkout_session_id !== session.id) {
      return json({ error: "Checkout session does not match the order." }, 409);
    }
    if (session.currency !== order.currency || !Number.isInteger(session.amount_total) || session.amount_total !== Number(order.total_cents)) {
      return json({ error: "Checkout amount does not match the order." }, 409);
    }

    const paymentIntentId = typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id || null;
    let orderUpdate;
    if (
      (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") &&
      session.status === "complete" &&
      session.payment_status === "paid"
    ) {
      orderUpdate = env.DB.prepare(`
        UPDATE orders SET stripe_checkout_session_id=COALESCE(stripe_checkout_session_id,?),
          stripe_payment_intent_id=COALESCE(?,stripe_payment_intent_id), payment_status='paid',
          paid_at=COALESCE(paid_at,CURRENT_TIMESTAMP), updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND payment_status!='refunded'
          AND (stripe_checkout_session_id IS NULL OR stripe_checkout_session_id=?)
      `).bind(session.id, paymentIntentId, orderId, session.id);
    } else if (event.type === "checkout.session.expired") {
      orderUpdate = env.DB.prepare(`
        UPDATE orders SET stripe_checkout_session_id=COALESCE(stripe_checkout_session_id,?),
          payment_status='expired', updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND payment_status='pending' AND (stripe_checkout_session_id IS NULL OR stripe_checkout_session_id=?)
      `).bind(session.id, orderId, session.id);
    } else if (event.type === "checkout.session.async_payment_failed") {
      orderUpdate = env.DB.prepare(`
        UPDATE orders SET stripe_checkout_session_id=COALESCE(stripe_checkout_session_id,?),
          payment_status='failed', updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND payment_status='pending' AND (stripe_checkout_session_id IS NULL OR stripe_checkout_session_id=?)
      `).bind(session.id, orderId, session.id);
    }

    const eventInsert = env.DB.prepare(`
      INSERT INTO stripe_events (event_id,event_type,order_id,processing_status,received_at,processed_at)
      VALUES (?,?,?,'processed',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
      ON CONFLICT(event_id) DO UPDATE SET processing_status='processed',last_error=NULL,processed_at=CURRENT_TIMESTAMP
    `).bind(event.id, event.type, orderId);
    if (orderUpdate) await env.DB.batch([orderUpdate, eventInsert]);
    else await eventInsert.run();
    return json({ received: true });
  } catch {
    return json({ error: "Could not process Stripe event." }, 500);
  }
}
