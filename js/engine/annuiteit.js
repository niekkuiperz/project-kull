// W-026: vergelijking met een echte annuïteit (effectieve-rentemethode).
//
// Leningen met Annuïtair eenvoudig rekenen in Kuparium volgens de
// praktijkmethode (W-022): vaste rente over de halve hoofdsom en een vaste
// aflossing per termijn. Deze module laat daarnaast zien hoe dezelfde
// betalingen verdeeld zouden zijn bij een echte annuïteit. Gelijk blijven de
// beginschuld, de looptijd en de termijnbedragen; anders zijn de verdeling
// over rente en aflossing en het rentepercentage. Dat percentage wordt
// afgeleid: het is de rente waarbij een echte annuïteit met precies deze
// termijnbedragen de schuld op de einddatum aflost.
//
// De vergelijking telt nergens mee: niet in saldo, achterstand, meldingen,
// de verdeling van ontvangsten of jaaroverzichten. Ze gebruikt alleen de
// uitkomst van verwerkLening en verandert daar niets aan. Bij Annuïtair
// standaard (W-035) is er geen vergelijking: die rekent al als echte
// annuïteit.
//
// Rekenregels (zie het werkdocument van W-026):
// 1. Termijnbedragen zijn de bedragen uit het bestaande schema (rente plus
//    aflossing volgens de praktijkmethode), per vervaldatum, niet per
//    ontvangstdatum.
// 2. De afgeleide rente per termijn is de rente waarbij de contante waarde van
//    alle resterende termijnbedragen gelijk is aan het vergelijkingssaldo.
// 3. Rente annuïtair = vergelijkingssaldo aan het begin van de termijn maal de
//    afgeleide rente, op centen afgerond; aflossing annuïtair = termijnbedrag
//    min rente annuïtair. De laatste termijn lost het restant af.
// 4. Alleen wat op dat moment bekend was: de afgeleide rente gebruikt de
//    afspraken die vóór de termijn ingaan en de ontvangsten tot en met de
//    vorige termijn.
// 5. Herijken: zodra de praktijkmethode een nieuw schema maakt (wijziging,
//    extra aflossing, volledige aflossing of kwijtschelding), volgt de
//    vergelijking het saldo van het schema; het verschil komt als correctie op
//    de rente in het jaar van de gebeurtenis (die kan in dat jaar negatief
//    uitvallen, besluit W-026/V-02). Daarna volgt een nieuwe afgeleide rente.
// 6. Beginstand (besluit W-026/V-01): de vergelijking begint bij het
//    beginsaldo, met de resterende termijnen. De afgeleide rente geldt dan
//    voor de looptijd vanaf de beginstand.

import { PERIODES_PER_JAAR } from './datum.js';
import { maakSegmenten, normaliseerVorm, verwerkLening } from './verwerking.js';

// Alleen leningen die in elke periode Annuïtair eenvoudig zijn.
export function isAnnuitair(lening) {
  if (normaliseerVorm(lening.aflossingsvorm) !== 'annuitair') return false;
  return (lening.wijzigingen || []).every((w) => !w.aflossingsvorm || normaliseerVorm(w.aflossingsvorm) === 'annuitair');
}

// De rente per termijn waarbij de contante waarde van de bedragen gelijk is
// aan het saldo. Geeft null als er geen rente van nul of meer bestaat (de
// bedragen dekken het saldo niet).
export function afgeleideRente(saldo, bedragen) {
  if (saldo <= 0 || bedragen.length === 0) return null;
  const som = bedragen.reduce((s, c) => s + c, 0);
  if (som < saldo - 0.5) return null;
  if (som <= saldo + 0.5) return 0;
  const cw = (i) => {
    let w = 0;
    let f = 1;
    for (const c of bedragen) {
      f /= 1 + i;
      w += c * f;
    }
    return w;
  };
  let laag = 0;
  let hoog = 0.1;
  while (cw(hoog) > saldo && hoog < 1e6) hoog *= 2;
  for (let n = 0; n < 200; n += 1) {
    const midden = (laag + hoog) / 2;
    if (cw(midden) > saldo) laag = midden; else hoog = midden;
  }
  return (laag + hoog) / 2;
}

const leeg = (melding) => ({ beschikbaar: false, melding, perioden: [], termijnen: new Map(), jaren: [] });
const nl = (iso) => iso.split('-').reverse().join('-');

// r: de uitkomst van verwerkLening voor één lening; regels: de
// ontvangstregels van die lening (zoals verwerkLening ze kreeg); peildatum:
// dezelfde peildatum.
export function vergelijkAnnuiteit(r, regels = [], peildatum = '2100-01-01') {
  const { lening } = r;
  if (!isAnnuitair(lening)) return null;

  const segmenten = maakSegmenten(lening);
  const termijnen = r.termijnen.filter((t) => t.status !== 'vervallen');
  if (!termijnen.length) return leeg('Er zijn geen termijnen om te vergelijken.');

  const start = r.mutaties.find((m) => m.soort === 'beginstand' || m.soort === 'verstrekking');
  const begin = start ? start.centen : 0;

  // Gebeurtenissen buiten de termijnen om. Een extra opname of een
  // gedeeltelijke kwijtschelding hoort bij een wijziging en geldt vóór de
  // eerste termijn van de nieuwe afspraak. Een extra aflossing of een
  // volledige kwijtschelding geldt na de termijn waarin ze vallen (de rente
  // van die termijn staat dan al vast, zoals in de praktijkmethode).
  const voor = r.mutaties
    .filter((m) => m.soort === 'opname' || (m.soort === 'kwijtschelding' && m.datum !== lening.kwijtschelding_datum))
    .map((m) => ({ datum: m.datum, centen: m.soort === 'opname' ? m.centen : -m.centen }))
    .sort((a, b) => a.datum.localeCompare(b.datum));
  const na = [
    ...r.ontvangsten.filter((o) => o.extra_aflossing > 0).map((o) => ({ datum: o.datum, centen: -o.extra_aflossing, alles: false })),
    ...r.mutaties.filter((m) => m.soort === 'kwijtschelding' && m.datum === lening.kwijtschelding_datum).map((m) => ({ datum: m.datum, centen: -m.centen, alles: true })),
  ].sort((a, b) => a.datum.localeCompare(b.datum));

  // Lost het schema van de praktijkmethode de schuld helemaal af? Zo niet
  // (bijvoorbeeld een vast bedrag dat de rente niet dekt), dan is er geen
  // zinvolle vergelijking.
  if (!na.some((e) => e.alles)) {
    const rest = begin + [...voor, ...na].reduce((s, e) => s + e.centen, 0) - termijnen.reduce((s, t) => s + t.aflossing, 0);
    if (Math.abs(rest) > 100) {
      return leeg('Het termijnschema lost de lening niet helemaal af, dus er is geen afgeleide rente te bepalen.');
    }
  }

  const perioden = [];
  const perTermijn = new Map();
  const jaren = new Map();
  const jaar = (j) => {
    if (!jaren.has(j)) {
      jaren.set(j, {
        jaar: j, rente_praktijk: 0, aflossing_praktijk: 0, rente_annuitair: 0, aflossing_annuitair: 0, correctie: 0, saldo_praktijk: 0, saldo_annuitair: 0,
      });
    }
    return jaren.get(j);
  };

  // Regel 6: bij een beginstand begint de vergelijking bij het beginsaldo.
  let saldoP = begin;
  let saldoA = begin;
  const basis = lening.beginstand ? 'beginsaldo' : 'hoofdsom';
  let i = null;
  let v = 0; // volgende gebeurtenis in "voor"
  let n = 0; // volgende gebeurtenis in "na"

  const bepaal = (k) => {
    const t = termijnen[k];
    const grens = k > 0 ? termijnen[k - 1].vervaldatum : '0000-00-00';
    const bekend = {
      ...lening,
      wijzigingen: (lening.wijzigingen || []).filter((w) => w.datum < t.vervaldatum),
      kwijtschelding_datum: lening.kwijtschelding_datum && lening.kwijtschelding_datum <= grens ? lening.kwijtschelding_datum : '',
    };
    const schema = verwerkLening(bekend, regels.filter((o) => o.datum <= grens), peildatum).termijnen
      .filter((x) => x.status !== 'vervallen' && x.vervaldatum >= t.vervaldatum);
    if (Math.abs(schema.reduce((s, x) => s + x.aflossing, 0) - saldoP) > 100) return false;
    const nieuw = afgeleideRente(saldoA, schema.map((x) => x.rente + x.aflossing));
    if (nieuw === null) return false;
    const ppy = PERIODES_PER_JAAR[segmenten[t.segment]?.params.frequentie || lening.frequentie];
    const vorige = perioden[perioden.length - 1];
    if (!vorige || Math.abs(vorige.rente_termijn - nieuw) > 1e-9) {
      perioden.push({
        vanaf_nr: t.nr,
        vanaf_datum: t.vervaldatum,
        rente_termijn: nieuw,
        rente_jaar: nieuw * ppy * 100,
        effectief_jaar: ((1 + nieuw) ** ppy - 1) * 100,
      });
    }
    i = nieuw;
    return true;
  };

  let correcties = 0;
  const herijk = (iso) => {
    const verschil = saldoA - saldoP;
    if (verschil === 0) return 0;
    saldoA = saldoP;
    const rij = jaar(iso.slice(0, 4));
    rij.rente_annuitair -= verschil;
    rij.aflossing_annuitair += verschil;
    rij.correctie -= verschil;
    rij.saldo_annuitair = saldoA;
    correcties += 1;
    return -verschil;
  };

  const startA = saldoA;
  let opnieuw = true;
  let oorzaak = null;
  let afgeschreven = false;
  for (let k = 0; k < termijnen.length; k += 1) {
    const t = termijnen[k];
    let correctie = 0;
    while (v < voor.length && voor[v].datum < t.vervaldatum) {
      correctie += herijk(voor[v].datum);
      saldoA += voor[v].centen;
      saldoP += voor[v].centen;
      v += 1;
      opnieuw = true;
    }
    if (k > 0 && t.segment !== termijnen[k - 1].segment) {
      opnieuw = true;
      oorzaak = oorzaak || segmenten[t.segment]?.start || t.vervaldatum;
    }
    if (opnieuw) {
      if (k > 0 && oorzaak) correctie += herijk(oorzaak);
      if (!bepaal(k)) {
        return leeg(k === 0
          ? 'De termijnbedragen dekken de schuld niet, dus er is geen afgeleide rente te bepalen.'
          : `Vanaf de termijn van ${nl(t.vervaldatum)} lost het schema de lening niet helemaal af; geen vergelijking mogelijk.`);
      }
      opnieuw = false;
      oorzaak = null;
    }

    const bedrag = t.rente + t.aflossing;
    let rente = Math.round(saldoA * i);
    let aflossing = bedrag - rente;
    // Laatste termijn van het schema: lost het restant af (afrondingen). Niet
    // als er daarna nog een gebeurtenis komt, zoals een vervroegde aflossing.
    if (k === termijnen.length - 1 && v === voor.length && n === na.length) {
      aflossing = saldoA;
      rente = bedrag - aflossing;
    }
    saldoA -= aflossing;
    saldoP -= t.aflossing;
    const rij = jaar(t.vervaldatum.slice(0, 4));
    rij.rente_praktijk += t.rente;
    rij.aflossing_praktijk += t.aflossing;
    rij.rente_annuitair += rente;
    rij.aflossing_annuitair += aflossing;

    while (n < na.length && na[n].datum <= t.vervaldatum) {
      if (na[n].alles) {
        herijk(na[n].datum);
        saldoA = 0;
        saldoP = 0;
        afgeschreven = true;
      } else {
        saldoA += na[n].centen;
        saldoP += na[n].centen;
        oorzaak = oorzaak || na[n].datum;
      }
      n += 1;
      opnieuw = true;
    }

    perTermijn.set(t.nr, { rente, aflossing, saldo: saldoA, saldo_praktijk: saldoP, correctie });
    rij.saldo_praktijk = saldoP;
    rij.saldo_annuitair = saldoA;
    if (afgeschreven) break;
  }

  // Gebeurtenissen na de laatste termijn (bijvoorbeeld vervroegd helemaal
  // afgelost of kwijtgescholden): herijken, dan verwerken.
  let slotcorrectie = 0;
  if (!afgeschreven) {
    const rest = [...voor.slice(v), ...na.slice(n)].sort((a, b) => a.datum.localeCompare(b.datum));
    for (const e of rest) {
      slotcorrectie += herijk(e.datum);
      if (e.alles) {
        saldoA = 0;
        saldoP = 0;
      } else {
        saldoA += e.centen;
        saldoP += e.centen;
      }
      const rij = jaar(e.datum.slice(0, 4));
      rij.saldo_praktijk = saldoP;
      rij.saldo_annuitair = saldoA;
    }
    // Schema helemaal doorlopen, maar door afronding of vervroegd afgelost
    // blijft er een verschil: ook dat is een correctie.
    if (saldoA !== saldoP) slotcorrectie += herijk(termijnen[termijnen.length - 1].vervaldatum);
  }

  const lijst = [...jaren.values()].sort((a, b) => a.jaar.localeCompare(b.jaar));
  const totaal = (veld) => lijst.reduce((s, j) => s + j[veld], 0);
  return {
    beschikbaar: true,
    melding: null,
    perioden,
    termijnen: perTermijn,
    jaren: lijst,
    totaal: {
      rente_praktijk: totaal('rente_praktijk'),
      rente_annuitair: totaal('rente_annuitair'),
      correctie: totaal('correctie'),
    },
    correcties,
    slotcorrectie,
    basis,
    beginsaldo_vergelijking: startA,
  };
}

// Rente in een kalenderjaar volgens beide methodes (voor het overzicht
// Leningen). Geeft null als er geen vergelijking is.
export function renteInJaar(v, jaartal) {
  if (!v || !v.beschikbaar) return null;
  const rij = v.jaren.find((j) => j.jaar === String(jaartal));
  return rij ? { praktijk: rij.rente_praktijk, annuitair: rij.rente_annuitair } : { praktijk: 0, annuitair: 0 };
}

// De afgeleide rente die geldt op een datum (per jaar, nominaal).
export function renteOpDatum(v, iso) {
  if (!v || !v.beschikbaar || !v.perioden.length) return null;
  let geldend = v.perioden[0];
  for (const p of v.perioden) if (p.vanaf_datum <= iso) geldend = p;
  return geldend;
}
