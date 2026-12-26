import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { makeSession } from "../functions/_shared.js";
import { onRequestPost } from "../functions/api/shipping-import.js";

test("tracked import keeps Latvia active and preserves its local prices", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  db.exec("UPDATE shipping_rates SET active=0,price_eur=3.12 WHERE country_code='LV';");
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      run: async () => db.prepare(sql).run(...args)
    };
  }
  const DB = { prepare, batch: async statements => {
    db.exec("BEGIN");
    try { for (const statement of statements) await statement.run(); db.exec("COMMIT"); }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  }};
  const secret = "local-test-session-secret";
  const session = await makeSession(secret);
  const request = new Request("https://example.test/api/shipping-import", {
    method: "POST", headers: { Cookie: "pca_admin=" + session },
    body: JSON.stringify({ confirm: "apply-tracked-rates" })
  });
  try {
    const response = await onRequestPost({ request, env: { DB, SESSION_SECRET: secret } });
    assert.equal(response.status, 200);
    const rate = db.prepare("SELECT active,price_eur FROM shipping_rates WHERE country_code='LV'").get();
    assert.equal(rate.active, 1);
    assert.equal(rate.price_eur, 3.12);
    assert.equal(db.prepare("SELECT count(*) AS n FROM shipping_options WHERE country_code='LV' AND active=1").get().n, 2);
  } finally { db.close(); }
});
