import { requireAdmin, json } from "../_shared.js";

const FULFILLMENT_STATUSES = new Set(["unfulfilled", "processing", "shipped", "delivered", "cancelled"]);

function parseAddress(value) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function onRequestGet({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);

  try {
    const archived = new URL(request.url).searchParams.get("archived") === "1";
    const { results = [] } = await env.DB.prepare(
      `SELECT id,customer_name,customer_email,shipping_country_code,shipping_country_name,shipping_address_json,
        currency,subtotal_cents,discount_cents,shipping_cents,total_cents,promotion_name,promotion_percent_off,
        payment_status,fulfillment_status,confirmation_email_status,confirmation_email_sent_at,paid_at,created_at,updated_at
       FROM orders WHERE ${archived ? "EXISTS" : "NOT EXISTS"}
       (SELECT 1 FROM order_archives a WHERE a.order_id=orders.id) ORDER BY created_at DESC LIMIT 100`
    ).all();
    const ids = results.map(order => order.id);
    let items = [];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const result = await env.DB.prepare(
        `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY created_at ASC`
      ).bind(...ids).all();
      items = result.results || [];
    }
    const itemsByOrder = new Map();
    let trackingByOrder = new Map();
    try {
      const tracking = await env.DB.prepare("SELECT * FROM order_tracking_notifications").all();
      trackingByOrder = new Map((tracking.results || []).map(row => [row.order_id, row]));
    } catch (error) {
      if (!/no such table: (?:main\.)?order_tracking_notifications/i.test(String(error?.message))) throw error;
    }
    for (const item of items) {
      if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
      itemsByOrder.get(item.order_id).push(item);
    }
    return json(results.map(order => ({
      ...order,
      shipping_address: parseAddress(order.shipping_address_json),
      tracking: trackingByOrder.get(order.id) || null,
      items: itemsByOrder.get(order.id) || []
    })));
  } catch {
    return json({ error: "Could not load orders." }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!id || id.length > 100) return json({ error: "Invalid order." }, 400);
  try {
    const order = await env.DB.prepare("SELECT payment_mode,payment_status,stripe_checkout_session_id FROM orders WHERE id=?").bind(id).first();
    if (!order) return json({ error: "Order not found." }, 404);
    const fulfillment = await env.DB.prepare("SELECT order_id FROM alerio_orders WHERE order_id=?").bind(id).first();
    // Keep live financial records and externally submitted or still-open orders available for reconciliation.
    if (order.payment_mode === "live" || fulfillment || (order.payment_status === "pending" && order.stripe_checkout_session_id)) {
      await env.DB.prepare("INSERT INTO order_archives(order_id) VALUES (?) ON CONFLICT(order_id) DO NOTHING").bind(id).run();
      return json({ ok: true, archived: true });
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM stripe_events WHERE order_id=?").bind(id),
      env.DB.prepare("DELETE FROM order_tracking_notifications WHERE order_id=?").bind(id),
      env.DB.prepare("DELETE FROM order_archives WHERE order_id=?").bind(id),
      env.DB.prepare("DELETE FROM order_items WHERE order_id=?").bind(id),
      env.DB.prepare("DELETE FROM orders WHERE id=? AND payment_mode='test' AND NOT EXISTS (SELECT 1 FROM alerio_orders WHERE order_id=?)").bind(id,id)
    ]);
    return json({ ok: true, archived: false });
  } catch { return json({ error: "Could not remove order." }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!id || id.length > 100) return json({ error: "Invalid order." }, 400);
  try {
    await env.DB.prepare("DELETE FROM order_archives WHERE order_id=?").bind(id).run();
    return json({ ok: true });
  } catch { return json({ error: "Could not restore order." }, 500); }
}

export async function onRequestPut({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const fulfillmentStatus = typeof body?.fulfillment_status === "string" ? body.fulfillment_status : "";
  if (!id || id.length > 100 || !FULFILLMENT_STATUSES.has(fulfillmentStatus)) {
    return json({ error: "Choose a valid order and fulfillment status." }, 400);
  }

  try {
    const order = await env.DB.prepare("SELECT payment_status FROM orders WHERE id=?").bind(id).first();
    if (!order) return json({ error: "Order not found." }, 404);
    if (order.payment_status !== "paid") {
      return json({ error: "Only paid orders can move through fulfillment." }, 409);
    }
    await env.DB.prepare(`
      UPDATE orders SET fulfillment_status=?,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND payment_status='paid'
    `).bind(fulfillmentStatus, id).run();
    const saved = await env.DB.prepare(
      "SELECT id,payment_status,fulfillment_status,updated_at FROM orders WHERE id=?"
    ).bind(id).first();
    return json({ ok: true, order: saved });
  } catch {
    return json({ error: "Could not update order." }, 500);
  }
}
