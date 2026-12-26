import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("release additions preserve the existing store and shipping data", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    const schema = read("../schema.sql");
    const existing = ["products", "customer_reviews", "review_replies", "store_promotions",
      "shipping_rates", "shipping_overview"];
    for (const table of existing) {
      const definition = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?\\n\\);`));
      assert.ok(definition, table);
      db.exec(definition[0]);
    }
    db.exec(read("../migrations/0006_shipping_options.sql").split("INSERT INTO")[0]);
    existing.push("shipping_options");
    db.exec(`
      CREATE TABLE store_analytics(id TEXT PRIMARY KEY, event_type TEXT NOT NULL);
      INSERT INTO store_analytics VALUES ('sentinel','page');
      INSERT INTO products(id,name,price) VALUES ('sentinel','Test',12.90);
      INSERT INTO shipping_rates(country_code,country_name,price_eur) VALUES ('LV','Latvia',2.45);
      INSERT INTO shipping_options VALUES ('LV','omniva-locker','Omniva',2.09,1,2,1);
      INSERT INTO shipping_overview(region_code,region_name,min_price_eur,max_price_eur,min_delivery_days,max_delivery_days)
        VALUES ('LV','Latvia',2.09,2.45,1,5);
    `);
    existing.push("store_analytics");
    const snapshot = () => Object.fromEntries(existing.map(name =>
      [name, db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all()]));
    const before = snapshot();
    for (const file of ["0003_create_site_content_tables.sql", "0004_create_orders_tables.sql",
      "0005_alerio_fulfillment.sql", "0007_order_tracking_notifications.sql", "0008_order_archive.sql"]) {
      db.exec(read("../migrations/" + file));
    }
    assert.deepEqual(snapshot(), before);
    assert.ok(db.prepare("PRAGMA table_info(orders)").all().some(column => column.name === "payment_mode"));
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});
