# Acceptatie en uitrol: Kuparium 2.0.0

Controles met de hand in test.kuparium.nl en op productie, als aanvulling op testrapport-2.0.0.md (431 van 431 geautomatiseerde controles goed). Zonder echte gegevens: aantallen, bedragen en namen van productie staan hier bewust niet, alleen de uitslagen.

## Testomgeving, 7 december 2026

- [x] Omzetting van Versiebeheer naar Datamutaties op MariaDB in de test: alle versies omgezet, oudste eerst, met "vóór 2.0.0" als app-versie.
- [x] Omzetting nagespeeld op een kopie van de productiegeschiedenis (lokaal, SQLite): alle versies omgezet, de stand na de laatste versie is precies gelijk aan de huidige stand.
- [x] Nieuwe versie controleren met een back-up van productie gemaakt met 1.5.0: geen enkele lening met een verschil. Zoals verwacht: 2.0.0 verandert de rekenkern niet.
- [x] W-004: fictief camt.053-afschrift (januari 2026, twee eigen rekeningen) ingelezen; betalingen te beoordelen per rekening, voorstel met reden, koppelen, opslaan, geen lening en later beslissen.
- [x] W-004 testbevindingen T-01 tot en met T-06 opgelost en door de gebruiker hertest en goed bevonden (zie claude/w-004-afschrift-inlezen.md in het project).
- [x] W-030 en W-031: eigen rekeningen en onthouden IBAN's onder Instellingen; IBAN pas na een vraag bij een lener.
- [x] W-025 (sessie): na 10 minuten zonder activiteit uitgelogd.
- [ ] V-14, B-13: een echt afschrift van de bank inlezen. Uitgesteld door de gebruiker; volgt na de uitrol.

## Uitrol naar productie, 7 december 2026

Akkoord van de gebruiker: "Zet maar live!".

Vooraf:

- [x] Databasedump van productie gemaakt in Plesk en een back-up uit de app gedownload; beide bewaard door de gebruiker.
- [x] Geen wijziging op productie tussen de back-up en de uitrol (aantal versies ongewijzigd).
- [x] Terugdraaipakket 1.5.0 klaar (commit 25f38d9).

Uitrol: pakket van commit c8b9d72 geüpload in httpdocs, uitgepakt met bestaande bestanden vervangen, pakket daarna verwijderd.

Na de uitrol, zonder inloggen:

- [x] Alle app-bestanden op productie hebben dezelfde SHA-256 als commit c8b9d72; daarmee ook js/versie.js met 2.0.0.
- [x] Kopregels: noindex, no-cache, Content-Security-Policy, X-Frame-Options DENY en precies één Strict-Transport-Security.
- [x] README.md, tests en api/config.voorbeeld.php geven 404; api/lib geeft 403.

Na de uitrol, ingelogd als beheerder met tweestapsverificatie:

- [x] De omzetting is bij het eerste laden gelukt: Datamutaties toont alle versies als "Omgezet uit Versiebeheer" met "vóór 2.0.0", de laatste als huidig.
- [x] Rechtsboven staat v2.0.0; Versiegeschiedenis toont 2.0.0 met datum 07-12-2026.
- [x] Overzicht: totaal uitstaand, saldo per geldgever en aantal lopende leningen zijn gelijk aan de back-up van 1.5.0 van dezelfde dag.

Nog open:

- [ ] V-14, B-13: echt afschrift inlezen op productie, met de gebruiker.
- [ ] Testomgeving opruimen: fictieve gegevens terug en bewaarde afschriften verwijderen.
