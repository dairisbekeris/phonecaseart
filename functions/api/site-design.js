import { requireAdmin, json } from "../_shared.js";
import { parseJsonObject, SITE_DESIGN_DEFAULTS, SITE_DESIGN_SLOTS } from "../_site-content.js";

function designMap(rows) {
  const saved = new Map(rows.map(row => [row.slot, parseJsonObject(row.settings_json)]));
  return Object.fromEntries(SITE_DESIGN_SLOTS.map(slot => [
    slot,
    {...SITE_DESIGN_DEFAULTS[slot], ...(saved.get(slot) || {})}
  ]));
}

function text(value, fallback, maxLength) {
  if (value === undefined) return fallback;
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length <= maxLength ? result : null;
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({error:"Database is not configured."},503);
  const isAdmin = new URL(request.url).searchParams.get("admin") === "1";
  if (isAdmin && !await requireAdmin(request, env)) return json({error:"Unauthorized."},401);

  try {
    const {results=[]} = await env.DB.prepare("SELECT slot,settings_json FROM site_design").all();
    return json(designMap(results));
  } catch {
    return json({error:"Could not load website design."},500);
  }
}

export async function onRequestPut({ request, env }) {
  if (!await requireAdmin(request, env)) return json({error:"Unauthorized."},401);
  if (!env.DB) return json({error:"Database is not configured."},503);

  let body;
  try { body = await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({error:"Invalid design details."},400);
  const slot = String(body.slot || "");
  if (!SITE_DESIGN_SLOTS.includes(slot) || !body.settings || typeof body.settings !== "object" || Array.isArray(body.settings)) {
    return json({error:"Choose a valid website design section."},400);
  }

  try {
    const currentRow = await env.DB.prepare("SELECT settings_json FROM site_design WHERE slot=?").bind(slot).first();
    const current = {...SITE_DESIGN_DEFAULTS[slot], ...parseJsonObject(currentRow?.settings_json)};
    const input = body.settings;
    const next = {};
    const isHero = slot === "hero";
    const title = text(input.title,current.title,160);
    const subtitle = isHero ? current.description : text(input.subtitle,current.subtitle,240);
    if (title === null || subtitle === null) return json({error:"One or more text fields are too long."},400);
    next.title = title;

    if (isHero) {
      const eyebrow = text(input.eyebrow,current.eyebrow,100);
      const description = text(input.description,current.description,1000);
      const buttonText = text(input.button_text,current.button_text,100);
      if (eyebrow === null || description === null || buttonText === null) return json({error:"One or more text fields are too long."},400);
      next.eyebrow = eyebrow;
      next.description = description;
      next.button_text = buttonText;
    } else {
      next.subtitle = subtitle;
    }

    const imageKey = input.image_key === undefined ? String(current.image_key || "") : String(input.image_key || "").trim();
    if (imageKey && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(imageKey)) {
      return json({error:"Choose a valid uploaded image."},400);
    }
    const imageBase = String(env.PUBLIC_IMAGE_BASE_URL || "").replace(/\/$/,"");
    next.image_key = imageKey;
    next.image_url = imageKey
      ? (imageKey === current.image_key && current.image_url
          ? String(current.image_url)
          : `${imageBase || "/images"}/${imageKey}`)
      : "";

    await env.DB.prepare(`
      INSERT INTO site_design (slot,settings_json,updated_at)
      VALUES (?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(slot) DO UPDATE SET
        settings_json=excluded.settings_json,
        updated_at=CURRENT_TIMESTAMP
    `).bind(slot,JSON.stringify(next)).run();
    return json({ok:true,slot,settings:next});
  } catch {
    return json({error:"Could not save website design."},500);
  }
}
