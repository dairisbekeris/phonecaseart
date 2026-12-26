-- Additive, data-preserving migration for product gallery metadata.
-- Before running: inspect PRAGMA table_info(products). Run this only when
-- the images column is absent. Existing image_key/image_url values are kept.
ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT '[]';
