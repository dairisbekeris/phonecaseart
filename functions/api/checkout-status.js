import { json } from "../_shared.js";
import { isCheckoutSessionId } from "../_stripe.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "Order status is temporarily unavailable." }, 503);
  const sessionId = new URL(request.url).searchParams.get("session_id") || "";
  if (!isCheckoutSessionId(sessionId)) {
    return json({ error: "Invalid Checkout session." }, 400);
  }

  try {
    const order = await env.DB.prepare(
      "SELECT payment_status,payment_mode FROM orders WHERE stripe_checkout_session_id=?"
    ).bind(sessionId).first();
    if (!order) return json({ error: "Order status is not available yet." }, 404);
    return json({ payment_status: order.payment_status, payment_mode: order.payment_mode });
  } catch {
    return json({ error: "Order status is temporarily unavailable." }, 500);
  }
}
