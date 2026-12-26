import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { makeSession } from "../functions/_shared.js";
import { onRequestDelete, onRequestPost } from "../functions/api/orders.js";

test("removal deletes test orders and archives live orders", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  db.exec(`INSERT INTO orders(id,checkout_request_id,checkout_request_hash,customer_name,customer_email,
    shipping_country_code,shipping_country_name,shipping_address_json,subtotal_cents,shipping_cents,total_cents,payment_status,payment_mode)
    VALUES ('test','a','h','Test','test@example.invalid','LV','Latvia','{}',100,0,100,'paid','test'),
    ('live','b','h','Test','test@example.invalid','LV','Latvia','{}',100,0,100,'paid','live');`);
  function prepare(sql, args = []) { return { bind: (...v) => prepare(sql, v),
    first: async () => db.prepare(sql).get(...args) || null, run: async () => db.prepare(sql).run(...args) }; }
  const DB = { prepare, batch: async statements => { db.exec("BEGIN"); try {
    for (const statement of statements) await statement.run(); db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; } } };
  const env = { DB, SESSION_SECRET: "test-secret" };
  const cookie = `pca_admin=${await makeSession(env.SESSION_SECRET)}`;
  const request = id => new Request("https://example.test/api/orders", { method: "DELETE", headers: { Cookie: cookie }, body: JSON.stringify({ id }) });
  try {
    assert.equal((await (await onRequestDelete({ env, request: request("test") })).json()).archived, false);
    assert.equal(db.prepare("SELECT count(*) n FROM orders WHERE id='test'").get().n, 0);
    assert.equal((await (await onRequestDelete({ env, request: request("live") })).json()).archived, true);
    assert.equal(db.prepare("SELECT count(*) n FROM orders WHERE id='live'").get().n, 1);
    await onRequestPost({ env, request: request("live") });
    assert.equal(db.prepare("SELECT count(*) n FROM order_archives").get().n, 0);
  } finally { db.close(); }
});
