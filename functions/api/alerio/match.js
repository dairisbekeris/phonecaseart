import { requireAdmin, json, cleanProduct } from "../../_shared.js";
import { alerioRequest } from "../../_alerio.js";

const normalize = value => String(value).trim().replace(/\s+/g, " ").toLowerCase();

export async function onRequestPost({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ error: "Invalid origin." }, 403);
  if (!env.DB || !env.ALERIO_API_KEY) return json({ error: "Database or Alerio key is missing." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const { action, product_id, case_type = "", alerio_product_id, media_id, design_fit = "contain" } = body || {};
  if (!["preview", "save"].includes(action) || typeof product_id !== "string" || product_id.length > 120 ||
      typeof case_type !== "string" || case_type.length > 120 ||
      ![alerio_product_id, media_id].every(v => Number.isSafeInteger(v) && v > 0) ||
      !["cover", "contain", "fill"].includes(design_fit)) return json({ error: "Invalid mapping selection." }, 400);
  try {
    const row = await env.DB.prepare("SELECT * FROM products WHERE id=?").bind(product_id).first();
    if (!row) return json({ error: "Store product not found." }, 404);
    const product = cleanProduct(row);
    if (!(product.case_types.length ? product.case_types.includes(case_type) : case_type === "")) {
      return json({ error: "Choose an existing case type." }, 400);
    }
    const assets = await alerioRequest(env, "/products/" + alerio_product_id + "/assets");
    if (!Array.isArray(assets)) return json({ error: "Invalid Alerio assets response." }, 502);
    const byName = new Map();
    for (const asset of assets) {
      const name = normalize(asset.title);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(asset);
    }
    const models = product.device_models.length ? product.device_models : [""];
    const matches = [], unmatched = [];
    for (const model of models) {
      const found = byName.get(normalize(model)) || [];
      if (found.length === 1 && Number.isSafeInteger(found[0].id) && found[0].id > 0) {
        matches.push({ model, asset_id: found[0].id });
      } else unmatched.push(model || "Default");
    }
    if (action === "preview") return json({ matches, unmatched });
    if (!matches.length) return json({ error: "No exact model matches found." }, 409);
    const statements = matches.map(m => env.DB.prepare(`INSERT INTO alerio_variant_mappings
      (product_id,device_model,case_type,alerio_product_id,alerio_asset_id,media_id,design_fit)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(product_id,device_model,case_type) DO NOTHING`)
      .bind(product_id, m.model, case_type, alerio_product_id, m.asset_id, media_id, design_fit));
    const results = await env.DB.batch(statements);
    return json({ saved: results.reduce((sum, r) => sum + Number(r.meta?.changes || 0), 0), unmatched });
  } catch { return json({ error: "Could not match Alerio models. Check the connection and local migration." }, 502); }
}
