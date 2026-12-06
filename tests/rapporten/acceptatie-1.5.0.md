# Acceptatie in de testomgeving: Kuparium 1.5.0

Controles met de hand in test.kuparium.nl, als aanvulling op testrapport-1.5.0.md. Zonder echte gegevens: alle controles met de hand gebeuren op de fictieve testgegevens; alleen de vergelijking met productie (W-011) gebruikt een tijdelijke kopie, en daarvan staan hier alleen de uitslagen.

## 6 december 2026

- [x] W-011: op dat moment stond het extra wachtwoord van de hoster nog op de testsite (zonder wachtwoord melding 401); volgens besluit van 06-12-2026 wordt het verwijderd, de testsite krijgt dezelfde toegang als productie.
- [x] W-011: oranje balk TESTOMGEVING op het inlogscherm en na inloggen; titel "Kuparium TEST".
- [x] W-011: versie 1.5.0 in de test, 1.4.0 op productie.
- [x] W-011: eigen testaccount met de rol beheerder, ingelogd met tweestapsverificatie.
- [x] W-011: back-up van productie teruggezet in de test.
- [x] W-011: vergelijking met tests/acceptatie/vergelijk_omgevingen.js op peildatum 06-12-2026 tussen productie en een teruggezette kopie in de test: controlegetallen van de gegevens, van de uitkomsten per lening en van Aandacht nodig aan beide kanten gelijk. Geen verschillen, zoals verwacht: 1.5.0 verandert de rekenkern niet. (Aantallen en bedragen bewust niet vermeld: geen echte gegevens in de repository.)

Controles met de hand op de fictieve testgegevens (teruggezet in de test op 06-12-2026), door Claude in Chrome:

- [x] F-01, F-06: nieuwe lening L-009 aangemaakt (BV, notariële akte, lineair per maand, 12.000 tegen 3%, 01-02-2026 tot en met 31-01-2028); alle velden staan op de leningkaart; 24 termijnen met 500,00 aflossing en rente 30,00, 28,75, 27,50 enzovoort (nagerekend).
- [x] F-02: de lener van L-007 heeft nu ook L-009; beide leningen staan bij die lener.
- [x] F-03: L-007 (afgelost) staat niet in het standaardoverzicht van Leningen en wel bij het filter Afgelost.
- [x] F-05: link met javascript: geweigerd met de melding dat de link met http:// of https:// moet beginnen; een https-link wordt opgeslagen en opent in een nieuw tabblad (noopener).
- [x] F-07: L-004 (aflossingsvrij, per jaar, 2%): jaarlijkse rente 160,00 over 8.000; na de extra aflossing van 1.000 op 15-06-2026 blijft de lopende termijn gelijk en is de rente vanaf de volgende termijn 140,00 (nagerekend, past bij W-001).
- [x] F-11: in het ontvangstformulier wordt een bekende IBAN, ook in kleine letters, herkend en de lener voorgesteld (niet opgeslagen).
- [x] F-14: op het Overzicht tellen de saldi per geldgever op tot het totaal, en de saldi per lening tot de saldi per geldgever (nagerekend vóór het aanmaken van L-009).
- [x] F-15, F-16: L-009 toont 9 termijnen in achterstand (28-02 tot en met 31-10, samen 4.725,00, nagerekend) en de termijn van 30-11 als nog niet ontvangen.
- [x] F-17: renteherziening van L-008 op 01-01-2027 staat als Ter info onder Aandacht nodig.
- [x] F-18 (scherm): jaaroverzicht 2026 per geldgever toont L-009 met nieuw verstrekt 12.000,00 en saldo 31 december 12.000,00; knoppen voor PDF en CSV aanwezig.
- [x] F-20: keuze Jaaroverzicht per lener aanwezig.
- [x] W-003: op productie staan onder Instellingen geen knoppen voor testgegevens of leegmaken.
- [x] W-013: bij een start op 01-02 per maand wordt de eerste vervaldatum voorgesteld als 28-02.

Nog met de hand door de gebruiker (vragen een download, een afdrukvenster, een ander apparaat of de echte maandverwerking):

- [ ] F-18, F-19, N-05: jaaroverzicht en leningkaart echt als PDF opslaan en de CSV openen.
- [ ] F-22: inloggen vanaf een andere computer of telefoon.
- [ ] N-03: back-up op een tweede, losse plek bewaren.
- [ ] N-06: tijd van de eerste echte maandverwerking noteren.
- [ ] W-017: in Chrome nagaan dat een bedragveld geen eerder getypte waarden voorstelt.
- [ ] Akkoord van de gebruiker voor uitrol naar productie.
