# Acceptatie in de testomgeving: Kuparium 1.5.0

Controles met de hand in test.kuparium.nl, als aanvulling op testrapport-1.5.0.md. Zonder echte gegevens: alle controles met de hand gebeuren op de fictieve testgegevens; alleen de vergelijking met productie (W-011) gebruikt een tijdelijke kopie, en daarvan staan hier alleen de uitslagen.

## 6 december 2026

- [x] W-011: op dat moment stond het extra wachtwoord van de hoster nog op de testsite (zonder wachtwoord melding 401); volgens besluit van 06-12-2026 wordt het verwijderd, de testsite krijgt dezelfde toegang als productie.
- [x] W-011: oranje balk TESTOMGEVING op het inlogscherm en na inloggen; titel "Kuparium TEST".
- [x] W-011: versie 1.5.0 in de test, 1.4.0 op productie.
- [x] W-011: eigen testaccount met de rol beheerder, ingelogd met tweestapsverificatie.
- [x] W-011: back-up van productie teruggezet in de test.
- [x] W-011: vergelijking met tests/acceptatie/vergelijk_omgevingen.js op peildatum 06-12-2026 tussen productie en een teruggezette kopie in de test: controlegetallen van de gegevens, van de uitkomsten per lening en van Aandacht nodig aan beide kanten gelijk. Geen verschillen, zoals verwacht: 1.5.0 verandert de rekenkern niet. (Aantallen en bedragen bewust niet vermeld: geen echte gegevens in de repository.)
- [ ] Overige controles met de hand uit testrapport-1.5.0.md, onderdeel "Met de hand te controleren".
- [ ] Akkoord van de gebruiker voor uitrol naar productie.
