import { requireAdmin, json } from "../_shared.js";
import { loadShippingOptions } from "../_shipping-options.js";

function cleanRate(row) {
  return {
    country_code: row.country_code,
    country_name: row.country_name,
    price_eur: Number(row.price_eur),
    min_delivery_days: row.min_delivery_days == null ? null : Number(row.min_delivery_days),
    max_delivery_days: row.max_delivery_days == null ? null : Number(row.max_delivery_days),
    active: Number(row.active) === 1,
    updated_at: row.updated_at
  };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "Database is not configured." }, 503);

  const isAdmin = new URL(request.url).searchParams.get("admin") === "1";

  if (isAdmin && !(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  try {
    const query = isAdmin
      ? "SELECT * FROM shipping_rates ORDER BY country_name COLLATE NOCASE"
      : "SELECT * FROM shipping_rates WHERE active=1 ORDER BY country_name COLLATE NOCASE";

    const { results = [] } = await env.DB.prepare(query).all();
    const options = await loadShippingOptions(env.DB);
    return json(results.map(row => ({
      ...cleanRate(row),
      options: options.filter(option => option.country_code === row.country_code && (isAdmin || Number(option.active) === 1)),
      has_options: options.some(option => option.country_code === row.country_code)
    })));
  } catch (error) {
    return json({ error: "Could not load shipping rates." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  if (!env.DB) return json({ error: "Database is not configured." }, 503);

  let rate;
  try {
    rate = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const code = String(rate.country_code || "").trim().toUpperCase();
  const name = String(rate.country_name || "").trim();
  const price = Number(rate.price_eur);

  const minDays = rate.min_delivery_days == null || rate.min_delivery_days === ""
    ? null : Number(rate.min_delivery_days);

  const maxDays = rate.max_delivery_days == null || rate.max_delivery_days === ""
    ? null : Number(rate.max_delivery_days);

  const active = rate.active === false || rate.active === 0 ? 0 : 1;

  if (!/^[A-Z]{2}$/.test(code)) {
    return json({ error: "Invalid country code." }, 400);
  }

  if (!name || name.length > 100) {
    return json({ error: "Enter a valid country name." }, 400);
  }

  if (!Number.isFinite(price) || price < 0 || price > 10000) {
    return json({ error: "Enter a valid shipping price." }, 400);
  }

  if (
    (minDays !== null && (!Number.isInteger(minDays) || minDays < 0 || minDays > 365)) ||
    (maxDays !== null && (!Number.isInteger(maxDays) || maxDays < 0 || maxDays > 365)) ||
    (minDays !== null && maxDays !== null && maxDays < minDays)
  ) {
    return json({ error: "Check delivery days." }, 400);
  }

  try {
    await env.DB.prepare(`
      INSERT INTO shipping_rates
      (country_code, country_name, price_eur, min_delivery_days, max_delivery_days, active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(country_code) DO UPDATE SET
        country_name=excluded.country_name,
        price_eur=excluded.price_eur,
        min_delivery_days=excluded.min_delivery_days,
        max_delivery_days=excluded.max_delivery_days,
        active=excluded.active,
        updated_at=CURRENT_TIMESTAMP
    `).bind(code, name, price, minDays, maxDays, active).run();

    const saved = await env.DB.prepare(
      "SELECT * FROM shipping_rates WHERE country_code=?"
    ).bind(code).first();

    return json({ ok: true, rate: cleanRate(saved) });
  } catch (error) {
    return json({ error: "Could not save shipping rate." }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  if (!env.DB) return json({ error: "Database is not configured." }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const code = String(body.country_code || "").trim().toUpperCase();

  if (!/^[A-Z]{2}$/.test(code)) {
    return json({ error: "Invalid country code." }, 400);
  }

  await env.DB.prepare(
    "UPDATE shipping_rates SET active=0, updated_at=CURRENT_TIMESTAMP WHERE country_code=?"
  ).bind(code).run();

  return json({ ok: true });
}
