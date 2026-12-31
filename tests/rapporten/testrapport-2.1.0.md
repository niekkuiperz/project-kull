# Testrapport Kuparium 2.1.0

Gedraaid op 2026-12-31 14:31 UTC, commit 8909a55, testplan voor versie 2.1.0.

**Uitslag: GESLAAGD**

| Suite | Geslaagd | Totaal |
|---|---|---|
| Rekenkern | 121 | 121 |
| Datamutaties (W-031) | 23 | 23 |
| API | 111 | 111 |
| Aanvalstests (lokaal) | 46 | 46 |
| Sessie (W-025) | 5 | 5 |
| Rechten per rol (API en schermen) | 73 | 73 |
| Schermen (proefmodus) | 107 | 107 |
| **Samen** | **486** | **486** |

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
| N-03 | Eerdere stand terugzetten, plus kopie op een tweede plek (Must) | gebouwd | 10 van 10 | geslaagd |
| N-04 | Rekenregels beschermd tegen per ongeluk overschrijven (Must) | gebouwd | 6 van 6 | geslaagd |
| N-05 | Overzicht per lening en per geldgever naar PDF of papier (Must) | gebouwd | 1 van 1 | geslaagd |
| N-06 | Maandelijkse verwerking binnen ongeveer een uur (Should) | gebouwd |  | alleen met de hand |
| N-07 | Werkinstructie (Must) | gebouwd | 1 van 1 | geslaagd |
| N-08 | Bewaren zolang de fiscale bewaarplicht vraagt (Must) | gepland, zie W-012 |  | gepland |
| S-01 | Beveiliging: sessies, CSRF, blokkade, wachtwoordregels, logboek, https (startprompt) | gebouwd | 74 van 74 | geslaagd |
| S-02 | API weigert ongeldige verzoeken en houdt gegevens consistent | gebouwd | 7 van 7 | geslaagd |
| S-03 | Schermen zonder JavaScript-fouten, versienummer zichtbaar | gebouwd | 2 van 2 | geslaagd |
| W-001 | Extra aflossing verlaagt de rente bij elke vorm | gebouwd | 5 van 5 | geslaagd |
| W-002 | Gedeeltelijke kwijtschelding of schenking | gebouwd | 5 van 5 | geslaagd |
| W-003 | Testknoppen alleen in proefmodus en testomgeving | gebouwd | 1 van 1 | geslaagd |
| W-004 | Afschrift inlezen (camt.053) | gebouwd | 64 van 64 | geslaagd |
| W-005 | Einddatum niet altijd verplicht | gebouwd | 12 van 12 | geslaagd |
| W-006 | Wensformulier | gebouwd | 18 van 18 | geslaagd |
| W-007 | E-mail bij verdacht inloggen | gepland |  | gepland |
| W-008 | Altijd minstens één beheerder | gebouwd | 2 van 2 | geslaagd |
| W-009 | Goed bruikbaar op een telefoon | gepland |  | gepland |
| W-010 | Wie een ontvangst invoerde en wijzigde | gebouwd | 3 van 3 | geslaagd |
| W-011 | Testomgeving en vaste werkwijze voor uitrollen | gebouwd | 16 van 16 | geslaagd |
| W-012 | AVG, cookies en bewaartermijnen | gepland |  | gepland |
| W-013 | Termijnen standaard aan het einde van de maand | gebouwd | 2 van 2 | geslaagd |
| W-014 | Vrij aflossen opgegaan in aflossingsvrij | gebouwd | 6 van 6 | geslaagd |
| W-015 | Alleen datums van 2000 tot en met 2200 | gebouwd | 4 van 4 | geslaagd |
| W-016 | Hulp bij alle schermen | gebouwd | 13 van 13 | geslaagd |
| W-017 | Geen browsersuggesties in formulieren | gebouwd | 1 van 1 | geslaagd |
| W-018 | Eén lener per lening uit een keuzelijst | gebouwd | 9 van 9 | geslaagd |
| W-019 | Te veel betaald verdelen over volgende termijnen | gebouwd | 14 van 14 | geslaagd |
| W-020 | Gebruiker verwijderen door de beheerder | gebouwd | 11 van 11 | geslaagd |
| W-021 | Lening verwijderen, ook met ontvangsten | vervallen |  | vervallen |
| W-022 | Annuïtair zoals in de praktijk | gebouwd | 8 van 8 | geslaagd |
| W-023 | Hulp rechts bovenin | gebouwd | 3 van 3 | geslaagd |
| W-024 | Versiegeschiedenis onder Hulp | gebouwd | 4 van 4 | geslaagd |
| W-025 | Sessie verlopen: gegevens afschermen, invoer niet kwijt | deels | 5 van 5 | geslaagd |
| W-026 | Vergelijking met een echte annuïteit tonen | gebouwd | 21 van 21 | geslaagd |
| W-027 | Totalen boven de tabel Leningen | te beoordelen |  | te beoordelen |
| W-028 | Overzicht als dashboard | te beoordelen |  | te beoordelen |
| W-029 | Bedrag van de acties op het Overzicht | te beoordelen |  | te beoordelen |
| W-030 | IBAN alleen na een vraag aan een lener toevoegen | gebouwd | 6 van 6 | geslaagd |
| W-031 | Datamutaties in plaats van Versiebeheer | gebouwd | 39 van 39 | geslaagd |
| W-033 | Lineair met een vaste aflossing per termijn | gebouwd | 8 van 8 | geslaagd |
| W-034 | Wijziging naar lineair of annuïtair alleen met een eigen einddatum of vast bedrag | gebouwd | 9 van 9 | geslaagd |
| W-035 | Annuïtair eenvoudig en Annuïtair standaard | gebouwd | 11 van 11 | geslaagd |
| W-036 | Alleen geldige combinaties in de formulieren; bestaande gegevens nalopen | gebouwd | 6 van 6 | geslaagd |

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
- [ ] W-004: Op de testomgeving de echte zip van beide rekeningen inlezen (nooit in de repository) en per rekening beoordelen hoe vaak het voorstel klopte.
- [ ] W-004: W-004/V-14: op alle echte bestanden nagaan dat het kenmerk van de bank per rekening uniek is over de tijd (kenmerken tellen, geen namen of bedragen noteren).
- [ ] W-004: Op de testomgeving een dagafschrift inlezen, op een andere computer verder nalopen zonder de zip opnieuw te kiezen.
- [ ] W-004: Hertest testbevindingen W-004/T-01 tot en met T-06 (07-12-2026), op de testomgeving met het fictieve testbestand test-camt053-januari-2026.zip. Voorbereiding: Ctrl+F5; Instellingen, Alles leegmaken, Fictieve testgegevens laden; bij de geldgevers de eigen rekeningen NL00TEST0000000901 (Privé) en NL00TEST0000000902 (BV) invullen; onder Afschrift inlezen, Beheer, Bewaarde afschriften verwijderen; dan Afschriften toevoegen met de zip.
- [ ] W-004: T-03: na het toevoegen een korte melding per rekening (6 en 5 nieuwe betalingen), een kaart per rekening (ingelezen tot nog niets, afschriften sluiten aan), tabbladen Te beoordelen (11) en Afgehandeld, links de lijst met eerst Privé en dan BV, de bovenste betaling geopend en gemarkeerd; zonder uitleg te begrijpen; op een smal scherm staan lijst en betaling onder elkaar.
- [ ] W-004: T-01: bij de eerste betaling (Fam. Jansen, 02-01-2026, € 250,00) is het voorstel al ingevoerd, de hoofdknop Koppelen aan ontvangst van 01-01-2026, Toch een nieuwe ontvangst maken een gewone knop, het formulier ingeklapt, het vinkje IBAN onthouden direct onder Geen lening, Later beslissen los rechts. Koppelen maakt geen tweede ontvangst (onder Afgehandeld: gekoppeld).
- [ ] W-004: T-06: een lagere betaling kiezen (Stichting Voorbeeld, 05-01-2026) en Later beslissen: daarna opent de bovenste betaling die niet op later staat (Fam. Bakker, 02-01-2026), niet de betaling eronder. Privé blijft de hele tijd boven BV staan, ook tijdens het afhandelen van de BV-betalingen.
- [ ] W-004: T-02: bij Fam. Jansen, 08-01-2026, € 500,00 (Extra aflossing) staat in de kolom Termijn rond deze datum: termijn 01-01-2026, € 250,00, rente € 41,67, aflossing € 208,33, al voldaan, en de eerstvolgende open termijn 01-12-2026 (de fictieve testgegevens hebben ontvangsten tot en met november).
- [ ] W-004: T-05: bij K. Peters, 07-01-2026, € 1.000,00 (Aflossing L-007) geen voorstel maar Kies zelf, met als reden dat L-007 al afgelost is; zonder het vinkje Toon ook afgeloste leningen staat L-007 niet in de lijst (melding geen lopende lening), met het vinkje wel, en na weer uitzetten is hij weg.
- [ ] W-004: T-04: bij K. Peters met het vinkje aan en L-007 gekozen de vraag Deze IBAN staat nog niet bij K. Peters. Toevoegen?: de vraag binnen het kader, de keuzerondjes op gewone maat links naast hun tekst, elke keuze op een eigen regel. Zelfde controle bij Invoer, Ontvangst invoeren met een onbekende IBAN.
- [ ] W-004: Na de hertest: Instellingen, Alles leegmaken, Fictieve testgegevens laden, en onder Afschrift inlezen, Beheer, Bewaarde afschriften verwijderen.
- [ ] W-011: Testomgeving: oranje balk, versie van de nieuwe app rechtsboven, inloggen met een eigen testaccount.
- [ ] W-011: Back-up van productie terugzetten in de test en tests/acceptatie/vergelijk_omgevingen.js in beide omgevingen draaien: alle controlegetallen gelijk, behalve waar de Versiegeschiedenis een verschil verklaart.
- [ ] W-011: Direct na de vergelijking de testomgeving opnieuw laden met de fictieve testgegevens (Instellingen, Alles leegmaken, dan Fictieve testgegevens laden) en nagaan dat er geen echte leners of leningen meer staan. Alle andere controles met de hand gebeuren daarna op de fictieve testgegevens. Let op: de teruggezette kopie blijft in de datamutaties van de testdatabase staan; zie README, Opruimen.
- [ ] W-017: In Chrome nagaan dat bij een bedragveld geen eerder getypte waarden verschijnen.
- [ ] W-025: Op de testomgeving 10 minuten niets doen: gegevens verdwijnen van het scherm en het inlogscherm verschijnt; ook na slaapstand van de computer.
- [ ] W-026: Invoer: proefmodus, Fictieve testgegevens laden; Leningen, vinkje Vergelijk met echte annuïteit aan. Verwacht: bij Annuïtair eenvoudig drie extra kolommen (rente dit jaar, rente dit jaar annuïtair, afgeleide rente); bij andere vormen leeg; saldi in de tabel ongewijzigd.
- [ ] W-026: Invoer: leningkaart van een lening met Annuïtair eenvoudig, schakelaar Toon echte annuïteit aan en uit, daarna Afdrukken of PDF. Verwacht: blok Vergelijking met echte annuïteit met de afgeleide rente en per jaar rente, aflossing en saldo; kolommen annuïtair alleen met de schakelaar aan; op de afdruk alleen met de schakelaar aan.
- [ ] W-026: Invoer: nieuwe fictieve lening 50.000, 10%, per maand, ingangsdatum 1-1-2026, eerste vervaldatum 31-1-2026, einddatum 31-12-2030, Annuïtair eenvoudig. Verwacht op de leningkaart: afgeleide rente 9,15% per jaar (effectief 9,55%); rente annuïtair per jaar 4.236,07, 3.447,02, 2.582,63, 1.635,72 en 598,36; totale rente beide 12.499,80.
- [ ] W-026: Op de testomgeving met een kopie van productie (alleen in de browser): per lening met Annuïtair eenvoudig nagaan dat de afgeleide rente plausibel is, vooral bij leningen met een beginstand.
- [ ] W-031: Op de testomgeving een kopie van productie terugzetten en controleren dat de eenmalige omzetting slaagt: Datamutaties toont de oude versies met hun nummer, tijd en naam; Nieuwe versie controleren geeft geen onverklaarde verschillen.
- [ ] W-031: Op productie na de uitrol: de omzetting is gelukt (logboek: versies omgezet naar datamutaties) en de oude tabel kull_versies staat er nog; pas na controle verwijderen (aparte stap, niet in 2.0.0).
- [ ] W-033: Invoer: nieuwe fictieve lening 10.500, 6%, per maand, ingangsdatum 1-1-2026, eerste vervaldatum 1-2-2026, Lineair, Aflossing per termijn 1.000, geen einddatum; Schema berekenen. Verwacht: 11 termijnen; eerste termijn 1-2-2026 met 52,50 rente en 1.000,00 aflossing; laatste termijn 1-12-2026 met 2,50 rente en 500,00 aflossing; totale rente 302,50.
- [ ] W-033: Invoer: dezelfde lening met een einddatum 1-12-2026 en zonder aflossing per termijn. Verwacht: 11 termijnen van 954,55 aflossing, de laatste 954,50 (zoals vóór 2.1.0).
- [ ] W-034: Invoer: fictieve aflossingsvrije lening 12.000, 6%, per maand, zonder einddatum; Wijziging toevoegen per 1-6-2026, nieuwe aflossingsvorm Lineair, zonder einddatum. Verwacht: melding dat de wijziging een eigen nieuwe einddatum nodig heeft; de wijziging wordt niet toegevoegd.
- [ ] W-034: Invoer: dezelfde wijziging met nieuwe einddatum 1-6-2027; Opslaan. Verwacht: vanaf 1-7-2026 twaalf termijnen met 1.000,00 aflossing en 60,00, 55,00, 50,00 enzovoort rente.
- [ ] W-035: Invoer: leningen en leningkaarten van bestaande annuïtaire leningen bekijken. Verwacht: vorm heet Annuïtair eenvoudig; schema, saldo en meldingen ongewijzigd ten opzichte van 2.0.0 (Nieuwe versie controleren: 0 leningen met verschil).
- [ ] W-035: Invoer: nieuwe fictieve lening 50.000, 10%, per maand, ingangsdatum 1-1-2026, eerste vervaldatum 1-2-2026, einddatum 1-1-2031, Annuïtair standaard; Schema berekenen. Verwacht: 60 termijnen; eerste termijn 1.062,35 met 416,67 rente en 645,68 aflossing; de rente daalt per termijn.
- [ ] W-036: Invoer: nieuwe lening; aflossingsvorm achtereenvolgens Aflossingsvrij, Lineair (met en zonder aflossing per termijn, met en zonder einddatum), Annuïtair eenvoudig en Annuïtair standaard. Verwacht: bij aflossingsvrij is het vaste termijnbedrag grijs; bij lineair wordt de einddatum grijs zodra er een aflossing per termijn staat en andersom; elk grijs veld heeft een korte uitleg.
- [ ] W-036: Vóór de uitrol (eis gebruiker 30-12-2026): op een verse back-up van productie node tests/acceptatie/controleer_combinaties.mjs draaien (alleen leningnummers en soort fout, geen namen of bedragen). Verwacht: 0 fouten. Elke gevonden lening eerst herstellen in de app op productie (huidige versie), daarna opnieuw controleren op een nieuwe back-up tot er 0 over zijn.

## Bekende beperkingen en opmerkingen

- F-07: Jaarlijkse termijnen hebben geen eigen rekentest (alleen het voorstel voor de eerste vervaldatum). Vrij aflossen is opgegaan in aflossingsvrij (W-014).
- F-11: Wordt aangepast door W-030 (alleen na een vraag toevoegen).
- F-20: Getest binnen de test "testdata: signalen ..."; de naam van die test noemt het niet.
- F-21: Sinds 06-12-2026 met een eigen suite (tests/rollen_test.mjs): per rol elke handeling die niet mag, via de API en in de schermen, ook geforceerd vanuit de browser.
- N-03: Wordt omgebouwd door W-031 (Datamutaties).
- W-025: In 2.0.0 alleen het sessiedeel (10 minuten, activiteit telt, afschermen bij verlopen); de concepten komen later (besluit 07-12-2026, W-004/V-19).
- W-026: Alleen bij Annuïtair eenvoudig (W-035/V-03). Beginstand: vanaf het beginsaldo (besluit W-026/V-01).

## Tests zonder gekoppelde eis

Geen.

