// Hulp: de werkinstructie (eis N-07), zodat iedereen de maandelijkse
// verwerking op dezelfde manier doet, plus uitleg per scherm (W-016). Elk
// scherm heeft een vraagteken bij de titel dat hier naar het juiste stuk
// springt (#/help?over=...).

import { esc } from './hulp.js';

// Uitleg per scherm. De sleutel komt overeen met "hulp" in de routes (app.js).
export const SCHERMEN = [
  ['overzicht', 'Overzicht', `
    <p>Het startscherm. Bovenaan staan tegels met het totaal uitstaande bedrag, het bedrag per geldgever, het aantal lopende leningen en het aantal punten waar actie nodig is.</p>
    <p><strong>Aandacht nodig</strong> somt op wat je moet bekijken: ontvangsten die je nog moet beoordelen, achterstanden en mogelijke dubbele invoer. Klik op de knop in een regel om er meteen naartoe te gaan.</p>
    <p><strong>Saldo per lener</strong> toont per lener het openstaande bedrag en het aantal lopende leningen.</p>`],
  ['invoer', 'Invoer (ontvangsten)', `
    <p>Hier voer je de betalingen in die op de bank zijn binnengekomen. Bovenaan kies je de maand; daaronder staan de ontvangsten van die maand, met wie ze invoerde en wie ze het laatst wijzigde.</p>
    <p><strong>Ontvangst invoeren:</strong> vul de datum van de bijschrijving en het bedrag in. Vul je het IBAN van de tegenrekening in, dan stelt de app de lener voor. Kies daarna de lening of leningen waar het geld bij hoort; betaalt iemand voor twee leningen tegelijk, verdeel het bedrag dan over beide.</p>
    <p><strong>Verwerking:</strong> past het bedrag precies bij de open termijn, dan verdeelt de app het zelf over rente en aflossing. Is het <strong>meer</strong>, dan gaat het naar de open termijnen, oudste eerst (eerst een achterstand, dan de volgende termijnen), en elke termijn die helemaal betaald is krijgt rente en aflossing volgens het schema. Voor wat overblijft kies je bij <em>Bij te veel betaald</em>: naar de volgende termijn (rente eerst), als extra aflossing, terugstorten, alles boven de eerste termijn als extra aflossing, of het hele bedrag terugstorten. Kies je niets, dan blijft het restant <em>te beoordelen</em>. Is het <strong>minder</strong> dan de oudste open termijn, dan komt de ontvangst bij <em>te beoordelen</em>; zet dan <em>zelf verdelen</em> aan en kies hoeveel rente en hoeveel aflossing het is (de app doet een voorstel, rente eerst).</p>
    <p><strong>Rente vooruit:</strong> vooruitbetaalde rente telt in het jaaroverzicht in het jaar van ontvangst. Dekt een vooruitbetaling termijnen na 30 juni van het volgende jaar, dan geeft de app een waarschuwing: bij een lening voor de eigen woning is die rente niet in één keer aftrekbaar.</p>
    <p><strong>IBAN toevoegen:</strong> staat de ingevulde IBAN nog niet bij de gekozen lener, dan vraagt de app of hij moet worden toegevoegd. Kies <em>niet toevoegen</em> als iemand eenmalig namens de lener betaalt. Staat de IBAN bij een andere lener, dan krijg je een waarschuwing met die naam.</p>
    <p><strong>Wijzigen of verwijderen:</strong> klik in de lijst op <em>Wijzigen</em>. Een datum in de toekomst kan niet. Bij een ontvangst uit een bankafschrift zijn datum, bedrag en IBAN niet te wijzigen (die komen van de bank); lener, lening en verdeling wel. Verwijder je zo'n ontvangst, dan wordt de bijschrijving bij het inlezen niet opnieuw aangeboden; opnieuw invoeren kan dan alleen met de hand.</p>
    <p>Bovenaan staat per eigen rekening tot welke datum het afschrift is ingelezen.</p>`],
  ['inlezen', 'Afschrift inlezen', `
    <p>Via <em>Invoer</em>, <em>Afschrift inlezen</em> lees je de afschriften van de bank in (de export camt.053), in plaats van elke ontvangst met de hand over te nemen. Alleen voor de rollen beheerder en bewerken.</p>
    <p><strong>Voorbereiding:</strong> zet onder <em>Instellingen</em> bij elke geldgever de eigen rekening(en). Download bij de bank de afschriften als camt.053 (een zip met per rekening per dag één afschrift).</p>
    <p><strong>Afschriften toevoegen:</strong> kies rechtsboven <em>Afschriften toevoegen (zip van de bank)</em>. Kuparium leest de zip in de browser en bewaart de afschriften tot alle betalingen erop beoordeeld zijn. Een korte melding per rekening zegt hoeveel betalingen nieuw zijn, en alleen als het zo is: hoeveel al afgehandeld waren (overgeslagen), hoeveel je eerder op later had gezet en hoeveel van vóór 1-1-2026 zijn (genegeerd, die zitten in het beginsaldo).</p>
    <p><strong>Per rekening</strong> zie je bovenaan tot welke datum is ingelezen, hoeveel betalingen nog te beoordelen zijn en of de afschriften op elkaar aansluiten. Ontbreekt er een afschrift, dan zie je een waarschuwing; je kunt verder, maar "ingelezen tot" komt niet voorbij het gat.</p>
    <p><strong>Te beoordelen:</strong> links de betalingen per rekening, oudste eerst, met een label met het voorstel. Alleen inkomende overboekingen worden aangeboden. Rechts de gekozen betaling: de gegevens van de bank (niet te wijzigen), het voorstel met de reden, de lener en de leningen. Per lening zie je de termijn rond de ontvangstdatum, met het bedrag, de verdeling over rente en aflossing en of die termijn al voldaan is; is hij voldaan, dan ook de eerstvolgende open termijn. De grote knop volgt het voorstel:</p>
    <ul>
      <li><em>Koppelen aan ontvangst van ...</em> als de betaling al met de hand is ingevoerd. Dan ontstaat er geen dubbele ontvangst. Echt twee keer betaald? Kies <em>Toch een nieuwe ontvangst maken</em>.</li>
      <li><em>Ontvangst opslaan</em> maakt de ontvangst, met de ontvangstdatum (valutadatum) als datum.</li>
      <li><em>Geen lening</em>, eventueel met "IBAN onthouden als geen lening".</li>
      <li><em>Later beslissen</em> laat de betaling staan; hij komt terug.</li>
    </ul>
    <p>Elke keuze wordt meteen apart opgeslagen en de volgende betaling gaat open. Er is geen knop om alles tegelijk te bevestigen. Wat bij te veel betaald moet gebeuren, staat onder <em>Meer opties</em>.</p>
    <p><strong>Later verder:</strong> bewaarde afschriften kun je later afmaken, ook op een andere computer, zonder de zip opnieuw te kiezen. Onder <em>Beheer</em> onderaan zie je per rekening hoeveel afschriften nog bewaard zijn; een beheerder kan ze daar verwijderen.</p>
    <p><strong>Afgehandeld:</strong> per rekening alle beslissingen, met wie en wanneer. Een "geen lening" kun je terugdraaien; de betaling komt dan terug zodra je het afschrift van die dag opnieuw inleest.</p>`],
  ['leningen', 'Leningen', `
    <p>De lijst met alle leningen, met lener, geldgever, aflossingsvorm, hoofdsom, rente en het huidige saldo. Filter bovenaan op status of geldgever. Klik op een lening voor de leningkaart.</p>
    <p>Met <em>Nieuwe lening</em> leg je een lening vast. Zie hieronder bij <em>Lening bewerken</em>.</p>
    <p><strong>Vergelijk met echte annuïteit:</strong> zet je dit vinkje aan, dan krijgen leningen met Annuïtair eenvoudig drie extra kolommen: de rente die dit jaar vervalt volgens het termijnschema, dezelfde termijnen verdeeld als echte annuïteit, en de afgeleide rente. Ter vergelijking; het telt nergens mee. Zie <em>Leningkaart</em> voor de uitleg.</p>`],
  ['lening-bewerken', 'Lening bewerken', `
    <p><strong>Partijen:</strong> elke lening heeft precies één lener. Typ in <em>Zoek lener</em> een deel van de naam om de keuzelijst te beperken. Leen je aan twee mensen samen, leg dan één lener vast met beide namen en beide rekeningnummers.</p>
    <p><strong>Afspraken:</strong> neem ze over uit het contract of de akte. Aflossingsvormen:</p>
    <ul>
      <li><strong>Annuïtair eenvoudig:</strong> elke termijn hetzelfde bedrag, berekend zoals in de praktijk: de aflossing per termijn is de hoofdsom gedeeld door het aantal termijnen, en de rente per termijn is het rentepercentage over de helft van de hoofdsom (per jaar, verdeeld over de termijnen). Rente en aflossing zijn elke termijn gelijk; een afrondingsverschil komt in de laatste termijn. Voorbeeld: 50.000 tegen 10% over 5 jaar geeft per maand 833,33 aflossing plus 208,33 rente is 1.041,67. Noemt het contract een vast bedrag, vul dat dan in bij <em>Vast termijnbedrag</em>; de aflossing is dan dat bedrag min de rente, en een einddatum is niet nodig. Tot en met versie 2.0.0 heette deze vorm Annuïtair.</li>
      <li><strong>Annuïtair standaard:</strong> een echte annuïteit. Elke termijn hetzelfde bedrag; de rente gaat over het saldo aan het begin van de termijn, de rest is aflossing, dus in het begin veel rente en weinig aflossing en aan het eind andersom. Voorbeeld: 50.000 tegen 10% over 5 jaar geeft 1.062,35 per maand; de eerste termijn is 416,67 rente en 645,68 aflossing. Met een <em>Vast termijnbedrag</em> volgt de looptijd uit het bedrag. Bij een beginstand rekent deze vorm vanaf het beginsaldo over de resterende termijnen.</li>
      <li><strong>Lineair:</strong> elke termijn dezelfde aflossing, met rente over het dalende saldo. Vul óf een einddatum in (de aflossing per termijn volgt daaruit), óf een <em>Aflossing per termijn</em> (de looptijd volgt daaruit en de laatste termijn lost het restant af). Voorbeeld: 10.500 met 1.000 aflossing per maand geeft tien termijnen van 1.000 en een laatste van 500. Zodra je het ene veld invult, wordt het andere grijs.</li>
      <li><strong>Aflossingsvrij:</strong> alleen rente. Aflossen mag altijd en verlaagt de rente vanaf de volgende termijn. Zonder einddatum lopen de rentetermijnen door. Een vast termijnbedrag hoort hier niet bij; dat veld is grijs.</li>
    </ul>
    <p><strong>Eerste vervaldatum:</strong> de datum van de eerste termijn. Bij een nieuwe lening wordt het einde van de maand voorgesteld; ligt die op de laatste dag van een maand, dan vallen alle termijnen op de laatste dag.</p>
    <p><strong>Beginstand:</strong> voor een lening die al liep: het saldo op een bepaalde datum uit de oude administratie. Het schema begint dan op die datum. Net als bij een nieuwe lening is de eerste termijn één periode na de beginstand: een beginstand per 1-1 heeft per maand de eerste termijn op 1-2. Bij Annuïtair eenvoudig blijven de oorspronkelijke hoofdsom en looptijd de basis voor rente en aflossing; bij Annuïtair standaard en lineair is het beginsaldo de basis.</p>
    <p><strong>Wijzigingen in de afspraken:</strong> bij een renteherziening, extra opname, nieuwe einddatum of een kwijtschelding of schenking. Vul alleen in wat verandert, met de ingangsdatum. Vanaf die datum rekent de app opnieuw over het resterende saldo. Is de einddatum al voorbij en is er een nieuwe afspraak gemaakt (achterstand), leg die dan vast als wijziging met de nieuwe einddatum: de nog openstaande aflossing gaat op in het nieuwe schema, openstaande rente blijft als achterstand staan. Kies je bij een wijziging een andere aflossingsvorm (lineair of annuïtair), vul dan ook een nieuwe einddatum of een vast bedrag in; anders kan de app geen schema maken en kun je de wijziging niet toevoegen.</p>
    <p>Klik op <em>Schema berekenen</em> en vergelijk het eerste termijnbedrag met het contract voordat je opslaat. Alle datums moeten tussen 2000 en 2200 liggen.</p>`],
  ['leningkaart', 'Leningkaart', `
    <p>Alles over één lening: openstaand saldo, achterstand en ontvangen rente dit jaar, de afspraken, eventuele meldingen, het termijnschema en de betalingshistorie.</p>
    <p>In het <strong>termijnschema</strong> zie je per termijn wat er verwacht werd en wat er binnenkwam; in de kolom <em>Betaald met</em> staat met welke ontvangst(en), met datum en bedrag, zodat je het terugvindt op het bankafschrift. In de <strong>betalingshistorie</strong> zie je elke ontvangst, hoe die verwerkt is en in de kolom <em>Gebruikt voor</em> voor welke termijnen. Met <em>Afspraken bewerken</em> pas je de lening aan, met <em>Ontvangst invoeren</em> voer je direct een betaling op deze lening in, en <em>Afdrukken of PDF</em> maakt een overzicht om te bewaren of te versturen.</p>
    <p><strong>Vergelijking met echte annuïteit</strong> (alleen bij Annuïtair eenvoudig): de app rekent die vorm zoals in de praktijk, met elke termijn dezelfde rente over de halve hoofdsom. Ter vergelijking laat de leningkaart zien hoe dezelfde termijnbedragen verdeeld zouden zijn bij een echte annuïteit: rente over het dalende saldo, de rest aflossing. Hoofdsom, looptijd en termijnbedrag blijven gelijk; de verdeling en het rentepercentage verschillen. Dat percentage heet de <em>afgeleide rente</em>: de rente waarbij een echte annuïteit met precies deze termijnbedragen de lening op de einddatum aflost (de effectieve-rentemethode). Voorbeeld: 50.000 tegen 10% over 5 jaar, 1.041,66 per maand, geeft een afgeleide rente van 9,15%; de rente is dan in het eerste jaar 4.236,07 in plaats van 2.499,96 en in het vijfde jaar 598,36, en over de hele looptijd evenveel. De vergelijking telt nergens mee: niet in saldo, achterstand, meldingen of jaaroverzichten.</p>
    <p>Bij een lening met een beginstand rekent de vergelijking vanaf het beginsaldo; de afgeleide rente geldt dan alleen voor de looptijd vanaf de beginstand en kan hoger uitvallen. Bij een nieuwe afspraak, extra aflossing of kwijtschelding begint het termijnschema opnieuw vanaf zijn eigen saldo; de vergelijking volgt dat, en het verschil staat als <em>correctie</em> op de rente van dat jaar. Daardoor kan de rente annuïtair in zo'n jaar negatief zijn. Met <em>Toon echte annuïteit</em> boven het termijnschema zie je de verdeling ook per termijn; alleen dan komt de vergelijking op de afdruk.</p>`],
  ['leners', 'Leners', `
    <p>De lijst met leners, met hun totale saldo en aantal leningen. Klik op een naam om de gegevens te bekijken of te wijzigen.</p>
    <p><strong>Bekende tegenrekeningen:</strong> de rekeningnummers waarvandaan iemand betaalt, één per regel. Daarmee herkent de app bij de invoer wie er betaalde. Een lener met leningen kun je niet verwijderen.</p>`],
  ['rapporten', 'Rapporten', `
    <p><strong>Jaaroverzicht per geldgever:</strong> per lening het saldo op 1 januari en 31 december, nieuw verstrekt, afgelost, kwijtgescholden en ontvangen rente. Bedoeld voor de accountant; maak er een PDF van of download het voor Excel (CSV).</p>
    <p><strong>Jaaroverzicht per lener:</strong> voor een lener met een lening voor de eigen woning, voor de belastingaangifte.</p>
    <p>Staat er over dat jaar nog iets bij <em>te beoordelen</em>, los dat dan eerst op; anders klopt het overzicht niet.</p>`],
  ['instellingen', 'Instellingen', `
    <p><strong>Geldgevers:</strong> de namen van de twee geldgevers zoals ze overal in de app staan, en per geldgever de eigen rekening(en). Alleen afschriften van die rekeningen worden ingelezen.</p>
    <p><strong>Geen lening onthouden:</strong> IBAN's waarvoor je bij het inlezen hebt gekozen dat ze nooit een lening zijn. Je kunt ze hier verwijderen.</p>
    <p><strong>Back-up:</strong> download een volledige kopie van de administratie, en zet die zo nodig terug. Zet een back-up ook op een tweede plek. Een back-up bevat ook de kerncijfers per lening zoals deze versie ze berekent.</p>
    <p><strong>Nieuwe versie controleren:</strong> kies een back-up die met de vorige versie is gemaakt. De app rekent dezelfde gegevens opnieuw door en toont per lening wat er anders uitkomt (saldo, achterstand, rente, aflossing, volgende termijn). Bedoeld voor de testomgeving, voordat een nieuwe versie live gaat. De back-up wordt alleen in de browser gelezen; er verandert niets.</p>
    <p><strong>Datamutaties:</strong> elke opslag wordt vastgelegd als één datamutatie: wanneer, door wie, met welke versie van de app en wat er veranderde (alleen de veranderde onderdelen, met hun oude en nieuwe inhoud). Alle datamutaties zijn te doorlopen. Wie mag bewerken kan de gegevens terugzetten naar de stand vlak na een eerdere datamutatie; dat terugzetten is zelf ook een datamutatie en dus weer ongedaan te maken. Vroeger heette dit Versiebeheer. Het is iets anders dan de <a href="#/versies">Versiegeschiedenis</a> van de app zelf onder Hulp.</p>`],
  ['wensen', 'Wensen', `
    <p>Mis je iets of werkt iets onhandig, dien dan hier een wens in. Iedereen kan een wens indienen; alleen de beheerder ziet ze. De beheerder ziet een rood getal bij <em>Wensen</em> in het menu zolang er nieuwe wensen zijn, en zet een wens op gezien of afgehandeld.</p>`],
  ['account', 'Mijn account', `
    <p>Hier wijzig je je eigen wachtwoord. Kies er een van minstens 12 tekens dat je nergens anders gebruikt.</p>
    <p><strong>Inloggen</strong> gaat met e-mailadres, wachtwoord en de code uit de authenticator-app op je telefoon. Ben je je telefoon kwijt of je wachtwoord vergeten, vraag dan de beheerder om je account te herstellen.</p>`],
  ['gebruikers', 'Gebruikers (beheerder)', `
    <p>Alleen voor de beheerder. Voeg gebruikers toe met een rol: <em>Beheerder</em> mag alles, ook gebruikers beheren; <em>Bewerken</em> mag de administratie wijzigen; <em>Alleen lezen</em> mag alleen kijken.</p>
    <p>Een nieuwe gebruiker krijgt een tijdelijk wachtwoord. Geef dat persoonlijk of telefonisch door, niet per e-mail. Met <em>Blokkeren</em> zet je iemand tijdelijk uit, met <em>App opnieuw koppelen</em> of <em>Nieuw wachtwoord</em> herstel je een account. Met <em>Verwijderen</em> verdwijnt een account definitief (e-mailadres, wachtwoord en app-koppeling); de naam blijft zichtbaar in het logboek en bij wat diegene heeft ingevoerd. Je kunt jezelf niet verwijderen, en er is altijd minstens één actieve beheerder. Het <strong>logboek</strong> toont inloggen, mislukte pogingen en andere gebeurtenissen.</p>`],
];

export function toon(app, root, params, route, query) {
  root.innerHTML = `
    <h1>Hulp</h1>
    <p class="inhoudsopgave">Naar: <a href="#/help?over=werkinstructie">Werkinstructie</a> · ${SCHERMEN.map(([k, titel]) => `<a href="#/help?over=${k}">${esc(titel)}</a>`).join(' · ')} · <a href="#/help?over=begrippen">Begrippen</a> · <a href="#/versies">Versiegeschiedenis</a></p>
    <section id="hulp-werkinstructie">
    <h2>Werkinstructie</h2>
    <section>
      <h3>Elke maand (ongeveer een uur)</h3>
      <ol class="stappen">
        <li><strong>Spreek af wie deze maand invoert.</strong> Jullie voeren allebei in; één persoon per maand voorkomt dubbele invoer.</li>
        <li><strong>Open internetbankieren</strong> en bekijk de bijschrijvingen op alle rekeningen, privé en BV, over de afgelopen maand.</li>
        <li><strong>Lees het afschrift in</strong> onder <a href="#/invoer/inlezen">Invoer, Afschrift inlezen</a> en loop de bijschrijvingen na, of <strong>voer elke leningbetaling in</strong> onder <a href="#/invoer">Invoer</a>: datum, bedrag, lener. Vul het IBAN van de tegenrekening in, dan herkent de app de lener. Pensioen, AOW en andere bijschrijvingen voer je niet in.</li>
        <li><strong>Betaalt iemand voor meer leningen in één keer</strong>, vink dan beide leningen aan en verdeel het bedrag.</li>
        <li><strong>Los de meldingen op.</strong> Een waarschuwing over dubbele invoer: controleer of de betaling echt twee keer binnenkwam. Te veel betaald: kies bij de ontvangst wat er met het restant gebeurt. Te weinig betaald: de ontvangst komt bij "te beoordelen"; verdeel het zelf over rente en aflossing, zo nodig na overleg met de lener.</li>
        <li><strong>Bekijk "Aandacht nodig"</strong> op het <a href="#/">Overzicht</a> en onderneem actie bij achterstanden.</li>
        <li><strong>Download een back-up</strong> onder <a href="#/instellingen">Instellingen</a> en zet die op een tweede plek.</li>
      </ol>
    </section>
    <section>
      <h3>Nieuwe lening</h3>
      <ol class="stappen">
        <li>Leg de lener vast onder <a href="#/leners">Leners</a>, als die er nog niet is.</li>
        <li>Maak de lening aan onder <a href="#/leningen">Leningen</a> en neem de afspraken over uit het contract of de akte.</li>
        <li>Klik op <em>Schema berekenen</em> en vergelijk het eerste termijnbedrag met het contract. Wijkt het af en noemt het contract een vast bedrag, vul dat dan in bij <em>Vast termijnbedrag</em>.</li>
        <li>Zet het contract in de map van de lener en plak de link bij de lening.</li>
      </ol>
    </section>
    <section>
      <h3>Wijziging in de afspraken</h3>
      <p>Bij een renteherziening, extra opname, gedeeltelijke kwijtschelding of schenking, of nieuw schema: open de lening, kies <em>Afspraken bewerken</em> en voeg onder <em>Wijzigingen</em> een regel toe met de ingangsdatum. Het oude schema blijft tot die datum gelden.</p>
    </section>
    <section>
      <h3>Einde van het jaar</h3>
      <ol class="stappen">
        <li>Zorg dat er niets meer "te beoordelen" staat over het jaar.</li>
        <li>Open <a href="#/rapporten">Rapporten</a>, kies het jaaroverzicht per geldgever en het jaar, en maak een PDF of CSV voor de accountant.</li>
        <li>Maak voor elke lener met een lening voor de eigen woning het jaaroverzicht per lener.</li>
      </ol>
    </section>
    </section>
    <h2>Uitleg per scherm</h2>
    ${SCHERMEN.map(([k, titel, tekst]) => `<section id="hulp-${k}" class="hulp-scherm"><h3>${esc(titel)}</h3>${tekst}</section>`).join('')}
    <section id="hulp-begrippen">
      <h2>Begrippen</h2>
      <dl>
        <dt>Achterstand</dt><dd>Een termijn die een maand na de vervaldatum niet volledig is ontvangen.</dd>
        <dt>Te beoordelen</dt><dd>Een ontvangst die lager is dan de verwachte termijn, of het restant van een te hoge ontvangst waarvoor nog geen keuze is gemaakt. Dat deel telt pas mee als je kiest of zelf verdeelt.</dd>
        <dt>Vooruitbetaald</dt><dd>Een termijn die al betaald is voordat hij vervalt, uit een te hoge ontvangst. Het schema verandert niet.</dd>
        <dt>Extra aflossing</dt><dd>Meer aflossing dan het schema vraagt. Het saldo daalt en de app rekent de volgende termijnen opnieuw uit over het lagere saldo.</dd>
        <dt>Kwijtschelding of schenking</dt><dd>Een deel van de schuld vervalt zonder dat er geld binnenkomt. Leg je vast als wijziging; het telt in het jaaroverzicht als kwijtgescholden, niet als afgelost.</dd>
        <dt>Beginstand</dt><dd>Het saldo waarmee een lening die al liep in deze administratie start.</dd>
      </dl>
    </section>`;
  const over = query?.get('over');
  const doel = over && root.querySelector(`#hulp-${CSS.escape(over)}`);
  if (doel) setTimeout(() => doel.scrollIntoView({ block: 'start' }), 0);
}
