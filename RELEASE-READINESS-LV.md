# PhoneCaseArt publicēšanas sagatavošana

## Pārbaudītais stāvoklis

- Cloudflare Pages projektam `phonecaseart` domēns `phonecaseart.com` ir Active, SSL enabled.
- Pages Production izmanto GitHub `main` versiju `6d66bd6`. Lokālās mapes HEAD ir `1381ef7`, un tajā ir necommitotas izmaiņas. Pirms laidiena jāsalīdzina un jāapvieno abu versiju izmaiņas.
- Production D1 shēmā ir products, customer_reviews, review_replies, store_promotions, shipping_rates, shipping_overview, store_analytics un shipping_options. `products.images` jau pastāv.
- D1 migrāciju vēstures tabula ir tukša. `shipping_options` un Latvijas piegādes dati jau pastāv: Omniva 2,09 EUR / 1–2 dienas un LV Post 2,45 EUR / 2–5 dienas.
- D1 ir tikai divi no projekta papildu indeksiem: `idx_products_active` un `idx_shipping_rates_active`. Pārējo indeksu nepieciešamība jāizvērtē atsevišķi.
- Pages iestatījumos ir DB un IMAGES piesaistes. Redzami ADMIN_PASSWORD, SESSION_SECRET un PUBLIC_IMAGE_BASE_URL; Stripe un Resend konfigurācija vēl jāpārbauda un jāiestata attiecīgajā vidē.

## Droša migrāciju secība

1. Pirms izmaiņām izveidot jaunu Production D1 rezerves kopiju un pārbaudīt atjaunošanas iespējas.
2. Atkārtoti pārbaudīt shēmu un migrāciju vēsturi. Nepalaist `migrations apply` ar visu pašreizējo failu komplektu.
3. Ja stāvoklis nav mainījies, piemērot 0003, 0004, 0005, 0007 un 0008 šādā secībā. 0005 pievieno orders.payment_mode vienu reizi pēc orders izveides.
4. 0006 struktūra jau ir izveidota. Pēc datu un kolonnu salīdzināšanas to nepalaist atkārtoti. 0001 un 0002 ir arhivētas un nav jāpiemēro.
5. Migrāciju vēstures sākotnējo reģistrāciju sagatavot atsevišķi pēc shēmas pārbaudes. Nereģistrēt migrāciju kā izpildītu, pirms tās efekts ir pārbaudīts.
6. Salīdzināt esošo tabulu un ierakstu skaitu pirms un pēc, saglabājot store_analytics un visus piegādes datus.

## Laidiena kontrolsaraksts

- Lokālais tests `tests/release-migrations.test.mjs` pārbauda atlasīto papildinājumu darbību reprezentatīvā SQLite vidē. Tas neaizstāj Production rezerves kopiju un pārbaudi.
- Vietējais `wrangler.jsonc` ir paredzēts tikai lokālai videi. Nepievienot tam pages_build_output_dir un neizvietot to kā Production konfigurāciju.
- Saglabāt esošās Pages DB un IMAGES piesaistes; pārbaudīt publisko attēlu pieejamību un jaunās API atbildes.
- Stripe live palaišanai vajadzīgi STRIPE_MODE=live, atbilstoša STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET un SITE_URL=https://phonecaseart.com. Webhook galapunkts ir /api/stripe/webhook. Pārbaudīt parakstu un maksājuma statusu ar atbilstošās vides notikumiem.
- Resend sūtīšanai vajadzīgi RESEND_API_KEY un EMAIL_FROM ar verificētā domēna adresi. Testa pasūtījumi e-pastus nesūta.
- Alerio automātiska izveide pēc noklusējuma ir izslēgta. Pirms tās ieslēgšanas pārbaudīt kartējumus, izmaksas un piegādes adreses prasības.
- Pārskatīt juridisko lapu saturu, maksājumu un piegādes darbību. Tikai pēc tam apstiprināt klientu piekļuvi un live maksājumus.

Šī dokumentācija pati neveic migrācijas, izvietošanu vai maksājumus.

## 2026-12-26 laidiena D1 rezultāts

Pirms izmaiņām izveidota SQL kopija ārpus repozitorija un pārbaudīta atmiņas SQLite.
Integritātes pārbaude bija sekmīga, ārējo atslēgu kļūdu nebija. Cloudflare Time Travel
punktu var izmantot kā papildu atjaunošanas iespēju tā pieejamības logā.

Izveidotas 0003, 0004, 0005, 0007 un 0008 struktūras. 0006 struktūra un Latvijas
ieraksti jau eksistēja, tādēļ tā SQL netika atkārtoti izpildīts. Pēc pārbaudes
0003–0008 reģistrētas migrāciju vēsturē. Esošo tabulu ierakstu skaits sakrita
ar kopiju. Stripe live maksājumi un klientu e-pastu sūtīšana nav ieslēgti.
