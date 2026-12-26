import { requireAdmin, json, cleanProduct } from "../../_shared.js";

export async function onRequestGet({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  try {
    const { results = [] } = await env.DB.prepare("SELECT * FROM alerio_variant_mappings ORDER BY product_id,device_model,case_type").all();
    return json(results);
  } catch { return json({ error: "Alerio tables are not ready." }, 500); }
}

export async function onRequestPut({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const { product_id, device_model = "", case_type = "", alerio_product_id, alerio_asset_id, media_id, design_fit = "contain" } = body || {};
  if (![product_id, device_model, case_type].every(v => typeof v === "string" && v.length <= 120) ||
      !product_id || ![alerio_product_id, alerio_asset_id, media_id].every(v => Number.isSafeInteger(v) && v > 0) ||
      !["cover", "contain", "fill"].includes(design_fit)) return json({ error: "Invalid variant mapping." }, 400);
  try {
    const row = await env.DB.prepare("SELECT * FROM products WHERE id=?").bind(product_id).first();
    if (!row) return json({ error: "Product not found." }, 404);
    const product = cleanProduct(row);
    if (!(product.device_models.length ? product.device_models.includes(device_model) : device_model === "") ||
        !(product.case_types.length ? product.case_types.includes(case_type) : case_type === "")) {
      return json({ error: "Choose an existing product model and case type." }, 400);
    }
    await env.DB.prepare(`INSERT INTO alerio_variant_mappings
      (product_id,device_model,case_type,alerio_product_id,alerio_asset_id,media_id,design_fit)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(product_id,device_model,case_type) DO UPDATE SET
      alerio_product_id=excluded.alerio_product_id,alerio_asset_id=excluded.alerio_asset_id,
      media_id=excluded.media_id,design_fit=excluded.design_fit,updated_at=CURRENT_TIMESTAMP`)
      .bind(product_id, device_model, case_type, alerio_product_id, alerio_asset_id, media_id, design_fit).run();
    return json({ ok: true });
  } catch { return json({ error: "Could not save Alerio mapping. Check the local migration." }, 500); }
}

export async function onRequestDelete({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  if (![body?.product_id, body?.device_model, body?.case_type].every(v => typeof v === "string" && v.length <= 120)) {
    return json({ error: "Invalid mapping." }, 400);
  }
  try {
    await env.DB.prepare("DELETE FROM alerio_variant_mappings WHERE product_id=? AND device_model=? AND case_type=?")
      .bind(body.product_id, body.device_model, body.case_type).run();
    return json({ ok: true });
  } catch { return json({ error: "Could not remove mapping." }, 500); }
}
