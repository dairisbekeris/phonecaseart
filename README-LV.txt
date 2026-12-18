PHONECASEART — ADMIN PANEL MVP
================================

Šī pakotne saglabā esošās sākumlapas dizainu un pievieno privātu /admin/ produktu pārvaldības paneli.

ADMIN PANELĪ:
- pievienot / labot / dzēst produktus;
- noteikt cenu, kategoriju un aprakstu;
- norādīt atbalstītos tālruņu modeļus un vāciņu tipus;
- augšupielādēt JPG, PNG vai WebP attēlus (līdz 8 MB).

SVARĪGI:
Šis nav vēl pilnībā ieslēdzams tikai ar index.html. Nepieciešama Cloudflare Pages konfigurācija:
1. D1 datubāze ar nosaukumu, piemēram, phonecaseart-db; palaist schema.sql.
2. Pages projekta Settings > Bindings:
   - D1 binding: DB -> izvēlēties izveidoto datubāzi.
   - R2 bucket binding: IMAGES -> izveidot/izvēlēties attēlu bucket.
3. Pages projekta Settings > Variables and Secrets pievienot:
   - ADMIN_PASSWORD (Secret): izveido garu, unikālu administratora paroli.
   - SESSION_SECRET (Secret): nejauša gara slepena virkne (vismaz 32 rakstzīmes).
   - PUBLIC_IMAGE_BASE_URL: publiska attēlu bāzes adrese, kas norāda uz R2 publisko domēnu vai pielāgotu domēnu, bez beigu slīpsvītras.
4. Commit visus failus GitHub galvenajā (main) zarā; Cloudflare Pages tos izvietos automātiski.

FAILU STRUKTŪRA:
- index.html — pašreizējā veikala lapa.
- admin/index.html — administratora panelis.
- functions/api/auth.js — administratora pieslēgšanās.
- functions/api/products.js — produktu CRUD API.
- functions/api/upload.js — attēlu augšupielāde.
- functions/images/[key].js — R2 attēlu nolasīšanas endpoint.
- schema.sql — D1 tabulas shēma.

PIRMS ĪSTAS PĀRDOŠANAS:
- jāpieslēdz maksājumu pakalpojums un pasūtījumu apstrāde;
- jāizveido piegādes, atgriešanas, privātuma un noteikumu lapas;
- jāpārbauda nodokļu/VAT prasības un patērētāju tiesību informācija;
- jāpievieno droša administratora parole un jāpārbauda piekļuves kontrole.

Piezīme: šī ir sākotnējā administrācijas sistēmas versija. Tā vēl automātiski nepievieno produktu kartītes publiskās sākumlapas demonstrācijas katalogam; nākamajā integrācijas solī veikala katalogs jāpārslēdz uz /api/products datiem. Maksājumu funkcionalitāte nav iekļauta.
