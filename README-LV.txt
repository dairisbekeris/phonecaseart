PHONECASEART
============

Veikals ir veidots kā statiska index.html lapa ar Cloudflare Pages Functions API. Admin panelis atrodas /admin/, strukturētie dati tiek glabāti D1, bet produktu un vietnes attēlu faili — R2.

GALVENĀS FUNKCIJAS
------------------
- Publiska produktu lapa ar meklēšanu, kategorijām, favorītiem un grozu.
- Produktu administrēšana: cena, apraksts, kategorija, modeļi, vāciņu tipi un līdz 10 attēliem.
- Atsauksmju iesniegšana, moderēšana un publiskas admina atbildes.
- Viena globāla, datumos ierobežota akcija.
- Piegādes cenas valstīm un atsevišķs aptuvenais reģionu pārskats.
- Admin sadaļa Website Content informācijas lapām un Website Design hero/kolekciju attēliem un tekstiem.
- Maksājumu un pasūtījumu apstrāde nav iekļauta.

KONFIGURĀCIJA
-------------
Cloudflare Pages projektā jāizveido šādi resursi un iestatījumi:
- D1 binding ar nosaukumu DB.
- R2 bucket binding ar nosaukumu IMAGES.
- ADMIN_PASSWORD kā Secret.
- SESSION_SECRET kā Secret; izmanto garu nejaušu vērtību.
- PUBLIC_IMAGE_BASE_URL kā publiska R2/custom-domain bāzes adrese bez beigu slīpsvītras.

JAUNA D1 DATUBĀZE
-----------------
Jaunai, tukšai datubāzei palaid pilno schema.sql vienu reizi. Tajā ir produktu, atsauksmju, akciju, piegādes un jaunās vietnes satura tabulas.

ESOŠA PRODUCTION D1 DATUBĀZE — SĀKOTNĒJAIS STĀVOKLIS
-----------------------------------------------------
Iepriekš pārbaudītā Production D1 datubāze ir phonecaseart-db. Tajā jau ir products, customer_reviews, review_replies, store_promotions, shipping_rates, shipping_overview un store_analytics. Projekta vajadzīgās kolonnas esošajās projekta tabulās ir pārbaudītas; products.images jau eksistē. Trūkst tikai site_pages un site_design.

store_analytics ir Production papildu tabula. Tā nav definēta lokālajā schema.sql un pašreizējais projekta kods to neizmanto. Migrācijas nedrīkst šo tabulu vai tās ierakstus mainīt vai dzēst.

Production migrāciju vēsturē 0001 un 0002 nav reģistrētas, lai gan daļa to deklarēto veco struktūru jau eksistē. Pašreizējais 0001 fails satur arī site_pages un site_design izveidi, bet Production šīs tabulas vēl nav; tāpēc esošās tabulas vienas pašas nepierāda, ka pašreizējais 0001 saturs ir izpildīts.

MIGRĀCIJU FAILU STATUSS
-----------------------
migrations-archive/0001_create_missing_tables.sql un migrations-archive/0002_add_products_images_column.sql ir saglabātas arhīvā bez satura izmaiņām. Tās nav aktīvajā migrations/ mapē un Production izpildei nav paredzētas. Īpaši 0002 nedrīkst izpildīt, jo products.images jau eksistē.

Aktīvajā migrations/ mapē ir 0003_create_site_content_tables.sql un 0004_create_orders_tables.sql. 0003 papildinoši izveido site_pages un site_design; 0004 papildinoši izveido orders, order_items un stripe_events, kā arī to indeksus. Abas migrācijas izmanto CREATE TABLE/INDEX IF NOT EXISTS un nemaina esošās veikala tabulas. Production migrācijas šeit nav izpildītas.

Indeksu pārbaudei vajadzīga atsevišķa Production indeksu inventarizācija. Pieci indeksi no arhivētā 0001 un divi produktu indeksi no schema.sql — idx_products_active un idx_products_active_created_at — vēl jāizvērtē atsevišķi. Indeksu migrāciju gatavo tikai pēc salīdzinājuma ar faktisko Production indeksu sarakstu; neizpildi arhivēto 0001 tikai indeksu dēļ.

Pirms Production migrācijām izveido D1 rezerves kopiju un pārbaudi migrāciju vēsturi. Tā kā 0003 un 0004 tabulas Production vēl nav apstiprinātas, plānotā secība ir vispirms 0003, pēc tam 0004. Arhivētos 0001 un 0002 neizpildi. Šajā repozitorijā nav Wrangler konfigurācijas faila; migrācijas automātiski netiek palaistas.

API
---
- /api/auth — admina sesija.
- /api/products — publisks aktīvo produktu saraksts; ?admin=1 prasa admina sesiju un atgriež visus produktus.
- /api/reviews, /api/reviews-summary — atsauksmes un publiskie vērtējumu kopsavilkumi.
- /api/promotions — globālā akcija.
- /api/shipping, /api/shipping-overview — valstu cenas un reģionu pārskats.
- /api/upload un /images/:key — R2 augšupielāde un publiska attēlu nolasīšana.
- /api/site-pages un /api/site-design — publiska satura lasīšana; visas saglabāšanas darbības prasa admina sesiju.
- /api/checkout — serverī validē produktus, variantus, akciju un piegādi, saglabā pasūtījuma momentuzņēmumu D1 un izveido Stripe testa Checkout sesiju.
- /api/checkout-status — pēc Stripe atgriešanās nolasa tikai pasūtījuma maksājuma statusu pēc testa Checkout sesijas ID; statusu nemaina.
- /api/stripe/webhook — pārbauda Stripe parakstu un idempotenti apstrādā maksājuma notikumus. Maksājuma statusu maina tikai šis verificētais maršruts.
- /api/orders — admina sesijai aizsargāts pasūtījumu saraksts un apmaksāto pasūtījumu izpildes statusa maiņa.

STRIPE CHECKOUT UN REŽĪMI
-------------------------
Checkout izmanto Stripe hostēto maksājuma lapu. Noklusējums ir test režīms ar STRIPE_SECRET_KEY (sk_test_) un STRIPE_WEBHOOK_SECRET (test galapunkta whsec_). Atslēgas ievadi tikai servera Secrets, nekad kodā vai Git.

Webhook galapunkts ir /api/stripe/webhook. Tam jāklausās checkout.session.completed, checkout.session.expired, checkout.session.async_payment_succeeded un checkout.session.async_payment_failed notikumi. Kods pārbauda parakstu, režīmu, sesiju, summu un valūtu. Pasūtījuma e-pasta statuss pagaidām ir not_configured; e-pastu pakalpojums vēl nav pieslēgts.

ĪSTIE MAKSĀJUMI
Pirms aktivizēšanas pārbaudi veikala testu plūsmu, juridisko saturu, piegādes cenas un pasūtījumu izpildi. Pārbaudi D1 shēmu un rezerves kopiju. Nepieciešamas orders, order_items, stripe_events un orders.payment_mode struktūras no 0004 un 0005; 0005 ALTER nedrīkst atkārtot, ja kolonna jau eksistē. Migrācijas šis kods nepalaiž.

Cloudflare Pages servera vidē STRIPE_MODE=live, SITE_URL=https://tava-oficiala-domena un Secrets STRIPE_SECRET_KEY ar sk_live_ un STRIPE_WEBHOOK_SECRET ar atsevišķā live webhook galapunkta whsec_. Stripe live galapunktam izmanto oficiālo HTTPS domēnu un iepriekš minētos notikumus. Live režīms bez šīs konfigurācijas neieslēdzas. Testa un live atslēgas, webhook noslēpumi un datubāzes jātur nošķirti.

Alerio pasūtījuma izveide ir atsevišķa manuāla darbība. Tai vajadzīgas variantu un drukas attēlu saites, atbilstoša Alerio konfigurācija un apstiprināta apmaksa. Alerio pasūtījums tiek izveidots neapmaksāts un jāapmaksā Alerio. ASV un Kanādas izpildei vēl vajadzīgs štata/provinces lauks.

Lokālie simulētie testi ar Node 24 tiek palaisti ar node --test tests/stripe-checkout.test.mjs. Tie nepieslēdzas Stripe un nepārbauda īstu maksājumu.

LATVIJAS PIEGĀDE
Migrācija 0006_shipping_options.sql papildinoši izveido shipping_options un pievieno LV likmi, abus piegādes variantus un publisko pārskatu, ja attiecīgo ierakstu vēl nav. Esošās likmes netiek pārrakstītas. Ja LV jau eksistē neaktīva, to aktivizē admin panelī pēc pārbaudes. Administrācijā variantus rediģē sadaļā Shipping methods per country. Omniva skapīša adresi ievada klients manuāli; šādus pasūtījumus izpilda manuāli. Omniva skapīšu kataloga integrācijas pašlaik nav.

Vietnes lapu saturs ir vienkāršs teksts ar rindu pārtraukumiem. Dizaina attēlu atslēgas un teksti tiek glabāti D1, bet attēlu dati — R2.
About un Shipping Information sākas ar esošo veikala saturu. Contact, Returns & Refunds, Privacy Policy, Terms & Conditions un FAQ sākas kā tukši Draft ieraksti. API neļauj publicēt lapu bez ievadīta satura; pirms publicēšanas administrators pārskata tekstu un atzīmē lapu kā publicētu.

LOKĀLA PĀRBAUDE
----------------
Šis projekts neizmanto npm būvēšanas sistēmu. Pages Functions darbībai vajadzīga Cloudflare Pages lokālā vai izvietotā vide ar pareizajiem D1 un R2 bindings. Pirms izmaiņu izvietošanas pārbaudi veikala lapu, admin pierakstīšanos, produktu pārvaldību, atsauksmes, akciju, piegādi un attēlu ielādi.
