import { requireAdmin, json } from "../_shared.js";

function cleanRegion(r) {
  return {
    region_code: r.region_code,
    region_name: r.region_name,
    min_price_eur: Number(r.min_price_eur),
    max_price_eur: Number(r.max_price_eur),
    min_delivery_days: Number(r.min_delivery_days),
    max_delivery_days: Number(r.max_delivery_days),
    active: Number(r.active) === 1,
    updated_at: r.updated_at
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
      ? "SELECT * FROM shipping_overview ORDER BY sort_order, region_name COLLATE NOCASE"
      : "SELECT * FROM shipping_overview WHERE active=1 ORDER BY sort_order, region_name COLLATE NOCASE";

    const { results = [] } = await env.DB.prepare(query).all();
    return json(results.map(cleanRegion));
  } catch (error) {
    return json({ error: "Could not load shipping overview." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  if (!env.DB) return json({ error: "Database is not configured." }, 503);

  let r;
  try {
    r = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const code = String(r.region_code || "").trim().toLowerCase();
  const name = String(r.region_name || "").trim();
  const minP = Number(r.min_price_eur);
  const maxP = Number(r.max_price_eur);
  const minD = Number(r.min_delivery_days);
  const maxD = Number(r.max_delivery_days);
  const active = r.active === false || r.active === 0 ? 0 : 1;

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) || !name || name.length > 100) {
    return json({ error: "Enter a valid region name." }, 400);
  }

  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || minP < 0 || maxP < minP || maxP > 10000) {
    return json({ error: "Check the approximate price range." }, 400);
  }

  if (!Number.isInteger(minD) || !Number.isInteger(maxD) || minD < 0 || maxD < minD || maxD > 365) {
    return json({ error: "Check the delivery day range." }, 400);
  }

  try {
    await env.DB.prepare(`
      INSERT INTO shipping_overview
      (region_code, region_name, min_price_eur, max_price_eur,
       min_delivery_days, max_delivery_days, active, sort_order, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?,
      COALESCE((SELECT MAX(sort_order)+1 FROM shipping_overview), 0),
      CURRENT_TIMESTAMP)
      ON CONFLICT(region_code) DO UPDATE SET
        region_name=excluded.region_name,
        min_price_eur=excluded.min_price_eur,
        max_price_eur=excluded.max_price_eur,
        min_delivery_days=excluded.min_delivery_days,
        max_delivery_days=excluded.max_delivery_days,
        active=excluded.active,
        updated_at=CURRENT_TIMESTAMP
    `).bind(code, name, minP, maxP, minD, maxD, active).run();

    const saved = await env.DB.prepare(
      "SELECT * FROM shipping_overview WHERE region_code=?"
    ).bind(code).first();

    return json({ ok: true, region: cleanRegion(saved) });
  } catch (error) {
    return json({ error: "Could not save regional overview." }, 500);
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

  const code = String(body.region_code || "").trim().toLowerCase();

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) {
    return json({ error: "Invalid region code." }, 400);
  }

  await env.DB.prepare(
    "UPDATE shipping_overview SET active=0, updated_at=CURRENT_TIMESTAMP WHERE region_code=?"
  ).bind(code).run();

  return json({ ok: true });
}
