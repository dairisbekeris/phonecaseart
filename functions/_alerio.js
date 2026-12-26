// Alerio External API v2. The key stays on the server.
export async function alerioRequest(env, path, options = {}) {
  if (!env.ALERIO_API_KEY) throw new Error("Alerio API key is not configured.");
  if (!/^\/(products(?:\/\d+\/assets)?|media(?:\?page=\d+)?|orders(?:\/\d+)?)$/.test(path)) {
    throw new Error("Invalid Alerio path.");
  }
  let response;
  try {
    response = await fetch("https://create.alerioprint.com/backend/api/external" + path, {
      ...options,
      headers: { "Accept": "application/json", "Content-Type": "application/json", "X-API-KEY": env.ALERIO_API_KEY },
      redirect: "manual",
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    const message = String(error?.message || "");
    const reason = /AbortSignal|timeout is not a function/i.test(message) ? "runtime timeout support" :
      /certificate|cert|TLS|SSL/i.test(message) ? "TLS certificate" :
      /DNS|resolve|ENOTFOUND/i.test(message) ? "DNS" : /timed out|abort/i.test(message) ? "timeout" : "network";
    throw new Error("Could not reach the Alerio API (" + reason + ").");
  }
  if (!response.ok) throw new Error("Alerio returned HTTP " + response.status + ".");
  let result;
  try { result = await response.json(); } catch { throw new Error("Invalid Alerio response."); }
  if (result?.success === false) throw new Error("Alerio rejected the request.");
  return result.data;
}

export function alerioCanSubmit(env) {
  return Boolean(env.ALERIO_API_KEY && env.ALERIO_FULFILLMENT_ENABLED === "true" &&
    typeof env.STRIPE_SECRET_KEY === "string" && env.STRIPE_SECRET_KEY.startsWith("sk_live_"));
}

export function alerioDelivery(order) {
  let address;
  try { address = JSON.parse(order.shipping_address_json); } catch { throw new Error("Invalid delivery address."); }
  if (address?.shipping_locker) throw new Error("Parcel locker orders require manual fulfillment.");
  const country = String(order.shipping_country_code || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || !address?.line1 || !address.city || !address.postal_code ||
      !order.customer_name || !order.customer_email) throw new Error("Incomplete delivery address.");
  // The current checkout does not collect US/CA region codes.
  if (country === "US" || country === "CA") throw new Error("A state or province is required for this destination.");
  return {
    fullName: order.customer_name, addressLine1: address.line1, city: address.city,
    zipCode: address.postal_code, country, email: order.customer_email,
    deliveryOption: "auto", trackingRequired: true
  };
}
