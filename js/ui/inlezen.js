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
  ingelezenTot, gatenIn, normIban, isTeBeslissen, boekingSleutel, isAfgehandeld, STATUS_TEKST, EERSTE_DATUM,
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

export async function toon(app, root) {
  if (!app.kanBewerken()) {
    root.innerHTML = `<p><a href="#/invoer">&larr; Naar invoer</a></p><h1>Afschrift inlezen</h1>
      <div class="melding info">Afschriften inlezen kan alleen met de rol beheerder of bewerken.</div>${ingelezenTotHtml(app.data)}`;
    return;
  }
  root.innerHTML = `<p><a href="#/invoer">&larr; Naar invoer</a></p>
    <h1>Afschrift inlezen</h1>
    <p class="sub">Lees de camt.053-export van de bank in (een zip met per rekening per dag één dagafschrift). Het afschrift komt één keer in een tijdelijke tabel; daarna kun je op elk moment verder met nalopen, ook op een andere computer. Kuparium stelt per bijschrijving voor; jij beslist per bijschrijving.</p>
    <div id="meldingen"></div>
    <div class="knoppen tabs" role="tablist">
      <button type="button" class="knop" data-tab="nalopen" id="tab-nalopen">Nalopen</button>
      <button type="button" class="knop secundair" data-tab="eerder" id="tab-eerder">Eerder ingelezen</button>
    </div>
    <div id="paneel-nalopen">
      <section>
        <h2>Zip kiezen</h2>
        ${eigenRekeningen(app.data).length ? '' : '<div class="melding waarschuwing">Er staan nog geen eigen rekeningen onder <a href="#/instellingen">Instellingen</a> (bij Geldgevers). Afschriften van rekeningen die daar niet staan, worden niet ingelezen.</div>'}
        <div class="knoppen"><label class="knop bestand">Zip kiezen<input type="file" id="zip" accept=".zip,.xml,application/zip" hidden></label></div>
        <div id="upload"></div>
      </section>
      <section>
        <h2>In de tijdelijke tabel</h2>
        <div id="tijdelijk"><p class="leeg">Laden...</p></div>
      </section>
      <section>
        <h2>Bijschrijvingen nalopen</h2>
        <div id="teller"></div>
        <div id="lijst"></div>
      </section>
    </div>
    <div id="paneel-eerder" hidden></div>`;

  const melding = root.querySelector('#meldingen');
  let tijdelijk = [];

  const toonTab = (tab) => {
    root.querySelector('#paneel-nalopen').hidden = tab !== 'nalopen';
    root.querySelector('#paneel-eerder').hidden = tab !== 'eerder';
    root.querySelector('#tab-nalopen').className = `knop${tab === 'nalopen' ? '' : ' secundair'}`;
    root.querySelector('#tab-eerder').className = `knop${tab === 'eerder' ? '' : ' secundair'}`;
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
      }, `${nieuw.length} dagafschrift${nieuw.length === 1 ? '' : 'en'} ingelezen, ${klaar.length} zonder open bijschrijvingen verwerkt`);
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
    tekenTijdelijk(app, root.querySelector('#tijdelijk'), tijdelijk);
    tekenLijst(app, root, tijdelijk, async (besluit) => {
      const { dag } = besluit;
      let klaar = false;
      const ok = await app.wijzig((d) => {
        ({ klaar } = pasBeslissingToe(d, { ...besluit, door: app.gebruiker.naam, nu: new Date().toISOString(), nieuwId: () => nieuwId('ontv') }));
      }, besluit.reden);
      if (!ok) return false;
      if (besluit.actie !== 'later') sessieAfgehandeld += 1;
      if (klaar) {
        try { await app.opslag.verwijderAfschriften([dag.code]); } catch { /* volgende keer opnieuw (ruimOp) */ }
        tijdelijk = tijdelijk.filter((x) => x.code !== dag.code);
      }
      await ruimOp();
      teken();
      return true;
    });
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
      await laadTijdelijk();
    } catch (fout) {
      doel.innerHTML = meldingen([fout.message]);
    }
  });

  await laadTijdelijk();
}

function uploadHtml(b, extra, r, totaal) {
  const rek = b.perRekening.map((x) => `<tr>
      <td>${esc(x.geldgever)} (eindigt op ${esc(normIban(x.iban).slice(-4))})</td>
      <td>${x.dagafschriften ? `${esc(datumKort(x.van))} t/m ${esc(datumKort(x.tot))}` : ''}</td>
      <td class="getal">${x.dagafschriften}</td><td class="getal">${x.nieuw}</td><td class="getal">${x.afgehandeld}</td><td class="getal">${x.later}</td><td class="getal">${x.voorStart}</td>
      <td class="getal">${x.alIngelezen + x.alInTabel}</td>
    </tr>${x.gaten.length ? `<tr><td colspan="8"><div class="melding waarschuwing gat">Er ontbreekt een afschrift: ${x.gaten.map((g) => `tussen ${esc(datumKort(g.na))} en ${esc(datumKort(g.voor))}`).join('; ')}. Het saldo sluit daar niet aan op het vorige afschrift. Je kunt verder, maar "ingelezen tot" komt niet voorbij het gat. Lees de ontbrekende afschriften alsnog in.</div></td></tr>` : ''}`).join('');
  return `<div class="melding ok">${totaal} dagafschrift${totaal === 1 ? '' : 'en'} gelezen; ${r.opgeslagen} opgeslagen in de tijdelijke tabel${r.overgeslagen ? `, ${r.overgeslagen} stonden er al` : ''}.</div>
    ${extra.length ? meldingen([], extra) : ''}
    ${rek ? `<table class="tabel compact" id="upload-overzicht"><thead><tr><th>Rekening</th><th>Periode</th><th class="getal">Dagafschriften</th><th class="getal">Nieuw</th><th class="getal">Al afgehandeld</th><th class="getal">Eerder op later</th><th class="getal">Vóór ${esc(datumKort(EERSTE_DATUM))} (genegeerd)</th><th class="getal">Al eerder ingelezen</th></tr></thead><tbody>${rek}</tbody></table>` : ''}`;
}

function tekenTijdelijk(app, el, tijdelijk) {
  const rek = eigenRekeningen(app.data);
  if (!rek.length && !tijdelijk.length) { el.innerHTML = '<p class="leeg">Nog geen eigen rekeningen ingesteld.</p>'; return; }
  const rijen = rek.map((r) => {
    const dagen = tijdelijk.filter((d) => normIban(d.iban) === r.iban);
    const open = dagen.reduce((som, d) => som + d.boekingen.filter((b) => isTeBeslissen(b) && !isAfgehandeld(app.data, boekingSleutel(d, b))).length, 0);
    const oudste = dagen.length ? dagen.map((d) => d.datum).sort()[0] : null;
    const gaten = gatenIn(app.data.afschriften.filter((a) => normIban(a.rekening) === r.iban && a.datum >= EERSTE_DATUM));
    const tot = ingelezenTot(app.data, r.iban);
    return `<tr><td>${esc(r.geldgever)} (eindigt op ${esc(r.iban.slice(-4))})</td><td class="getal">${dagen.length}</td><td class="getal">${open}</td>
      <td>${oudste ? esc(datumKort(oudste)) : ''}</td><td>${tot ? esc(datumKort(tot)) : 'nog niets'}</td></tr>
      ${gaten.length ? `<tr><td colspan="5"><div class="melding waarschuwing gat">Er ontbreekt een afschrift: ${gaten.map((g) => `tussen ${esc(datumKort(g.na))} en ${esc(datumKort(g.voor))}`).join('; ')}.</div></td></tr>` : ''}`;
  }).join('');
  el.innerHTML = `<table class="tabel compact"><thead><tr><th>Rekening</th><th class="getal">Dagafschriften</th><th class="getal">Open bijschrijvingen</th><th>Oudste onverwerkte dag</th><th>Ingelezen tot</th></tr></thead><tbody>${rijen}</tbody></table>
    <p class="hint">De tijdelijke tabel bevat het hele afschrift, ook afschrijvingen. Een dagafschrift verdwijnt eruit zodra al zijn bijschrijvingen beslist zijn. Er is geen automatische termijn: zolang een bijschrijving op later staat, blijft het dagafschrift staan.</p>
    ${app.gebruiker.rol === 'beheerder' && tijdelijk.length ? '<div class="knoppen"><button type="button" class="knop gevaar" id="leeg-tijdelijk">Tijdelijke tabel leegmaken</button></div>' : ''}`;
  el.querySelector('#leeg-tijdelijk')?.addEventListener('click', async () => {
    if (!confirm('De tijdelijke tabel leegmaken? Beslissingen die al zijn genomen blijven bewaard; onverwerkte bijschrijvingen komen terug als je de zip opnieuw inleest.')) return;
    await app.opslag.leegAfschriften();
    app.toon();
  });
}

function voorstelTekst(app, v) {
  const lening = (id) => app.data.leningen.find((l) => l.id === id)?.nummer || '?';
  const lener = (id) => app.data.leners.find((l) => l.id === id)?.naam || '';
  switch (v.soort) {
    case 'lening': return `lening ${esc(lening(v.regels[0].lening_id))} van ${esc(lener(v.lener_id))}`;
    case 'verdeling': return `verdeling: ${v.regels.map((r) => `${esc(lening(r.lening_id))} ${esc(formatEuro(naarCenten(r.bedrag)))}`).join(', ')} (${esc(lener(v.lener_id))})`;
    case 'al_ingevoerd': return `al ingevoerd (${esc(lener(v.lener_id))})`;
    case 'geen_lening': return 'geen lening';
    case 'keuze': return v.lener_id ? `kies de lening (${esc(lener(v.lener_id))})` : 'kies';
    default: return 'geen voorstel';
  }
}

function tekenLijst(app, root, tijdelijk, beslis) {
  const open = openBoekingen(app.data, tijdelijk);
  const later = open.filter((x) => x.eerderLater).length;
  root.querySelector('#teller').innerHTML = `<p class="voortgang"><strong>${open.length}</strong> open bijschrijving${open.length === 1 ? '' : 'en'}${later ? `, waarvan ${later} eerder op later gezet` : ''}. Deze sessie afgehandeld: ${sessieAfgehandeld}.</p>`;
  const el = root.querySelector('#lijst');
  if (!open.length) { el.innerHTML = '<p class="leeg">Geen open bijschrijvingen. Kies een zip om in te lezen.</p>'; return; }
  const items = open.map((x) => ({ ...x, voorstel: stelVoor(x.boeking, app.data, app.verwerking, x.sleutel) }));
  el.innerHTML = `<table class="tabel compact" id="boekingen"><thead><tr><th>Valutadatum</th><th class="getal">Bedrag</th><th>Betaler</th><th>Omschrijving</th><th>Voorstel en reden</th><th></th></tr></thead><tbody>
    ${items.map((x, i) => `<tr data-i="${i}" class="boeking${x.eerderLater ? ' later' : ''}">
      <td>${esc(datumKort(x.boeking.valutadatum))}${x.boeking.boekdatum !== x.boeking.valutadatum ? `<br><span class="klein">geboekt ${esc(datumKort(x.boeking.boekdatum))}</span>` : ''}</td>
      <td class="getal">${euro(x.boeking.bedrag)}</td>
      <td>${esc(x.boeking.naam)}<br><span class="klein">${esc(x.boeking.iban || 'geen IBAN')}</span></td>
      <td class="klein">${esc(x.boeking.omschrijving)}</td>
      <td>${voorstelTekst(app, x.voorstel)}<br><span class="klein reden">${esc(x.voorstel.reden)}</span>${x.eerderLater ? '<br><span class="label waarschuwing">eerder aangeboden, nog niet afgehandeld</span>' : ''}${x.boeking.kenmerk ? '' : '<br><span class="klein">zonder kenmerk van de bank</span>'}</td>
      <td><button type="button" class="knop klein open-boeking">Beslissen</button></td>
    </tr><tr class="beslis-rij" hidden><td colspan="6"></td></tr>`).join('')}
    </tbody></table>`;
  el.querySelectorAll('.open-boeking').forEach((knop) => knop.addEventListener('click', () => {
    const tr = knop.closest('tr');
    const doel = tr.nextElementSibling;
    el.querySelectorAll('.beslis-rij').forEach((r) => { if (r !== doel) { r.hidden = true; r.firstElementChild.innerHTML = ''; } });
    doel.hidden = !doel.hidden;
    if (!doel.hidden) tekenBeslispaneel(app, doel.firstElementChild, items[Number(tr.dataset.i)], beslis);
  }));
  // De eerste open bijschrijving staat meteen open.
  el.querySelector('.open-boeking')?.click();
}

function tekenBeslispaneel(app, el, item, beslis) {
  const { dag, boeking: b, voorstel: v } = item;
  let regels = (v.regels || []).map((r) => ({ ...r }));
  let bevestigd = false;
  el.innerHTML = `<div class="beslispaneel">
    <div class="meldingen-paneel"></div>
    <div class="rij3">
      <label>Lener<select name="lener">${opties([...app.data.leners].sort((x, y) => x.naam.localeCompare(y.naam, 'nl')).map((l) => ({ waarde: l.id, tekst: l.naam })), v.lener_id || '', { leeg: 'Kies lener' })}</select></label>
      <label class="vinkje"><input type="checkbox" name="afgelost"> ook afgeloste leningen</label>
      <p class="klein">Datum ${esc(datumKort(b.valutadatum))}, bedrag ${euro(b.bedrag)} en IBAN komen van de bank en zijn niet te wijzigen.</p>
    </div>
    <div class="leningen-paneel"></div>
    <div class="iban-paneel"></div>
    <div class="knoppen">
      <button type="button" class="knop" data-actie="bevestigen">Bevestigen</button>
      ${v.soort === 'al_ingevoerd' ? `<button type="button" class="knop secundair" data-actie="koppelen">Is dezelfde als de ontvangst van ${esc(datumKort(app.data.ontvangsten.find((o) => o.id === v.ontvangst_id)?.datum))}</button>` : ''}
      <button type="button" class="knop secundair" data-actie="geen_lening">Geen lening</button>
      <label class="vinkje klein"><input type="checkbox" name="onthoud" ${v.soort === 'geen_lening' ? 'checked' : ''} ${b.iban ? '' : 'disabled'}> deze IBAN onthouden als geen lening</label>
      <button type="button" class="knop secundair" data-actie="later">Later</button>
    </div>
  </div>`;
  const mel = el.querySelector('.meldingen-paneel');
  const lenerSel = el.querySelector('[name=lener]');
  const tekenLeningen = () => {
    const lenerId = lenerSel.value;
    const metAfgelost = el.querySelector('[name=afgelost]').checked;
    const lijst = app.data.leningen.filter((l) => l.lener_ids.includes(lenerId) && (metAfgelost || (l.status || 'lopend') === 'lopend' || regels.some((r) => r.lening_id === l.id)))
      .sort((x, y) => x.nummer.localeCompare(y.nummer, 'nl', { numeric: true }));
    const doel = el.querySelector('.leningen-paneel');
    if (!lenerId) { doel.innerHTML = ''; return; }
    if (!lijst.length) { doel.innerHTML = '<div class="melding waarschuwing">Deze lener heeft geen lopende lening. Zet het vinkje "ook afgeloste leningen" aan als de betaling bij een afgeloste lening hoort.</div>'; return; }
    if (lijst.length === 1 && !regels.length) regels = [{ lening_id: lijst[0].id, bedrag: b.bedrag / 100 }];
    doel.innerHTML = `<table class="tabel compact regels"><thead><tr><th>Lening</th><th class="getal">Bedrag (€)</th><th>Bij te veel betaald</th></tr></thead><tbody>
      ${lijst.map((l) => {
        const r = regels.find((x) => x.lening_id === l.id);
        return `<tr data-lening="${esc(l.id)}"><td><label class="vinkje"><input type="checkbox" class="kies" ${r ? 'checked' : ''}> ${esc(l.nummer)} <span class="klein">${esc(TEKST.aflossingsvorm[l.aflossingsvorm] || '')}${(l.status || 'lopend') !== 'lopend' ? ` (${esc(l.status)})` : ''}</span></label></td>
          <td class="getal"><input class="regel-bedrag smal" inputmode="decimal" value="${r ? esc(euroInvoer(naarCenten(r.bedrag))) : ''}"></td>
          <td><select class="keuze">${opties(Object.entries(TEKST.keuze).map(([waarde, tekst]) => ({ waarde, tekst })), r?.keuze || '')}</select></td></tr>`;
      }).join('')}</tbody></table>`;
  };
  const tekenIban = () => {
    const st = ibanStatus(b.iban, lenerSel.value, app.data.leners);
    const doel = el.querySelector('.iban-paneel');
    if (st.soort === 'nieuw' && lenerSel.value) {
      doel.innerHTML = `<fieldset class="melding info iban-vraag"><legend>IBAN toevoegen aan deze lener?</legend>
        <label class="inline"><input type="radio" name="iban_toevoegen" value="ja"> Toevoegen</label>
        <label class="inline"><input type="radio" name="iban_toevoegen" value="nee"> Niet toevoegen</label></fieldset>`;
    } else if (st.soort === 'andere') {
      doel.innerHTML = `<div class="melding waarschuwing">Let op: deze IBAN staat bij een andere lener: <strong>${esc(st.lener.naam)}</strong>.</div>`;
    } else doel.innerHTML = '';
  };
  const leesRegels = () => [...el.querySelectorAll('tr[data-lening]')].filter((tr) => tr.querySelector('.kies').checked).map((tr) => {
    const r = { lening_id: tr.dataset.lening, bedrag: leesGetal(tr.querySelector('.regel-bedrag').value) };
    if (tr.querySelector('.keuze').value) r.keuze = tr.querySelector('.keuze').value;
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
    // Bevestigen: ontvangst maken.
    const lenerId = lenerSel.value;
    let nieuweRegels = leesRegels();
    const fouten = [];
    if (!lenerId) fouten.push('Kies een lener.');
    if (!nieuweRegels.length) fouten.push('Kies minstens één lening.');
    if (nieuweRegels.length === 1 && (nieuweRegels[0].bedrag === null || Number.isNaN(nieuweRegels[0].bedrag))) nieuweRegels[0].bedrag = b.bedrag / 100;
    if (nieuweRegels.some((r) => r.bedrag === null || Number.isNaN(r.bedrag))) fouten.push('Vul bij elke gekozen lening een geldig bedrag in.');
    else if (nieuweRegels.length && nieuweRegels.reduce((s, r) => s + naarCenten(r.bedrag), 0) !== b.bedrag) fouten.push(`De verdeling telt niet op tot het bedrag van de bijschrijving (${formatEuro(b.bedrag)}).`);
    const st = ibanStatus(b.iban, lenerId, app.data.leners);
    const keuze = el.querySelector('[name=iban_toevoegen]:checked')?.value || null;
    if (st.soort === 'nieuw' && lenerId && !keuze) fouten.push('Kies of de IBAN aan de lener moet worden toegevoegd.');
    if (!fouten.length) {
      nieuweRegels = nieuweRegels.map((r) => ({ ...r }));
      const kandidaat = { id: 'controle', datum: b.valutadatum, bedrag: b.bedrag / 100, lener_id: lenerId, tegenrekening: b.iban, omschrijving: b.omschrijving, regels: nieuweRegels };
      const c = controleerOntvangst(kandidaat, app.data, app.peildatum);
      fouten.push(...c.fouten);
      if (!c.fouten.length && c.waarschuwingen.length && !bevestigd) {
        mel.innerHTML = `${meldingen([], c.waarschuwingen)}<div class="melding waarschuwing"><strong>Controleer de waarschuwing.</strong> Klopt het toch? Klik dan nogmaals op Bevestigen.</div>`;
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

