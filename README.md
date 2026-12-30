# Leningadministratie

Webapp voor de administratie van uitgeleend geld, op naam van een privépersoon of een eigen vennootschap (BV). De eisnummers (F-01, N-01 enzovoort) verwijzen naar een vooraf opgesteld eisendocument.

De app berekent per lening het schema van verwachte termijnen, zet de ontvangsten daartegen af, signaleert achterstanden en afwijkingen, en maakt de jaaroverzichten voor de accountant en voor leners.

## Inhoud

1. [Snel uitproberen](#snel-uitproberen)
2. [Echt gebruiken: bij een Nederlandse webhoster](#echt-gebruiken-bij-een-nederlandse-webhoster)
3. [Rekenregels](#rekenregels)
4. [Eisen en waar ze zitten](#eisen-en-waar-ze-zitten)
5. [Wat nog niet getest is](#wat-nog-niet-getest-is)
6. [Ontwikkelen en testen](#ontwikkelen-en-testen)

## Snel uitproberen

De app werkt zonder hosting in je eigen browser (proefmodus). Gegevens staan dan alleen in die browser.

Dubbelklikken op `index.html` werkt **niet**: browsers laden de onderdelen van de app (JavaScript-modules) niet vanaf een losse schijfmap. Start een klein lokaal webservertje in de map van de app:

```bash
python3 -m http.server 8000
```

Open daarna <http://localhost:8000> en kies **Instellingen > Fictieve testgegevens laden**.

Geen Python? In Visual Studio Code werkt de extensie *Live Server* ook.

## Echt gebruiken: bij een Nederlandse webhoster

De app draait op een gewoon webhostingpakket met PHP en MySQL, zoals Antagonist, Vimexx of TransIP dat bieden. De map `api/` is de backend: inloggen, tweestapsverificatie, rollen en opslag. Er is geen andere dienst nodig.

### Wat je nodig hebt

- Een webhostingpakket met **PHP 8.1 of nieuwer**, de PHP-extensies **pdo_mysql** en **sodium** (standaard bij vrijwel elke hoster), en een **MySQL**- of MariaDB-database.
- Een domeinnaam of subdomein, bijvoorbeeld `administratie.jouwdomein.nl`.
- **SSL (https)**. Bijna elke hoster biedt gratis Let's Encrypt. Zonder https weigert de app het inloggen.

### Installeren

1. **Database aanmaken** in het controlepaneel van de hoster. Noteer databasenaam, gebruikersnaam en wachtwoord (in je wachtwoordbeheerder).
2. **SSL aanzetten** voor het domein, en "HTTPS afdwingen" als de hoster die optie heeft.
3. **Instellingen:** kopieer `api/config.voorbeeld.php` naar **`kull-config.php` in de map boven de webroot** (bij Plesk: naast `httpdocs`, dus in de hoofdmap van het domein). Daar is het bestand van buitenaf nooit bereikbaar, ook niet als de webserver de `.htaccess`-regels negeert. Vul in:
   - de databasegegevens;
   - `sleutel`: een lange willekeurige tekst (minstens 32 tekens) uit je wachtwoordbeheerder. Bewaar hem daar ook;
   - `installatie_code`: een zelfbedachte code van minstens 12 tekens voor het aanmaken van het eerste account.
   Gebruik in deze waarden geen enkel aanhalingsteken (`'`) en geen backslash (`\`). De app start niet zolang er nog een voorbeeldwaarde in staat.
   Kan je hoster geen bestanden boven de webroot plaatsen, gebruik dan `api/config.php`. De app zoekt in deze volgorde: de omgevingsvariabele `KULL_CONFIG`, `kull-config.php` boven de webroot, `api/config.php`.
4. **App koppelen:** zet in `js/config.js` de regel `api: 'api/index.php',`.
5. **Uploaden** met FTP of het bestandsbeheer van de hoster naar de map van het domein (vaak `public_html` of `www`): `index.html`, `.htaccess`, en de mappen `css`, `js` en `api`. De mappen `tests` en `.github` en de README hoeven niet mee.
6. **Eerste account:** open het adres in je browser. De app vraagt om de installatiecode; maak daarmee je beheerdersaccount aan en koppel je authenticator-app.
7. **Andere gebruikers:** menu *Gebruikers* > *Gebruiker toevoegen*. De app maakt een tijdelijk wachtwoord dat je persoonlijk doorgeeft. Bij de eerste keer inloggen koppelt de gebruiker een authenticator-app en kiest een eigen wachtwoord.
8. **Controleren:** open eenmalig `https://jouwdomein/api/lib/kern.php`, `https://jouwdomein/README.md` en `https://jouwdomein/api/config.voorbeeld.php` in je browser. Je moet een foutmelding (403 of 404) krijgen of een lege pagina, nooit de inhoud van het bestand. Krijg je wel iets te zien, stop dan en controleer of de `.htaccess`-bestanden zijn geüpload. Doe dit met de hand, één keer per adres: herhaald of geautomatiseerd aftasten kan door de firewall van de hoster als aanval worden gezien.
9. **Eerste gegevens:** probeer de app eerst met testgegevens (Instellingen), maak hem daarna leeg en voer de echte leners en leningen in.

### Hoe de beveiliging werkt

- **Inloggen in twee stappen:** wachtwoord plus een code uit een authenticator-app (eis N-02). Zonder beide stappen geeft de server geen gegevens.
- **Wachtwoorden** worden opgeslagen met de standaard hashfunctie van PHP (`password_hash`), nooit leesbaar. Minimaal 12 tekens.
- **Geheimen van de authenticator-apps** staan versleuteld in de database, met de `sleutel` uit het configuratiebestand.
- **Blokkade:** na 5 mislukte pogingen (wachtwoord of code) op een account, of 20 vanaf één IP-adres, is inloggen 15 minuten geblokkeerd. Een code uit de app werkt maar één keer.
- **Sessies** verlopen na 10 minuten zonder activiteit (typen en klikken tellen mee) en altijd na 12 uur. De app gaat elke minuut na of de sessie nog geldig is (`sessie_status`, verlengt de sessie niet) en haalt bij verlopen direct alle gegevens van het scherm. Bij het blokkeren of herstellen van een account, of een nieuw wachtwoord, vervallen de open sessies van die gebruiker direct.
- **Rollen** worden op de server gecontroleerd: `beheerder` (alles, ook gebruikers), `eigenaar` (bewerken), `lezer` (alleen lezen). De knoppen in de app volgen dat alleen.
- **Datamutaties (gegevens, W-031):** de database bewaart één actuele stand (`kull_stand`); elke opslag is één datamutatie (`kull_mutaties`) met wie, wanneer, de app-versie (door de server uit `js/versie.js` gelezen), een omschrijving en alleen de veranderde onderdelen met hun oude en nieuwe inhoud. Bij elke opslag controleert de server dat de mutatie precies de nieuwe stand oplevert en teruggedraaid de oude, en bewaart een controlegetal (SHA-256) van de stand erna. Terugzetten rekent de datamutaties sinds dat moment terug en is zelf een datamutatie. Bij elke nieuwe app-versie komt er één volledige kopie bij (`kull_kopieen`). Via de app is geen datamutatie te wijzigen of te wissen. Slaan twee mensen tegelijk op, dan wordt de tweede geweigerd met een melding om te herladen. De eerste keer na de overstap worden de oude volledige kopieën (`kull_versies`, tot en met 1.5.0) omgezet, met controle; de oude tabel blijft staan tot die met de hand wordt verwijderd.
- **Afschriften (W-004):** de browser leest de camt.053-zip (eigen zip- en XML-lezer, geen DTD of externe entiteiten); de server krijgt de dagafschriften als gegevens in de tijdelijke tabel `kull_afschriften`, alleen voor de rollen beheerder en bewerken, en alleen voor eigen rekeningen onder Instellingen. Een dagafschrift verdwijnt zodra al zijn bijschrijvingen beslist zijn. De tabel zit niet in de datamutaties en niet in de back-up.
- **Logboek:** inlogpogingen en wijzigingen in accounts staan onder *Gebruikers*.
- **Afscherming:** `api/.htaccess` laat alleen `api/index.php` toe; de hoofd-`.htaccess` zet beveiligingskoppen (onder meer een Content Security Policy) en verbergt de testbestanden.

### Back-ups

- De meeste hosters maken dagelijks een back-up van bestanden en database. Controleer dat bij jouw pakket.
- Gebruik daarnaast maandelijks de knop **Download back-up** onder Instellingen en bewaar dat bestand op een tweede, losse plek (eis N-03).
- Bewaar `kull-config.php` (of in elk geval de `sleutel`) in je wachtwoordbeheerder. Zonder die sleutel moet iedereen de authenticator-app opnieuw koppelen.

### Noodprocedure: beheerder kan niet meer inloggen

Een andere beheerder kan je tweestapsverificatie herstellen via *Gebruikers*. Ben je de enige beheerder en is je telefoon kwijt, open dan de database in het controlepaneel van de hoster (meestal phpMyAdmin) en voer uit:

```sql
UPDATE kull_gebruikers SET totp_geheim = NULL, totp_laatste_stap = 0 WHERE email = 'jouw@emailadres.nl';
```

Bij de volgende keer inloggen koppel je de app opnieuw. Tip: maak twee beheerders aan, dan is dit nooit nodig.

### Testomgeving (W-011)

Elke nieuwe versie gaat door drie stappen: (1) lokaal alle tests en de proefmodus; (2) de testomgeving met een kopie van de echte gegevens; (3) productie, na akkoord. De testomgeving staat bij dezelfde hoster op een subdomein, met een **eigen database, eigen accounts en een eigen configuratiebestand**.

Inrichten (bij Plesk):

1. **Subdomein** `test.jouwdomein.nl` met als documentmap **`test.jouwdomein.nl/httpdocs`** (niet de standaard `test.jouwdomein.nl`). Dan is de map boven de webroot `test.jouwdomein.nl/`, en staat het configuratiebestand van de test los van dat van productie.
2. **SSL** (Let's Encrypt) voor het subdomein.
3. **Eigen database** met een eigen gebruiker en wachtwoord. Nooit de productiedatabase.
4. **Configuratiebestand** `test.jouwdomein.nl/kull-config.php`, gebaseerd op `api/config.voorbeeld.php`, met een **eigen** `sleutel` en `installatie_code`, plus:
   ```php
   'omgeving' => 'test',
   'hosts' => ['test.jouwdomein.nl'],
   'app_naam' => 'Kuparium TEST',
   ```
5. **Geen extra wachtwoord op de hele site** (besluit 06-12-2026): de testsite heeft dezelfde toegang als productie, wachtwoord plus tweestapsverificatie in de app.
6. **Bestanden** uploaden zoals bij productie, met de versie die je wilt testen.
7. **Eerste account** aanmaken met de installatiecode van de test, en de authenticator-app koppelen (een aparte invoer in de app, met de naam uit `app_naam`).

Veiligheidsslot in de code: een site waarvan het adres met `test.` begint, start alleen met een configuratie met `'omgeving' => 'test'`; een testconfiguratie werkt alleen op de hosts in `'hosts'`. Raakt de mappenstructuur toch verkeerd, dan weigert de app te starten in plaats van de productiedatabase te gebruiken. De testomgeving toont op elk scherm, ook bij het inloggen, een oranje balk "TESTOMGEVING". Er gaat nooit e-mail uit vanuit de test (geldt ook voor W-007 zodra die er is).

Per nieuwe versie:

1. **Productie:** download een back-up (Instellingen). Sinds 1.5.0 bevat die ook de kerncijfers per lening zoals de huidige versie ze berekent.
2. **Test:** zet de nieuwe versie neer en zet de back-up terug (Instellingen, Back-up terugzetten).
3. **Verschillenoverzicht:** kies in de test onder Instellingen, *Nieuwe versie controleren*, dezelfde back-up. De nieuwe versie rekent de gegevens opnieuw door op de peildatum van de back-up en toont per lening saldo, achterstand, rente, aflossing en de volgende termijn, oud naast nieuw. Elk verschil moet verklaard zijn (uit de wijzigingen in de Versiegeschiedenis). Dit kan ook in de proefmodus, zonder server: de back-up wordt alleen in de browser gelezen.
4. **Testgegevens terug:** klik direct na het verschillenoverzicht in de test op *Alles leegmaken* en daarna op *Fictieve testgegevens laden* (Instellingen; die knoppen bestaan alleen in de proefmodus en de testomgeving, nooit op productie). Controleer dat er geen echte leners of leningen meer staan. Zo staan echte gegevens niet langer dan nodig op twee plekken, en gebeurt al het handmatige testen op fictieve gegevens.
5. **Handmatig testen** in de test op de fictieve testgegevens, daarna akkoord, dan uitrollen naar productie zoals gewoonlijk (back-up in Plesk, zip, controleren).
6. **Opruimen:** de teruggezette kopie van productie blijft in de datamutaties van de testdatabase staan, ook na *Alles leegmaken*. Wil je ook die weg, leeg dan in phpMyAdmin van de **testdatabase** de tabellen `kull_mutaties`, `kull_kopieen` en `kull_afschriften`, verwijder de rij in `kull_stand` (en uit de tijd van 1.5.0 eventueel `kull_versies`) en laad daarna opnieuw de fictieve testgegevens; controleer twee keer dat je in de testdatabase zit.

## Openbare repository: wat er nooit in mag

Deze repository kan openbaar zijn. Alles wat erin staat, inclusief de volledige geschiedenis, is dan voor iedereen leesbaar en blijft vindbaar, ook als je het later verwijdert. Zet er daarom **nooit** in:

- **`kull-config.php` of `api/config.php`**, met de databasegegevens, de sleutel en de installatiecode.
- **De database** of een SQLite-bestand uit `api/data/`.
- **Back-upbestanden** (`leningadministratie-backup-*.json`) of andere bestanden met echte namen, bedragen of rekeningnummers.

Het bestand `.gitignore` houdt deze bestanden buiten git, maar **niet** bij uploaden via de website van GitHub: daar wordt alles geüpload wat je erin sleept.

## Rekenregels

Deze regels bepalen de uitkomsten. Controleer ze tegen de contracten.

- **Rente per termijn** = jaarrente gedeeld door het aantal termijnen per jaar (52, 12, 4 of 1), over het saldo aan het begin van de periode. De eerste periode telt altijd als volle periode, ook als de lening halverwege een maand ingaat.
- **Annuïtair eenvoudig (praktijkmethode, W-022; tot en met 2.0.0 Annuïtair):** elke termijn hetzelfde bedrag. Aflossing per termijn = hoofdsom / aantal termijnen; rente per termijn = rentepercentage over de helft van de hoofdsom, per jaar, gedeeld door het aantal termijnen per jaar. Rente en aflossing worden elk apart op centen afgerond; het verschil komt in de laatste termijn. Dit is geen annuïteit met samengestelde rente: de rente is elke termijn gelijk. Met een vast termijnbedrag is de aflossing dat bedrag min die rente, en volgt de looptijd uit het bedrag (einddatum dan niet nodig). Bij een beginstand blijven de oorspronkelijke hoofdsom en looptijd de basis.
- **Annuïtair standaard (echte annuïteit, W-035):** elke termijn hetzelfde bedrag = saldo × i / (1 − (1 + i)^−n), met i de rente per termijn en n het aantal termijnen tot de einddatum; rente = saldo aan het begin van de termijn × i; aflossing = bedrag min rente; de laatste termijn lost het restant af. Met een vast termijnbedrag volgt de looptijd. Bij een beginstand, wijziging of extra aflossing: opnieuw vanaf het saldo op dat moment over de resterende termijnen.
- **Beginstand:** net als bij een nieuwe lening is de eerste termijn één periode na de beginstand (beginstand per 1-1, per maand: eerste termijn 1-2). Tot en met 1.2.0 werd een termijn op de dag van de beginstand nog verwacht. Na een wijziging of extra aflossing zijn het saldo op dat moment en de resterende termijnen de basis.
- **Nieuwe afspraak na een verstreken einddatum:** leg vast als wijziging met de nieuwe einddatum. De nog openstaande aflossing van eerdere termijnen gaat op in het nieuwe schema; openstaande rente blijft als achterstand staan.
- **Lineair:** elke termijn hetzelfde aflossingsbedrag, rente over het dalende saldo. Óf een einddatum (aflossing per termijn = saldo gedeeld door het aantal termijnen), óf een vaste aflossing per termijn in `termijnbedrag` (W-033; de looptijd volgt, de laatste termijn lost het restant af, een nieuwe rente verandert het bedrag niet). Allebei kan niet.
- **Aflossingsvrij:** alleen rente. Met een einddatum is de hele hoofdsom dan opeisbaar; zonder einddatum lopen de rentetermijnen door.
- **Geldige combinaties (W-034, W-036):** een wijziging naar lineair of annuïtair heeft een eigen einddatum of vast bedrag nodig; elk deel van de afspraken moet een schema opleveren; aflossingsvrij heeft geen vast termijnbedrag. Het formulier maakt velden die niet kunnen grijs; de invoercontrole bij opslaan weigert ze.
- Er zijn vier aflossingsvormen (Annuïtair eenvoudig, Annuïtair standaard, lineair en aflossingsvrij). "Vrij aflossen" bestond tot en met 1.1.0 en is opgegaan in aflossingsvrij: aflossen mag daar altijd en verlaagt de rente vanaf de volgende termijn (F-23). Oude leningen met vrij aflossen worden automatisch aflossingsvrij.
- **Vervaldatum:** zonder ingevulde eerste vervaldatum valt de eerste termijn één periode na de ingangsdatum. Bij een nieuwe lening stelt het formulier het einde van de maand voor (start 1-6 per maand: 30-6). Een eerste vervaldatum op de laatste dag van een maand houdt de reeks op de laatste dag (31-1, 28-2, 31-3).
- **Automatisch verdelen (F-12):** een ontvangst die precies gelijk is aan de open termijn, of aan een paar oudste open termijnen samen, wordt volgens het schema verdeeld over rente en aflossing. Een ontvangst tot 45 dagen vóór de vervaldatum hoort bij die termijn.
- **Te veel betaald (W-019):** past een ontvangst niet precies en is hij minstens de oudste open termijn, dan gaat hij naar de open termijnen, oudste eerst (eerst een achterstand, dan de volgende termijnen), zonder grens van 45 dagen of 6 termijnen. Elke termijn die helemaal gedekt wordt, krijgt rente en aflossing volgens het schema; het schema verandert niet (vooruitbetalen). Wat overblijft wordt verwerkt volgens de keuze bij de ontvangst: naar de volgende termijn (rente eerst), als extra aflossing, terugstorten, of alles boven de eerste termijn als extra aflossing; zonder keuze blijft het restant *te beoordelen* (wijze `deels`). Ook kan de hele ontvangst als teruggestort worden gemarkeerd; die telt niet mee. Rente telt in het jaar van ontvangst; dekt vooruitbetaalde rente termijnen na 30 juni van het volgende jaar, dan volgt een waarschuwing. Elke betaling op een termijn bewaart ontvangst, regel, datum en het bedrag van de hele ontvangst, zodat herleidbaar is waarvoor een bijschrijving gebruikt is. Zonder einddatum worden termijnen tot ruim twee jaar na de peildatum of laatste ontvangst gemaakt.
- **Te weinig betaald:** wordt niet automatisch verdeeld maar komt bij *te beoordelen*. Pas na handmatige verdeling telt het mee.
- **Extra aflossing (F-23):** aflossing boven het schema verlaagt het saldo, en het schema wordt opnieuw berekend over het lagere saldo. De termijn waarin de extra aflossing valt, blijft gelijk (rente over het saldo aan het begin van de periode); vanaf de volgende termijn geldt het nieuwe saldo. Annuïtair zonder vast bedrag: lager termijnbedrag, zelfde einddatum (aflossing en rente opnieuw over het nieuwe saldo). Annuïtair met vast bedrag: zelfde bedrag, kortere looptijd. Lineair: lagere aflossing per termijn, zelfde einddatum. Aflossingsvrij: lagere rente. Valt een extra aflossing op de ingangsdatum van een wijziging, dan telt hij mee in het saldo waarover de nieuwe afspraak wordt berekend.
- **Gedeeltelijke kwijtschelding of schenking (F-24):** leg je vast als wijziging met een bedrag. Het saldo daalt op de ingangsdatum, het schema wordt vanaf dan opnieuw berekend (zoals bij elke wijziging telt de eerste periode als volle periode), en het bedrag staat in het jaaroverzicht als kwijtgescholden, niet als afgelost. Volledige kwijtschelding van het restant blijft via de status "Kwijtgescholden".
- **Achterstand (F-15):** een termijn die een maand na de vervaldatum niet volledig is ontvangen.
- **Beginstand:** een lening die al liep, start met het saldo op de beginstanddatum. Een termijn die op die datum vervalt, valt erna (het saldo geldt per het begin van de dag). Ontvangsten van vóór de beginstand tellen niet mee.
- **Wijziging (F-04):** vanaf de ingangsdatum wordt het schema opnieuw berekend over het contractuele restant, met de nieuwe voorwaarden. Een extra opname verhoogt het saldo.
- **Gezamenlijke lening:** telt in het overzicht per lener bij elke lener volledig mee, in het totaal één keer.

## Eisen en waar ze zitten

| Eis | Onderwerp | Waar |
| --- | --- | --- |
| F-01 t/m F-03 | Register, leners, status | Leningen, Leners |
| F-04 | Wijzigingen met ingangsdatum | Lening bewerken > Wijzigingen |
| F-05 | Link naar contract en map | Lening en lener |
| F-06, F-07 | Schema, alle vormen en frequenties | Rekenkern, Leningkaart |
| F-08, F-09 | Handmatige invoer met controles, dubbele invoer | Invoer |
| F-10 | Plakken uit bankexport | **Niet gebouwd** (Could) |
| F-11 | Tegenrekeningen herkennen | Invoer, Leners |
| F-12 | Verdelen of signaleren | Rekenkern, Invoer |
| F-13 | Eén betaling over meerdere leningen | Invoer |
| F-14 t/m F-17 | Saldi, afwijkingen, aandacht nodig, naderende data | Overzicht |
| F-18 | Jaaroverzicht per geldgever | Rapporten (PDF en CSV) |
| F-19 | Leningkaart | Leningkaart, afdrukbaar |
| F-20 | Jaaroverzicht per lener | Rapporten |
| F-21, F-22, N-01, N-02 | Rollen, online, eigen accounts, tweestapsverificatie | `api/`, menu Gebruikers |
| N-03 | Datamutaties van de gegevens en back-up | Database, Instellingen |
| N-04 | Rekenregels beschermd | Rekenregels zitten in de code, niet in bewerkbare cellen |
| N-05 | PDF en papier | Afdrukknoppen |
| N-07 | Werkinstructie | Menu Hulp (werkinstructie plus uitleg per scherm; vraagteken bij elke schermtitel) |

## Wat nog niet getest is

Eerlijk overzicht van de stand bij oplevering:

- **Getest:** de rekenkern (21 tests); de TOTP-code tegen de officiële testvectoren van RFC 6238; de API van begin tot eind met PHP 8.3 en SQLite (46 controles: installatie, tweestapsverificatie, rechten per rol, blokkade, CSRF, conflicten, hergebruik van codes, blokkeren en herstellen); de hele inlogflow en de schermen in een echte browser, met de Content Security Policy actief; de QR-code met een onafhankelijke decoder.
- **Aanvalstests** (`tests/aanval_test.py`, 46 aanvallen): toegang zonder of met te weinig rechten, half ingelogd, sessie-ID vooraf opdringen, gestolen cookie na uitloggen, CSRF met vreemde Origin, SQL-injectie, extra velden, te grote of te diep geneste verzoeken, 20 gelijktijdige opslagen, blokkade omzeilen met vervalste IP-koppen of hoofdletters, codes en installatiecode raden, e-mailadressen raden via de responstijd, opslag van wachtwoorden en geheimen, en het https-vereiste. Daarnaast een XSS-test in de browser met kwaadaardige namen, omschrijvingen en `javascript:`-links, in proefmodus en servermodus.
- **Gevonden en opgelost bij die tests:** (1) een vervalste kop `X-Forwarded-Proto` omzeilde het https-vereiste; die kop wordt nu alleen vertrouwd met de instelling `achter_proxy`. (2) Een onbekend e-mailadres gaf een twee keer zo trage reactie, waardoor bestaande accounts te raden waren; nu even snel. (3) Links naar contracten en mappen accepteerden `javascript:`-adressen; nu alleen `http` en `https`.
- **Niet getest:** MySQL. De code gebruikt standaard-SQL en de MySQL-functies `GET_LOCK` en `RELEASE_LOCK`, maar er draaide hier geen MySQL-server. Ook de `.htaccess`-regels zijn niet op een echte Apache- of LiteSpeed-server getest. Doe daarom stap 8 van de installatie.
- **Eerste test op de hoster:** installeer met een testaccount, laad testgegevens, log in als lezer en controleer dat je niets kunt wijzigen. Pas daarna echte gegevens invoeren.
- De rekenregels zijn een redelijke standaard, geen vervanging van de contracten. Vergelijk bij elke nieuwe lening het berekende schema met het contract (knop *Schema berekenen*).

## Ontwikkelen en testen

Geen bouwstap en geen afhankelijkheden: gewone HTML, CSS, JavaScript-modules en PHP. De QR-encoder van Kazuhiko Arase (MIT) zit in `js/vendor/`.

```bash
node tests/alles.mjs                                                # alle suites plus testrapport per versie (zie hieronder)
node --test tests/engine.test.mjs                                   # rekenkern
KULL_CONFIG=/tmp/test-config.php php -S 127.0.0.1:8790 -t .        # app en API lokaal
python3 tests/api_test.py http://127.0.0.1:8790/api/index.php       # API-test (lege testdatabase)
python3 tests/aanval_test.py 127.0.0.1:8790 <ip>:8790 <sqlite-bestand>  # aanvalstests (lege testdatabase)
php -S 127.0.0.1:8795 -t . & node tests/ui_rooktest.mjs http://127.0.0.1:8795/  # schermen in de proefmodus (vereist google-chrome)
KULL_CONFIG=/tmp/rollen-config.php php -S 127.0.0.1:8796 -t . & node tests/rollen_test.mjs http://127.0.0.1:8796/  # rechten per rol: lezer en eigenaar via API en schermen (lege testdatabase)
```

### Testplan en testrapport per versie

`tests/eisen.mjs` is het testplan: elke eis uit het eisendocument (F, N), elke spelregel uit de startprompt (S) en elke wens (W) met de automatische tests die hem afdekken en de controles die met de hand moeten. `node tests/alles.mjs` draait alle suites lokaal (tijdelijke SQLite-databases, niets naar buiten), koppelt de uitkomsten aan de eisen en schrijft `tests/rapporten/testrapport-<versie>.md`. Het slaagt alleen als alle tests slagen, elk patroon in het testplan een test vindt en elke gebouwde eis getest wordt.

Bij elke nieuwe versie: `GELDIG_VOOR` in `tests/eisen.mjs` gelijk maken aan `js/versie.js` (anders weigert `alles.mjs`), nieuwe eisen en wensen toevoegen, en nieuwe tests een naam geven die met het nummer begint (bijvoorbeeld `W-030: ...`). De vorige versie van het testplan staat in Git bij de vorige versie van de app; de rapporten blijven per versie in `tests/rapporten/`.

In de testomgeving: `tests/acceptatie/vergelijk_omgevingen.js` in de console van productie en van de test plakken (na het terugzetten van de back-up). Het toont alleen aantallen en controlegetallen, geen namen of bedragen; gelijke controlegetallen betekenen dezelfde gegevens en dezelfde uitkomsten.

## Versies

Het versienummer staat in `js/versie.js` en rechtsboven in de app. Werk bij elke versie ook `js/ui/versies.js` bij (de pagina Versiegeschiedenis): zonder namen, leningnummers, echte bedragen of namen van geldgevers, en bij beveiliging alleen wat beter werd, niet hoe iets te omzeilen was. Per versie: wensen kiezen uit de wensenlijst, lokaal bouwen en alle tests draaien, testen in de proefmodus, en pas na akkoord naar GitHub en de server. Vlak voor het uitrollen een database-export in Plesk en een back-upbestand uit de app.

- **2.1.0** Twee soorten annuïtair (W-035): de bestaande vorm heet Annuïtair eenvoudig (opgeslagen waarde blijft `annuitair`, rekent ongewijzigd), nieuw is Annuïtair standaard (`annuitair_standaard`, echte annuïteit met de contractrente). Lineair met een vaste aflossing per termijn in het veld `termijnbedrag` (W-033). Vergelijking met een echte annuïteit bij Annuïtair eenvoudig op de leningkaart en onder Leningen (W-026, `js/engine/annuiteit.js`, telt nergens mee). Formulier en invoercontrole laten alleen geldige combinaties toe; een wijziging naar lineair of annuïtair vraagt een eigen einddatum of vast bedrag (W-034, W-036). Bestaande gegevens nalopen vóór de uitrol: `node tests/acceptatie/controleer_combinaties.mjs <back-up.json>` (alleen leningnummers en soort fout). Geen databasewijziging.
- **2.0.0** Afschrift inlezen (W-004): camt.053 lezen in de browser, tijdelijke tabel `kull_afschriften`, voorstel per bijschrijving, beslissen per bijschrijving, ingelezen tot en saldocontrole per rekening; eigen rekeningen en onthouden IBAN's onder Instellingen. Datamutaties in plaats van een volledige kopie per opslag (W-031; nieuwe tabellen `kull_stand`, `kull_mutaties`, `kull_kopieen`; eenmalige omzetting van `kull_versies`, die blijft staan). IBAN alleen na een vraag aan een lener toevoegen (W-030). Sessie na 10 minuten zonder activiteit, gegevens direct afgeschermd (W-025, sessiedeel). Databasewijziging: vier nieuwe tabellen.
- **1.5.0** Testomgeving (W-011): veiligheidsslot zodat een testsite nooit de configuratie van productie gebruikt (instellingen `omgeving` en `hosts`), oranje balk "TESTOMGEVING" op elk scherm, back-up bevat de kerncijfers per lening en de appversie, en onder Instellingen *Nieuwe versie controleren*: oud en nieuw per lening naast elkaar. Geen databasewijziging.
- **1.4.0** Te veel betaald gaat naar de open termijnen, oudste eerst, met een keuze voor het restant (volgende termijn, extra aflossing, terugstorten); hele ontvangst terugstorten kan ook; waarschuwing bij vooruitbetaalde rente na 30 juni van het volgende jaar (W-019). Herleidbaarheid: kolom "Betaald met" in het termijnschema en "Gebruikt voor" in de betalingshistorie, ook op de afdruk. Hulp staat rechts in de kop (W-023). Nieuwe pagina Versiegeschiedenis onder Hulp en via het versienummer, voor alle rollen, geanonimiseerd (W-024; inhoud in `js/ui/versies.js`). Onder Instellingen heet de lijst met opgeslagen gegevensversies nu Versiebeheer. Geen databasewijziging.
- **1.3.0** Annuïtair rekent zoals in de praktijk: vaste aflossing (hoofdsom gedeeld door het aantal termijnen) plus vaste rente over de helft van de hoofdsom (W-022). Nieuwe afspraak na een verstreken einddatum neemt de openstaande aflossing mee. Beheerder kan een gebruiker verwijderen; de naam blijft in het logboek (W-020; nieuwe tabel `kull_verwijderde_gebruikers`). Beginstand: de eerste termijn is één periode na de beginstand, niet op de beginstanddatum zelf. Herstel: waarschuwingen bij het herberekenen na een extra aflossing gingen verloren.
- **1.2.0** Wensformulier: iedere gebruiker kan een wens indienen, alleen beheerders zien ze, met een teller in het menu (W-006; nieuwe tabel `kull_wensen`). Datums alleen van 2000 tot en met 2200 (W-015). Hulp per scherm, bereikbaar via een vraagteken bij elke titel; menu "Werkinstructie" heet nu "Hulp" (W-016). De browser stelt in formulieren geen eerder getypte waarden meer voor, behalve bij inloggen (W-017). Eén lener per lening, gekozen uit een keuzelijst met zoekveld (W-018).
- **1.1.2** Browsers laden na een nieuwe versie meteen de nieuwe bestanden: de server zegt nu bij HTML, JavaScript en CSS dat de browser elke keer moet nagaan of er een nieuwere versie is (voorheen mocht de browser ze 7 dagen bewaren).
- **1.1.1** "Vrij aflossen" vervalt als aparte aflossingsvorm; het is opgegaan in aflossingsvrij (einddatum niet verplicht). Bestaande leningen met vrij aflossen worden automatisch aflossingsvrij.
- **1.1.0** Extra aflossing verlaagt de rente bij elke aflossingsvorm (F-23). Gedeeltelijke kwijtschelding of schenking (F-24). Einddatum niet nodig bij aflossingsvrij en bij annuïtair met vast termijnbedrag. Knoppen "testgegevens laden" en "alles leegmaken" alleen nog in de proefmodus. Per ontvangst zichtbaar wie hem invoerde en wijzigde, met een knop "Wijzigen". Laatste-beheerderregel in één schrijfslot. Bij een nieuwe lening wordt de eerste vervaldatum voorgesteld als einde van de maand. Versienummer in de app.
- **1.0.0** Eerste versie op kuparium.nl.

Mappen:

```
index.html            startpagina
.htaccess             beveiligingskoppen voor Apache en LiteSpeed
css/app.css           opmaak, inclusief afdrukstijl
js/app.js             opstarten, navigatie, opslaan
js/config.js          proefmodus of server
js/engine/            rekenkern (geen scherm, geen opslag)
js/opslag/            lokale opslag en server
js/ui/                schermen
js/vendor/            QR-encoder
js/testdata.js        fictieve testgegevens
api/index.php         API (enige bereikbare PHP-bestand)
api/lib/              kern en TOTP
api/config.voorbeeld.php  voorbeeld voor api/config.php
tests/                geautomatiseerde tests
```
