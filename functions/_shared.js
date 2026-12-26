const enc = new TextEncoder();
function b64u(bytes) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value))));
}
export async function makeSession(secret) {
  const payload = b64u(enc.encode(JSON.stringify({exp: Date.now()+8*60*60*1000})));
  return payload+"."+await sign(payload, secret);
}
export async function validSession(request, secret) {
  const cookie = request.headers.get("Cookie") || "";
  const token = cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith("pca_admin="))?.slice(10);
  if (!token || !secret) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || await sign(payload,secret) !== sig) return false;
 try {
  const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return JSON.parse(atob(padded)).exp > Date.now();
} catch {
  return false;
}
}

export async function requireAdmin(request, env) {
  return await validSession(request, env.SESSION_SECRET);
}
export function json(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
}
export function cookie(value, maxAge=28800) {
  return `pca_admin=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
export function cleanProduct(row) {
  const parseArray = value => {
    if (Array.isArray(value)) return value;
    if (typeof value !== "string" || !value) return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  return {
    ...row,
    images: parseArray(row.images),
    device_models: parseArray(row.device_models),
    case_types: parseArray(row.case_types),
    active: !!row.active
  };
}
