import { json, requireAdmin } from "../_shared.js";

export async function onRequestPost({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const clean = value => typeof value === "string" ? value.trim() : "";
  const id = clean(body?.id), carrier = clean(body?.carrier), number = clean(body?.tracking_number);
  const url = clean(body?.tracking_url);
  if (!id || id.length > 100 || !carrier || carrier.length > 100 || !number || number.length > 150 || url.length > 1000) {
    return json({ error: "Enter a carrier and tracking number." }, 400);
  }
  if (url) {
    try { const parsed = new URL(url); if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw Error(); }
    catch { return json({ error: "Tracking link must be a valid HTTPS URL." }, 400); }
  }
  try {
    const order = await env.DB.prepare("SELECT id,customer_email,payment_status,payment_mode,fulfillment_status FROM orders WHERE id=?").bind(id).first();
    if (!order) return json({ error: "Order not found." }, 404);
    if (order.payment_status !== "paid" || order.fulfillment_status === "cancelled") {
      return json({ error: "Only paid, non-cancelled orders can be shipped." }, 409);
    }
    const previous = await env.DB.prepare("SELECT * FROM order_tracking_notifications WHERE order_id=?").bind(id).first();
    const same = previous && previous.carrier === carrier && previous.tracking_number === number && previous.tracking_url === url;
    if (same && previous.email_status === "sent") return json({ ok: true, email_status: "sent" });
    const status = order.payment_mode !== "live" ? "test_only" :
      (!env.RESEND_API_KEY || !env.EMAIL_FROM ? "not_configured" : "pending");
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO order_tracking_notifications
        (order_id,carrier,tracking_number,tracking_url,email_status,email_sent_at) VALUES (?,?,?,?,?,NULL)
        ON CONFLICT(order_id) DO UPDATE SET carrier=excluded.carrier,tracking_number=excluded.tracking_number,
        tracking_url=excluded.tracking_url,email_status=excluded.email_status,email_sent_at=NULL,updated_at=CURRENT_TIMESTAMP`)
        .bind(id, carrier, number, url, status),
      env.DB.prepare("UPDATE orders SET fulfillment_status='shipped',updated_at=CURRENT_TIMESTAMP WHERE id=? AND fulfillment_status NOT IN ('delivered','cancelled')").bind(id)
    ]);
    if (status !== "pending") return json({ ok: true, email_status: status });
    // Resend's idempotency key prevents duplicate delivery on retry of the same tracking details.
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([id, carrier, number, url]))));
    const key = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
    let sent = false;
    try {
      const response = await fetch("https://api.resend.com/emails", { method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `tracking-${key}` },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [order.customer_email], subject: "Your PhoneCaseArt order has shipped",
          text: `Your PhoneCaseArt order ${id} has shipped.\n\nCarrier: ${carrier}\nTracking number: ${number}${url ? `\nTrack your parcel: ${url}` : ""}\n\nThank you for your order!` }) });
      sent = response.ok;
    } catch { sent = false; }
    const emailStatus = sent ? "sent" : "failed";
    await env.DB.prepare(`UPDATE order_tracking_notifications SET email_status=?,
      email_sent_at=CASE WHEN ?='sent' THEN CURRENT_TIMESTAMP ELSE NULL END,updated_at=CURRENT_TIMESTAMP
      WHERE order_id=? AND carrier=? AND tracking_number=? AND tracking_url=?`)
      .bind(emailStatus, emailStatus, id, carrier, number, url).run();
    return json({ ok: true, email_status: emailStatus });
  } catch { return json({ error: "Could not save tracking. Check the tracking database migration." }, 500); }
}
