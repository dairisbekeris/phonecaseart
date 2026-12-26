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
