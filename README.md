# PhoneCaseArt

Static storefront and Cloudflare Pages Functions for product, review, promotion, shipping, website content, and design management.

See [README-LV.txt](README-LV.txt) for Cloudflare bindings, setup, and safe D1 migration instructions. For an empty database, use `schema.sql`. For an existing database, inspect and back up D1 first, then apply only the needed additive migration files in `migrations/`.

Stripe Checkout and signed webhooks are implemented. Live payments require explicit server configuration and a verified D1 schema. See README-LV.txt for setup and limitations.
