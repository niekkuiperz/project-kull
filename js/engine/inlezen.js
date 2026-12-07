// W-004: afschriften inlezen. Regels voor welke boekingen worden aangeboden,
// het voorstel per boeking, de beslissingen en de controle op gaten.
// Puur: werkt op de gegevens (data) en de verwerking, zonder scherm of opslag.
//
// In de gegevens (en dus in de datamutaties en de back-up, W-004/V-10):
// - geldgevers[].rekeningen: de eigen IBAN's per geldgever (B-8);
// - afschriftboekingen: per aangeboden bijschrijving de beslissing (id = sleutel);
// - afschriften: ingelezen dagafschriften (code, rekening, datum, saldi) met
//   verwerkt: true zodra al hun bijschrijvingen beslist zijn, anders false;
// - geen_lening_ibans: IBAN's die als "geen lening" zijn onthouden (onderdeel 4).
// Het afschrift zelf staat in de tijdelijke tabel (W-004/V-20), niet hier.

import { naarCenten } from './geld.js';
import { plusDagen } from './datum.js';
import { stelLenerVoor, ibanStatus } from './administratie.js';

export const EERSTE_DATUM = '2026-01-01'; // W-004/V-02: vast
export const MARGE_AL_INGEVOERD_DAGEN = 4; // W-004/V-03
const BANKCODE_OVERBOEKING = 'PMNT/RCDT/ESCT';
const HORIZON_TERMIJN_DAGEN = 45;

export const normIban = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();

export const STATUS_TEKST = {
  ontvangst: 'ontvangst',
  gekoppeld: 'gekoppeld aan een ingevoerde ontvangst',
  geen_lening: 'geen lening',
  later: 'later',
  ontvangst_verwijderd: 'ontvangst verwijderd',
};

/** De geldgever bij een eigen rekening, of null (afschrift niet inlezen). */
export function geldgeverVanRekening(data, iban) {
  const n = normIban(iban);
  return (data.geldgevers || []).find((g) => (g.rekeningen || []).some((r) => normIban(r) === n)) || null;
}

/** Alleen inkomende overboekingen vanaf de startdatum worden aangeboden. */
export function isTeBeslissen(b) {
  return b.richting === 'bij' && b.bankcode === BANKCODE_OVERBOEKING && b.valutadatum >= EERSTE_DATUM;
}

/**
 * Sleutel van een boeking: het kenmerk van de bank per eigen rekening. Zonder
 * kenmerk (W-004 uitgangspunt e): de afschriftcode van de bank plus de plaats
 * van de boeking in dat dagafschrift, met datum en bedrag erbij. Een dagafschrift
 * wordt aan zijn code herkend en maar één keer opgeslagen, dus zo zijn ook twee
 * gelijke boekingen op één dag uit elkaar te houden (bouwbevinding W-004/B-10).
 */
export function boekingSleutel(dag, b) {
  if (b.kenmerk) return `${normIban(dag.iban)}|${b.kenmerk}`;
  return `${normIban(dag.iban)}|zk|${dag.code}|${b.nr}|${b.valutadatum}|${b.bedrag}`;
}

export function beslissingVan(data, sleutel) {
  return (data.afschriftboekingen || []).find((x) => x.id === sleutel) || null;
}

/** Afgehandeld: er is een beslissing en die is niet "later". */
export function isAfgehandeld(data, sleutel) {
  const x = beslissingVan(data, sleutel);
  return !!x && x.status !== 'later';
}

/** Een dagafschrift is verwerkt als al zijn bijschrijvingen beslist zijn (V-20). */
export function dagafschriftKlaar(data, dag) {
  return dag.boekingen.filter(isTeBeslissen).every((b) => isAfgehandeld(data, boekingSleutel(dag, b)));
}

/**
 * Controle op gaten: een afschrift moet aansluiten op het eindsaldo van het
 * vorige van dezelfde rekening (V-15). Geeft de ontbrekende perioden.
 */
export function gatenIn(afschriften) {
  const lijst = [...afschriften].sort((a, b) => (a.datum === b.datum ? 0 : a.datum < b.datum ? -1 : 1));
  const gaten = [];
  for (let i = 1; i < lijst.length; i += 1) {
    if (lijst[i].beginsaldo !== lijst[i - 1].eindsaldo) gaten.push({ na: lijst[i - 1].datum, voor: lijst[i].datum });
  }
  return gaten;
}

export const isVerwerkt = (a) => a.verwerkt !== false;

/**
 * Ingelezen tot (eis 5): de laatste dag van de aaneengesloten reeks verwerkte
 * dagafschriften vanaf het begin. Schuift niet voorbij een gat (saldo sluit
 * niet aan) en niet voorbij een ingelezen dagafschrift dat nog open
 * bijschrijvingen heeft (bijvoorbeeld op later).
 */
export function ingelezenTot(data, iban) {
  const n = normIban(iban);
  const lijst = (data.afschriften || []).filter((a) => normIban(a.rekening) === n && a.datum >= EERSTE_DATUM)
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  if (!lijst.length || !isVerwerkt(lijst[0])) return null;
  let tot = lijst[0].datum;
  for (let i = 1; i < lijst.length; i += 1) {
    if (!isVerwerkt(lijst[i]) || lijst[i].beginsaldo !== lijst[i - 1].eindsaldo) break;
    tot = lijst[i].datum;
  }
  return tot;
}

function dagenTussen(a, b) {
  return Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

const isLopend = (l) => (l.status || 'lopend') === 'lopend';

/** Verwacht bedrag (centen) van de eerstvolgende open termijn rond een datum. */
export function verwachtBedrag(verwerking, leningId, rond) {
  const r = verwerking?.resultaten?.get(leningId);
  if (!r) return null;
  const horizon = plusDagen(rond, HORIZON_TERMIJN_DAGEN);
  const t = r.termijnen.find((x) => x.open > 0 && x.status !== 'vervallen' && x.vervaldatum <= horizon);
  return t ? t.open : null;
}

/**
 * W-004/T-02: de termijn van een lening die het dichtst bij een datum valt
 * (bij gelijke afstand de eerdere), en als die al voldaan is de eerstvolgende
 * open termijn. Geeft null als de lening geen termijnen heeft. Alleen om te
 * tonen; rekent niets anders dan de rekenkern al deed.
 */
export function termijnRond(verwerking, leningId, datum) {
  const r = verwerking?.resultaten?.get(leningId);
  const termijnen = (r?.termijnen || []).filter((x) => x.status !== 'vervallen');
  if (!termijnen.length) return null;
  const termijn = [...termijnen].sort((a, b) => dagenTussen(a.vervaldatum, datum) - dagenTussen(b.vervaldatum, datum)
    || (a.vervaldatum < b.vervaldatum ? -1 : 1))[0];
  const volgende = termijn.open > 0 ? null : termijnen.find((x) => x.vervaldatum > termijn.vervaldatum && x.open > 0) || null;
  return { termijn, volgende };
}

function nummerInTekst(nummer, tekst) {
  const n = String(nummer || '').toLowerCase();
  if (!n) return false;
  const t = String(tekst || '').toLowerCase();
  const varianten = [n, n.replace(/-/g, ''), n.replace(/-/g, ' ')];
  return varianten.some((v) => new RegExp(`(^|[^a-z0-9])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(t));
}

/**
 * Voorstel voor één bijschrijving, met de reden (W-004 eisen 1 en 3; V-03).
 * soort: 'geen_lening' | 'al_ingevoerd' | 'lening' | 'verdeling' | 'keuze' | 'onbekend'.
 */
export function stelVoor(b, data, verwerking, sleutel = null) {
  const iban = normIban(b.iban);
  const bedrag = b.bedrag;
  const lener = stelLenerVoor(iban, data.leners);
  if (iban && !lener && (data.geen_lening_ibans || []).some((x) => normIban(x.id) === iban)) {
    return { soort: 'geen_lening', reden: 'deze IBAN is onthouden als geen lening' };
  }
  // V-03: al met de hand ingevoerd (zelfde lener en bedrag, binnen 4 dagen).
  if (lener) {
    const gekoppeld = new Set((data.afschriftboekingen || []).filter((x) => x.ontvangst_id && x.id !== sleutel).map((x) => x.ontvangst_id));
    const kandidaat = data.ontvangsten
      .filter((o) => o.lener_id === lener.id && naarCenten(o.bedrag) === bedrag && !o.afschrift_kenmerk && !gekoppeld.has(o.id)
        && dagenTussen(o.datum, b.valutadatum) <= MARGE_AL_INGEVOERD_DAGEN)
      .sort((x, y) => dagenTussen(x.datum, b.valutadatum) - dagenTussen(y.datum, b.valutadatum))[0];
    if (kandidaat) {
      return { soort: 'al_ingevoerd', lener_id: lener.id, ontvangst_id: kandidaat.id, reden: `ontvangst van ${kandidaat.datum.split('-').reverse().join('-')} met hetzelfde bedrag is al ingevoerd` };
    }
  }
  // (a) leningnummer of kenmerk in de omschrijving. Alleen lopende leningen
  // worden voorgesteld (V-11, T-05); noemt de omschrijving alleen een lening
  // die niet meer loopt, dan geen voorstel maar een keuze, met die reden.
  const genoemdAlle = data.leningen.filter((l) => nummerInTekst(l.nummer, b.omschrijving) && (!lener || l.lener_ids.includes(lener.id)));
  const genoemd = genoemdAlle.filter(isLopend);
  if (!genoemd.length && genoemdAlle.length) {
    const l = genoemdAlle[0];
    const hoe = l.status === 'afgelost' ? 'al afgelost' : `niet meer lopend (${l.status})`;
    return { soort: 'keuze', lener_id: lener?.id || l.lener_ids[0], niet_lopend: l.id, reden: `leningnummer ${l.nummer} staat in de omschrijving, maar die lening is ${hoe}` };
  }
  if (genoemd.length === 1) {
    const l = genoemd[0];
    return { soort: 'lening', lener_id: lener?.id || l.lener_ids[0], regels: [{ lening_id: l.id, bedrag: bedrag / 100 }], reden: `leningnummer ${l.nummer} in de omschrijving` };
  }
  if (!lener) return { soort: 'onbekend', reden: iban ? 'onbekende IBAN' : 'boeking zonder IBAN' };
  const leningen = data.leningen.filter((l) => l.lener_ids.includes(lener.id) && isLopend(l));
  if (!leningen.length) return { soort: 'keuze', lener_id: lener.id, reden: 'deze lener heeft geen lopende lening' };
  if (leningen.length === 1) {
    return { soort: 'lening', lener_id: lener.id, regels: [{ lening_id: leningen[0].id, bedrag: bedrag / 100 }], reden: 'enige lopende lening van deze lener' };
  }
  // (b) zelfde bedrag als de vorige ontvangst van deze IBAN, toen aan één lening gekoppeld.
  const vorige = data.ontvangsten
    .filter((o) => normIban(o.tegenrekening) === iban && o.datum <= b.valutadatum)
    .sort((x, y) => (x.datum < y.datum ? 1 : x.datum > y.datum ? -1 : 0))[0];
  if (vorige && naarCenten(vorige.bedrag) === bedrag && (vorige.regels || []).length === 1) {
    const l = leningen.find((x) => x.id === vorige.regels[0].lening_id);
    if (l) return { soort: 'lening', lener_id: lener.id, regels: [{ lening_id: l.id, bedrag: bedrag / 100 }], reden: 'zelfde bedrag als de vorige ontvangst van deze IBAN' };
  }
  // (c) bedrag gelijk aan de verwachte termijn van precies één lening.
  const verwacht = leningen.map((l) => ({ l, v: verwachtBedrag(verwerking, l.id, b.valutadatum) })).filter((x) => x.v);
  const precies = verwacht.filter((x) => x.v === bedrag);
  if (precies.length === 1) {
    return { soort: 'lening', lener_id: lener.id, regels: [{ lening_id: precies[0].l.id, bedrag: bedrag / 100 }], reden: 'bedrag gelijk aan de verwachte termijn' };
  }
  if (precies.length > 1) return { soort: 'keuze', lener_id: lener.id, reden: `${precies.length} leningen passen even goed (zelfde termijnbedrag)` };
  // (d) som van de termijnen van twee of meer leningen.
  const sets = [];
  const n = Math.min(verwacht.length, 10);
  for (let masker = 1; masker < (1 << n); masker += 1) {
    const deel = verwacht.slice(0, n).filter((_, i) => masker & (1 << i));
    if (deel.length >= 2 && deel.reduce((s, x) => s + x.v, 0) === bedrag) sets.push(deel);
  }
  if (sets.length === 1) {
    return {
      soort: 'verdeling', lener_id: lener.id,
      regels: sets[0].map((x) => ({ lening_id: x.l.id, bedrag: x.v / 100 })),
      reden: `som van de termijnen van ${sets[0].map((x) => x.l.nummer).join(' en ')}`,
    };
  }
  return { soort: 'keuze', lener_id: lener.id, reden: sets.length > 1 ? 'meerdere verdelingen mogelijk' : 'bedrag past bij geen verwachte termijn' };
}

/**
 * Past één beslissing toe op (een kopie van) de gegevens. Eén beslissing is één
 * datamutatie (V-09). Geeft { klaar } terug: of het dagafschrift nu verwerkt is.
 * ctx: { dag, boeking, actie: 'bevestigen'|'koppelen'|'geen_lening'|'later',
 *        lener_id, regels, iban_toevoegen, onthoud_geen_lening, ontvangst_id,
 *        door, nu (ISO), nieuwId }
 */
export function pasBeslissingToe(d, ctx) {
  const { dag, boeking: b, actie } = ctx;
  if (!isTeBeslissen(b)) throw new Error('Deze boeking wordt niet aangeboden.');
  d.afschriftboekingen ||= [];
  d.afschriften ||= [];
  d.geen_lening_ibans ||= [];
  const sleutel = boekingSleutel(dag, b);
  const bestaand = beslissingVan(d, sleutel);
  if (bestaand && bestaand.status !== 'later') throw new Error('Over deze boeking is al beslist.');
  d.afschriftboekingen = d.afschriftboekingen.filter((x) => x.id !== sleutel);
  const beslissing = {
    id: sleutel, rekening: normIban(dag.iban), kenmerk: b.kenmerk || '', valutadatum: b.valutadatum, afschrift: dag.code,
    status: actie === 'bevestigen' ? 'ontvangst' : actie === 'koppelen' ? 'gekoppeld' : actie, door: ctx.door, op: ctx.nu,
  };
  if (actie === 'bevestigen') {
    if (!ctx.lener_id || !(ctx.regels || []).length) throw new Error('Kies een lener en een lening.');
    const ontvangst = {
      id: ctx.nieuwId(),
      datum: b.valutadatum, // uitgangspunt c: de valutadatum
      bedrag: b.bedrag / 100,
      lener_id: ctx.lener_id,
      tegenrekening: b.iban || '',
      omschrijving: b.omschrijving || '',
      regels: ctx.regels,
      ingevoerd_door: ctx.door,
      ingevoerd_op: ctx.nu,
      bron: 'afschrift',
      afschrift_kenmerk: sleutel,
      afschrift_code: dag.code,
    };
    d.ontvangsten.push(ontvangst);
    beslissing.ontvangst_id = ontvangst.id;
    // W-030: alleen na de vraag aan de lener toevoegen.
    if (ctx.iban_toevoegen && b.iban && ibanStatus(b.iban, ctx.lener_id, d.leners).soort === 'nieuw') {
      d.leners.find((l) => l.id === ctx.lener_id)?.tegenrekeningen.push(b.iban);
    }
  } else if (actie === 'koppelen') {
    const o = d.ontvangsten.find((x) => x.id === ctx.ontvangst_id);
    if (!o) throw new Error('Deze ontvangst bestaat niet (meer).');
    o.afschrift_kenmerk = sleutel;
    beslissing.ontvangst_id = o.id;
  } else if (actie === 'geen_lening') {
    const iban = normIban(b.iban);
    if (ctx.onthoud_geen_lening && iban && !stelLenerVoor(iban, d.leners) && !d.geen_lening_ibans.some((x) => x.id === iban)) {
      d.geen_lening_ibans.push({ id: iban, datum: ctx.nu.slice(0, 10), door: ctx.door });
    }
  } else if (actie !== 'later') {
    throw new Error('Onbekende beslissing.');
  }
  d.afschriftboekingen.push(beslissing);
  const klaar = dagafschriftKlaar(d, dag);
  if (klaar) markeerVerwerkt(d, dag, ctx);
  return { klaar };
}

/**
 * Ingelezen dagafschriften vastleggen (zonder de boekingen): code, rekening,
 * datum en saldi, nog niet verwerkt. Nodig voor "ingelezen tot" en de controle
 * op gaten, ook voor wie de tijdelijke tabel niet mag zien.
 */
export function registreerAfschriften(d, dagen, ctx) {
  d.afschriften ||= [];
  for (const dag of dagen) {
    if (d.afschriften.some((a) => a.id === dag.code)) continue;
    d.afschriften.push({
      id: dag.code, rekening: normIban(dag.iban), datum: dag.datum, beginsaldo: dag.beginsaldo, eindsaldo: dag.eindsaldo,
      verwerkt: false, ingelezen_op: ctx.nu, ingelezen_door: ctx.door,
    });
  }
}

/** Een dagafschrift als verwerkt vastleggen (alle bijschrijvingen beslist). */
export function markeerVerwerkt(d, dag, ctx) {
  registreerAfschriften(d, [dag], ctx);
  const a = d.afschriften.find((x) => x.id === dag.code);
  if (a.verwerkt === true) return;
  a.verwerkt = true;
  a.verwerkt_op = ctx.nu;
  a.verwerkt_door = ctx.door;
}

/**
 * V-06: "geen lening" terugdraaien. De beslissing vervalt en het dagafschrift
 * telt niet meer als verwerkt, zodat de boeking bij de volgende upload terugkomt.
 */
export function draaiGeenLeningTerug(d, sleutel) {
  const x = beslissingVan(d, sleutel);
  if (!x || x.status !== 'geen_lening') throw new Error('Alleen "geen lening" kan worden teruggedraaid.');
  d.afschriftboekingen = d.afschriftboekingen.filter((y) => y.id !== sleutel);
  const a = (d.afschriften || []).find((y) => y.id === x.afschrift);
  if (a) a.verwerkt = false;
}

/**
 * V-04: een ontvangst uit een afschrift is verwijderd. De boeking blijft
 * afgehandeld, met status "ontvangst verwijderd", wie en wanneer.
 */
export function markeerOntvangstVerwijderd(d, ontvangst, door, nu) {
  if (!ontvangst?.afschrift_kenmerk) return;
  const x = (d.afschriftboekingen || []).find((y) => y.id === ontvangst.afschrift_kenmerk);
  if (!x) return;
  x.status = 'ontvangst_verwijderd';
  x.verwijderd_door = door;
  x.verwijderd_op = nu;
}

/** Onderdeel 4: een onthouden IBAN die bij een lener komt te staan, vervalt. */
export function ruimGeenLeningOp(d) {
  if (!d.geen_lening_ibans?.length) return;
  d.geen_lening_ibans = d.geen_lening_ibans.filter((x) => !stelLenerVoor(x.id, d.leners));
}

/**
 * Overzicht van een upload: per rekening wat er nieuw is, al afgehandeld, op
 * later en vóór de startdatum; en welke dagafschriften niet worden opgeslagen.
 */
export function beoordeelUpload(data, dagafschriften, inTijdelijk = []) {
  const alInTabel = new Set(inTijdelijk.map((x) => x.code));
  const verwerkt = new Set((data.afschriften || []).filter(isVerwerkt).map((a) => a.id));
  const perRekening = new Map();
  const meldingen = [];
  const opslaan = [];
  const gezien = new Set();
  for (const dag of dagafschriften) {
    const gg = geldgeverVanRekening(data, dag.iban);
    if (!gg) { meldingen.push(`Afschrift van een rekening die niet onder Instellingen staat (eindigt op ${normIban(dag.iban).slice(-4)}); niet ingelezen.`); continue; }
    const r = perRekening.get(dag.iban) || {
      iban: dag.iban, geldgever: gg.naam, van: dag.datum, tot: dag.datum, dagafschriften: 0,
      nieuw: 0, afgehandeld: 0, later: 0, voorStart: 0, alIngelezen: 0, alInTabel: 0,
    };
    perRekening.set(dag.iban, r);
    if (dag.datum < EERSTE_DATUM) { r.voorStart += dag.boekingen.filter((b) => b.richting === 'bij').length; continue; }
    if (verwerkt.has(dag.code)) { r.alIngelezen += 1; continue; }
    if (alInTabel.has(dag.code) || gezien.has(dag.code)) { r.alInTabel += 1; continue; }
    gezien.add(dag.code);
    r.dagafschriften += 1;
    if (dag.datum < r.van) r.van = dag.datum;
    if (dag.datum > r.tot) r.tot = dag.datum;
    for (const b of dag.boekingen) {
      if (b.richting !== 'bij') continue;
      if (b.valutadatum < EERSTE_DATUM) { r.voorStart += 1; continue; }
      if (!isTeBeslissen(b)) continue;
      const x = beslissingVan(data, boekingSleutel(dag, b));
      if (!x) r.nieuw += 1;
      else if (x.status === 'later') r.later += 1;
      else r.afgehandeld += 1;
    }
    opslaan.push(dag);
  }
  // Controle op gaten over verwerkte, tijdelijke en nieuwe dagafschriften heen.
  for (const r of perRekening.values()) {
    const n = normIban(r.iban);
    const alle = [
      ...(data.afschriften || []).filter((a) => normIban(a.rekening) === n),
      ...inTijdelijk.filter((x) => normIban(x.iban) === n),
      ...opslaan.filter((x) => normIban(x.iban) === n),
    ].filter((x) => x.datum >= EERSTE_DATUM);
    const uniek = [...new Map(alle.map((x) => [x.code || x.id, x])).values()];
    r.gaten = gatenIn(uniek);
  }
  return { perRekening: [...perRekening.values()], opslaan, meldingen };
}

/** Te beslissen boekingen uit de tijdelijke tabel, oudste eerst. */
export function openBoekingen(data, inTijdelijk) {
  const uit = [];
  for (const dag of inTijdelijk) {
    for (const b of dag.boekingen) {
      if (!isTeBeslissen(b)) continue;
      const sleutel = boekingSleutel(dag, b);
      const x = beslissingVan(data, sleutel);
      if (x && x.status !== 'later') continue;
      uit.push({ dag, boeking: b, sleutel, eerderLater: !!x });
    }
  }
  return uit.sort((a, b) => (a.boeking.valutadatum < b.boeking.valutadatum ? -1 : a.boeking.valutadatum > b.boeking.valutadatum ? 1 : a.dag.iban.localeCompare(b.dag.iban) || a.boeking.nr - b.boeking.nr));
}
