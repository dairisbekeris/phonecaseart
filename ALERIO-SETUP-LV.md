# Alerio Print pieslēgšana

Izmantota Alerio External API 2.0 dokumentācija no
https://create.alerioprint.com/backend/api/docs .

## Lokālā sagatavošana

1. Alerio kontā atver **Integrations → API Keys** un izveido atslēgu.
2. Ieraksti to lokālajā, Git ignorētajā `.dev.vars` failā kā `ALERIO_API_KEY=...`.
   Atslēgu neievieto HTML, Git vai sarakstē. Pēc izmaiņām pārstartē lokālo Wrangler.
3. Esošai lokālajai D1 vienreiz piemēro migrāciju 0005 ar Wrangler `--local`
   un to pašu `--persist-to` mapi, kuru izmanto preview. Jaunai datubāzei
   izmanto `schema.sql`. Migrāciju nedrīkst atkārtoti piemērot pēc kolonnas pievienošanas.
4. Admin sadaļā **Alerio Print** nospied **View Alerio products** un izvēlies
   atbilstošo vāciņa produktu. Ar **View media library** pārlūko attēlus pa
   lapām un izvēlies pareizo drukas failu. Attēla priekšskatījumu var atvērt
   ar **Open image preview**. Veikala priekšskatījuma attēls var atšķirties
   no drukas faila.
5. Izvēlies veikala produktu un vāciņa tipu. **Preview exact model matches**
   parāda modeļu nosaukumu precīzās sakritības. **Save matching models**
   saglabā jaunās saites, saglabājot jau esošās. Atlikušās saites var
   pievienot vai labot individuāli.

## Pasūtījumi

Alerio API izveido neapmaksātu pasūtījumu. To apmaksā manuāli Alerio kontā.
Admin sadaļa ļauj atsvaidzināt statusu un izsekošanas numuru. Ja izveides
rezultāts ir neskaidrs, pārbaudi Alerio un izmanto Reconcile ar atrasto ID.
Atkārtota iesniegšana automātiski nenotiek.

Izveide ir atspējota pēc noklusējuma. Tā prasa
`ALERIO_FULFILLMENT_ENABLED=true`, live Stripe konfigurāciju un pasūtījumu
ar `payment_mode=live` un apstiprinātu apmaksu. Pirms live režīma ieslēgšanas
jāpārbauda Stripe live konfigurācija, datu aizsardzības nosacījumi un
pasūtījumu izmaksas. ASV un Kanādai vēl jāpapildina checkout ar štata vai
provinces lauku. Alerio apmaksa un ražošanas sākšana šajā kodā netiek automatizēta.
