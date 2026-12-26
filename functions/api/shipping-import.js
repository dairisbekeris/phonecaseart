import { requireAdmin, json } from "../_shared.js";
import { TRACKED_SHIPPING_RATES } from "../_shipping-tracked.js";
import { TRACKED_TRANSIT_BY_CODE } from "../_shipping-transit.js";

export async function onRequestPost({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  if (body?.confirm !== "apply-tracked-rates") return json({ error: "Confirmation required." }, 400);

  try {
    // Keep Latvia available when applying the international tracked tariff list.
    // Its local delivery methods are maintained separately.
    const statements = [env.DB.prepare(
      "UPDATE shipping_rates SET active=0, updated_at=CURRENT_TIMESTAMP WHERE active=1 AND country_code<>'LV'"
    ), env.DB.prepare(`
      INSERT INTO shipping_rates (country_code,country_name,price_eur,min_delivery_days,max_delivery_days,active)
      VALUES ('LV','Latvia',2.45,2,5,1)
      ON CONFLICT(country_code) DO UPDATE SET active=1,updated_at=CURRENT_TIMESTAMP
    `)];
    for (let i=0; i<TRACKED_SHIPPING_RATES.length; i+=20) {
      const chunk = TRACKED_SHIPPING_RATES.slice(i, i+20);
      const values = chunk.map(()=>"(?,?,?,?,?,1,CURRENT_TIMESTAMP)").join(",");
      const rates = chunk.flatMap(([code,name,price])=>[code,name,price,...TRACKED_TRANSIT_BY_CODE[code]]);
      statements.push(env.DB.prepare(`
        INSERT INTO shipping_rates (country_code,country_name,price_eur,min_delivery_days,max_delivery_days,active,updated_at)
        VALUES ${values}
        ON CONFLICT(country_code) DO UPDATE SET country_name=excluded.country_name,
          price_eur=excluded.price_eur, min_delivery_days=excluded.min_delivery_days,
          max_delivery_days=excluded.max_delivery_days, active=1, updated_at=CURRENT_TIMESTAMP
      `).bind(...rates));
    }
    await env.DB.batch(statements);
    return json({ ok: true, destinations: TRACKED_SHIPPING_RATES.length });
  } catch {
    return json({ error: "Could not apply tracked shipping rates." }, 500);
  }
}
