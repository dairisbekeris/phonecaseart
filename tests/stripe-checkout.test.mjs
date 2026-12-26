import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import { onRequestPost as checkout } from "../functions/api/checkout.js";
import { onRequestPost as webhook } from "../functions/api/stripe/webhook.js";
import { stripeMode } from "../functions/_stripe.js";

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      first: async () => db.prepare(sql).get(...args) || null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ meta: db.prepare(sql).run(...args) })
    };
  }
  return { db, prepare, batch: async statements => {
    db.exec("BEGIN");
    try { const result = []; for (const statement of statements) result.push(await statement.run()); db.exec("COMMIT"); return result; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  }};
}

test("live requires explicit opt-in and matching configuration", () => {
  assert.equal(stripeMode({ STRIPE_SECRET_KEY: "sk_live_example" }), null);
  assert.equal(stripeMode({ STRIPE_MODE: "live", STRIPE_SECRET_KEY: "sk_live_example" }), null);
  assert.equal(stripeMode({ STRIPE_MODE: "live", STRIPE_SECRET_KEY: "sk_live_example",
    STRIPE_WEBHOOK_SECRET: "whsec_example", SITE_URL: "https://shop.example" }), "live");
  assert.equal(stripeMode({ STRIPE_MODE: "live", STRIPE_SECRET_KEY: "sk_test_example" }), null);
});

for (const mode of ["test", "live"]) test(`server calculates ${mode} checkout and verifies webhook`, async () => {
  const DB = database();
  DB.db.exec(`INSERT INTO products(id,name,price,device_models,case_types) VALUES ('p','Case',12.90,'["iPhone"]','["Tough"]');
    INSERT INTO store_promotions(id,name,percent_off,start_at,end_at,active)
    VALUES(1,'Sale',10,'2020-01-01','2099-01-01',1);`);
  const live = mode === "live", sessionId = `cs_${mode}_example`;
  const env = { DB, STRIPE_MODE: mode, SITE_URL: "https://shop.example",
    STRIPE_SECRET_KEY: `sk_${mode}_example`, STRIPE_WEBHOOK_SECRET: "whsec_example" };
  const originalFetch = globalThis.fetch;
  let params;
  globalThis.fetch = async (_url, options) => {
    params = new URLSearchParams(options.body);
    return Response.json({ id: sessionId, livemode: live, url: "https://checkout.stripe.com/example" });
  };
  try {
    const body = { request_id: randomUUID(), customer_name: "Test", customer_email: "test@example.invalid",
      country_code: "LV", shipping_option_code: "omniva-locker", shipping_locker: "Test locker", address: { line1: "Test", city: "Riga", postal_code: "LV-1000" },
      items: [{ id: "p", model: "iPhone", caseType: "Tough", qty: 2, price: 0 }] };
    const request = new Request("https://shop.example/api/checkout", { method: "POST", body: JSON.stringify(body) });
    assert.equal((await checkout({ request, env })).status, 200);
    const order = DB.db.prepare("SELECT * FROM orders").get();
    assert.equal(order.total_cents, 2531);
    assert.equal(order.shipping_cents, 209);
    assert.equal(order.payment_status, "pending");
    assert.equal(order.payment_mode, mode);
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), "1161");
    const event = { id: "evt_example", type: "checkout.session.completed", livemode: live,
      data: { object: { object: "checkout.session", id: sessionId, livemode: live, mode: "payment",
        metadata: { order_id: order.id }, client_reference_id: order.id, currency: "eur",
        amount_total: 2531, status: "complete", payment_status: "paid" } } };
    async function send(payload, valid = true) {
      const raw = JSON.stringify(payload), t = Math.floor(Date.now()/1000);
      const sig = createHmac("sha256", env.STRIPE_WEBHOOK_SECRET).update(t+"."+raw).digest("hex");
      return webhook({ env, request: new Request("https://shop.example/api/stripe/webhook", {
        method: "POST", body: raw, headers: { "Stripe-Signature": `t=${t},v1=${valid ? sig : "00"}` }
      }) });
    }
    assert.equal((await send(event, false)).status, 400);
    assert.equal((await send({ ...event, livemode: !live })).status, 409);
    assert.equal((await send({ ...event, data: { object: { ...event.data.object, amount_total: 1 } } })).status, 409);
    assert.equal(DB.db.prepare("SELECT payment_status FROM orders").get().payment_status, "pending");
    assert.equal((await send(event)).status, 200);
    assert.equal(DB.db.prepare("SELECT payment_status FROM orders").get().payment_status, "paid");
    assert.equal((await (await send(event)).json()).duplicate, true);
    assert.equal(DB.db.prepare("SELECT count(*) AS n FROM stripe_events").get().n, 1);
  } finally { globalThis.fetch = originalFetch; DB.db.close(); }
});
