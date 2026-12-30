// Verwerkt de hele administratie: alle leningen, signaleringen ("aandacht
// nodig"), saldi en jaaroverzichten. Pure functies zonder opslag of scherm.

import {
  verwerkLening, saldoBeginDag, saldoEindeDag, AFLOSSINGSVORMEN, FREQUENTIES, einddatumNodig, maakSegmenten, normaliseerVorm,
} from './verwerking.js';
import { plusDagen, isGeldig, formatDatum, binnenBereik } from './datum.js';

const BEREIK_TEKST = 'het jaartal moet tussen 2000 en 2200 liggen';
// Meldt een geldige datum buiten 2000 tot en met 2200 (W-015).
function controleerBereik(fouten, naam, iso) {
  if (iso && isGeldig(iso) && !binnenBereik(iso)) fouten.push(`${naam}: ${BEREIK_TEKST}.`);
}
import { naarCenten, formatEuro } from './geld.js';

export function legeAdministratie() {
  return {
    versie: 1,
    geldgevers: [
      { id: 'prive', naam: 'Privé' },
      { id: 'bv', naam: 'BV' },
    ],
    leners: [],
    leningen: [],
    ontvangsten: [],
  };
}

export function regelsPerLening(data) {
  const map = new Map();
  for (const o of data.ontvangsten) {
    (o.regels || []).forEach((r, i) => {
      if (!map.has(r.lening_id)) map.set(r.lening_id, []);
      map.get(r.lening_id).push({
        ontvangst_id: o.id, regel: i, datum: o.datum, bedrag: r.bedrag, rente: r.rente ?? null, aflossing: r.aflossing ?? null, keuze: r.keuze ?? null,
      });
    });
  }
  return map;
}

export function normaliseerIban(iban) {
  return String(iban || '').replace(/\s+/g, '').toUpperCase();
}

// F-11: stelt op basis van een bekende tegenrekening een lener voor.
export function stelLenerVoor(iban, leners) {
  const n = normaliseerIban(iban);
  if (!n) return null;
  return leners.find((l) => (l.tegenrekeningen || []).some((t) => normaliseerIban(t) === n)) || null;
}

// W-030: hoort een IBAN al bij deze lener, bij een andere lener, of nog bij niemand?
// soort: 'leeg' (geen IBAN), 'bekend' (staat al bij deze lener), 'andere'
// (staat bij een andere lener; die staat in lener), 'nieuw' (nog nergens).
export function ibanStatus(iban, lenerId, leners) {
  const n = normaliseerIban(iban);
  if (!n) return { soort: 'leeg' };
  const eigenaar = stelLenerVoor(n, leners);
  if (!eigenaar) return { soort: 'nieuw' };
  if (eigenaar.id === lenerId) return { soort: 'bekend', lener: eigenaar };
  return { soort: 'andere', lener: eigenaar };
}

function lenerNamen(data, ids) {
  return (ids || []).map((id) => data.leners.find((l) => l.id === id)?.naam || '?').join(', ');
}

export function verwerkAlles(data, peildatum) {
  const regels = regelsPerLening(data);
  const resultaten = new Map();
  for (const lening of data.leningen) {
    resultaten.set(lening.id, verwerkLening(lening, regels.get(lening.id) || [], peildatum));
  }
  const aandacht = maakSignalen(data, resultaten, peildatum);
  return { resultaten, aandacht, totalen: maakTotalen(data, resultaten), peildatum };
}

function maakTotalen(data, resultaten) {
  const perGeldgever = Object.fromEntries(data.geldgevers.map((g) => [g.id, 0]));
  const perLener = Object.fromEntries(data.leners.map((l) => [l.id, 0]));
  let totaal = 0;
  let lopend = 0;
  for (const [id, r] of resultaten) {
    const lening = data.leningen.find((l) => l.id === id);
    perGeldgever[lening.geldgever_id] = (perGeldgever[lening.geldgever_id] || 0) + r.saldo;
    // Een gezamenlijke lening telt bij elke lener volledig mee (hoofdelijk).
    for (const lid of lening.lener_ids || []) perLener[lid] = (perLener[lid] || 0) + r.saldo;
    totaal += r.saldo;
    if ((lening.status || 'lopend') === 'lopend') lopend += 1;
  }
  return { perGeldgever, perLener, totaal, aantalLopend: lopend };
}

const ERNST_VOLGORDE = { hoog: 0, middel: 1, info: 2 };

function maakSignalen(data, resultaten, peildatum) {
  const lijst = [];
  const voeg = (s) => lijst.push(s);

  for (const lening of data.leningen) {
    const r = resultaten.get(lening.id);
    const basis = { lening_id: lening.id, lening_nummer: lening.nummer, leners: lenerNamen(data, lening.lener_ids) };
    const status = lening.status || 'lopend';

    for (const s of r.signalen) {
      voeg({ ...basis, ernst: s.ernst === 'fout' ? 'hoog' : 'middel', soort: 'gegevens', tekst: s.tekst, verschil: null });
    }

    if (r.saldo < 0) {
      voeg({ ...basis, ernst: 'hoog', soort: 'saldo', tekst: 'Er is meer afgelost dan er openstond.', verschil: -r.saldo });
    }
    if (status === 'lopend' && r.saldo === 0 && r.mutaties.some((m) => m.soort === 'aflossing' || m.soort === 'kwijtschelding')) {
      voeg({ ...basis, ernst: 'info', soort: 'status', tekst: 'Saldo is nul. Zet de status van deze lening op afgelost.', verschil: null });
    }
    if (status !== 'lopend' && r.saldo > 0) {
      voeg({ ...basis, ernst: 'middel', soort: 'status', tekst: `Status is ${status}, maar er staat nog ${formatEuro(r.saldo)} open.`, verschil: null });
    }

    if (status === 'lopend') {
      const achter = r.termijnen.filter((t) => t.status === 'achterstand');
      if (achter.length) {
        const bedrag = achter.reduce((s, t) => s + t.open, 0);
        voeg({
          ...basis, ernst: 'hoog', soort: 'achterstand',
          tekst: `${achter.length} termijn${achter.length > 1 ? 'en' : ''} in achterstand, oudste vervaldatum ${formatDatum(achter[0].vervaldatum)}.`,
          verschil: -bedrag,
        });
      }
      for (const t of r.termijnen.filter((x) => x.status === 'verlopen' || x.status === 'te_laag')) {
        voeg({
          ...basis, ernst: 'middel', soort: 'te_laat',
          tekst: t.status === 'te_laag'
            ? `Termijn van ${formatDatum(t.vervaldatum)} is te laag betaald.`
            : `Termijn van ${formatDatum(t.vervaldatum)} is nog niet ontvangen.`,
          verschil: -t.open,
        });
      }
    }

    for (const o of r.ontvangsten) {
      if (o.wijze === 'te_beoordelen') {
        voeg({
          ...basis, ernst: 'hoog', soort: 'beoordelen', ontvangst_id: o.ontvangst_id,
          tekst: `Ontvangst van ${formatEuro(o.bedrag)} op ${formatDatum(o.datum)}: ${o.reden} Verdeel hem handmatig over rente en aflossing.`,
          verschil: o.verwacht === null ? null : o.bedrag - o.verwacht,
        });
      } else if (o.wijze === 'deels') {
        // W-019: volle termijnen zijn verwerkt, het restant wacht op een keuze.
        voeg({
          ...basis, ernst: 'hoog', soort: 'beoordelen', ontvangst_id: o.ontvangst_id,
          tekst: `Ontvangst van ${formatEuro(o.bedrag)} op ${formatDatum(o.datum)}: ${o.reden} Kies bij de ontvangst wat er met het restant van ${formatEuro(o.restant)} gebeurt.`,
          verschil: o.restant,
        });
      } else if (o.wijze === 'voor_start') {
        voeg({ ...basis, ernst: 'info', soort: 'voor_start', ontvangst_id: o.ontvangst_id, tekst: `${formatDatum(o.datum)}: ${o.reden}`, verschil: null });
      }
      if (o.teruggestort > 0) {
        voeg({
          ...basis, ernst: 'info', soort: 'teruggestort', ontvangst_id: o.ontvangst_id,
          tekst: `${formatEuro(o.teruggestort)} van de ontvangst op ${formatDatum(o.datum)} is gemarkeerd als terug te storten en telt niet mee. Controleer dat het bedrag echt is teruggestort.`,
          verschil: o.teruggestort,
        });
      }
      if (o.extra_aflossing > 0) {
        voeg({
          ...basis, ernst: 'info', soort: 'hoger', ontvangst_id: o.ontvangst_id,
          tekst: `Hoger dan verwacht: ${formatEuro(o.extra_aflossing)} van de ontvangst op ${formatDatum(o.datum)} is als extra aflossing verwerkt.${
            ['annuitair', 'annuitair_standaard', 'lineair'].includes(lening.aflossingsvorm) ? ' Het schema van de volgende termijnen blijft gelijk; leg zo nodig een wijziging vast.' : ''}`,
          verschil: o.extra_aflossing,
        });
      }
      if (o.overschot_rente > 0) {
        voeg({
          ...basis, ernst: 'middel', soort: 'hoger', ontvangst_id: o.ontvangst_id,
          tekst: `Er is ${formatEuro(o.overschot_rente)} meer rente ontvangen dan er openstond (ontvangst ${formatDatum(o.datum)}).`,
          verschil: o.overschot_rente,
        });
      }
    }

    // F-17: naderende herziening of einddatum (90 dagen vooruit).
    const grens = plusDagen(peildatum, 90);
    if (status === 'lopend' && lening.herzieningsdatum && lening.herzieningsdatum >= peildatum && lening.herzieningsdatum <= grens) {
      voeg({ ...basis, ernst: 'info', soort: 'herziening', tekst: `Renteherziening op ${formatDatum(lening.herzieningsdatum)}.`, verschil: null });
    }
    if (status === 'lopend' && lening.einddatum && lening.einddatum >= peildatum && lening.einddatum <= grens) {
      voeg({ ...basis, ernst: 'info', soort: 'einde', tekst: `Lening loopt af op ${formatDatum(lening.einddatum)}.`, verschil: null });
    }
  }

  // F-09: dubbele invoer.
  for (const groep of zoekDubbele(data)) {
    const lening = data.leningen.find((l) => l.id === groep.lening_id);
    voeg({
      lening_id: groep.lening_id, lening_nummer: lening?.nummer, leners: lenerNamen(data, lening?.lener_ids),
      ernst: 'hoog', soort: 'dubbel', ontvangst_id: groep.ontvangst_ids[1],
      tekst: `Mogelijk dubbel ingevoerd: ${groep.ontvangst_ids.length} keer ${formatEuro(naarCenten(groep.bedrag))} op ${formatDatum(groep.datum)}.`,
      verschil: null,
    });
  }

  // Ontvangst toegewezen aan een lening van een andere lener.
  for (const o of data.ontvangsten) {
    for (const r of o.regels || []) {
      const lening = data.leningen.find((l) => l.id === r.lening_id);
      if (lening && o.lener_id && !(lening.lener_ids || []).includes(o.lener_id)) {
        voeg({
          lening_id: lening.id, lening_nummer: lening.nummer, leners: lenerNamen(data, lening.lener_ids), ernst: 'middel', soort: 'koppeling',
          ontvangst_id: o.id, tekst: `Ontvangst van ${formatDatum(o.datum)} staat op naam van ${lenerNamen(data, [o.lener_id])}, maar is geboekt op deze lening.`, verschil: null,
        });
      }
    }
  }

  return lijst.sort((a, b) => ERNST_VOLGORDE[a.ernst] - ERNST_VOLGORDE[b.ernst]);
}

export function zoekDubbele(data, extra) {
  const groepen = new Map();
  const alle = extra ? [...data.ontvangsten.filter((o) => o.id !== extra.id), extra] : data.ontvangsten;
  for (const o of alle) {
    for (const r of o.regels || []) {
      const sleutel = `${r.lening_id}|${o.datum}|${naarCenten(r.bedrag)}`;
      if (!groepen.has(sleutel)) groepen.set(sleutel, { lening_id: r.lening_id, datum: o.datum, bedrag: r.bedrag, ontvangst_ids: [] });
      groepen.get(sleutel).ontvangst_ids.push(o.id);
    }
  }
  return [...groepen.values()].filter((g) => g.ontvangst_ids.length > 1);
}

// ---------------------------------------------------------------------------
// Invoercontrole
// ---------------------------------------------------------------------------
export function controleerLening(l, data) {
  const fouten = [];
  if (!l.nummer) fouten.push('Lening-ID is verplicht.');
  if (data.leningen.some((x) => x.id !== l.id && x.nummer === l.nummer)) fouten.push('Dit lening-ID bestaat al.');
  if (!l.lener_ids?.length) fouten.push('Kies een lener.');
  else if (l.lener_ids.length > 1) fouten.push('Een lening heeft precies één lener.');
  else if (!data.leners.some((p) => p.id === l.lener_ids[0])) fouten.push('De gekozen lener bestaat niet.');
  if (!data.geldgevers.some((g) => g.id === l.geldgever_id)) fouten.push('Kies een geldgever.');
  if (!(Number(l.hoofdsom) > 0)) fouten.push('Hoofdsom moet groter zijn dan nul.');
  if (!isGeldig(l.ingangsdatum)) fouten.push('Ingangsdatum is ongeldig.');
  if (l.einddatum && !isGeldig(l.einddatum)) fouten.push('Einddatum is ongeldig.');
  if (l.einddatum && isGeldig(l.ingangsdatum) && l.einddatum <= l.ingangsdatum) fouten.push('Einddatum moet na de ingangsdatum liggen.');
  if (!AFLOSSINGSVORMEN.includes(l.aflossingsvorm)) fouten.push('Kies een aflossingsvorm.');
  if (!FREQUENTIES.includes(l.frequentie)) fouten.push('Kies een termijnfrequentie.');
  if (!l.einddatum && einddatumNodig({ aflossingsvorm: l.aflossingsvorm, termijnbedrag: naarCenten(l.termijnbedrag) })) {
    fouten.push(normaliseerVorm(l.aflossingsvorm) === 'lineair'
      ? 'Vul bij lineair een einddatum of een aflossing per termijn in.'
      : 'Einddatum is verplicht bij annuïtair zonder vast termijnbedrag.');
  }
  // W-034, W-036: combinaties die geen werkbaar schema geven.
  if (AFLOSSINGSVORMEN.includes(normaliseerVorm(l.aflossingsvorm)) && isGeldig(l.ingangsdatum)) {
    for (const c of combinatieFouten(l)) fouten.push(c.tekst);
  }
  for (const w of l.wijzigingen || []) {
    if (w.kwijtschelding !== undefined && w.kwijtschelding !== null && !(Number(w.kwijtschelding) > 0)) {
      fouten.push('Een kwijtschelding of schenking moet groter zijn dan nul.');
    }
  }
  const rente = Number(l.rente);
  if (!Number.isFinite(rente) || rente < 0 || rente > 25) fouten.push('Rente moet tussen 0 en 25 procent liggen.');
  if (l.eerste_vervaldatum && !isGeldig(l.eerste_vervaldatum)) fouten.push('Eerste vervaldatum is ongeldig.');
  if (l.document_url && !/^https?:\/\/\S+$/i.test(String(l.document_url).trim())) fouten.push('De link naar het contract moet beginnen met http:// of https://.');
  controleerBereik(fouten, 'Ingangsdatum', l.ingangsdatum);
  controleerBereik(fouten, 'Einddatum', l.einddatum);
  controleerBereik(fouten, 'Renteherzieningsdatum', l.herzieningsdatum);
  controleerBereik(fouten, 'Eerste vervaldatum', l.eerste_vervaldatum);
  controleerBereik(fouten, 'Datum kwijtschelding', l.kwijtschelding_datum);
  if (l.herzieningsdatum && !isGeldig(l.herzieningsdatum)) fouten.push('Renteherzieningsdatum is ongeldig.');
  for (const w of l.wijzigingen || []) {
    if (!isGeldig(w.datum)) fouten.push('De ingangsdatum van een wijziging is ongeldig.');
    controleerBereik(fouten, 'Ingangsdatum van een wijziging', w.datum);
    controleerBereik(fouten, 'Nieuwe einddatum in een wijziging', w.einddatum);
  }
  if (l.beginstand) {
    if (!isGeldig(l.beginstand.datum)) fouten.push('Datum beginstand is ongeldig.');
    controleerBereik(fouten, 'Datum beginstand', l.beginstand.datum);
    if (!(Number(l.beginstand.saldo) >= 0)) fouten.push('Beginsaldo moet nul of meer zijn.');
  }
  return fouten;
}

export function controleerOntvangst(o, data, peildatum) {
  const fouten = [];
  const waarschuwingen = [];
  if (!isGeldig(o.datum)) fouten.push('Datum is ongeldig.');
  else if (!binnenBereik(o.datum)) fouten.push(`Datum: ${BEREIK_TEKST}.`);
  else if (o.datum > peildatum) fouten.push('De datum ligt in de toekomst.');
  const bedrag = naarCenten(o.bedrag);
  if (!(bedrag > 0)) fouten.push('Bedrag moet groter zijn dan nul.');
  if (!o.lener_id) fouten.push('Kies een lener.');
  if (!o.regels?.length) fouten.push('Kies minstens één lening.');
  const som = (o.regels || []).reduce((s, r) => s + (naarCenten(r.bedrag) || 0), 0);
  if (o.regels?.length && som !== bedrag) fouten.push(`De verdeling over leningen (${formatEuro(som)}) telt niet op tot het bedrag (${formatEuro(bedrag)}).`);
  for (const r of o.regels || []) {
    const lening = data.leningen.find((l) => l.id === r.lening_id);
    if (!lening) { fouten.push('Onbekende lening in de verdeling.'); continue; }
    if (!(naarCenten(r.bedrag) > 0)) fouten.push(`Bedrag voor ${lening.nummer} moet groter zijn dan nul.`);
    const hr = r.rente !== null && r.rente !== undefined;
    const ha = r.aflossing !== null && r.aflossing !== undefined;
    if (hr || ha) {
      const s = (naarCenten(r.rente) || 0) + (naarCenten(r.aflossing) || 0);
      if (s !== naarCenten(r.bedrag)) fouten.push(`Rente plus aflossing voor ${lening.nummer} is niet gelijk aan het bedrag.`);
    }
    if (isGeldig(o.datum) && o.datum < (lening.beginstand?.datum || lening.ingangsdatum)) {
      waarschuwingen.push(`De datum ligt vóór de start van ${lening.nummer}; deze ontvangst telt daar niet mee.`);
    }
  }
  if (!fouten.length && zoekDubbele(data, o).some((g) => g.ontvangst_ids.includes(o.id))) {
    waarschuwingen.push('Er staat al een ontvangst met dezelfde lening, datum en hetzelfde bedrag. Controleer of dit geen dubbele invoer is.');
  }
  return { fouten, waarschuwingen };
}

// ---------------------------------------------------------------------------
// Rapportage
// ---------------------------------------------------------------------------
function cijfersJaar(r, jaar) {
  const begin = `${jaar}-01-01`;
  const eind = `${jaar}-12-31`;
  const inJaar = r.mutaties.filter((m) => m.datum >= begin && m.datum <= eind);
  const som = (soort) => inJaar.filter((m) => m.soort === soort).reduce((s, m) => s + m.centen, 0);
  const beginstandInJaar = inJaar.find((m) => m.soort === 'beginstand' && m.datum > begin);
  const rij = {
    begin: beginstandInJaar ? beginstandInJaar.centen : saldoBeginDag(r.mutaties, begin),
    nieuw: som('verstrekking') + som('opname'),
    afgelost: som('aflossing'),
    kwijtgescholden: som('kwijtschelding'),
    rente: som('rente'),
    eind: saldoEindeDag(r.mutaties, eind),
    opmerking: beginstandInJaar ? `Beginstand per ${formatDatum(beginstandInJaar.datum)}` : '',
  };
  rij.klopt = rij.begin + rij.nieuw - rij.afgelost - rij.kwijtgescholden === rij.eind;
  rij.onbeoordeeld = r.ontvangsten.filter((o) => (o.wijze === 'te_beoordelen' || o.wijze === 'deels') && o.datum >= begin && o.datum <= eind).length;
  rij.actief = rij.begin !== 0 || rij.eind !== 0 || rij.nieuw !== 0 || rij.afgelost !== 0 || rij.rente !== 0 || rij.kwijtgescholden !== 0;
  return rij;
}

const leegTotaal = () => ({ begin: 0, nieuw: 0, afgelost: 0, kwijtgescholden: 0, rente: 0, eind: 0, onbeoordeeld: 0 });
function telOp(t, rij) {
  for (const k of Object.keys(t)) t[k] += rij[k];
}

// F-18: jaaroverzicht per geldgever voor de accountant.
export function jaaroverzichtGeldgevers(data, verwerking, jaar) {
  return data.geldgevers.map((g) => {
    const rijen = [];
    const totaal = leegTotaal();
    for (const lening of data.leningen.filter((l) => l.geldgever_id === g.id)) {
      const rij = cijfersJaar(verwerking.resultaten.get(lening.id), jaar);
      if (!rij.actief) continue;
      rijen.push({ lening, leners: lenerNamen(data, lening.lener_ids), ...rij });
      telOp(totaal, rij);
    }
    rijen.sort((a, b) => a.lening.nummer.localeCompare(b.lening.nummer, 'nl', { numeric: true }));
    return { geldgever: g, rijen, totaal };
  });
}

// F-20: jaaroverzicht per lener (o.a. voor de eigenwoninglening in de aangifte).
export function jaaroverzichtLener(data, verwerking, jaar, lenerId) {
  const rijen = [];
  const totaal = leegTotaal();
  for (const lening of data.leningen.filter((l) => (l.lener_ids || []).includes(lenerId))) {
    const rij = cijfersJaar(verwerking.resultaten.get(lening.id), jaar);
    if (!rij.actief) continue;
    const geldgever = data.geldgevers.find((g) => g.id === lening.geldgever_id);
    rijen.push({ lening, geldgever, ...rij });
    telOp(totaal, rij);
  }
  return { lener: data.leners.find((l) => l.id === lenerId), rijen, totaal };
}

export function naarCsv(kolommen, rijen) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // Puntkomma als scheidingsteken: dat opent goed in een Nederlandse Excel.
  return [kolommen.map((k) => esc(k.titel)).join(';'), ...rijen.map((r) => kolommen.map((k) => esc(k.waarde(r))).join(';'))].join('\r\n');
}

// ---------------------------------------------------------------------------
// W-034, W-036: combinaties van afspraken die volgens de rekenregels niet
// kunnen. Gebruikt bij opslaan (controleerLening) en om bestaande gegevens na
// te lopen (controleerCombinaties). Geeft [{ soort, datum, tekst }].
// ---------------------------------------------------------------------------
const NAAM_VORM = {
  annuitair: 'annuïtair eenvoudig', annuitair_standaard: 'annuïtair standaard', lineair: 'lineair', aflossingsvrij: 'aflossingsvrij',
};
const heeftWaarde = (x) => x !== undefined && x !== null && x !== '' && !Number.isNaN(x);

export function combinatieFouten(l) {
  const uit = [];
  const vorm = normaliseerVorm(l.aflossingsvorm);
  if (vorm === 'lineair' && l.einddatum && heeftWaarde(l.termijnbedrag) && Number(l.termijnbedrag) > 0) {
    uit.push({ soort: 'lineair_einddatum_en_bedrag', datum: null, tekst: 'Vul bij lineair óf een einddatum óf een aflossing per termijn in, niet allebei.' });
  }
  if (vorm === 'aflossingsvrij' && heeftWaarde(l.termijnbedrag) && Number(l.termijnbedrag) > 0) {
    uit.push({ soort: 'aflossingsvrij_met_bedrag', datum: null, tekst: 'Een vast termijnbedrag hoort niet bij aflossingsvrij; maak het veld leeg.' });
  }
  for (const w of l.wijzigingen || []) {
    if (!w.aflossingsvorm) continue;
    const nv = normaliseerVorm(w.aflossingsvorm);
    const d = isGeldig(w.datum) ? formatDatum(w.datum) : '?';
    const bedrag = heeftWaarde(w.termijnbedrag) && Number(w.termijnbedrag) > 0;
    if (['lineair', 'annuitair', 'annuitair_standaard'].includes(nv) && !w.einddatum && !bedrag) {
      uit.push({
        soort: 'wijziging_zonder_einddatum', datum: w.datum,
        tekst: `De wijziging van ${d} naar ${NAAM_VORM[nv]} heeft een eigen nieuwe einddatum nodig${nv === 'lineair' ? ' of een aflossing per termijn' : ' of een vast termijnbedrag'}.`,
      });
    }
    if (nv === 'lineair' && w.einddatum && bedrag) {
      uit.push({ soort: 'lineair_einddatum_en_bedrag', datum: w.datum, tekst: `De wijziging van ${d} naar lineair: vul óf een einddatum óf een aflossing per termijn in, niet allebei.` });
    }
    if (nv === 'aflossingsvrij' && bedrag) {
      uit.push({ soort: 'aflossingsvrij_met_bedrag', datum: w.datum, tekst: `De wijziging van ${d} naar aflossingsvrij: een vast termijnbedrag hoort daar niet bij.` });
    }
  }
  // Elk stuk van de afspraken moet een schema kunnen opleveren. Vangt ook het
  // geval waarin een wijziging (bijvoorbeeld een nieuwe rente) het vaste
  // termijnbedrag laat vervallen terwijl er geen einddatum is.
  if (!uit.length) {
    let segmenten = [];
    try { segmenten = maakSegmenten(l); } catch { segmenten = []; }
    segmenten.forEach((seg, k) => {
      if (k === 0) return; // de lening zelf: zie controleerLening
      if (einddatumNodig(seg.params) && !seg.params.einddatum) {
        uit.push({
          soort: 'wijziging_zonder_schema', datum: seg.start,
          tekst: `Vanaf de wijziging van ${formatDatum(seg.start)} is geen schema te berekenen: bij ${NAAM_VORM[normaliseerVorm(seg.params.aflossingsvorm)]} zonder vast bedrag is een einddatum nodig.`,
        });
      }
    });
  }
  return uit;
}

// Loopt bestaande gegevens na op combinaties die niet kunnen (eis W-036:
// vóór de release controleren en herstellen). Geeft per lening het
// leningnummer en de soort, zonder namen of bedragen. Een einddatum in of na
// 2100 bij een vorm met een schema is waarschijnlijk een oude, fictieve
// einddatum van vóór W-005 en komt als waarschuwing mee.
export function controleerCombinaties(data) {
  const uit = [];
  for (const l of data.leningen || []) {
    const vorm = normaliseerVorm(l.aflossingsvorm);
    const fouten = [];
    if (!AFLOSSINGSVORMEN.includes(vorm)) {
      fouten.push({ soort: 'onbekende_vorm', datum: null });
    } else {
      if (!l.einddatum && einddatumNodig({ aflossingsvorm: vorm, termijnbedrag: naarCenten(l.termijnbedrag) })) {
        fouten.push({ soort: 'lening_zonder_einddatum', datum: null });
      }
      fouten.push(...combinatieFouten(l).map(({ soort, datum }) => ({ soort, datum })));
    }
    const waarschuwingen = [];
    const fictief = (iso) => iso && iso >= '2100-01-01';
    if (fictief(l.einddatum)) waarschuwingen.push({ soort: 'einddatum_na_2100', datum: null });
    for (const w of l.wijzigingen || []) {
      if (fictief(w.einddatum)) waarschuwingen.push({ soort: 'einddatum_na_2100', datum: w.datum });
    }
    if (fouten.length || waarschuwingen.length) uit.push({ nummer: l.nummer, status: l.status || 'lopend', fouten, waarschuwingen });
  }
  return uit;
}

