// W-004: afschrift inlezen (camt.053). Onder Invoer; alleen voor beheerder en
// bewerken (V-07). Het afschrift komt één keer in de tijdelijke tabel (V-20);
// daarna per bijschrijving beslissen, elke beslissing direct apart opgeslagen
// (V-09). Kuparium stelt voor, de gebruiker beslist.

import { esc, euro, opties, nieuwId, meldingen, TEKST, leesGetal } from './hulp.js';
import { naarCenten, formatEuro } from '../engine/geld.js';
import { controleerOntvangst, ibanStatus } from '../engine/administratie.js';
import { leesAfschriften } from '../engine/camt.js';
import {
  beoordeelUpload, openBoekingen, stelVoor, pasBeslissingToe, markeerVerwerkt, registreerAfschriften, isVerwerkt, dagafschriftKlaar, draaiGeenLeningTerug,
  ingelezenTot, gatenIn, normIban, boekingSleutel, STATUS_TEKST, EERSTE_DATUM, termijnRond,
} from '../engine/inlezen.js';

const euroInvoer = (c) => (c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));
const datumKort = (iso) => (iso ? iso.split('-').reverse().join('-') : '');

/** Eigen rekeningen uit Instellingen, met de naam van de geldgever. */
export function eigenRekeningen(data) {
  return data.geldgevers.flatMap((g) => (g.rekeningen || []).map((r) => ({ iban: normIban(r), geldgever: g.naam })));
}

/** "Ingelezen tot" per rekening, ook voor lezers (eis 5). */
export function ingelezenTotHtml(data) {
  const rek = eigenRekeningen(data);
  if (!rek.length) return '';
  return `<p class="sub ingelezen-tot">${rek.map((r) => {
    const tot = ingelezenTot(data, r.iban);
    return `${esc(r.geldgever)} (rekening eindigt op ${esc(r.iban.slice(-4))}): ingelezen tot ${tot ? esc(datumKort(tot)) : 'nog niets ingelezen'}`;
  }).join('<br>')}</p>`;
}

let sessieAfgehandeld = 0;
let gekozen = null; // sleutel van de geopende bijschrijving (T-03: lijst plus detail)
let laterInSessie = new Set();

const rekNaam = (r) => `${esc(r.geldgever)}, eindigt op ${esc(r.iban.slice(-4))}`;

export async function toon(app, root) {
  if (!app.kanBewerken()) {
    root.innerHTML = `<p class="kruimel"><a href="#/invoer">Invoer</a> / Afschrift inlezen</p><h1>Afschrift inlezen</h1>
      <div class="melding info">Afschriften inlezen kan alleen met de rol beheerder of bewerken.</div>${ingelezenTotHtml(app.data)}`;
    return;
  }
  root.innerHTML = `<p class="kruimel"><a href="#/invoer">Invoer</a> / Afschrift inlezen</p>
    <div class="inlees-kop">
      <div>
        <h1>Afschrift inlezen</h1>
        <p class="sub">Beoordeel per betaling of hij bij een lening hoort. Elke keuze wordt direct opgeslagen.</p>
      </div>
      <label class="knop secundair bestand" id="zip-knop">Afschriften toevoegen (zip van de bank)<input type="file" id="zip" accept=".zip,.xml,application/zip" hidden></label>
    </div>
    <div id="meldingen"></div>
    ${eigenRekeningen(app.data).length ? '' : '<div class="melding waarschuwing">Er staan nog geen eigen rekeningen onder <a href="#/instellingen">Instellingen</a> (bij Geldgevers). Afschriften van rekeningen die daar niet staan, worden niet ingelezen.</div>'}
    <div id="upload"></div>
    <section id="rekeningen" class="rek-kaarten" aria-label="Stand per rekening"></section>
    <div class="tabbladen" role="tablist">
      <button type="button" role="tab" class="tabblad" data-tab="nalopen" id="tab-nalopen">Te beoordelen</button>
      <button type="button" role="tab" class="tabblad" data-tab="eerder" id="tab-eerder">Afgehandeld</button>
    </div>
    <div id="paneel-nalopen" role="tabpanel">
      <div class="lijst-detail">
        <section class="werklijst" aria-label="Te beoordelen betalingen"><div id="teller"></div><div id="lijst"></div></section>
        <section class="detail" id="detail" aria-label="Gekozen betaling"></section>
      </div>
    </div>
    <div id="paneel-eerder" role="tabpanel" hidden></div>
    <details class="beheer" id="beheer"><summary>Beheer: nog niet verwerkte afschriften</summary><div id="tijdelijk"><p class="leeg">Laden...</p></div></details>`;

  const melding = root.querySelector('#meldingen');
  let tijdelijk = [];
  let tab = 'nalopen';

  const toonTab = (nieuw) => {
    tab = nieuw;
    root.querySelector('#paneel-nalopen').hidden = tab !== 'nalopen';
    root.querySelector('#paneel-eerder').hidden = tab !== 'eerder';
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    if (tab === 'eerder') tekenEerder(app, root.querySelector('#paneel-eerder'));
  };
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => toonTab(b.dataset.tab)));

  // Verwerkte dagafschriften uit de tijdelijke tabel halen (ook als dat de
  // vorige keer niet lukte), en dagafschriften zonder bijschrijvingen meteen
  // als verwerkt vastleggen.
  const ruimOp = async () => {
    const bekend = new Set(app.data.afschriften.map((a) => a.id));
    const verwerkt = new Set(app.data.afschriften.filter(isVerwerkt).map((a) => a.id));
    const nieuw = tijdelijk.filter((dag) => !bekend.has(dag.code));
    const klaar = tijdelijk.filter((dag) => !verwerkt.has(dag.code) && dagafschriftKlaar(app.data, dag));
    if (nieuw.length || klaar.length) {
      const ctx = { door: app.gebruiker.naam, nu: new Date().toISOString() };
      const ok = await app.wijzig((d) => {
        registreerAfschriften(d, nieuw, ctx);
        for (const dag of klaar) markeerVerwerkt(d, dag, ctx);
      }, `${nieuw.length} afschrift${nieuw.length === 1 ? '' : 'en'} ingelezen${klaar.length ? `, ${klaar.length} zonder te beoordelen betalingen meteen verwerkt` : ''}`);
      if (!ok) return;
    }
    const weg = tijdelijk.filter((dag) => app.data.afschriften.some((a) => a.id === dag.code && isVerwerkt(a))).map((d) => d.code);
    if (weg.length) {
      await app.opslag.verwijderAfschriften(weg);
      tijdelijk = tijdelijk.filter((d) => !weg.includes(d.code));
    }
  };

  const laadTijdelijk = async () => {
    try {
      tijdelijk = await app.opslag.afschriften();
      await ruimOp();
    } catch (e) {
      melding.innerHTML = meldingen([e.message]);
    }
    teken();
  };

  const teken = () => {
    const open = openBoekingen(app.data, tijdelijk);
    const afgehandeld = app.data.afschriftboekingen.filter((x) => x.status !== 'later').length;
    root.querySelector('#tab-nalopen').textContent = `Te beoordelen (${open.length})`;
    root.querySelector('#tab-eerder').textContent = `Afgehandeld (${afgehandeld})`;
    tekenRekeningen(app, root.querySelector('#rekeningen'), tijdelijk, open);
    tekenBeheer(app, root.querySelector('#tijdelijk'), tijdelijk);
    tekenLijst(app, root, open, async (besluit) => {
      const { dag } = besluit;
      let klaar = false;
      const ok = await app.wijzig((d) => {
        ({ klaar } = pasBeslissingToe(d, { ...besluit, door: app.gebruiker.naam, nu: new Date().toISOString(), nieuwId: () => nieuwId('ontv') }));
      }, besluit.reden);
      if (!ok) return false;
      if (besluit.actie === 'later') laterInSessie.add(boekingSleutel(dag, besluit.boeking));
      else sessieAfgehandeld += 1;
      if (klaar) {
        try { await app.opslag.verwijderAfschriften([dag.code]); } catch { /* volgende keer opnieuw (ruimOp) */ }
        tijdelijk = tijdelijk.filter((x) => x.code !== dag.code);
      }
      await ruimOp();
      teken();
      return true;
    });
    if (tab === 'eerder') tekenEerder(app, root.querySelector('#paneel-eerder'));
  };

  root.querySelector('#zip').addEventListener('change', async (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    if (!bestand) return;
    const doel = root.querySelector('#upload');
    doel.innerHTML = '<p class="leeg">Lezen...</p>';
    try {
      const { dagafschriften, meldingen: leesMeldingen } = await leesAfschriften(bestand.name, await bestand.arrayBuffer());
      const beoordeling = beoordeelUpload(app.data, dagafschriften, tijdelijk);
      const r = beoordeling.opslaan.length ? await app.opslag.slaAfschriftenOp(beoordeling.opslaan) : { opgeslagen: 0, overgeslagen: 0 };
      doel.innerHTML = uploadHtml(beoordeling, [...leesMeldingen, ...beoordeling.meldingen], r, dagafschriften.length);
      gekozen = null;
      await laadTijdelijk();
      toonTab('nalopen');
    } catch (fout) {
      doel.innerHTML = meldingen([fout.message]);
    }
  });

  toonTab('nalopen');
  await laadTijdelijk();
}

const gatTekst = (gaten) => gaten.map((g) => `tussen ${esc(datumKort(g.na))} en ${esc(datumKort(g.voor))}`).join('; ');

/** T-03: uitslag van een upload als korte melding per rekening, alleen tellingen die niet nul zijn. */
function uploadHtml(b, extra, r, totaal) {
  const regels = b.perRekening.map((x) => {
    const delen = [];
    if (x.dagafschriften) delen.push(`afschriften van ${esc(datumKort(x.van))} t/m ${esc(datumKort(x.tot))}`);
    delen.push(`${x.nieuw} nieuwe betaling${x.nieuw === 1 ? '' : 'en'} om te beoordelen`);
    if (x.later) delen.push(`${x.later} eerder op later gezet`);
    if (x.afgehandeld) delen.push(`${x.afgehandeld} al afgehandeld (overgeslagen)`);
    if (x.voorStart) delen.push(`${x.voorStart} van vóór ${esc(datumKort(EERSTE_DATUM))} (genegeerd)`);
    if (x.alIngelezen + x.alInTabel) delen.push(`${x.alIngelezen + x.alInTabel} afschrift${x.alIngelezen + x.alInTabel === 1 ? '' : 'en'} al eerder ingelezen`);
    const gat = x.gaten.length ? `<div class="melding waarschuwing gat">Er ontbreekt een afschrift: ${gatTekst(x.gaten)}. Je kunt verder, maar "ingelezen tot" komt niet voorbij het gat. Lees de ontbrekende afschriften alsnog in.</div>` : '';
    return `<li><strong>${esc(x.geldgever)}, eindigt op ${esc(normIban(x.iban).slice(-4))}:</strong> ${delen.join(', ')}.${gat}</li>`;
  }).join('');
  return `<div class="melding ok">${totaal} afschrift${totaal === 1 ? '' : 'en'} gelezen, ${r.opgeslagen} bewaard om te beoordelen${r.overgeslagen ? `, ${r.overgeslagen} stonden er al` : ''}.
    ${regels ? `<ul id="upload-overzicht" class="upload-overzicht">${regels}</ul>` : ''}</div>
    ${extra.length ? meldingen([], extra) : ''}`;
}

/** T-03: per eigen rekening één kaart met ingelezen tot, te beoordelen en de aansluiting. */
function tekenRekeningen(app, el, tijdelijk, open) {
  const rek = eigenRekeningen(app.data);
  if (!rek.length) { el.innerHTML = ''; return; }
  el.innerHTML = rek.map((r) => {
    const aantal = open.filter((x) => normIban(x.dag.iban) === r.iban).length;
    const tot = ingelezenTot(app.data, r.iban);
    const eigen = app.data.afschriften.filter((a) => normIban(a.rekening) === r.iban && a.datum >= EERSTE_DATUM);
    const gaten = gatenIn(eigen);
    const keten = gaten.length
      ? `<span class="rek-gat">Er ontbreekt een afschrift: ${gatTekst(gaten)}</span>`
      : eigen.length ? '<span class="rek-ok">Afschriften sluiten op elkaar aan</span>' : '<span class="klein">Nog geen afschriften ingelezen</span>';
    return `<div class="rek-kaart"><strong class="rek-naam">${rekNaam(r)}</strong>
      <span>Ingelezen tot <strong>${tot ? esc(datumKort(tot)) : 'nog niets'}</strong></span>
      <span>Te beoordelen <strong>${aantal}</strong></span>${keten}</div>`;
  }).join('');
}

/** T-03: bewaarde afschriften (de tijdelijke tabel) onder Beheer, ingeklapt. */
function tekenBeheer(app, el, tijdelijk) {
  const rek = eigenRekeningen(app.data);
  const regels = rek.map((r) => {
    const dagen = tijdelijk.filter((d) => normIban(d.iban) === r.iban);
    const oudste = dagen.length ? dagen.map((d) => d.datum).sort()[0] : null;
    return `<li>${rekNaam(r)}: ${dagen.length} afschrift${dagen.length === 1 ? '' : 'en'}${oudste ? `, oudste ${esc(datumKort(oudste))}` : ''}</li>`;
  }).join('');
  el.innerHTML = `<p class="hint">Kuparium bewaart een ingelezen afschrift (het hele afschrift, ook afschrijvingen) tot alle betalingen erop beoordeeld zijn. Daarna verdwijnt het vanzelf. Zolang een betaling op later staat, blijft het afschrift bewaard; er is geen automatische termijn.</p>
    ${regels ? `<ul class="beheer-lijst">${regels}</ul>` : ''}
    ${app.gebruiker.rol === 'beheerder' && tijdelijk.length ? '<div class="knoppen"><button type="button" class="knop gevaar" id="leeg-tijdelijk">Bewaarde afschriften verwijderen</button></div>' : ''}`;
  el.querySelector('#leeg-tijdelijk')?.addEventListener('click', async () => {
    if (!confirm('Alle bewaarde afschriften verwijderen? Beslissingen die al zijn genomen blijven bewaard. Betalingen die nog niet beoordeeld zijn, komen terug als je de zip opnieuw inleest.')) return;
    await app.opslag.leegAfschriften();
    app.toon();
  });
}

const CHIP = {
  al_ingevoerd: ['Al ingevoerd', 'chip-oranje'],
  lening: [null, 'chip-blauw'],
  verdeling: ['Voorstel: verdelen', 'chip-blauw'],
  geen_lening: ['Geen lening (onthouden)', 'chip-grijs'],
  keuze: ['Zelf kiezen', 'chip-grijs'],
  onbekend: ['Onbekende IBAN', 'chip-grijs'],
};

function chipVan(app, v) {
  const [tekst, klasse] = CHIP[v.soort] || CHIP.onbekend;
  const nr = v.soort === 'lening' ? app.data.leningen.find((l) => l.id === v.regels[0].lening_id)?.nummer : null;
  return `<span class="chip ${klasse}">${esc(tekst || `Voorstel ${nr || ''}`)}</span>`;
}

function tekenLijst(app, root, open, beslis) {
  const el = root.querySelector('#lijst');
  const detail = root.querySelector('#detail');
  const totaal = open.length + sessieAfgehandeld;
  const pct = totaal ? Math.round((sessieAfgehandeld / totaal) * 100) : 0;
  root.querySelector('#teller').innerHTML = `<div class="voortgang"><div class="voortgang-tekst"><span>${sessieAfgehandeld} van ${totaal} beoordeeld in deze sessie</span></div>
    <div class="voortgang-balk" role="progressbar" aria-valuemin="0" aria-valuemax="${totaal}" aria-valuenow="${sessieAfgehandeld}"><div style="width: ${pct}%"></div></div></div>`;
  if (!open.length) {
    el.innerHTML = '<p class="leeg werklijst-leeg">Geen betalingen meer te beoordelen.</p>';
    detail.innerHTML = '<div class="detail-leeg"><strong>Alles beoordeeld</strong><p class="sub">Er staan geen betalingen meer open. Voeg nieuwe afschriften toe als je verder wilt.</p></div>';
    gekozen = null;
    return;
  }
  let items = open.map((x) => ({ ...x, voorstel: stelVoor(x.boeking, app.data, app.verwerking, x.sleutel) }));
  if (!items.some((x) => x.sleutel === gekozen)) gekozen = (items.find((x) => !x.eerderLater && !laterInSessie.has(x.sleutel)) || items[0]).sleutel;
  const rek = eigenRekeningen(app.data);
  const groepen = [];
  for (const x of items) {
    const iban = normIban(x.dag.iban);
    let g = groepen.find((y) => y.iban === iban);
    if (!g) { g = { iban, naam: rek.find((r) => r.iban === iban) ? rekNaam(rek.find((r) => r.iban === iban)) : esc(iban), items: [] }; groepen.push(g); }
    g.items.push(x);
  }
  // T-06: vaste volgorde van de rekeningen (zoals onder Instellingen), niet die van de oudste
  // betaling; anders wisselen de groepen van plaats na een keuze.
  const plek = (iban) => { const i = rek.findIndex((r) => r.iban === iban); return i < 0 ? rek.length : i; };
  groepen.sort((a, b) => plek(a.iban) - plek(b.iban));
  items = groepen.flatMap((g) => g.items); // volgorde van het scherm: per rekening, oudste eerst
  el.innerHTML = groepen.map((g) => `<div class="groep-kop">${g.naam}</div>${g.items.map((x) => {
    const b = x.boeking;
    const later = x.eerderLater || laterInSessie.has(x.sleutel);
    return `<button type="button" class="werkitem${x.sleutel === gekozen ? ' gekozen' : ''}" data-sleutel="${esc(x.sleutel)}" aria-pressed="${x.sleutel === gekozen}">
      <span class="werkitem-rij"><span class="klein">${esc(datumKort(b.valutadatum))}</span><strong>${euro(b.bedrag)}</strong></span>
      <span class="werkitem-naam">${esc(b.naam || 'onbekende betaler')}</span>
      <span class="werkitem-labels">${chipVan(app, x.voorstel)}${later ? '<span class="chip chip-grijs">op later</span>' : ''}${b.kenmerk ? '' : '<span class="chip chip-grijs">zonder kenmerk</span>'}</span>
    </button>`;
  }).join('')}`).join('');

  const open_ = (sleutel) => {
    gekozen = sleutel;
    el.querySelectorAll('.werkitem').forEach((k) => { const aan = k.dataset.sleutel === sleutel; k.classList.toggle('gekozen', aan); k.setAttribute('aria-pressed', String(aan)); });
    const item = items.find((x) => x.sleutel === sleutel);
    tekenBeslispaneel(app, detail, item, async (besluit) => {
      // T-06: daarna de bovenste betaling in de lijst die niet op later staat (anders de bovenste).
      const rest = items.filter((x) => x.sleutel !== sleutel);
      const volgende = rest.find((x) => !x.eerderLater && !laterInSessie.has(x.sleutel) && !(besluit.actie === 'later' && x.sleutel === sleutel)) || rest[0];
      const vorige = gekozen;
      gekozen = volgende ? volgende.sleutel : null;
      const ok = await beslis(besluit);
      if (!ok) gekozen = vorige;
      return ok;
    });
  };
  el.querySelectorAll('.werkitem').forEach((k) => k.addEventListener('click', () => open_(k.dataset.sleutel)));
  open_(gekozen);
}

function voorstelVak(app, v, b) {
  const lener = (id) => app.data.leners.find((l) => l.id === id)?.naam || '';
  const lening = (id) => app.data.leningen.find((l) => l.id === id)?.nummer || '?';
  const ontv = app.data.ontvangsten.find((o) => o.id === v.ontvangst_id);
  switch (v.soort) {
    case 'al_ingevoerd': return ['oranje', 'Voorstel: deze betaling is al ingevoerd', `Er staat al een ontvangst van ${datumKort(ontv?.datum)} met hetzelfde bedrag voor ${lener(v.lener_id)}. Koppel de betaling daaraan, dan ontstaat er geen dubbele ontvangst.`];
    case 'lening': return ['blauw', `Voorstel: ontvangst op ${lening(v.regels[0].lening_id)} van ${lener(v.lener_id)}`, `Reden: ${v.reden}.`];
    case 'verdeling': return ['blauw', `Voorstel: verdelen over ${v.regels.map((r) => lening(r.lening_id)).join(' en ')}`, `Reden: ${v.reden}. Controleer de bedragen per lening.`];
    case 'geen_lening': return ['grijs', 'Voorstel: geen lening', 'Je hebt eerder gekozen om deze IBAN te onthouden als geen lening. Klopt dat nog, kies dan Geen lening.'];
    case 'keuze': return ['grijs', 'Geen voorstel: kies zelf', v.niet_lopend
      ? `${v.reden[0].toUpperCase()}${v.reden.slice(1)}. Hoort de betaling toch bij die lening, zet dan "Toon ook afgeloste leningen" aan. Anders kies je een lopende lening of Geen lening.`
      : `${v.reden[0].toUpperCase()}${v.reden.slice(1)}. Vink de leningen aan en vul per lening het bedrag in.`];
    default: return ['grijs', 'Geen voorstel: onbekende IBAN', b.iban ? 'Deze IBAN staat bij geen enkele lener. Hoort de betaling bij een lening, kies dan de lener. Anders kies je Geen lening.' : 'Deze betaling heeft geen IBAN. Hoort hij bij een lening, kies dan de lener. Anders kies je Geen lening.'];
  }
}

/** T-02: termijn rond de valutadatum, met status en zo nodig de eerstvolgende open termijn. */
function termijnHtml(app, leningId, datum) {
  const r = termijnRond(app.verwerking, leningId, datum);
  if (!r) return '<span class="klein">Geen termijn</span>';
  const t = r.termijn;
  const status = t.open <= 0 ? '<span class="chip chip-groen">al voldaan</span>'
    : t.ontvangen > 0 ? `<span class="chip chip-oranje">deels betaald, open ${euro(t.open)}</span>` : '<span class="chip chip-oranje">open</span>';
  return `Termijn ${esc(datumKort(t.vervaldatum))}: ${euro(t.totaal)}<span class="klein blok">${t.aflossing ? `rente ${euro(t.rente)}, aflossing ${euro(t.aflossing)}` : `alleen rente`}</span>${status}
    ${r.volgende ? `<span class="klein blok">Eerstvolgende open termijn: ${esc(datumKort(r.volgende.vervaldatum))}, ${euro(r.volgende.open)}</span>` : ''}`;
}

function tekenBeslispaneel(app, el, item, beslis) {
  const { dag, boeking: b, voorstel: v } = item;
  let regels = (v.regels || []).map((r) => ({ ...r }));
  let bevestigd = false;
  const rek = eigenRekeningen(app.data).find((r) => r.iban === normIban(dag.iban));
  const [kleur, titel, uitleg] = voorstelVak(app, v, b);
  const alIngevoerd = v.soort === 'al_ingevoerd';
  const ontvDatum = alIngevoerd ? datumKort(app.data.ontvangsten.find((o) => o.id === v.ontvangst_id)?.datum) : '';
  const formulier = `<div class="ontvangst-formulier">
      <div class="rij-lener">
        <label>Lener<select name="lener">${opties([...app.data.leners].sort((x, y) => x.naam.localeCompare(y.naam, 'nl')).map((l) => ({ waarde: l.id, tekst: l.naam })), v.lener_id || '', { leeg: 'Kies een lener' })}</select></label>
        <label class="vinkje"><input type="checkbox" name="afgelost"> Toon ook afgeloste leningen</label>
      </div>
      <div class="leningen-paneel"></div>
      <div class="iban-paneel"></div>
    </div>`;
  el.innerHTML = `<div class="beslispaneel">
    <div class="detail-kop">
      <div class="detail-titel"><span class="bedrag-groot">${euro(b.bedrag)}</span> <span class="van">van ${esc(b.naam || 'onbekende betaler')}</span></div>
      <span class="klein">Gegevens van de bank, niet te wijzigen</span>
    </div>
    <dl class="bankgegevens">
      <div><dt>Ontvangstdatum</dt><dd>${esc(datumKort(b.valutadatum))}${b.boekdatum && b.boekdatum !== b.valutadatum ? ` <span class="klein">(geboekt op ${esc(datumKort(b.boekdatum))})</span>` : ''}</dd></div>
      <div><dt>Op rekening</dt><dd>${rek ? rekNaam(rek) : esc(dag.iban)}</dd></div>
      <div><dt>IBAN betaler</dt><dd>${esc(b.iban || 'geen')}</dd></div>
      <div><dt>Omschrijving</dt><dd>${esc(b.omschrijving || '')}</dd></div>
    </dl>
    <div class="detail-inhoud">
      <div class="voorstel voorstel-${kleur}"><strong>${esc(titel)}</strong><span>${esc(uitleg)}</span></div>
      <div class="meldingen-paneel"></div>
      ${alIngevoerd ? `<details class="toch-nieuw"><summary>Toch als aparte ontvangst verwerken? Toon het formulier</summary><p class="hint">Doe dit alleen als de lener echt twee keer heeft betaald.</p>${formulier}</details>` : formulier}
      <p class="hint">Kies wat er met deze betaling moet gebeuren. Je keuze wordt direct opgeslagen en de volgende betaling gaat open.</p>
    </div>
    <div class="actiebalk">
      <div class="actie-groep">
        ${alIngevoerd
          ? `<button type="button" class="knop" data-actie="koppelen">Koppelen aan ontvangst van ${esc(ontvDatum)}</button><button type="button" class="knop secundair" data-actie="bevestigen">Toch een nieuwe ontvangst maken</button>`
          : `<button type="button" class="knop${v.soort === 'geen_lening' ? ' secundair' : ''}" data-actie="bevestigen">Ontvangst opslaan</button>`}
      </div>
      <div class="actie-groep geen-lening">
        <button type="button" class="knop ${v.soort === 'geen_lening' ? '' : 'neutraal'}" data-actie="geen_lening">Geen lening</button>
        <label class="vinkje klein"><input type="checkbox" name="onthoud" ${v.soort === 'geen_lening' ? 'checked' : ''} ${b.iban ? '' : 'disabled'}> IBAN onthouden als geen lening</label>
      </div>
      <button type="button" class="link later" data-actie="later">Later beslissen</button>
    </div>
  </div>`;
  const mel = el.querySelector('.meldingen-paneel');
  const lenerSel = el.querySelector('[name=lener]');
  const tekenLeningen = () => {
    const lenerId = lenerSel.value;
    const metAfgelost = el.querySelector('[name=afgelost]').checked;
    // T-05: afgeloste leningen alleen met het vinkje, ook als het voorstel er een noemt.
    if (!metAfgelost) regels = regels.filter((r) => (app.data.leningen.find((l) => l.id === r.lening_id)?.status || 'lopend') === 'lopend');
    const lijst = app.data.leningen.filter((l) => l.lener_ids.includes(lenerId) && (metAfgelost || (l.status || 'lopend') === 'lopend'))
      .sort((x, y) => x.nummer.localeCompare(y.nummer, 'nl', { numeric: true }));
    const doel = el.querySelector('.leningen-paneel');
    if (!lenerId) { doel.innerHTML = ''; return; }
    if (!lijst.length) { doel.innerHTML = '<div class="melding waarschuwing">Deze lener heeft geen lopende lening. Zet het vinkje "Toon ook afgeloste leningen" aan als de betaling bij een afgeloste lening hoort.</div>'; return; }
    if (lijst.length === 1 && !regels.length) regels = [{ lening_id: lijst[0].id, bedrag: b.bedrag / 100 }];
    doel.innerHTML = `<div class="tabel-schuif"><table class="tabel compact regels"><thead><tr><th>Lening</th><th>Termijn rond deze datum</th><th class="getal">Bedrag naar deze lening (€)</th></tr></thead><tbody>
      ${lijst.map((l) => {
        const r = regels.find((x) => x.lening_id === l.id);
        return `<tr data-lening="${esc(l.id)}"><td><label class="vinkje"><input type="checkbox" class="kies" ${r ? 'checked' : ''}> <span><strong>${esc(l.nummer)}</strong><span class="klein blok">${esc(TEKST.aflossingsvorm[l.aflossingsvorm] || '')}${(l.status || 'lopend') !== 'lopend' ? ` (${esc(l.status)})` : ''}</span></span></label></td>
          <td class="termijn-rond">${termijnHtml(app, l.id, b.valutadatum)}</td>
          <td class="getal"><input class="regel-bedrag smal" inputmode="decimal" aria-label="Bedrag naar ${esc(l.nummer)}" value="${r ? esc(euroInvoer(naarCenten(r.bedrag))) : ''}"></td></tr>`;
      }).join('')}</tbody></table></div>
      <details class="meer-opties"><summary>Meer opties: wat te doen bij te veel betaald</summary>
        ${lijst.map((l) => `<label class="keuze-regel" data-lening="${esc(l.id)}">Bij te veel betaald op ${esc(l.nummer)}<select class="keuze">${opties(Object.entries(TEKST.keuze).map(([waarde, tekst]) => ({ waarde, tekst })), regels.find((x) => x.lening_id === l.id)?.keuze || '')}</select></label>`).join('')}
      </details>`;
  };
  const tekenIban = () => {
    const st = ibanStatus(b.iban, lenerSel.value, app.data.leners);
    const doel = el.querySelector('.iban-paneel');
    const naam = app.data.leners.find((l) => l.id === lenerSel.value)?.naam || 'deze lener';
    if (st.soort === 'nieuw' && lenerSel.value) {
      doel.innerHTML = `<fieldset class="melding info iban-vraag"><legend>Deze IBAN staat nog niet bij ${esc(naam)}. Toevoegen?</legend>
        <label class="inline"><input type="radio" name="iban_toevoegen" value="ja"> Ja, toevoegen aan de lener</label>
        <label class="inline"><input type="radio" name="iban_toevoegen" value="nee"> Nee, alleen deze betaling</label></fieldset>`;
    } else if (st.soort === 'andere') {
      doel.innerHTML = `<div class="melding waarschuwing">Let op: deze IBAN staat bij een andere lener: <strong>${esc(st.lener.naam)}</strong>.</div>`;
    } else doel.innerHTML = '';
  };
  const leesRegels = () => [...el.querySelectorAll('tr[data-lening]')].filter((tr) => tr.querySelector('.kies').checked).map((tr) => {
    const r = { lening_id: tr.dataset.lening, bedrag: leesGetal(tr.querySelector('.regel-bedrag').value) };
    const keuze = el.querySelector(`.keuze-regel[data-lening="${tr.dataset.lening}"] .keuze`)?.value;
    if (keuze) r.keuze = keuze;
    return r;
  });
  lenerSel.addEventListener('change', () => { regels = []; tekenLeningen(); tekenIban(); bevestigd = false; });
  el.querySelector('[name=afgelost]').addEventListener('change', () => { regels = leesRegels(); tekenLeningen(); });
  tekenLeningen();
  tekenIban();

  el.querySelectorAll('[data-actie]').forEach((knop) => knop.addEventListener('click', async () => {
    const actie = knop.dataset.actie;
    const basis = { dag, boeking: b, actie };
    if (actie === 'later') { await beslis({ ...basis, reden: 'Bijschrijving uit afschrift op later gezet' }); return; }
    if (actie === 'geen_lening') {
      await beslis({ ...basis, onthoud_geen_lening: el.querySelector('[name=onthoud]').checked, reden: 'Bijschrijving uit afschrift: geen lening' });
      return;
    }
    if (actie === 'koppelen') {
      await beslis({ ...basis, ontvangst_id: v.ontvangst_id, reden: 'Bijschrijving uit afschrift gekoppeld aan een ingevoerde ontvangst' });
      return;
    }
    // Ontvangst opslaan. Bij "al ingevoerd" eerst het formulier tonen.
    const toch = el.querySelector('.toch-nieuw');
    if (toch && !toch.open) { toch.open = true; mel.innerHTML = meldingen([], ['Controleer lener en lening in het formulier en klik nogmaals op "Toch een nieuwe ontvangst maken".']); return; }
    const lenerId = lenerSel.value;
    let nieuweRegels = leesRegels();
    const fouten = [];
    if (!lenerId) fouten.push('Kies een lener.');
    if (!nieuweRegels.length) fouten.push('Kies minstens één lening.');
    if (nieuweRegels.length === 1 && (nieuweRegels[0].bedrag === null || Number.isNaN(nieuweRegels[0].bedrag))) nieuweRegels[0].bedrag = b.bedrag / 100;
    if (nieuweRegels.some((r) => r.bedrag === null || Number.isNaN(r.bedrag))) fouten.push('Vul bij elke gekozen lening een geldig bedrag in.');
    else if (nieuweRegels.length && nieuweRegels.reduce((s, r) => s + naarCenten(r.bedrag), 0) !== b.bedrag) fouten.push(`De bedragen per lening tellen niet op tot het bedrag van de betaling (${formatEuro(b.bedrag)}).`);
    const st = ibanStatus(b.iban, lenerId, app.data.leners);
    const keuze = el.querySelector('[name=iban_toevoegen]:checked')?.value || null;
    if (st.soort === 'nieuw' && lenerId && !keuze) fouten.push('Kies of de IBAN aan de lener moet worden toegevoegd.');
    if (!fouten.length) {
      nieuweRegels = nieuweRegels.map((r) => ({ ...r }));
      const kandidaat = { id: 'controle', datum: b.valutadatum, bedrag: b.bedrag / 100, lener_id: lenerId, tegenrekening: b.iban, omschrijving: b.omschrijving, regels: nieuweRegels };
      const c = controleerOntvangst(kandidaat, app.data, app.peildatum);
      fouten.push(...c.fouten);
      if (!c.fouten.length && c.waarschuwingen.length && !bevestigd) {
        mel.innerHTML = `${meldingen([], c.waarschuwingen)}<div class="melding waarschuwing"><strong>Controleer de waarschuwing.</strong> Klopt het toch? Klik dan nogmaals op "${esc(knop.textContent.trim())}".</div>`;
        bevestigd = true;
        return;
      }
    }
    if (fouten.length) { mel.innerHTML = meldingen(fouten); return; }
    await beslis({ ...basis, lener_id: lenerId, regels: nieuweRegels, iban_toevoegen: keuze === 'ja', reden: 'Ontvangst bevestigd uit afschrift' });
  }));
}

function tekenEerder(app, el) {
  const rek = eigenRekeningen(app.data);
  const perRek = new Map();
  for (const x of app.data.afschriftboekingen) {
    if (!perRek.has(x.rekening)) perRek.set(x.rekening, []);
    perRek.get(x.rekening).push(x);
  }
  if (!perRek.size) { el.innerHTML = '<p class="leeg">Nog geen ingelezen bijschrijvingen.</p>'; return; }
  const moment = (iso) => (iso ? new Date(iso).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' }) : '');
  el.innerHTML = [...perRek.entries()].map(([iban, lijst]) => {
    const naam = rek.find((r) => r.iban === iban)?.geldgever || '';
    const rijen = [...lijst].sort((a, b) => (a.valutadatum < b.valutadatum ? 1 : a.valutadatum > b.valutadatum ? -1 : 0)).map((x) => `<tr>
      <td>${esc(datumKort(x.valutadatum))}</td><td class="klein">${esc(x.kenmerk || 'zonder kenmerk')}</td>
      <td>${esc(STATUS_TEKST[x.status] || x.status)}${x.ontvangst_id && x.status !== 'ontvangst_verwijderd' ? ` <a href="#/invoer/${esc(x.ontvangst_id)}">bekijken</a>` : ''}</td>
      <td>${esc(x.door || '')}, ${esc(moment(x.op))}${x.status === 'ontvangst_verwijderd' ? `<br><span class="klein">verwijderd door ${esc(x.verwijderd_door || '')}, ${esc(moment(x.verwijderd_op))}; wordt niet opnieuw aangeboden</span>` : ''}</td>
      <td>${x.status === 'geen_lening' ? `<button type="button" class="link terugdraaien" data-sleutel="${esc(x.id)}">Terugdraaien</button>` : ''}</td></tr>`).join('');
    return `<section><h2>${esc(naam)} (rekening eindigt op ${esc(iban.slice(-4))})</h2>
      <table class="tabel compact eerder"><thead><tr><th>Valutadatum</th><th>Kenmerk</th><th>Status</th><th>Wie en wanneer</th><th></th></tr></thead><tbody>${rijen}</tbody></table></section>`;
  }).join('') + '<p class="hint">Bij "geen lening" en "later" bewaart Kuparium geen naam, IBAN of bedrag. Terugdraaien van "geen lening": de bijschrijving wordt weer aangeboden zodra je het afschrift van die dag opnieuw inleest.</p>';
  el.querySelectorAll('.terugdraaien').forEach((knop) => knop.addEventListener('click', async () => {
    if (!confirm('"Geen lening" terugdraaien? De bijschrijving wordt weer aangeboden als je het afschrift van die dag opnieuw inleest.')) return;
    if (await app.wijzig((d) => draaiGeenLeningTerug(d, knop.dataset.sleutel), '"Geen lening" teruggedraaid')) tekenEerder(app, el);
  }));
}

