# Izsekošanas e-pasti

Admin panelī pie apmaksāta pasūtījuma izvēlieties pārvadātāju un ievadiet izsekošanas numuru. Saglabājot pasūtījums tiek atzīmēts kā nosūtīts un serveris mēģina nosūtīt klientam e-pastu.

Nosūtīšanai paredzēts Resend. Servera vidē jāiestata `RESEND_API_KEY` un `EMAIL_FROM` ar Resend apstiprināta domēna sūtītāja adresi. Atslēgas neglabājiet Git. Ja pakalpojums nav konfigurēts vai nosūtīšana neizdodas, admin rāda attiecīgo statusu. Atkārtoti saglabājot tās pašas izsekošanas vērtības, nosūtīšanu var mēģināt vēlreiz.

Stripe testa pasūtījumiem e-pasti netiek sūtīti. Izsekošanas dati tiek saglabāti ar statusu `test_only`.

Jaunai datubāzei tabula ir `schema.sql`. Esošai datubāzei sagatavota papildinoša migrācija `0007_order_tracking_notifications.sql`. Pasūtījumu arhīvam paredzēta `0008_order_archive.sql`.

## Sūtītāja domēns

Resend panelī pievienojiet sev piederošu domēnu un publicējiet paneļa norādītos DNS ierakstus. Pēc verificēšanas `EMAIL_FROM` jānorāda adrese šajā domēnā. `pages.dev` domēnu veikala īpašnieks nevar verificēt savā vārdā. Resend izmēģinājuma sūtītājs ir piemērots ierobežotai pārbaudei.

Lokālai izstrādei noslēpumus glabājiet ignorētajā `.dev.vars`. Izvietotai videi izmantojiet platformas secrets. Pirms klientu e-pastu ieslēgšanas pārbaudiet sūtītāja domēnu un pasūtījuma režīmu.
