# Testrapport Kuparium 1.5.0

Gedraaid op 2026-12-06 21:38 UTC, commit 49c4b54, testplan voor versie 1.5.0.

**Uitslag: GESLAAGD**

| Suite | Geslaagd | Totaal |
|---|---|---|
| Rekenkern | 58 | 58 |
| API | 78 | 78 |
| Aanvalstests (lokaal) | 46 | 46 |
| Rechten per rol (API en schermen) | 73 | 73 |
| Schermen (proefmodus) | 63 | 63 |
| **Samen** | **318** | **318** |

## Per eis

| Eis | Omschrijving | Status | Automatisch | Uitslag |
|---|---|---|---|---|
| F-01 | Eén register van alle leningen met de afspraken (Must) | gebouwd | 3 van 3 | geslaagd |
| F-02 | Lener één keer vastgelegd, kan meer leningen hebben (Must) | gebouwd | 2 van 2 | geslaagd |
| F-03 | Status per lening; afgeloste leningen niet in het standaardoverzicht (Must) | gebouwd | 1 van 1 | geslaagd |
| F-04 | Wijzigingen in afspraken met ingangsdatum, historie zichtbaar (Should) | gebouwd | 5 van 5 | geslaagd |
| F-05 | Koppeling naar contract en map (Should) | gebouwd |  | alleen met de hand |
| F-06 | Verwachte termijnen per lening: datum, rente, aflossing (Must) | gebouwd | 4 van 4 | geslaagd |
| F-07 | Frequenties week, maand, kwartaal, jaar; vormen annuïtair, lineair, aflossingsvrij (Must) | deels | 4 van 4 | geslaagd |
| F-08 | Ontvangsten met de hand invoeren met controles (Must) | gebouwd | 6 van 6 | geslaagd |
| F-09 | Waarschuwing bij dubbele invoer (Must) | gebouwd | 2 van 2 | geslaagd |
| F-10 | Mutaties uit een bankexport inlezen (Could) | gepland, zie W-004 |  | gepland |
| F-11 | Bekende tegenrekeningen per lener als hulp bij invoer (Should) | gebouwd | 1 van 1 | geslaagd |
| F-12 | Ontvangst gelijk aan termijn wordt verdeeld, afwijking gesignaleerd (Must) | gebouwd | 4 van 4 | geslaagd |
| F-13 | Eén betaling verdelen over meer leningen van dezelfde lener (Should) | gebouwd | 1 van 1 | geslaagd |
| F-14 | Saldo per lening, lener, geldgever en totaal (Must) | gebouwd | 2 van 2 | geslaagd |
| F-15 | Afwijkingen signaleren; achterstand na een maand (Must) | gebouwd | 2 van 2 | geslaagd |
| F-16 | Overzicht "aandacht nodig" met verschil in euro (Must) | gebouwd | 3 van 3 | geslaagd |
| F-17 | Signalering van naderende renteherzienings- en einddata (Could) | gebouwd |  | alleen met de hand |
| F-18 | Jaaroverzicht per geldgever voor de accountant (Must) | gebouwd | 3 van 3 | geslaagd |
| F-19 | Afdrukbare leningkaart (Must) | gebouwd | 2 van 2 | geslaagd |
| F-20 | Jaaroverzicht per lener (Should) | gebouwd | 1 van 1 | geslaagd |
| F-21 | Rollen beheerder, eigenaar (bewerken), lezer (Must) | gebouwd | 126 van 126 | geslaagd |
| F-22 | Online te gebruiken vanaf elke computer (Must) | gebouwd |  | alleen met de hand |
| F-23 | Extra aflossing verlaagt de rente bij elke aflossingsvorm (Must) | gebouwd, zie W-001 | 5 van 5 | geslaagd |
| F-24 | Gedeeltelijke kwijtschelding of schenking (Should) | gebouwd, zie W-002 | 3 van 3 | geslaagd |
| N-01 | Alleen benoemde personen met een eigen account (Must) | gebouwd | 55 van 55 | geslaagd |
| N-02 | Tweestapsverificatie op alle accounts (Must) | gebouwd | 7 van 7 | geslaagd |
| N-03 | Eerdere stand terugzetten, plus kopie op een tweede plek (Must) | gebouwd | 7 van 7 | geslaagd |
| N-04 | Rekenregels beschermd tegen per ongeluk overschrijven (Must) | gebouwd | 6 van 6 | geslaagd |
| N-05 | Overzicht per lening en per geldgever naar PDF of papier (Must) | gebouwd | 1 van 1 | geslaagd |
| N-06 | Maandelijkse verwerking binnen ongeveer een uur (Should) | gebouwd |  | alleen met de hand |
| N-07 | Werkinstructie (Must) | gebouwd | 1 van 1 | geslaagd |
| N-08 | Bewaren zolang de fiscale bewaarplicht vraagt (Must) | gepland, zie W-012 |  | gepland |
| S-01 | Beveiliging: sessies, CSRF, blokkade, wachtwoordregels, logboek, https (startprompt) | gebouwd | 74 van 74 | geslaagd |
| S-02 | API weigert ongeldige verzoeken en houdt gegevens consistent | gebouwd | 6 van 6 | geslaagd |
| S-03 | Schermen zonder JavaScript-fouten, versienummer zichtbaar | gebouwd | 2 van 2 | geslaagd |
| W-001 | Extra aflossing verlaagt de rente bij elke vorm | gebouwd | 5 van 5 | geslaagd |
| W-002 | Gedeeltelijke kwijtschelding of schenking | gebouwd | 5 van 5 | geslaagd |
| W-003 | Testknoppen alleen in proefmodus en testomgeving | gebouwd | 1 van 1 | geslaagd |
| W-004 | Afschrift inlezen (camt.053) | gepland |  | gepland |
| W-005 | Einddatum niet altijd verplicht | gebouwd | 6 van 6 | geslaagd |
| W-006 | Wensformulier | gebouwd | 18 van 18 | geslaagd |
| W-007 | E-mail bij verdacht inloggen | gepland |  | gepland |
| W-008 | Altijd minstens één beheerder | gebouwd | 2 van 2 | geslaagd |
| W-009 | Goed bruikbaar op een telefoon | gepland |  | gepland |
| W-010 | Wie een ontvangst invoerde en wijzigde | gebouwd | 3 van 3 | geslaagd |
| W-011 | Testomgeving en vaste werkwijze voor uitrollen | gebouwd | 14 van 14 | geslaagd |
| W-012 | AVG, cookies en bewaartermijnen | gepland |  | gepland |
| W-013 | Termijnen standaard aan het einde van de maand | gebouwd | 2 van 2 | geslaagd |
| W-014 | Vrij aflossen opgegaan in aflossingsvrij | gebouwd | 6 van 6 | geslaagd |
| W-015 | Alleen datums van 2000 tot en met 2200 | gebouwd | 4 van 4 | geslaagd |
| W-016 | Hulp bij alle schermen | gebouwd | 13 van 13 | geslaagd |
| W-017 | Geen browsersuggesties in formulieren | gebouwd | 1 van 1 | geslaagd |
| W-018 | Eén lener per lening uit een keuzelijst | gebouwd | 6 van 6 | geslaagd |
| W-019 | Te veel betaald verdelen over volgende termijnen | gebouwd | 14 van 14 | geslaagd |
| W-020 | Gebruiker verwijderen door de beheerder | gebouwd | 10 van 10 | geslaagd |
| W-021 | Lening verwijderen, ook met ontvangsten | vervallen |  | vervallen |
| W-022 | Annuïtair zoals in de praktijk | gebouwd | 8 van 8 | geslaagd |
| W-023 | Hulp rechts bovenin | gebouwd | 3 van 3 | geslaagd |
| W-024 | Versiegeschiedenis onder Hulp | gebouwd | 5 van 5 | geslaagd |
| W-025 | Sessie verlopen: gegevens afschermen, invoer niet kwijt | gepland |  | gepland |
| W-026 | Annuïtair als echte annuïteit tonen | te beoordelen |  | te beoordelen |
| W-027 | Totalen boven de tabel Leningen | te beoordelen |  | te beoordelen |
| W-028 | Overzicht als dashboard | te beoordelen |  | te beoordelen |
| W-029 | Bedrag van de acties op het Overzicht | te beoordelen |  | te beoordelen |
| W-030 | IBAN alleen na een vraag aan een lener toevoegen | gepland |  | gepland |
| W-031 | Datamutaties in plaats van Versiebeheer | gepland |  | gepland |

## Met de hand te controleren

Vink af in de testomgeving voordat de versie naar productie gaat.

- [ ] F-01: Nieuwe lening aanmaken met alle velden (lener, geldgever, soort contract, hoofdsom, ingangs- en einddatum, rente, frequentie, aflossingsvorm) en ze terugzien op de leningkaart.
- [ ] F-02: Twee leningen aan dezelfde lener koppelen; beide staan bij die lener onder Leners.
- [ ] F-03: Een lening op afgelost zetten: hij verdwijnt uit het standaardoverzicht van Leningen en blijft vindbaar met het filter.
- [ ] F-05: Link naar contract en map invullen; de link opent. Een link met javascript: wordt geweigerd (ook getest in de XSS-test in de browser).
- [ ] F-07: Lening met jaarlijkse termijnen aanmaken en het schema op de leningkaart narekenen.
- [ ] F-11: Ontvangst invoeren met een bekende IBAN: de lener wordt voorgesteld.
- [ ] F-14: Op het Overzicht tellen de saldi per geldgever op tot het totaal.
- [ ] F-17: In de testgegevens staat een renteherziening binnenkort: die verschijnt als "Ter info" onder Aandacht nodig.
- [ ] F-18: Jaaroverzicht als PDF en CSV downloaden en openen.
- [ ] F-19: Leningkaart afdrukken (afdrukvoorbeeld).
- [ ] F-22: Productie en test openen vanaf een andere computer of telefoon en inloggen.
- [ ] N-03: Back-up downloaden en op een tweede, losse plek bewaren.
- [ ] N-05: Jaaroverzicht en leningkaart als PDF opslaan via afdrukken.
- [ ] N-06: Bij de eerste echte maandverwerking de tijd noteren.
- [ ] W-003: Op productie onder Instellingen: geen knoppen "Fictieve testgegevens laden" en "Alles leegmaken".
- [ ] W-011: Testomgeving: oranje balk, versie van de nieuwe app rechtsboven, inloggen met een eigen testaccount.
- [ ] W-011: Back-up van productie terugzetten in de test en tests/acceptatie/vergelijk_omgevingen.js in beide omgevingen draaien: alle controlegetallen gelijk, behalve waar de Versiegeschiedenis een verschil verklaart.
- [ ] W-017: In Chrome nagaan dat bij een bedragveld geen eerder getypte waarden verschijnen.

## Bekende beperkingen en opmerkingen

- F-07: Jaarlijkse termijnen hebben geen eigen rekentest (alleen het voorstel voor de eerste vervaldatum). Vrij aflossen is opgegaan in aflossingsvrij (W-014).
- F-11: Wordt aangepast door W-030 (alleen na een vraag toevoegen).
- F-20: Getest binnen de test "testdata: signalen ..."; de naam van die test noemt het niet.
- F-21: Sinds 06-12-2026 met een eigen suite (tests/rollen_test.mjs): per rol elke handeling die niet mag, via de API en in de schermen, ook geforceerd vanuit de browser.
- N-03: Wordt omgebouwd door W-031 (Datamutaties).

## Tests zonder gekoppelde eis

Geen.

