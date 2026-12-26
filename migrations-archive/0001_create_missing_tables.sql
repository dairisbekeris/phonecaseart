-- Additive migration for an existing PhoneCaseArt database.
-- Creates only missing tables/indexes; it does not drop or rewrite existing data.

CREATE TABLE IF NOT EXISTS customer_reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  rating INTEGER NOT NULL,
  review_text TEXT NOT NULL,
  image_key TEXT NOT NULL DEFAULT '',
  verified_purchase INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_status_created_at ON customer_reviews(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_product_status ON customer_reviews(product_id,status);

CREATE TABLE IF NOT EXISTS review_replies (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL,
  admin_name TEXT NOT NULL DEFAULT 'PhoneCaseArt',
  reply_text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_review_replies_review_created_at ON review_replies(review_id,created_at DESC);

CREATE TABLE IF NOT EXISTS store_promotions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  percent_off INTEGER NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shipping_rates (
  country_code TEXT PRIMARY KEY,
  country_name TEXT NOT NULL,
  price_eur REAL NOT NULL,
  min_delivery_days INTEGER,
  max_delivery_days INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shipping_rates_active_country ON shipping_rates(active,country_name);

CREATE TABLE IF NOT EXISTS shipping_overview (
  region_code TEXT PRIMARY KEY,
  region_name TEXT NOT NULL,
  min_price_eur REAL NOT NULL,
  max_price_eur REAL NOT NULL,
  min_delivery_days INTEGER NOT NULL,
  max_delivery_days INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shipping_overview_active_sort ON shipping_overview(active,sort_order,region_name);

CREATE TABLE IF NOT EXISTS site_pages (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS site_design (
  slot TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
