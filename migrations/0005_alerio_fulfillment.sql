CREATE TABLE IF NOT EXISTS alerio_variant_mappings (
  product_id TEXT NOT NULL,
  device_model TEXT NOT NULL DEFAULT '',
  case_type TEXT NOT NULL DEFAULT '',
  alerio_product_id INTEGER NOT NULL CHECK (alerio_product_id > 0),
  alerio_asset_id INTEGER NOT NULL CHECK (alerio_asset_id > 0),
  media_id INTEGER NOT NULL CHECK (media_id > 0),
  design_fit TEXT NOT NULL DEFAULT 'contain' CHECK (design_fit IN ('cover','contain','fill')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id, device_model, case_type)
);

CREATE TABLE IF NOT EXISTS alerio_orders (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  state TEXT NOT NULL CHECK (state IN ('submitting','unknown','created')),
  alerio_order_id INTEGER UNIQUE,
  provider_status TEXT,
  tracking_number TEXT,
  tracking_url TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Existing orders were created with the store's Stripe test-only integration.
ALTER TABLE orders ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'test' CHECK (payment_mode IN ('test','live'));
