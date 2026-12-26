import { requireAdmin, json } from "../../_shared.js";
import { alerioRequest, alerioCanSubmit } from "../../_alerio.js";

export async function onRequestGet({ request, env }) {
  if (!await requireAdmin(request, env)) return json({ error: "Unauthorized." }, 401);
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "status";
  if (action === "status") return json({ configured: Boolean(env.ALERIO_API_KEY), submission_enabled: alerioCanSubmit(env) });
  if (!env.ALERIO_API_KEY) return json({ error: "Alerio API key is not configured." }, 503);
  let path;
  if (action === "products") path = "/products";
  else if (action === "assets" && /^[1-9]\d{0,14}$/.test(url.searchParams.get("productId") || "")) {
    path = "/products/" + url.searchParams.get("productId") + "/assets";
  } else if (action === "media" && /^[1-9]\d{0,6}$/.test(url.searchParams.get("page") || "1")) {
    path = "/media?page=" + (url.searchParams.get("page") || "1");
  } else return json({ error: "Invalid catalog request." }, 400);
  try { return json(await alerioRequest(env, path)); }
  catch (error) { return json({ error: error.message || "Could not read Alerio catalog." }, 502); }
}
