import { esc, euro, datum, TEKST, veiligeUrl, gebruiktVoorTekst } from './hulp.js';
import { STATUS_TEKST } from '../engine/verwerking.js';
import { beschrijfWijziging } from './leningen.js';
import { signaalTabel } from './dashboard.js';
import { formatDatum } from '../engine/datum.js';
import { formatEuro } from '../engine/geld.js';
import { vergelijkAnnuiteit, isAnnuitair } from '../engine/annuiteit.js';
import { regelsPerLening } from '../engine/administratie.js';

export function toon(app, root, [id]) {
  const { data } = app;
  const l = data.leningen.find((x) => x.id === id);
  if (!l) { root.innerHTML = '<p>Lening niet gevonden.</p>'; return; }
  const r = app.verwerking.resultaten.get(id);
  const leners = l.lener_ids.map((i) => data.leners.find((p) => p.id === i)).filter(Boolean);
  const geldgever = data.geldgevers.find((g) => g.id === l.geldgever_id);
  const signalen = app.verwerking.aandacht.filter((s) => s.lening_id === id);
  const alles = sessionStorage.getItem('kaart.alles') === 'ja';
  // W-026: vergelijking met een echte annuïteit, alleen bij Annuïtair eenvoudig.
  const annuitair = isAnnuitair(l);
  const vergelijk = annuitair ? vergelijkAnnuiteit(r, regelsPerLening(data).get(id) || [], app.peildatum) : null;
  const toonAnn = annuitair && vergelijk?.beschikbaar && sessionStorage.getItem('kaart.annuiteit') === 'ja';

  // Standaard: alle termijnen t/m vandaag plus de komende twaalf.
  const verleden = r.termijnen.filter((t) => t.vervaldatum <= app.peildatum);
  const toekomst = r.termijnen.filter((t) => t.vervaldatum > app.peildatum);
  const zichtbaar = alles ? r.termijnen : [...verleden, ...toekomst.slice(0, 12)];
  const verborgen = r.termijnen.length - zichtbaar.length;

  const ontvangstInfo = new Map(data.ontvangsten.map((o) => [o.id, o]));
  const rij = (label, waarde) => (waarde === '' || waarde === null || waarde === undefined ? '' : `<tr><th>${esc(label)}</th><td>${waarde}</td></tr>`);
  const achterstand = r.termijnen.filter((t) => t.status === 'achterstand').reduce((s, t) => s + t.open, 0);

  root.innerHTML = `
    <div class="geen-print knoppen-boven">
      <a href="#/leningen">&larr; Alle leningen</a>
      <span class="rechts">
        <button class="knop secundair" type="button" id="print">Afdrukken of PDF</button>
        ${app.kanBewerken() ? `<a class="knop secundair" href="#/leningen/${esc(l.id)}">Afspraken bewerken</a> <a class="knop" href="#/invoer?lening=${esc(l.id)}">Ontvangst invoeren</a>` : ''}
      </span>
    </div>
    <h1>Leningkaart ${esc(l.nummer)}</h1>
    <p class="sub">${leners.map((p) => `<a href="#/leners/${esc(p.id)}">${esc(p.naam)}</a>`).join(', ')} &middot; ${esc(geldgever?.naam || '')} &middot; ${esc(TEKST.status[l.status || 'lopend'])} &middot; stand per ${datum(app.peildatum)}</p>

    <div class="tegels">
      <div class="tegel"><div class="tegel-label">Openstaand saldo</div><div class="tegel-waarde">${euro(r.saldo)}</div></div>
      <div class="tegel ${achterstand ? 'tegel-alarm' : ''}"><div class="tegel-label">Achterstand</div><div class="tegel-waarde">${euro(achterstand)}</div></div>
      <div class="tegel"><div class="tegel-label">Rente ontvangen dit jaar</div><div class="tegel-waarde">${euro(r.mutaties.filter((m) => m.soort === 'rente' && m.datum.startsWith(app.peildatum.slice(0, 4))).reduce((s, m) => s + m.centen, 0))}</div></div>
    </div>

    <div class="twee-kolommen">
      <section>
        <h2>Afspraken</h2>
        <table class="kv">
          ${rij('Hoofdsom', euro(Math.round(l.hoofdsom * 100)))}
          ${rij('Ingangsdatum', datum(l.ingangsdatum))}
          ${rij('Einddatum', l.einddatum ? datum(l.einddatum) : 'Geen')}
          ${rij('Rente', `${esc(String(l.rente).replace('.', ','))}% per jaar, ${esc(l.rentetype || 'vast')}${l.herzieningsdatum ? `, herziening ${datum(l.herzieningsdatum)}` : ''}`)}
          ${rij('Aflossing', `${esc(TEKST.aflossingsvorm[l.aflossingsvorm])}, ${esc(TEKST.frequentie[l.frequentie].toLowerCase())}`)}
          ${rij('Betaling', esc(TEKST.betaalwijze[l.betaalwijze || 'samen']))}
          ${rij(l.aflossingsvorm === 'lineair' ? 'Aflossing per termijn' : 'Vast termijnbedrag', l.termijnbedrag ? euro(Math.round(l.termijnbedrag * 100)) : '')}
          ${rij('Contract', esc(TEKST.contractsoort[l.contractsoort || 'onderhands']))}
          ${rij('Hypothecair', l.hypothecair ? 'Ja' : 'Nee')}
          ${rij('Eigen woning', l.eigen_woning ? 'Ja' : '')}
          ${rij('Zekerheden', esc(l.zekerheden))}
          ${rij('Bijzonderheden', esc(l.bijzonderheden))}
          ${rij('Beginstand', l.beginstand ? `${euro(Math.round(l.beginstand.saldo * 100))} per ${datum(l.beginstand.datum)}` : '')}
          ${rij('Kwijtgescholden per', l.kwijtschelding_datum ? datum(l.kwijtschelding_datum) : '')}
          ${rij('Document', veiligeUrl(l.document_url) ? `<a href="${esc(veiligeUrl(l.document_url))}" target="_blank" rel="noopener noreferrer">Contract of akte openen</a>` : (l.document_url ? 'Ongeldige link (alleen http of https)' : ''))}
        </table>
        ${l.wijzigingen?.length ? `<h3>Wijzigingen</h3><ul>${l.wijzigingen.map((w) => `<li>${datum(w.datum)}: ${esc(beschrijfWijziging(w))}${w.toelichting ? ` (${esc(w.toelichting)})` : ''}</li>`).join('')}</ul>` : ''}
      </section>
      <section>
        <h2>Meldingen</h2>
        ${signaalTabel(signalen, { metLening: false })}
      </section>
    </div>

    <section>
      <h2>Betalingshistorie</h2>
      ${r.ontvangsten.length ? `<table class="tabel">
        <thead><tr><th>Datum</th><th>Omschrijving</th><th class="getal">Bedrag</th><th class="getal">Rente</th><th class="getal">Aflossing</th><th>Gebruikt voor</th><th>Verwerking</th></tr></thead>
        <tbody>${[...r.ontvangsten].reverse().map((o) => {
          const bron = ontvangstInfo.get(o.ontvangst_id);
          const leeg = ['te_beoordelen', 'voor_start', 'teruggestort'].includes(o.wijze);
          const voor = [
            gebruiktVoorTekst(r, o.ontvangst_id, o.regel),
            o.extra_aflossing ? `extra aflossing ${formatEuro(o.extra_aflossing)}` : '',
            o.restant ? `restant ${formatEuro(o.restant)} te beoordelen` : '',
            o.teruggestort ? `teruggestort ${formatEuro(o.teruggestort)}` : '',
          ].filter(Boolean).join('; ');
          return `<tr class="${o.wijze === 'te_beoordelen' || o.wijze === 'deels' ? 'ernst-hoog' : ''}">
            <td>${datum(o.datum)}</td>
            <td>${esc(bron?.omschrijving || '')}${bron?.regels?.length > 1 ? ' <span class="label">gesplitst</span>' : ''}</td>
            <td class="getal">${euro(o.bedrag)}</td>
            <td class="getal">${leeg ? '' : euro(o.rente)}</td>
            <td class="getal">${leeg ? '' : euro(o.aflossing)}${o.extra_aflossing ? ` <span class="klein">(waarvan extra ${euro(o.extra_aflossing)})</span>` : ''}</td>
            <td class="klein">${esc(voor)}</td>
            <td>${app.kanBewerken() ? `<a href="#/invoer/${esc(o.ontvangst_id)}" class="geen-print-link">${esc(TEKST.wijze[o.wijze])}</a>` : esc(TEKST.wijze[o.wijze])}</td>
          </tr>`;
        }).join('')}</tbody></table>` : '<p class="leeg">Nog geen ontvangsten.</p>'}
    </section>

    ${annuitair ? annuiteitBlok(vergelijk, toonAnn) : ''}

    <section>
      <h2>Termijnschema</h2>
      ${annuitair && vergelijk?.beschikbaar ? `<p class="geen-print"><label class="vinkje"><input type="checkbox" id="toon-annuiteit" ${toonAnn ? 'checked' : ''}> Toon echte annuïteit (ter vergelijking)</label></p>` : ''}
      ${r.termijnen.length ? `<table class="tabel compact">
        <thead><tr><th class="getal">Nr</th><th>Vervaldatum</th><th class="getal">Rente</th><th class="getal">Aflossing</th><th class="getal">Termijn</th>${toonAnn ? '<th class="getal vergelijk">Rente annuïtair</th><th class="getal vergelijk">Aflossing annuïtair</th><th class="getal vergelijk">Saldo annuïtair</th>' : ''}<th class="getal">Ontvangen</th><th class="getal">Open</th><th>Status</th><th>Betaald met</th></tr></thead>
        <tbody>${zichtbaar.map((t) => `<tr class="status-${t.status}">
          <td class="getal">${t.nr}</td>
          <td>${datum(t.vervaldatum)}</td>
          <td class="getal">${euro(t.rente)}</td>
          <td class="getal">${euro(t.aflossing)}</td>
          <td class="getal">${euro(t.totaal)}</td>
          ${toonAnn ? annuiteitCellen(vergelijk.termijnen.get(t.nr)) : ''}
          <td class="getal">${t.ontvangen ? euro(t.ontvangen) : ''}</td>
          <td class="getal">${t.open > 0 && t.status !== 'gepland' && t.status !== 'vervallen' ? euro(t.open) : ''}</td>
          <td>${esc(STATUS_TEKST[t.status])}${t.laat_betaald ? ` <span class="klein">(betaald ${esc(formatDatum(t.betalingen[t.betalingen.length - 1].datum))})</span>` : ''}</td>
          <td class="klein">${betaaldMet(app, t)}</td>
        </tr>`).join('')}</tbody></table>
        ${verborgen > 0 ? `<p class="geen-print"><button type="button" class="link" id="alles">Toon alle ${r.termijnen.length} termijnen</button></p>` : ''}
        ${alles && toekomst.length > 12 ? '<p class="geen-print"><button type="button" class="link" id="minder">Toon minder</button></p>' : ''}`
        : '<p class="leeg">Geen verwachte termijnen.</p>'}
      <p class="noot">Rente per termijn is jaarrente gedeeld door het aantal termijnen per jaar, over het saldo aan het begin van de periode. Vergelijk het schema met het contract.</p>
    </section>`;

  root.querySelector('#print').addEventListener('click', () => window.print());
  root.querySelector('#alles')?.addEventListener('click', () => { sessionStorage.setItem('kaart.alles', 'ja'); toon(app, root, [id]); });
  root.querySelector('#minder')?.addEventListener('click', () => { sessionStorage.removeItem('kaart.alles'); toon(app, root, [id]); });
  root.querySelector('#toon-annuiteit')?.addEventListener('change', (e) => {
    if (e.target.checked) sessionStorage.setItem('kaart.annuiteit', 'ja'); else sessionStorage.removeItem('kaart.annuiteit');
    toon(app, root, [id]);
  });
}

// W-019: welke ontvangst(en) een termijn betaalden, zodat elke boeking terug
// te vinden is op het bankafschrift: datum, deel en het totaal van de
// ontvangst als die groter was.
function betaaldMet(app, t) {
  return t.betalingen.map((b) => {
    const deel = b.rente + b.aflossing;
    const totaal = b.ontvangst_bedrag && b.ontvangst_bedrag > deel ? ` van ${formatEuro(b.ontvangst_bedrag)}` : '';
    const tekst = `${formatDatum(b.datum)}: ${formatEuro(deel)}${totaal}`;
    return app.kanBewerken() ? `<a href="#/invoer/${esc(b.ontvangst_id)}" class="geen-print-link">${esc(tekst)}</a>` : esc(tekst);
  }).join('<br>');
}

const procent = (x) => `${x.toFixed(2).replace('.', ',')}%`;

function annuiteitCellen(a) {
  if (!a) return '<td class="getal vergelijk"></td><td class="getal vergelijk"></td><td class="getal vergelijk"></td>';
  const corr = a.correctie ? `<br><span class="klein">correctie ${esc(formatEuro(a.correctie))}</span>` : '';
  return `<td class="getal vergelijk">${euro(a.rente)}${corr}</td><td class="getal vergelijk">${euro(a.aflossing)}</td><td class="getal vergelijk">${euro(a.saldo)}</td>`;
}

// W-026: per jaar de rente en aflossing volgens de praktijkmethode naast die
// van een echte annuïteit met dezelfde termijnbedragen. Telt nergens mee. Op
// de afdruk alleen als de vergelijking is aangezet.
function annuiteitBlok(v, aan) {
  const kop = '<h2>Vergelijking met echte annuïteit</h2>';
  if (!v.beschikbaar) {
    return `<section class="geen-print">${kop}<p class="noot">${esc(v.melding)}</p></section>`;
  }
  const rente = v.perioden.length === 1
    ? `Afgeleide rente: <strong>${procent(v.perioden[0].rente_jaar)}</strong> per jaar (effectief ${procent(v.perioden[0].effectief_jaar)}).`
    : `Afgeleide rente: ${v.perioden.map((p) => `vanaf termijn ${p.vanaf_nr} (${esc(formatDatum(p.vanaf_datum))}) <strong>${procent(p.rente_jaar)}</strong> per jaar`).join('; ')}.`;
  const basis = v.basis === 'beginsaldo'
    ? '<p class="noot">Gerekend vanaf het beginsaldo; de afgeleide rente geldt alleen voor de looptijd vanaf de beginstand.</p>'
    : '';
  const rijen = v.jaren.map((j) => `<tr>
      <td>${esc(j.jaar)}</td>
      <td class="getal">${euro(j.rente_praktijk)}</td>
      <td class="getal">${euro(j.rente_annuitair)}${j.correctie ? `<br><span class="klein">waarvan correctie ${esc(formatEuro(j.correctie))}</span>` : ''}</td>
      <td class="getal">${euro(j.aflossing_praktijk)}</td>
      <td class="getal">${euro(j.aflossing_annuitair)}</td>
      <td class="getal">${euro(j.saldo_praktijk)}</td>
      <td class="getal">${euro(j.saldo_annuitair)}</td>
    </tr>`).join('');
  const som = (veld) => v.jaren.reduce((s, j) => s + j[veld], 0);
  return `<section class="${aan ? '' : 'geen-print'}">
    ${kop}
    <p>Ter vergelijking; telt nergens mee. Dezelfde termijnbedragen als in het termijnschema, maar verdeeld zoals bij een echte annuïteit: rente over het dalende saldo, de rest is aflossing. ${rente}</p>
    ${basis}
    <table class="tabel compact">
      <thead>
        <tr><th rowspan="2">Jaar</th><th colspan="2" class="midden">Rente</th><th colspan="2" class="midden">Aflossing</th><th colspan="2" class="midden">Saldo eind jaar</th></tr>
        <tr><th class="getal">Eenvoudig</th><th class="getal">Annuïtair</th><th class="getal">Eenvoudig</th><th class="getal">Annuïtair</th><th class="getal">Eenvoudig</th><th class="getal">Annuïtair</th></tr>
      </thead>
      <tbody>${rijen}</tbody>
      <tfoot><tr><th>Totaal</th><td class="getal">${euro(som('rente_praktijk'))}</td><td class="getal">${euro(som('rente_annuitair'))}</td><td class="getal">${euro(som('aflossing_praktijk'))}</td><td class="getal">${euro(som('aflossing_annuitair'))}</td><td></td><td></td></tr></tfoot>
    </table>
    <p class="noot">Eenvoudig: het termijnschema van de app (rente over de halve hoofdsom). Saldo volgens het schema, niet volgens de ontvangsten.${v.correcties ? ' Bij een nieuwe afspraak, extra aflossing of kwijtschelding maakt het schema een nieuwe berekening vanaf zijn eigen saldo. De vergelijking volgt dat saldo; het verschil staat als correctie op de rente in dat jaar (die rente kan in dat jaar daardoor negatief zijn), zodat de totale rente gelijk blijft.' : ''}</p>
  </section>`;
}
