import { requireAdmin, json } from "../_shared.js";

function cleanPromotion(row) {
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    percent_off: Number(row.percent_off),
    start_at: row.start_at,
    end_at: row.end_at,
    active: Number(row.active) === 1,
    updated_at: row.updated_at
  };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) {
    return json({ error: "Database is not configured." }, 503);
  }

  const url = new URL(request.url);
  const isAdmin = url.searchParams.get("admin") === "1";

  if (isAdmin && !(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  try {
    const row = await env.DB.prepare(
      "SELECT * FROM store_promotions WHERE id=1"
    ).first();

    if (!row) return json(null);

    const promotion = cleanPromotion(row);

    if (isAdmin) return json(promotion);

    const now = Date.now();
    const start = Date.parse(row.start_at);
    const end = Date.parse(row.end_at);

    const available =
      promotion.active &&
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      now >= start &&
      now < end;

    return json(available ? promotion : null);
  } catch (error) {
    return json({ error: "Could not load promotion." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  if (!env.DB) {
    return json({ error: "Database is not configured." }, 503);
  }

  let p;

  try {
    p = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const name = String(p.name || "").trim();
  const percent = Number(p.percent_off);
  const start = Date.parse(p.start_at);
  const end = Date.parse(p.end_at);
  const active = p.active === false || p.active === 0 ? 0 : 1;

  if (!name || name.length > 100) {
    return json({ error: "Enter a valid promotion name." }, 400);
  }

  if (!Number.isInteger(percent) || percent < 1 || percent > 90) {
    return json({ error: "Discount must be between 1% and 90%." }, 400);
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start
  ) {
    return json({ error: "Check the promotion dates." }, 400);
  }

  try {
    await env.DB.prepare(`
      INSERT INTO store_promotions
      (id, name, percent_off, start_at, end_at, active, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        percent_off=excluded.percent_off,
        start_at=excluded.start_at,
        end_at=excluded.end_at,
        active=excluded.active,
        updated_at=CURRENT_TIMESTAMP
    `).bind(
      name,
      percent,
      new Date(start).toISOString(),
      new Date(end).toISOString(),
      active
    ).run();

    const saved = await env.DB.prepare(
      "SELECT * FROM store_promotions WHERE id=1"
    ).first();

    return json({ ok: true, promotion: cleanPromotion(saved) });
  } catch (error) {
    return json({ error: "Could not save promotion." }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  if (!env.DB) {
    return json({ error: "Database is not configured." }, 503);
  }

  try {
    await env.DB.prepare(
      "UPDATE store_promotions SET active=0, updated_at=CURRENT_TIMESTAMP WHERE id=1"
    ).run();

    return json({ ok: true });
  } catch (error) {
    return json({ error: "Could not disable promotion." }, 500);
  }
}
