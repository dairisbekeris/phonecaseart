const encoder = new TextEncoder();

// Live payments require an explicit opt-in and a matching live secret.
export function stripeMode(env) {
  const mode = env.STRIPE_MODE || "test";
  if (mode !== "test" && mode !== "live") return null;
  if (typeof env.STRIPE_SECRET_KEY !== "string" ||
      !env.STRIPE_SECRET_KEY.startsWith(mode === "live" ? "sk_live_" : "sk_test_")) return null;
  if (mode === "live") {
    try {
      const url = new URL(env.SITE_URL);
      if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    } catch { return null; }
    if (!env.STRIPE_WEBHOOK_SECRET) return null;
  }
  return mode;
}

export function isCheckoutSessionId(value) {
  return typeof value === "string" && /^cs_(test|live)_[A-Za-z0-9_-]+$/.test(value);
}

export function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Invalid amount.");
  const cents = Math.round((amount + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(cents)) throw new Error("Amount is too large.");
  return cents;
}

function fromHex(value) {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export async function verifyStripeSignature(rawBody, signatureHeader, secret, now = Date.now()) {
  if (!rawBody || !signatureHeader || !secret) return false;

  const parts = signatureHeader.split(",").map(part => part.trim());
  const timestamp = parts.find(part => part.startsWith("t="))?.slice(2);
  const signatures = parts.filter(part => part.startsWith("v1=")).map(part => part.slice(3));
  const timestampSeconds = Number(timestamp);
  if (!Number.isInteger(timestampSeconds) || Math.abs(Math.floor(now / 1000) - timestampSeconds) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const payload = encoder.encode(`${timestamp}.${rawBody}`);

  for (const signature of signatures) {
    const bytes = fromHex(signature);
    if (bytes && await crypto.subtle.verify("HMAC", key, bytes, payload)) return true;
  }
  return false;
}

export async function createStripeSession(secret, params, idempotencyKey) {
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": idempotencyKey
    },
    body: params.toString()
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Stripe returned an invalid response.");
  }
  if (!response.ok) throw new Error(`Stripe Checkout API HTTP ${response.status}.`);
  return result;
}

export async function retrieveStripeSession(secret, sessionId) {
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${secret}` }
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Stripe returned an invalid response.");
  }
  if (!response.ok) throw new Error("Stripe could not retrieve the Checkout session.");
  return result;
}
