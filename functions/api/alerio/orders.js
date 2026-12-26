import { requireAdmin, json } from "../../_shared.js";
import { alerioRequest, alerioCanSubmit, alerioDelivery } from "../../_alerio.js";

const reference = id => "PCA-" + id;
const validId = id => typeof id === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(id);
function statusFields(order) {
  const status = typeof order?.status?.name === "string" ? order.status.name.slice(0, 100) : null;
  const tracking = typeof order?.trackingNumber === "string" ? order.trackingNumber.slice(0, 150) : null;
  let url = null;
  try {
    const parsed = new URL(order?.trackingUrl);
    if (parsed.protocol === "https:") url = parsed.href.slice(0, 1000);
  } catch {}
  return [status, tracking, url];
}

export async function onRequestGet({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  try {
    const { results = [] } = await env.DB.prepare("SELECT * FROM alerio_orders ORDER BY updated_at DESC LIMIT 100").all();
    return json(results);
  } catch { return json({ error: "Alerio tables are not ready." }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ error: "Invalid origin." }, 403);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const { action, order_id: id, alerio_order_id: providerId } = body || {};
  if (!validId(id) || !["submit", "refresh", "reconcile"].includes(action)) return json({ error: "Invalid request." }, 400);
  try {
    const record = await env.DB.prepare("SELECT * FROM alerio_orders WHERE order_id=?").bind(id).first();
    if (action !== "submit") {
      if (!env.ALERIO_API_KEY || !record) return json({ error: "Alerio connection or record is missing." }, 409);
      const remoteId = action === "refresh" ? record.alerio_order_id : providerId;
      if (!Number.isSafeInteger(remoteId) || remoteId < 1 ||
          (action === "refresh" && record.state !== "created") ||
          (action === "reconcile" && record.state === "created")) return json({ error: "Invalid Alerio order ID or state." }, 400);
      const remote = await alerioRequest(env, "/orders/" + remoteId);
      const { results: items = [] } = await env.DB.prepare("SELECT id FROM order_items WHERE order_id=?").bind(id).all();
      const expected = new Set(items.map(item => item.id));
      const actual = Array.isArray(remote?.items) ? remote.items : [];
      if (remote?.id !== remoteId || remote.name !== reference(id) || !expected.size ||
          actual.length !== expected.size || !actual.every(item => expected.delete(item.externalId)) || expected.size) {
        return json({ error: "Alerio order does not match this order." }, 409);
      }
      await env.DB.prepare(`UPDATE alerio_orders SET state='created',alerio_order_id=?,provider_status=?,
        tracking_number=?,tracking_url=?,updated_at=CURRENT_TIMESTAMP WHERE order_id=?`)
        .bind(remoteId, ...statusFields(remote), id).run();
      return json({ ok: true });
    }

    if (!alerioCanSubmit(env)) return json({ error: "Live fulfillment is disabled. Test payments cannot be sent to Alerio." }, 409);
    if (record) return json({ error: "This order already has an Alerio record. Check its status before taking further action." }, 409);
    const order = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(id).first();
    if (!order || order.payment_status !== "paid" || order.payment_mode !== "live" || order.fulfillment_status !== "unfulfilled") {
      return json({ error: "Only paid live orders awaiting fulfillment can be submitted." }, 409);
    }
    let delivery;
    try { delivery = alerioDelivery(order); } catch (error) { return json({ error: error.message }, 400); }
    const { results: items = [] } = await env.DB.prepare(`SELECT i.id,i.quantity,m.alerio_product_id,m.alerio_asset_id,
      m.media_id,m.design_fit FROM order_items i LEFT JOIN alerio_variant_mappings m
      ON m.product_id=i.product_id AND m.device_model=i.device_model AND m.case_type=i.case_type
      WHERE i.order_id=?`).bind(id).all();
    if (!items.length || items.some(item => !item.alerio_product_id || !item.alerio_asset_id || !item.media_id)) {
      return json({ error: "Every item needs an Alerio variant and print image mapping." }, 409);
    }
    // Reserve before the external call. An uncertain result requires reconciliation, never an automatic retry.
    const reservation = await env.DB.prepare(`INSERT INTO alerio_orders (order_id,state)
      SELECT id,'submitting' FROM orders WHERE id=? AND payment_status='paid'
      AND payment_mode='live' AND fulfillment_status='unfulfilled'
      ON CONFLICT(order_id) DO NOTHING`).bind(id).run();
    if (!reservation.meta?.changes) return json({ error: "Order is already reserved or no longer eligible." }, 409);
    try {
      const result = await alerioRequest(env, "/orders", { method: "POST", body: JSON.stringify({
        orderName: reference(id),
        items: items.map(item => ({ productId: item.alerio_product_id, productAssetId: item.alerio_asset_id,
          mediaId: item.media_id, designFit: item.design_fit, externalId: item.id, quantity: item.quantity })),
        deliveryData: delivery
      }) });
      const remoteId = result?.order?.id;
      if (!Number.isSafeInteger(remoteId) || remoteId < 1) throw new Error("Missing order ID.");
      await env.DB.prepare(`UPDATE alerio_orders SET state='created',alerio_order_id=?,provider_status=?,
        updated_at=CURRENT_TIMESTAMP WHERE order_id=?`).bind(remoteId, result.order.status?.name || null, id).run();
      return json({ ok: true, alerio_order_id: remoteId });
    } catch {
      await env.DB.prepare("UPDATE alerio_orders SET state='unknown',updated_at=CURRENT_TIMESTAMP WHERE order_id=?").bind(id).run();
      return json({ error: "Alerio outcome is uncertain. Check Alerio and reconcile using its order ID. Do not resubmit." }, 502);
    }
  } catch { return json({ error: "Alerio operation failed. Check the existing record before retrying." }, 502); }
}
