// Local Sandbox only. Stripe API events are re-signed for the local webhook.
// Never use this relay or its local signing secret in a deployed environment.
import { createHmac } from "node:crypto";

const key = process.env.STRIPE_SECRET_KEY;
const secret = process.env.STRIPE_WEBHOOK_SECRET;
if (process.env.STRIPE_MODE !== "test" || !key?.startsWith("sk_test_") || !secret?.startsWith("whsec_local_")) {
  console.error("Local Stripe test configuration is required.");
  process.exit(1);
}
const local = "http://127.0.0.1:8788";
const types = ["checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired"];
const since = Math.floor(Date.now() / 1000) - 300;
const handled = new Set();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function poll() {
  const query = new URLSearchParams({ limit: "100", "created[gte]": String(since) });
  types.forEach(type => query.append("types[]", type));
  for (let page = 0; page < 10; page++) {
    const response = await fetch(`https://api.stripe.com/v1/events?${query}`, {
      headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error("Stripe event lookup failed.");
    const result = await response.json();
    for (const event of result.data || []) {
      const session = event.data?.object;
      if (handled.has(event.id) || event.livemode !== false || session?.livemode !== false ||
          session?.object !== "checkout.session" || !/^cs_test_[A-Za-z0-9_-]+$/.test(session.id)) continue;
      const status = await fetch(`${local}/api/checkout-status?session_id=${encodeURIComponent(session.id)}`,
        { signal: AbortSignal.timeout(5000) });
      if (!status.ok || (await status.json()).payment_mode !== "test") continue;
      const raw = JSON.stringify(event), timestamp = Math.floor(Date.now() / 1000);
      const signature = createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
      const delivered = await fetch(`${local}/api/stripe/webhook`, {
        method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${timestamp},v1=${signature}` },
        body: raw, signal: AbortSignal.timeout(10000)
      });
      if (delivered.ok) { handled.add(event.id); console.log(`Local test event processed: ${event.type}`); }
    }
    if (!result.has_more || !result.data?.length) break;
    query.set("starting_after", result.data.at(-1).id);
  }
}

console.log("Local Stripe Sandbox relay running on loopback only.");
while (true) {
  try { await poll(); } catch { console.error("Local Stripe relay could not poll; retrying."); }
  await pause(5000);
}
