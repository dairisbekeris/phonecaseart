-- Canonical schema for a new PhoneCaseArt D1 database.
-- For an existing database, use the additive files in migrations/ instead.

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL,
  category TEXT NOT NULL DEFAULT 'Abstract',
  image_key TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  device_models TEXT NOT NULL DEFAULT '[]',
  case_types TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_products_active_created_at ON products(active,created_at DESC);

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

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  checkout_request_id TEXT NOT NULL UNIQUE,
  checkout_request_hash TEXT NOT NULL,
  stripe_checkout_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  shipping_country_code TEXT NOT NULL,
  shipping_country_name TEXT NOT NULL,
  shipping_address_json TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'eur' CHECK (currency = 'eur'),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  shipping_cents INTEGER NOT NULL CHECK (shipping_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  promotion_name TEXT,
  promotion_percent_off INTEGER,
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'expired', 'refunded')),
  payment_mode TEXT NOT NULL DEFAULT 'test' CHECK (payment_mode IN ('test','live')),
  fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled'
    CHECK (fulfillment_status IN ('unfulfilled', 'processing', 'shipped', 'delivered', 'cancelled')),
  confirmation_email_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (confirmation_email_status IN ('not_configured', 'pending', 'sent', 'failed')),
  confirmation_email_sent_at TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (discount_cents <= subtotal_cents),
  CHECK (total_cents = subtotal_cents - discount_cents + shipping_cents)
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  device_model TEXT NOT NULL DEFAULT '',
  case_type TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (line_total_cents = unit_price_cents * quantity)
);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  order_id TEXT,
  processing_status TEXT NOT NULL DEFAULT 'processed'
    CHECK (processing_status IN ('processing', 'processed', 'failed')),
  last_error TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status_created_at ON orders(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_fulfillment_status_created_at ON orders(fulfillment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_stripe_events_order_id ON stripe_events(order_id);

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

-- Latvia shipping options (also provided by migration 0006).

CREATE TABLE IF NOT EXISTS shipping_options (
  country_code TEXT NOT NULL REFERENCES shipping_rates(country_code) ON DELETE RESTRICT,
  option_code TEXT NOT NULL,
  label TEXT NOT NULL,
  price_eur REAL NOT NULL CHECK (price_eur >= 0),
  min_days INTEGER NOT NULL CHECK (min_days >= 0),
  max_days INTEGER NOT NULL CHECK (max_days >= min_days),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  PRIMARY KEY (country_code, option_code)
);

INSERT INTO shipping_rates (country_code,country_name,price_eur,min_delivery_days,max_delivery_days,active)
VALUES ('LV','Latvia',2.45,2,5,1) ON CONFLICT(country_code) DO NOTHING;

INSERT INTO shipping_options (country_code,option_code,label,price_eur,min_days,max_days,active)
VALUES ('LV','omniva-locker','Omniva Parcel Locker',2.09,1,2,1),
       ('LV','lv-post-tracked','LV Post [With tracking]',2.45,2,5,1)
ON CONFLICT(country_code,option_code) DO NOTHING;

INSERT INTO shipping_overview
  (region_code,region_name,min_price_eur,max_price_eur,min_delivery_days,max_delivery_days,active,sort_order)
VALUES ('LV','Latvia',2.09,2.45,1,5,1,0) ON CONFLICT(region_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS order_tracking_notifications (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  carrier TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  tracking_url TEXT NOT NULL DEFAULT '',
  email_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (email_status IN ('pending','not_configured','test_only','sent','failed')),
  email_sent_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_archives (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
