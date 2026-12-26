import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { makeSession } from "../functions/_shared.js";
import { onRequestPost } from "../functions/api/order-tracking.js";

test("tracking is protected, test orders do not send, live retries are idempotent", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  db.exec(`INSERT INTO orders(id,checkout_request_id,checkout_request_hash,customer_name,customer_email,
    shipping_country_code,shipping_country_name,shipping_address_json,subtotal_cents,shipping_cents,total_cents,payment_status,payment_mode)
    VALUES ('test','req1','hash','Test','test@example.invalid','LV','Latvia','{}',100,0,100,'paid','test'),
    ('live','req2','hash','Test','test@example.invalid','LV','Latvia','{}',100,0,100,'paid','live')`);
  function prepare(sql, args = []) { return { bind: (...v) => prepare(sql, v),
    first: async () => db.prepare(sql).get(...args) || null,
    run: async () => db.prepare(sql).run(...args) }; }
  const DB = { prepare, batch: async statements => { for (const statement of statements) await statement.run(); } };
  const env = { DB, SESSION_SECRET: "local-test-secret", RESEND_API_KEY: "test", EMAIL_FROM: "test@example.invalid" };
  const cookie = `pca_admin=${await makeSession(env.SESSION_SECRET)}`;
  const original = globalThis.fetch; let sends = 0;
  globalThis.fetch = async () => { sends++; return new Response("{}", { status: 200 }); };
  const send = (id, authenticated = true) => onRequestPost({ env, request: new Request("https://example.test/api/order-tracking", {
    method: "POST", headers: authenticated ? { Cookie: cookie } : {},
    body: JSON.stringify({ id, carrier: "Omniva", tracking_number: "ABC123" })
  }) });
  try {
    assert.equal((await send("test", false)).status, 401);
    assert.equal((await (await send("test")).json()).email_status, "test_only");
    assert.equal(sends, 0);
    assert.equal((await (await send("live")).json()).email_status, "sent");
    assert.equal((await (await send("live")).json()).email_status, "sent");
    assert.equal(sends, 1);
    assert.equal(db.prepare("SELECT fulfillment_status FROM orders WHERE id='live'").get().fulfillment_status, "shipped");
  } finally { globalThis.fetch = original; db.close(); }
});
