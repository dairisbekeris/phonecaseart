import { requireAdmin, json } from "../_shared.js";

export async function onRequestPost({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const country = String(body?.country_code || "").toUpperCase();
  const code = String(body?.option_code || "").trim();
  const label = String(body?.label || "").trim();
  const price = Number(body?.price_eur), min = Number(body?.min_days), max = Number(body?.max_days);
  if (!/^[A-Z]{2}$/.test(country) || !/^[a-z0-9-]{1,60}$/.test(code) ||
      !label || label.length > 100 || body?.price_eur == null || !Number.isFinite(price) ||
      price < 0 || price > 10000 || !Number.isInteger(min) || !Number.isInteger(max) ||
      min < 0 || max < min || max > 365) return json({ error: "Check shipping method details." }, 400);
  try {
    const parent = await env.DB.prepare("SELECT country_code FROM shipping_rates WHERE country_code=?").bind(country).first();
    if (!parent) return json({ error: "Save the country rate first." }, 400);
    await env.DB.prepare(`INSERT INTO shipping_options (country_code,option_code,label,price_eur,min_days,max_days,active)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(country_code,option_code) DO UPDATE SET
      label=excluded.label,price_eur=excluded.price_eur,min_days=excluded.min_days,
      max_days=excluded.max_days,active=excluded.active`)
      .bind(country, code, label, price, min, max, body.active === false ? 0 : 1).run();
    return json({ ok: true });
  } catch { return json({ error: "Could not save shipping method. Check migration 0006." }, 500); }
}
