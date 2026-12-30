import { kerncijfers, vergelijkKerncijfers, VELDEN } from '../js/engine/vergelijk.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { termijnDatum, plusMaanden, isGeldig } from '../js/engine/datum.js';
import { leesBedrag } from '../js/engine/geld.js';
import { verwerkLening } from '../js/engine/verwerking.js';
import {
  verwerkAlles, jaaroverzichtGeldgevers, jaaroverzichtLener, controleerOntvangst, stelLenerVoor, legeAdministratie, ibanStatus,
} from '../js/engine/administratie.js';
import { testdata } from '../js/testdata.js';

const basis = {
  id: 'l1', nummer: 'L-1', lener_ids: ['a'], geldgever_id: 'prive', betaalwijze: 'samen',
  ingangsdatum: '2026-01-01', frequentie: 'maand',
};
const som = (lijst, veld) => lijst.reduce((s, x) => s + x[veld], 0);

test('datums: maandreeks blijft op het einde van de maand', () => {
  assert.equal(termijnDatum('2026-01-31', 'maand', 1), '2026-02-28');
  assert.equal(termijnDatum('2026-01-31', 'maand', 2), '2026-03-31');
  assert.equal(termijnDatum('2024-01-31', 'maand', 1), '2024-02-29');
  assert.equal(termijnDatum('2026-01-05', 'week', 2), '2026-01-19');
  assert.equal(termijnDatum('2026-01-15', 'kwartaal', 1), '2026-04-15');
  assert.equal(plusMaanden('2026-12-15', 1), '2027-01-15');
  assert.equal(isGeldig('2026-02-30'), false);
});

test('bedragen lezen in Nederlandse notatie', () => {
  assert.equal(leesBedrag('1.234,56'), 1234.56);
  assert.equal(leesBedrag('860,66'), 860.66);
  assert.equal(leesBedrag('100.5'), 100.5);
  assert.equal(leesBedrag('12,345'), null);
  assert.equal(leesBedrag('12.000'), 12000);
  assert.equal(leesBedrag('1.250.000'), 1250000);
});

test('invoervelden: duizendtallen en percentages', async () => {
  const { leesGetal } = await import('../js/ui/hulp.js');
  assert.equal(leesGetal('12.000'), 12000);
  assert.equal(leesGetal('12.000,50'), 12000.5);
  assert.equal(leesGetal('12000'), 12000);
  assert.equal(leesGetal('437,50'), 437.5);
  assert.equal(leesGetal('437.50'), 437.5);
  assert.equal(leesGetal('3.125', { duizendtallen: false }), 3.125);
  assert.equal(leesGetal('3,5', { duizendtallen: false }), 3.5);
  assert.equal(leesGetal(''), null);
  assert.ok(Number.isNaN(leesGetal('twaalf')));
});

test('W-022 annuïtair (praktijk): 10.000 tegen 6% in 12 maanden geeft 858,33 per maand', () => {
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', einddatum: '2027-01-01' };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen.length, 12);
  assert.equal(r.termijnen[0].vervaldatum, '2026-02-01');
  // rente: 6% over de helft van 10.000 = 300 per jaar = 25 per maand
  assert.ok(r.termijnen.every((t) => t.rente === 2500));
  assert.ok(r.termijnen.slice(0, 11).every((t) => t.aflossing === 83333 && t.totaal === 85833));
  // afrondingsverschil (12 x 833,33 = 9.999,96) in de laatste termijn
  assert.equal(r.termijnen[11].aflossing, 83337);
  assert.equal(som(r.termijnen, 'aflossing'), 1000000);
});

test('lineair: 12.000 tegen 3% in 12 maanden', () => {
  const l = { ...basis, hoofdsom: 12000, rente: 3, aflossingsvorm: 'lineair', einddatum: '2027-01-01' };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen[0].aflossing, 100000);
  assert.equal(r.termijnen[0].rente, 3000);
  assert.equal(r.termijnen[11].rente, 250);
  assert.equal(som(r.termijnen, 'aflossing'), 1200000);
});

test('aflossingsvrij per kwartaal: alleen rente, hoofdsom op de einddatum', () => {
  const l = { ...basis, hoofdsom: 50000, rente: 4, aflossingsvorm: 'aflossingsvrij', frequentie: 'kwartaal', einddatum: '2028-01-01' };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen.length, 8);
  assert.ok(r.termijnen.slice(0, 7).every((t) => t.rente === 50000 && t.aflossing === 0));
  assert.equal(r.termijnen[7].totaal, 5050000);
});

test('ontvangst gelijk aan termijn wordt automatisch verdeeld; afwijkend bedrag niet', () => {
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', einddatum: '2027-01-01' };
  const regels = [
    { ontvangst_id: 'o1', datum: '2026-02-01', bedrag: 858.33 },
    { ontvangst_id: 'o2', datum: '2026-03-02', bedrag: 900 },
  ];
  const r = verwerkLening(l, regels, '2026-03-10');
  const [o1, o2] = r.ontvangsten;
  assert.equal(o1.wijze, 'automatisch');
  assert.equal(o1.rente, 2500);
  assert.equal(o1.aflossing, 83333);
  // W-019: 900 dekt termijn 2 helemaal; 41,67 blijft over ter beoordeling
  assert.equal(o2.wijze, 'deels');
  assert.equal(o2.restant, 4167);
  assert.equal(o2.verwacht, 85833);
  assert.equal(r.saldo, 1000000 - 2 * 83333);
  assert.equal(r.termijnen[0].status, 'voldaan');
  assert.equal(r.termijnen[1].status, 'voldaan');
});

test('handmatige verdeling met extra aflossing', () => {
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', einddatum: '2027-01-01' };
  const regels = [{ ontvangst_id: 'o1', datum: '2026-02-01', bedrag: 2000, rente: 25, aflossing: 1975 }];
  const r = verwerkLening(l, regels, '2026-02-05');
  const o = r.ontvangsten[0];
  assert.equal(o.wijze, 'handmatig');
  assert.equal(o.extra_aflossing, 197500 - 83333);
  assert.equal(r.saldo, 1000000 - 197500);
  assert.equal(r.termijnen[0].status, 'voldaan');
});

test('achterstand pas een maand na de vervaldatum', () => {
  const l = { ...basis, hoofdsom: 12000, rente: 0, aflossingsvorm: 'lineair', einddatum: '2027-01-01' };
  assert.equal(verwerkLening(l, [], '2026-02-20').termijnen[0].status, 'verlopen');
  assert.equal(verwerkLening(l, [], '2026-03-01').termijnen[0].status, 'verlopen');
  assert.equal(verwerkLening(l, [], '2026-03-02').termijnen[0].status, 'achterstand');
});

test('inhaalbetaling van twee termijnen wordt herkend', () => {
  const l = { ...basis, hoofdsom: 12000, rente: 0, aflossingsvorm: 'lineair', einddatum: '2027-01-01' };
  const r = verwerkLening(l, [{ ontvangst_id: 'o1', datum: '2026-03-05', bedrag: 2000 }], '2026-03-10');
  assert.equal(r.ontvangsten[0].wijze, 'automatisch');
  assert.equal(r.termijnen[0].status, 'voldaan');
  assert.equal(r.termijnen[1].status, 'voldaan');
});

test('termijn vooruit betaald hoort bij de komende termijn', () => {
  const l = { ...basis, hoofdsom: 12000, rente: 0, aflossingsvorm: 'lineair', einddatum: '2027-01-01' };
  const r = verwerkLening(l, [{ ontvangst_id: 'o1', datum: '2026-01-28', bedrag: 1000 }], '2026-01-30');
  assert.equal(r.ontvangsten[0].wijze, 'automatisch');
  assert.equal(r.termijnen[0].status, 'voldaan');
});

test('rente en aflossing apart betaald', () => {
  const l = { ...basis, betaalwijze: 'apart', hoofdsom: 12000, rente: 3, aflossingsvorm: 'lineair', einddatum: '2027-01-01' };
  const r = verwerkLening(l, [
    { ontvangst_id: 'o1', datum: '2026-02-01', bedrag: 30 },
    { ontvangst_id: 'o2', datum: '2026-02-03', bedrag: 1000 },
  ], '2026-02-10');
  assert.deepEqual(r.ontvangsten.map((o) => o.wijze), ['automatisch', 'automatisch']);
  assert.equal(r.ontvangsten[0].rente, 3000);
  assert.equal(r.ontvangsten[1].aflossing, 100000);
  assert.equal(r.termijnen[0].status, 'voldaan');
});

test('beginstand: schema loopt pas vanaf de beginstand', () => {
  const l = {
    ...basis, ingangsdatum: '2016-01-01', hoofdsom: 100000, rente: 3, aflossingsvorm: 'annuitair', einddatum: '2036-01-01',
    beginstand: { datum: '2026-01-01', saldo: 55000 },
  };
  const r = verwerkLening(l, [{ ontvangst_id: 'oud', datum: '2025-12-01', bedrag: 554.6 }], '2026-01-01');
  // beginstand per 1-1: de eerste termijn is 1-2 (besluit 25-11-2026)
  assert.equal(r.termijnen[0].vervaldatum, '2026-02-01');
  assert.equal(r.termijnen.length, 120);
  assert.equal(som(r.termijnen, 'aflossing'), 5500000);
  assert.equal(r.ontvangsten[0].wijze, 'voor_start');
  assert.equal(r.saldo, 5500000);
});

test('renteherziening: nieuwe rente vanaf de wijzigingsdatum', () => {
  const l = {
    ...basis, hoofdsom: 12000, rente: 2, aflossingsvorm: 'aflossingsvrij', einddatum: '2027-01-01',
    wijzigingen: [{ id: 'w1', datum: '2026-06-01', rente: 5 }],
  };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen.find((t) => t.vervaldatum === '2026-06-01').rente, 2000);
  assert.equal(r.termijnen.find((t) => t.vervaldatum === '2026-07-01').rente, 5000);
  assert.equal(r.termijnen.length, 12);
});

test('extra opname verhoogt het saldo en het schema', () => {
  const l = {
    ...basis, hoofdsom: 10000, rente: 0, aflossingsvorm: 'aflossingsvrij', einddatum: '2027-01-01',
    wijzigingen: [{ id: 'w1', datum: '2026-06-15', extra_opname: 5000 }],
  };
  const r = verwerkLening(l, [], '2026-07-01');
  assert.equal(r.saldo, 1500000);
  assert.equal(r.termijnen[r.termijnen.length - 1].aflossing, 1500000);
});

for (const vorm of ['aflossingsvrij', 'vrij']) {
  // 'vrij' bestond tot en met 1.1.0 en wordt nu als aflossingsvrij gelezen.
  test(`aflossingsvrij zonder einddatum, aflossing tussendoor (opgeslagen als '${vorm}')`, () => {
    const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: vorm, einddatum: null };
    const regels = [
      { ontvangst_id: 'o1', datum: '2026-02-01', bedrag: 50 },
      { ontvangst_id: 'o2', datum: '2026-02-10', bedrag: 4000, rente: 0, aflossing: 4000 },
      { ontvangst_id: 'o3', datum: '2026-03-01', bedrag: 50 },
    ];
    const r = verwerkLening(l, regels, '2026-03-05');
    assert.equal(r.termijnen[0].rente, 5000);
    // periode feb-mrt begint op 1 februari, vóór de aflossing van 10 februari
    assert.equal(r.termijnen[1].rente, 5000);
    assert.equal(r.termijnen[2].rente, 3000);
    assert.equal(r.ontvangsten[0].wijze, 'automatisch');
    assert.equal(r.ontvangsten[1].extra_aflossing, 400000);
    assert.equal(r.ontvangsten[2].wijze, 'automatisch');
    assert.equal(r.saldo, 600000);
    assert.ok(!r.signalen.some((x) => /Onbekende aflossingsvorm/.test(x.tekst)));
  });
}

test('wekelijkse termijnen', () => {
  const l = { ...basis, hoofdsom: 520, rente: 0, aflossingsvorm: 'lineair', frequentie: 'week', ingangsdatum: '2026-01-05', einddatum: '2027-01-04' };
  const r = verwerkLening(l, [], '2026-01-05');
  assert.equal(r.termijnen.length, 52);
  assert.equal(r.termijnen[0].totaal, 1000);
});

test('kwijtschelding sluit de lening af', () => {
  const l = { ...basis, hoofdsom: 5000, rente: 0, aflossingsvorm: 'aflossingsvrij', einddatum: '2030-01-01', kwijtschelding_datum: '2026-06-30' };
  const r = verwerkLening(l, [], '2026-07-15');
  assert.equal(r.saldo, 0);
  assert.equal(r.termijnen[0].status, 'vervallen');
});

test('jaaroverzicht sluit: begin + nieuw - afgelost - kwijt = eind', () => {
  const peildatum = '2026-11-20';
  const v = verwerkAlles(testdata, peildatum);
  const overzicht = jaaroverzichtGeldgevers(testdata, v, 2026);
  for (const g of overzicht) {
    for (const rij of g.rijen) assert.ok(rij.klopt, `${rij.lening.nummer} sluit niet`);
  }
  const totaalEind = overzicht.reduce((s, g) => s + g.totaal.eind, 0);
  const saldi = [...v.resultaten.values()].reduce((s, r) => s + r.saldo, 0);
  // er liggen in de testdata geen mutaties na de peildatum
  assert.equal(totaalEind, saldi);
});

test('testdata: signalen voor achterstand, afwijking en dubbele invoer', () => {
  const v = verwerkAlles(testdata, '2026-11-20');
  const soorten = new Set(v.aandacht.map((a) => a.soort));
  for (const s of ['achterstand', 'beoordelen', 'dubbel']) assert.ok(soorten.has(s), `signaal ${s} ontbreekt`);
  const lener = testdata.leners[0];
  const per = jaaroverzichtLener(testdata, v, 2026, lener.id);
  assert.ok(per.rijen.length > 0);
});

test('invoercontrole: dubbele invoer en splitsing', () => {
  const data = legeAdministratie();
  data.leners.push({ id: 'a', naam: 'A', tegenrekeningen: ['NL01 TEST 0123 4567 89'] });
  data.leningen.push({ ...basis, hoofdsom: 1000, rente: 0, aflossingsvorm: 'lineair', einddatum: '2027-01-01' });
  data.ontvangsten.push({ id: 'o1', datum: '2026-02-01', bedrag: 100, lener_id: 'a', regels: [{ lening_id: 'l1', bedrag: 100 }] });
  const nieuw = { id: 'o2', datum: '2026-02-01', bedrag: 100, lener_id: 'a', regels: [{ lening_id: 'l1', bedrag: 100 }] };
  const c = controleerOntvangst(nieuw, data, '2026-03-01');
  assert.equal(c.fouten.length, 0);
  assert.equal(c.waarschuwingen.length, 1);
  const fout = controleerOntvangst({ ...nieuw, bedrag: 150 }, data, '2026-03-01');
  assert.ok(fout.fouten.some((f) => f.includes('telt niet op')));
  assert.equal(stelLenerVoor('nl01test0123456789', data.leners).id, 'a');
});

// ---------------------------------------------------------------------------
// Versie 1.1: W-001 (extra aflossing), W-002 (gedeeltelijke kwijtschelding),
// W-005 (einddatum niet altijd verplicht).
// ---------------------------------------------------------------------------
// Fictieve aflossingsvrije lening: 48.000 tegen 2% = 80 rente per maand.
const vrijeLening = {
  ...basis, hoofdsom: 48000, rente: 2, aflossingsvorm: 'aflossingsvrij',
  ingangsdatum: '2021-03-05', eerste_vervaldatum: '2021-04-12', einddatum: null,
  beginstand: { datum: '2026-01-01', saldo: 48000 },
};
const renteOp = (r, d) => r.termijnen.find((t) => t.vervaldatum === d)?.rente;
const maandRente = (tot, bedrag) => {
  const regels = [];
  for (let m = 1; m <= tot; m += 1) {
    const d = `2026-${String(m).padStart(2, '0')}-12`;
    regels.push({ ontvangst_id: `r${m}`, datum: d, bedrag });
  }
  return regels;
};

test('W-005: aflossingsvrij zonder einddatum geeft doorlopende rentetermijnen', () => {
  const r = verwerkLening(vrijeLening, [], '2026-12-31');
  assert.equal(r.signalen.filter((s) => s.ernst === 'fout').length, 0);
  assert.equal(renteOp(r, '2026-01-12'), 8000);
  assert.equal(renteOp(r, '2026-12-12'), 8000);
  assert.equal(som(r.termijnen, 'aflossing'), 0);
});

test('W-005: annuïtair met vast bedrag zonder einddatum loopt tot de lening is afgelost', () => {
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', termijnbedrag: 860.66, einddatum: null };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen.length, 12);
  assert.equal(som(r.termijnen, 'aflossing'), 1000000);
});

test('W-005: lineair en annuïtair zonder vast bedrag blijven een einddatum vragen', () => {
  for (const vorm of ['lineair', 'annuitair']) {
    const r = verwerkLening({ ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: vorm, einddatum: null }, [], '2026-06-01');
    assert.ok(r.signalen.some((s) => s.ernst === 'fout' && /Einddatum ontbreekt/.test(s.tekst)), vorm);
  }
});

test('W-005: te laag vast termijnbedrag zonder einddatum geeft een waarschuwing, geen eindeloos schema', () => {
  // rente volgens W-022: 6% over 5.000 = 25 per maand; 20 dekt dat niet
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', termijnbedrag: 20, einddatum: null };
  const r = verwerkLening(l, [], '2026-06-01');
  assert.ok(r.signalen.some((s) => /niet hoger dan de rente/.test(s.tekst)));
  // geen eindeloos schema: hooguit tot ruim twee jaar na de peildatum
  assert.ok(r.termijnen.length < 40, `${r.termijnen.length} termijnen`);
});

test('W-001: extra aflossing bij aflossingsvrij verlaagt de rente vanaf de volgende termijn', () => {
  const regels = [
    ...maandRente(5, 80),
    { ontvangst_id: 'extra', datum: '2026-06-01', bedrag: 8000, rente: 0, aflossing: 8000 },
    { ontvangst_id: 'r6', datum: '2026-06-12', bedrag: 80 },
    { ontvangst_id: 'r7', datum: '2026-07-12', bedrag: 66.67 },
  ];
  const r = verwerkLening(vrijeLening, regels, '2026-12-31');
  assert.equal(renteOp(r, '2026-05-12'), 8000);
  assert.equal(renteOp(r, '2026-06-12'), 8000); // saldo aan het begin van de periode was 48.000
  assert.equal(renteOp(r, '2026-07-12'), 6667);
  assert.equal(renteOp(r, '2026-12-12'), 6667);
  assert.equal(r.saldo, 4000000);
  assert.ok(r.ontvangsten.every((o) => o.wijze !== 'te_beoordelen'), JSON.stringify(r.ontvangsten.filter((o) => o.wijze === 'te_beoordelen')));
});

test('W-001: extra aflossing op dezelfde dag als een wijziging telt mee in de herberekening', () => {
  const l = { ...vrijeLening, wijzigingen: [{ id: 'w1', datum: '2026-06-01', rente: 2 }] };
  const regels = [{ ontvangst_id: 'extra', datum: '2026-06-01', bedrag: 8000, rente: 0, aflossing: 8000 }];
  const r = verwerkLening(l, regels, '2026-07-31');
  // De wijziging start op 1-6 met het saldo na de aflossing; de eerste periode
  // van een nieuwe afspraak telt als volle periode (bestaande regel).
  assert.equal(renteOp(r, '2026-06-12'), 6667);
  assert.equal(renteOp(r, '2026-07-12'), 6667);
});

test('W-001: extra aflossing bij annuïtair zonder vast bedrag verlaagt het termijnbedrag, einddatum blijft', () => {
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', einddatum: '2027-01-01' };
  const voor = verwerkLening(l, [], '2026-01-01');
  const regels = [
    { ontvangst_id: 't1', datum: '2026-02-01', bedrag: 858.33 },
    { ontvangst_id: 'x', datum: '2026-02-15', bedrag: 2000, rente: 0, aflossing: 2000 },
  ];
  const r = verwerkLening(l, regels, '2026-03-31');
  const laatste = r.termijnen[r.termijnen.length - 1];
  assert.equal(laatste.vervaldatum, '2027-01-01');
  assert.equal(renteOp(r, '2026-03-01'), voor.termijnen[1].rente); // termijn waarin de extra aflossing valt blijft gelijk
  // W-022: vanaf april opnieuw over het saldo 10.000 - 2 x 833,33 - 2.000 = 6.333,34
  // en de 10 resterende termijnen: aflossing 633,33, rente 6% over 3.166,67 / 12 = 15,83
  const april = r.termijnen.find((t) => t.vervaldatum === '2026-04-01');
  assert.equal(april.aflossing, 63333);
  assert.equal(april.rente, 1583);
  assert.equal(som(r.termijnen, 'aflossing') + 200000, 1000000);
});

test('W-001: extra aflossing bij annuïtair met vast bedrag verkort de looptijd', () => {
  const l = { ...basis, hoofdsom: 10000, rente: 6, aflossingsvorm: 'annuitair', termijnbedrag: 860.66, einddatum: '2027-01-01' };
  const regels = [{ ontvangst_id: 'x', datum: '2026-01-15', bedrag: 2000, rente: 0, aflossing: 2000 }];
  const r = verwerkLening(l, regels, '2026-02-28');
  assert.ok(r.termijnen.length < 12);
  assert.ok(r.termijnen.slice(1, -1).every((t) => t.totaal === 86066));
  assert.equal(som(r.termijnen, 'aflossing') + 200000, 1000000);
});

test('W-001: extra aflossing bij lineair verlaagt de aflossing per termijn, einddatum blijft', () => {
  const l = { ...basis, hoofdsom: 12000, rente: 0, aflossingsvorm: 'lineair', einddatum: '2027-01-01' };
  const regels = [{ ontvangst_id: 'x', datum: '2026-01-15', bedrag: 1100, rente: 0, aflossing: 1100 }];
  const r = verwerkLening(l, regels, '2026-02-28');
  assert.equal(r.termijnen[0].aflossing, 100000); // termijn van 1-2: periode begon vóór de extra aflossing
  assert.equal(r.termijnen[1].aflossing, 90000); // (12.000 - 1.000 - 1.100) / 11
  assert.equal(r.termijnen[r.termijnen.length - 1].vervaldatum, '2027-01-01');
  assert.equal(som(r.termijnen, 'aflossing') + 110000, 1200000);
});

test('W-002: gedeeltelijke kwijtschelding verlaagt saldo en rente en telt als kwijtgescholden', () => {
  const l = { ...vrijeLening, wijzigingen: [{ id: 'w1', datum: '2026-06-01', kwijtschelding: 8000, toelichting: 'schenking' }] };
  const r = verwerkLening(l, maandRente(5, 80), '2026-12-31');
  const kw = r.mutaties.filter((m) => m.soort === 'kwijtschelding');
  assert.deepEqual(kw.map((m) => [m.datum, m.centen]), [['2026-06-01', 800000]]);
  assert.equal(r.saldo, 4000000);
  assert.equal(renteOp(r, '2026-05-12'), 8000);
  assert.equal(renteOp(r, '2026-06-12'), 6667);
  assert.equal(r.mutaties.filter((m) => m.soort === 'aflossing').length, 0);
});

test('W-002: kwijtschelding in het jaaroverzicht als kwijtgescholden, niet als afgelost', () => {
  const data = legeAdministratie();
  data.leners.push({ id: 'a', naam: 'Lener A', tegenrekeningen: [] });
  data.leningen.push({ ...vrijeLening, status: 'lopend', wijzigingen: [{ id: 'w1', datum: '2026-06-01', kwijtschelding: 8000 }] });
  const v = verwerkAlles(data, '2026-12-31');
  const jo = jaaroverzichtGeldgevers(data, v, 2026);
  const rij = jo.flatMap((g) => g.rijen)[0];
  assert.equal(rij.kwijtgescholden, 800000);
  assert.equal(rij.afgelost, 0);
  assert.equal(rij.eind, 4000000);
  assert.ok(rij.klopt);
});

test('W-002: kwijtschelding hoger dan het saldo wordt begrensd en gemeld', () => {
  const l = { ...basis, hoofdsom: 1000, rente: 0, aflossingsvorm: 'aflossingsvrij', wijzigingen: [{ id: 'w1', datum: '2026-03-01', kwijtschelding: 1500 }] };
  const r = verwerkLening(l, [], '2026-12-31');
  assert.equal(r.saldo, 0);
  assert.ok(r.signalen.some((s) => /hoger dan het saldo/.test(s.tekst)));
});

test('W-013: voorstel eerste vervaldatum aan het einde van de maand', async () => {
  const { voorstelEersteVervaldatum, termijnDatum: td } = await import('../js/engine/datum.js');
  assert.equal(voorstelEersteVervaldatum('2026-06-01', 'maand'), '2026-06-30');
  assert.equal(voorstelEersteVervaldatum('2022-04-12', 'maand'), '2022-05-31');
  assert.equal(voorstelEersteVervaldatum('2026-01-01', 'kwartaal'), '2026-03-31');
  assert.equal(voorstelEersteVervaldatum('2026-01-01', 'jaar'), '2026-12-31');
  assert.equal(voorstelEersteVervaldatum('2026-01-31', 'maand'), '2026-02-28');
  assert.equal(voorstelEersteVervaldatum('2026-01-01', 'week'), null);
  // De reeks blijft daarna op de laatste dag van de maand.
  assert.deepEqual([1, 2, 3].map((k) => td('2026-06-30', 'maand', k)), ['2026-07-31', '2026-08-31', '2026-09-30']);
});

// ---------------------------------------------------------------------------
// Versie 1.2.0
// ---------------------------------------------------------------------------
test('W-015: datums buiten 2000 tot en met 2200 worden geweigerd', async () => {
  const { controleerLening, controleerOntvangst, legeAdministratie } = await import('../js/engine/administratie.js');
  const data = { ...legeAdministratie(), leners: [{ id: 'a', naam: 'Proef A (fictief)', tegenrekeningen: [] }] };
  const goed = { ...basis, hoofdsom: 1000, rente: 2, aflossingsvorm: 'aflossingsvrij', einddatum: null };
  assert.deepEqual(controleerLening(goed, data), []);
  const fout = (x) => controleerLening({ ...goed, ...x }, data).join(' ');
  assert.match(fout({ ingangsdatum: '1999-12-31' }), /Ingangsdatum: het jaartal moet tussen 2000 en 2200/);
  assert.match(fout({ einddatum: '2201-01-01' }), /Einddatum: het jaartal/);
  assert.match(fout({ eerste_vervaldatum: '1990-01-31' }), /Eerste vervaldatum: het jaartal/);
  assert.match(fout({ beginstand: { datum: '1995-01-01', saldo: 1000 } }), /Datum beginstand: het jaartal/);
  assert.match(fout({ wijzigingen: [{ id: 'w', datum: '2300-01-01', rente: 1 }] }), /Ingangsdatum van een wijziging: het jaartal/);
  assert.equal(fout({ einddatum: '2200-12-31' }), '');
  assert.equal(fout({ ingangsdatum: '2000-01-01' }), '');
  const lening = { ...goed, id: 'l1' };
  const d2 = { ...data, leningen: [lening] };
  const o = { id: 'o', datum: '1999-06-01', bedrag: 10, lener_id: 'a', regels: [{ lening_id: 'l1', bedrag: 10 }] };
  assert.match(controleerOntvangst(o, d2, '2026-11-25').fouten.join(' '), /Datum: het jaartal/);
});

test('W-018: een lening heeft precies één bestaande lener', async () => {
  const { controleerLening, legeAdministratie } = await import('../js/engine/administratie.js');
  const data = { ...legeAdministratie(), leners: [{ id: 'a', naam: 'Proef A' }, { id: 'b', naam: 'Proef B' }] };
  const l = { ...basis, hoofdsom: 1000, rente: 2, aflossingsvorm: 'aflossingsvrij', einddatum: null };
  assert.deepEqual(controleerLening({ ...l, lener_ids: ['a'] }, data), []);
  assert.match(controleerLening({ ...l, lener_ids: [] }, data).join(' '), /Kies een lener/);
  assert.match(controleerLening({ ...l, lener_ids: ['a', 'b'] }, data).join(' '), /precies één lener/);
  assert.match(controleerLening({ ...l, lener_ids: ['x'] }, data).join(' '), /bestaat niet/);
});

// ---------------------------------------------------------------------------
// Versie 1.3.0: W-022 annuïtair volgens de praktijkmethode (fictieve bedragen)
// ---------------------------------------------------------------------------
test('W-022: 50.000 tegen 10% over 5 jaar geeft 60 termijnen van 1.041,67', () => {
  const l = { ...basis, hoofdsom: 50000, rente: 10, aflossingsvorm: 'annuitair', ingangsdatum: '2026-01-01', eerste_vervaldatum: '2026-01-31', einddatum: '2030-12-31' };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen.length, 60);
  assert.ok(r.termijnen.slice(0, 59).every((t) => t.rente === 20833 && t.aflossing === 83333 && t.totaal === 104166));
  assert.equal(som(r.termijnen, 'aflossing'), 5000000);
  assert.equal(som(r.termijnen, 'rente'), 60 * 20833);
});

test('W-022: rente en aflossing elk apart afgerond (555,56 + 54,17 = 609,73)', () => {
  // 20.000 tegen 6,5% over 36 maanden; onafgerond zou het 609,72 zijn
  const l = { ...basis, hoofdsom: 20000, rente: 6.5, aflossingsvorm: 'annuitair', ingangsdatum: '2026-01-01', eerste_vervaldatum: '2026-01-31', einddatum: '2028-12-31' };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen.length, 36);
  assert.equal(r.termijnen[0].rente, 5417);
  assert.equal(r.termijnen[0].aflossing, 55556);
  assert.equal(r.termijnen[0].totaal, 60973);
  // 36 x 555,56 = 20.000,16: de laatste termijn is 16 cent lager
  assert.equal(r.termijnen[35].aflossing, 55540);
  assert.equal(som(r.termijnen, 'aflossing'), 2000000);
});

test('W-022: vast termijnbedrag geeft dezelfde verdeling, ook zonder einddatum', () => {
  // 90.000 tegen 4% over 60 maanden: 1.500 aflossing plus 150 rente
  const l = { ...basis, hoofdsom: 90000, rente: 4, aflossingsvorm: 'annuitair', termijnbedrag: 1650, ingangsdatum: '2026-01-10', eerste_vervaldatum: '2026-02-01', einddatum: null };
  const r = verwerkLening(l, [], '2026-02-01');
  assert.equal(r.termijnen[0].rente, 15000);
  assert.equal(r.termijnen[0].aflossing, 150000);
  assert.equal(r.termijnen.length, 60);
  assert.equal(som(r.termijnen, 'aflossing'), 9000000);
});

test('W-022: beginstand houdt de oorspronkelijke hoofdsom en looptijd als basis', () => {
  // 90.000 tegen 4%, 60 maandtermijnen; beginstand na 36 betaalde termijnen
  const l = { ...basis, hoofdsom: 90000, rente: 4, aflossingsvorm: 'annuitair', ingangsdatum: '2023-01-10', eerste_vervaldatum: '2023-02-01', einddatum: '2028-01-01', beginstand: { datum: '2026-01-02', saldo: 36000 } };
  const r = verwerkLening(l, [], '2026-01-02');
  assert.equal(r.termijnen[0].vervaldatum, '2026-02-01');
  assert.equal(r.termijnen.length, 24);
  // niet opnieuw over het beginsaldo (dat zou 60 rente geven)
  assert.ok(r.termijnen.every((t) => t.rente === 15000 && t.aflossing === 150000));
  assert.equal(r.termijnen[23].vervaldatum, '2028-01-01');
  assert.equal(som(r.termijnen, 'aflossing'), 3600000);
});

test('W-022: beginstand op een vervaldag: eerste termijn een periode later', () => {
  const l = { ...basis, hoofdsom: 90000, rente: 4, aflossingsvorm: 'annuitair', ingangsdatum: '2023-01-10', eerste_vervaldatum: '2023-02-01', einddatum: '2028-01-01', beginstand: { datum: '2026-01-01', saldo: 36000 } };
  const r = verwerkLening(l, [], '2026-01-01');
  assert.equal(r.termijnen[0].vervaldatum, '2026-02-01');
  assert.equal(r.termijnen.length, 24);
  assert.ok(r.termijnen.every((t) => t.rente === 15000 && t.aflossing === 150000));
  assert.equal(som(r.termijnen, 'aflossing'), 3600000);
});

test('W-022: wijziging (nieuwe einddatum na achterstand) rekent opnieuw vanaf het saldo', () => {
  const l = { ...basis, hoofdsom: 8000, rente: 6, aflossingsvorm: 'annuitair', ingangsdatum: '2018-05-01', eerste_vervaldatum: '2018-05-31', einddatum: '2021-04-30',
    beginstand: { datum: '2026-01-01', saldo: 3600 },
    wijzigingen: [{ id: 'w1', datum: '2026-01-15', einddatum: '2026-12-31', toelichting: 'fictief' }] };
  const voor = verwerkLening({ ...l, wijzigingen: [] }, [], '2026-01-20');
  assert.equal(voor.termijnen.length, 1); // zonder afspraak: alles opeisbaar op de oude einddatum
  const r = verwerkLening(l, [], '2026-01-20');
  // 3.600 over 12 termijnen (31-1 t/m 31-12): aflossing 300, rente 6% over 1.800 / 12 = 9
  assert.equal(r.termijnen.length, 12);
  assert.ok(r.termijnen.every((t) => t.aflossing === 30000 && t.rente === 900));
  assert.equal(r.saldo, 360000);
});

test('W-022: renteherziening rekent opnieuw over het saldo en de resterende termijnen', () => {
  const l = { ...basis, hoofdsom: 12000, rente: 6, aflossingsvorm: 'annuitair', einddatum: '2027-01-01',
    wijzigingen: [{ id: 'w1', datum: '2026-07-01', rente: 3 }] };
  const r = verwerkLening(l, [], '2026-07-02');
  const voor = r.termijnen.filter((t) => t.vervaldatum <= '2026-07-01');
  const na = r.termijnen.filter((t) => t.vervaldatum > '2026-07-01');
  assert.ok(voor.every((t) => t.rente === 3000 && t.aflossing === 100000));
  // saldo na 6 termijnen 6.000, 6 resterend: aflossing 1.000, rente 3% over 3.000 / 12 = 7,50
  assert.equal(na.length, 6);
  assert.ok(na.every((t) => t.aflossing === 100000 && t.rente === 750));
});

// ---------------------------------------------------------------------------
// Versie 1.4.0: W-019 te veel betaald (fictieve bedragen)
// ---------------------------------------------------------------------------
// 6.000 tegen 20% over 120 maanden (praktijkmethode): elke termijn 50 rente + 50 aflossing.
const honderd = { ...basis, hoofdsom: 6000, rente: 20, aflossingsvorm: 'annuitair', ingangsdatum: '2026-01-01', eerste_vervaldatum: '2026-01-31', einddatum: '2035-12-31' };
const ontv = (bedrag, keuze, datum = '2026-01-31') => [{ ontvangst_id: 'o1', datum, bedrag, ...(keuze ? { keuze } : {}) }];

test('W-019: 250 bij 100 verwacht: twee volle termijnen, 50 ter beoordeling', () => {
  const r = verwerkLening(honderd, ontv(250), '2026-02-05');
  const o = r.ontvangsten[0];
  assert.equal(r.termijnen[0].totaal, 10000);
  assert.equal(o.wijze, 'deels');
  assert.equal(o.rente, 10000);
  assert.equal(o.aflossing, 10000);
  assert.equal(o.restant, 5000);
  assert.equal(r.termijnen[0].status, 'voldaan');
  assert.equal(r.termijnen[1].status, 'voldaan'); // vooruitbetaald
  assert.equal(r.saldo, 600000 - 10000);
  assert.ok(r.termijnen[2].ontvangen === 0);
});

test('W-019: restant naar de volgende termijn, rente eerst', () => {
  const r = verwerkLening(honderd, ontv(250, 'volgende'), '2026-02-05');
  const o = r.ontvangsten[0];
  assert.equal(o.wijze, 'termijnen');
  assert.equal(o.rente, 15000);
  assert.equal(o.aflossing, 10000);
  assert.equal(r.termijnen[2].ontvangen_rente, 5000);
  assert.equal(r.termijnen[2].ontvangen_aflossing, 0);
  assert.equal(r.termijnen[2].status, 'deels');
  assert.deepEqual(o.termijnen_gebruikt, ['2026-01-31', '2026-02-28', '2026-03-31']);
});

test('W-019: restant als extra aflossing verlaagt het saldo', () => {
  const r = verwerkLening(honderd, ontv(250, 'extra'), '2026-02-05');
  const o = r.ontvangsten[0];
  assert.equal(o.wijze, 'termijnen');
  assert.equal(o.extra_aflossing, 5000);
  assert.equal(r.saldo, 600000 - 15000);
});

test('W-019: restant terugstorten telt niet mee', () => {
  const r = verwerkLening(honderd, ontv(250, 'terug'), '2026-02-05');
  const o = r.ontvangsten[0];
  assert.equal(o.wijze, 'termijnen');
  assert.equal(o.teruggestort, 5000);
  assert.equal(o.rente + o.aflossing, 20000);
  assert.equal(r.saldo, 600000 - 10000);
});

test('W-019: alles boven de eerste termijn als extra aflossing', () => {
  const r = verwerkLening(honderd, ontv(250, 'alles_extra'), '2026-02-05');
  const o = r.ontvangsten[0];
  assert.equal(o.extra_aflossing, 15000);
  assert.equal(r.saldo, 600000 - 5000 - 15000);
  assert.equal(r.termijnen[0].status, 'voldaan');
});

test('W-019: hele ontvangst terugstorten', () => {
  const r = verwerkLening(honderd, ontv(250, 'alles_terug'), '2026-02-05');
  assert.equal(r.ontvangsten[0].wijze, 'teruggestort');
  assert.equal(r.saldo, 600000);
  assert.equal(r.termijnen[0].ontvangen, 0);
});

test('W-019: te weinig betaald blijft te beoordelen', () => {
  const r = verwerkLening(honderd, ontv(80), '2026-02-05');
  assert.equal(r.ontvangsten[0].wijze, 'te_beoordelen');
  assert.equal(r.saldo, 600000);
});

test('W-019: eerst de achterstand, dan de volgende termijnen', () => {
  // 31-1 en 28-2 staan open, 31-3 is de volgende. 350 dekt alle drie plus 50.
  const r = verwerkLening(honderd, ontv(350, null, '2026-03-20'), '2026-03-25');
  assert.equal(r.ontvangsten[0].wijze, 'deels');
  assert.deepEqual(r.ontvangsten[0].termijnen_gebruikt, ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.equal(r.ontvangsten[0].restant, 5000);
  assert.ok(r.termijnen.slice(0, 3).every((t) => t.status === 'voldaan'));
});

test('W-019: vooruitbetaling verder dan 45 dagen en meer dan 6 termijnen', () => {
  const r = verwerkLening(honderd, ontv(1000), '2026-02-05');
  assert.equal(r.ontvangsten[0].wijze, 'termijnen');
  assert.equal(r.ontvangsten[0].termijnen_gebruikt.length, 10);
  assert.equal(r.termijnen[9].status, 'voldaan');
});

test('W-019: herleidbaarheid: elke termijn weet welke ontvangst hem betaalde', () => {
  const r = verwerkLening(honderd, ontv(250, 'volgende'), '2026-02-05');
  for (const t of r.termijnen.slice(0, 3)) {
    assert.equal(t.betalingen.length, 1);
    assert.equal(t.betalingen[0].ontvangst_id, 'o1');
    assert.equal(t.betalingen[0].datum, '2026-01-31');
    assert.equal(t.betalingen[0].ontvangst_bedrag, 25000);
  }
});

test('W-019: waarschuwing bij vooruitbetaalde rente na 30 juni van het volgende jaar', () => {
  const kort = verwerkLening(honderd, ontv(500, null, '2026-12-20'), '2026-12-31');
  assert.ok(!kort.signalen.some((s) => /30 juni 2027/.test(s.tekst)));
  const lang = verwerkLening(honderd, ontv(2200, null, '2026-12-20'), '2026-12-31');
  assert.ok(lang.signalen.some((s) => /30 juni 2027/.test(s.tekst)), JSON.stringify(lang.signalen));
});

// ---------------------------------------------------------------------------
// Versie 1.5.0: W-011 verschillenoverzicht
// ---------------------------------------------------------------------------
test('W-011: kerncijfers van de testgegevens zijn volledig en reproduceerbaar', () => {
  const v1 = verwerkAlles(testdata, '2026-11-20');
  const k1 = kerncijfers(testdata, v1, 'x');
  assert.equal(Object.keys(k1.leningen).length, testdata.leningen.length);
  assert.equal(k1.peildatum, '2026-11-20');
  for (const k of Object.values(k1.leningen)) for (const [veld] of VELDEN) assert.ok(veld in k, veld);
  const k2 = kerncijfers(structuredClone(testdata), verwerkAlles(structuredClone(testdata), '2026-11-20'), 'y');
  const v = vergelijkKerncijfers(k1, k2);
  assert.equal(v.metVerschil, 0);
  assert.equal(v.gelijk, testdata.leningen.length);
});

test('W-011: een andere uitkomst wordt per lening en per gegeven getoond', () => {
  const oud = kerncijfers(testdata, verwerkAlles(testdata, '2026-11-20'), '1.4.0');
  const nieuw = structuredClone(oud);
  const [eerste, tweede] = Object.keys(nieuw.leningen);
  nieuw.leningen[eerste].saldo += 1234;
  nieuw.leningen[eerste].volgende_datum = '2099-01-01';
  delete nieuw.leningen[tweede];
  nieuw.leningen.extra = { nummer: 'X-1', saldo: 0 };
  const v = vergelijkKerncijfers(oud, nieuw);
  assert.equal(v.metVerschil, 3);
  const r = v.rijen.find((x) => x.id === eerste);
  assert.deepEqual(r.verschillen.map((d) => d.veld), ['saldo', 'volgende_datum']);
  assert.equal(r.verschillen[0].verschil, 1234);
  assert.equal(r.verschillen[1].verschil, null);
  assert.equal(v.rijen.find((x) => x.id === tweede).alleen, 'oud');
  assert.equal(v.rijen.find((x) => x.id === 'extra').alleen, 'nieuw');
});

test('W-011: kerncijfers volgen de peildatum, niet vandaag', () => {
  const a = kerncijfers(testdata, verwerkAlles(testdata, '2026-06-30'), 'x');
  const b = kerncijfers(testdata, verwerkAlles(testdata, '2026-11-20'), 'x');
  assert.ok(vergelijkKerncijfers(a, b).metVerschil > 0);
});

test('W-030: status van een IBAN ten opzichte van de gekozen lener', () => {
  const leners = [{ id: 'a', naam: 'A (fictief)', tegenrekeningen: ['NL00 TEST 0000 0000 11'] }, { id: 'b', naam: 'B (fictief)', tegenrekeningen: [] }];
  assert.equal(ibanStatus('', 'a', leners).soort, 'leeg');
  assert.equal(ibanStatus('nl00test0000000011', 'a', leners).soort, 'bekend');
  const andere = ibanStatus('NL00 TEST 0000 0000 11', 'b', leners);
  assert.equal(andere.soort, 'andere');
  assert.equal(andere.lener.id, 'a');
  assert.equal(ibanStatus('NL00 TEST 0000 0000 12', 'b', leners).soort, 'nieuw');
});

// ---------------------------------------------------------------------------
// Versie 2.1.0
// ---------------------------------------------------------------------------
{
  const { controleerLening, controleerCombinaties, combinatieFouten } = await import('../js/engine/administratie.js');
  const leners = [{ id: 'a', naam: 'Proef A (fictief)', tegenrekeningen: [] }];
  const data = { ...legeAdministratie(), leners };
  const som = (lijst, veld) => lijst.reduce((s, x) => s + x[veld], 0);

  // W-033: lineair met een vaste aflossing per termijn. Voorbeeld uit de
  // wensenlijst (fictief): 10.500 tegen 6%, 1.000 aflossing per maand.
  const vast = { ...basis, hoofdsom: 10500, rente: 6, aflossingsvorm: 'lineair', einddatum: null, termijnbedrag: 1000 };

  test('W-033: lineair met vaste aflossing: 10 termijnen van 1.000 en een laatste van 500', () => {
    const r = verwerkLening(vast, [], '2026-01-01');
    assert.equal(r.termijnen.length, 11);
    assert.ok(r.termijnen.slice(0, 10).every((t) => t.aflossing === 100000));
    assert.equal(r.termijnen[10].aflossing, 50000);
    assert.equal(r.termijnen[0].vervaldatum, '2026-02-01');
    assert.equal(r.termijnen[10].vervaldatum, '2026-12-01');
    assert.deepEqual(r.termijnen.map((t) => t.rente), [5250, 4750, 4250, 3750, 3250, 2750, 2250, 1750, 1250, 750, 250]);
    assert.equal(som(r.termijnen, 'rente'), 30250);
    assert.equal(som(r.termijnen, 'aflossing'), 1050000);
    assert.equal(r.signalen.length, 0);
  });

  test('W-033: lineair met einddatum werkt zoals voorheen', () => {
    const r = verwerkLening({ ...vast, termijnbedrag: null, einddatum: '2026-12-01' }, [], '2026-01-01');
    assert.equal(r.termijnen.length, 11);
    assert.ok(r.termijnen.slice(0, 10).every((t) => t.aflossing === 95455));
    assert.equal(r.termijnen[10].aflossing, 95450);
  });

  test('W-033: vaste aflossing die precies opgaat', () => {
    const r = verwerkLening({ ...vast, hoofdsom: 10000 }, [], '2026-01-01');
    assert.equal(r.termijnen.length, 10);
    assert.ok(r.termijnen.every((t) => t.aflossing === 100000));
  });

  test('W-033: vaste aflossing met een beginstand rekent vanaf het beginsaldo', () => {
    const r = verwerkLening({ ...vast, ingangsdatum: '2024-01-01', hoofdsom: 20000, beginstand: { datum: '2026-01-01', saldo: 2500 } }, [], '2026-01-01');
    assert.deepEqual(r.termijnen.map((t) => t.aflossing), [100000, 100000, 50000]);
    assert.equal(r.termijnen[0].vervaldatum, '2026-02-01');
    assert.equal(r.termijnen[0].rente, 1250);
  });

  test('W-033: extra aflossing: zelfde bedrag, kortere looptijd', () => {
    const regels = [{ ontvangst_id: 'o1', datum: '2026-02-01', bedrag: 1052.50 }, { ontvangst_id: 'o2', datum: '2026-03-01', bedrag: 4047.50, keuze: 'alles_extra' }];
    const r = verwerkLening(vast, regels, '2026-03-02');
    assert.ok(r.termijnen.filter((t) => t.vervaldatum > '2026-03-01').every((t, k, a) => t.aflossing === 100000 || k === a.length - 1));
    assert.equal(som(r.termijnen, 'aflossing') + 300000, 1050000);
    assert.ok(r.termijnen.length < 11);
  });

  test('W-033: een nieuwe rente houdt de vaste aflossing', () => {
    const r = verwerkLening({ ...vast, wijzigingen: [{ id: 'w', datum: '2026-06-01', rente: 12 }] }, [], '2026-01-01');
    assert.equal(r.termijnen.length, 11);
    assert.ok(r.termijnen.slice(0, 10).every((t) => t.aflossing === 100000));
    assert.equal(r.termijnen[5].rente, 5500); // 12% per jaar over 5.500 vanaf de termijn na 1-6
  });

  test('W-033: einddatum en aflossing per termijn samen wordt geweigerd', () => {
    assert.deepEqual(controleerLening({ ...vast, lener_ids: ['a'] }, data), []);
    assert.match(controleerLening({ ...vast, lener_ids: ['a'], einddatum: '2026-12-01' }, data).join(' '), /óf een einddatum óf een aflossing per termijn/);
    assert.match(controleerLening({ ...vast, lener_ids: ['a'], termijnbedrag: null }, data).join(' '), /einddatum of een aflossing per termijn/);
  });

  // W-034: wijziging naar lineair zonder einddatum. Voorbeeld uit de
  // wensenlijst (fictief): 12.000 tegen 6%, aflossingsvrij vanaf 1-1-2026,
  // wijziging per 1-6-2026 naar lineair.
  const vrij = { ...basis, hoofdsom: 12000, rente: 6, aflossingsvorm: 'aflossingsvrij', einddatum: null, lener_ids: ['a'] };

  test('W-034: wijziging naar lineair zonder einddatum wordt geweigerd bij opslaan', () => {
    const l = { ...vrij, wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: 'lineair' }] };
    assert.match(controleerLening(l, data).join(' '), /wijziging van 01-06-2026 naar lineair heeft een eigen nieuwe einddatum nodig/);
    // Zo zag het eruit: na de wijziging geen termijnen meer.
    const r = verwerkLening(l, [], '2026-12-30');
    assert.equal(r.termijnen.filter((t) => t.vervaldatum > '2026-06-01').length, 0);
  });

  test('W-034: wijziging naar lineair met een fictieve einddatum van de lening wordt ook geweigerd', () => {
    const l = { ...vrij, einddatum: '2100-01-01', wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: 'lineair' }] };
    assert.match(controleerLening(l, data).join(' '), /eigen nieuwe einddatum nodig/);
  });

  test('W-034: wijziging naar lineair met eigen einddatum geeft het verwachte schema', () => {
    const l = { ...vrij, wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: 'lineair', einddatum: '2027-06-01' }] };
    assert.deepEqual(controleerLening(l, data), []);
    const na = verwerkLening(l, [], '2026-12-30').termijnen.filter((t) => t.vervaldatum > '2026-06-01');
    assert.equal(na.length, 12);
    assert.equal(na[0].vervaldatum, '2026-07-01');
    assert.ok(na.every((t) => t.aflossing === 100000));
    assert.deepEqual(na.slice(0, 3).map((t) => t.rente), [6000, 5500, 5000]);
  });

  test('W-034: wijziging naar lineair met een aflossing per termijn is goed', () => {
    const l = { ...vrij, wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: 'lineair', termijnbedrag: 1000 }] };
    assert.deepEqual(controleerLening(l, data), []);
    assert.equal(verwerkLening(l, [], '2026-12-30').termijnen.filter((t) => t.vervaldatum > '2026-06-01').length, 12);
  });

  test('W-034: wijziging naar annuïtair met en zonder vast bedrag', () => {
    for (const vorm of ['annuitair', 'annuitair_standaard']) {
      const zonder = { ...vrij, wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: vorm }] };
      assert.match(controleerLening(zonder, data).join(' '), /einddatum nodig of een vast termijnbedrag/, vorm);
      const met = { ...vrij, wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: vorm, termijnbedrag: 1100 }] };
      assert.deepEqual(controleerLening(met, data), [], vorm);
    }
  });

  test('W-034: een nieuwe rente bij annuïtair met vast bedrag zonder einddatum geeft geen schema en wordt geweigerd', () => {
    const l = { ...vrij, aflossingsvorm: 'annuitair', termijnbedrag: 1100, wijzigingen: [{ id: 'w', datum: '2026-06-01', rente: 5 }] };
    assert.match(controleerLening(l, data).join(' '), /Vanaf de wijziging van 01-06-2026 is geen schema te berekenen/);
    const goed = { ...l, wijzigingen: [{ id: 'w', datum: '2026-06-01', rente: 5, termijnbedrag: 1100 }] };
    assert.deepEqual(controleerLening(goed, data), []);
  });

  // W-035: Annuïtair standaard. Voorbeeld uit de wensenlijst (fictief):
  // 50.000 tegen 10%, per maand, 60 maanden.
  const std = { ...basis, hoofdsom: 50000, rente: 10, aflossingsvorm: 'annuitair_standaard', einddatum: '2031-01-01', lener_ids: ['a'] };

  test('W-035: Annuïtair standaard: termijnbedrag 1.062,35 en saldo eindigt op nul', () => {
    const r = verwerkLening(std, [], '2026-01-01');
    assert.equal(r.termijnen.length, 60);
    assert.equal(r.termijnen[0].rente, 41667);
    assert.equal(r.termijnen[0].aflossing, 64568);
    assert.ok(r.termijnen.slice(0, 59).every((t) => t.rente + t.aflossing === 106235));
    assert.equal(som(r.termijnen, 'aflossing'), 5000000);
    // Rente daalt met het saldo.
    assert.ok(r.termijnen[1].rente < r.termijnen[0].rente);
    assert.deepEqual(controleerLening(std, data), []);
  });

  test('W-035: Annuïtair standaard met vast termijnbedrag zonder einddatum: looptijd volgt', () => {
    const r = verwerkLening({ ...std, einddatum: null, termijnbedrag: 1500 }, [], '2026-01-01');
    assert.equal(r.termijnen[0].aflossing, 108333);
    assert.equal(som(r.termijnen, 'aflossing'), 5000000);
    assert.equal(r.termijnen.length, 40);
    assert.deepEqual(controleerLening({ ...std, einddatum: null, termijnbedrag: 1500 }, data), []);
    assert.match(controleerLening({ ...std, einddatum: null }, data).join(' '), /Einddatum is verplicht bij annuïtair/);
  });

  test('W-035: Annuïtair standaard met beginstand rekent vanaf het beginsaldo', () => {
    const r = verwerkLening({ ...std, ingangsdatum: '2024-01-01', einddatum: '2029-01-01', beginstand: { datum: '2026-01-01', saldo: 30000 } }, [], '2026-01-01');
    assert.equal(r.termijnen.length, 36);
    assert.equal(r.termijnen[0].rente, 25000);
    assert.equal(som(r.termijnen, 'aflossing'), 3000000);
  });

  test('W-035: extra aflossing: lager termijnbedrag, zelfde einddatum', () => {
    const regels = [{ ontvangst_id: 'o1', datum: '2026-02-01', bedrag: 1062.35 }, { ontvangst_id: 'o2', datum: '2026-03-01', bedrag: 11062.35, keuze: 'alles_extra' }];
    const r = verwerkLening(std, regels, '2026-03-02');
    const later = r.termijnen.filter((t) => t.vervaldatum > '2026-03-01');
    assert.equal(later[later.length - 1].vervaldatum, '2031-01-01');
    assert.ok(later[0].rente + later[0].aflossing < 106235);
  });

  test('W-035: renteherziening: nieuw termijnbedrag vanaf de wijziging', () => {
    const r = verwerkLening({ ...std, wijzigingen: [{ id: 'w', datum: '2028-01-01', rente: 5 }] }, [], '2026-01-01');
    const voor = r.termijnen.find((t) => t.vervaldatum === '2027-12-01');
    const na = r.termijnen.find((t) => t.vervaldatum === '2028-02-01');
    assert.equal(voor.rente + voor.aflossing, 106235);
    assert.ok(na.rente + na.aflossing < 106235);
    assert.equal(som(r.termijnen, 'aflossing'), 5000000);
  });

  test('W-035: rente 0%: termijnbedrag is hoofdsom gedeeld door het aantal termijnen', () => {
    const r = verwerkLening({ ...std, hoofdsom: 6000, rente: 0 }, [], '2026-01-01');
    assert.ok(r.termijnen.every((t) => t.rente === 0 && t.aflossing === 10000));
  });

  test('W-035: Annuïtair eenvoudig (de bestaande vorm) rekent ongewijzigd', () => {
    const r = verwerkLening({ ...std, aflossingsvorm: 'annuitair' }, [], '2026-01-01');
    assert.ok(r.termijnen.every((t) => t.rente === 20833));
    assert.equal(r.termijnen[0].aflossing, 83333);
  });

  test('W-035: wijziging van eenvoudig naar standaard', () => {
    const l = { ...std, aflossingsvorm: 'annuitair', wijzigingen: [{ id: 'w', datum: '2027-01-01', aflossingsvorm: 'annuitair_standaard', einddatum: '2031-01-01' }] };
    assert.deepEqual(controleerLening(l, data), []);
    const r = verwerkLening(l, [], '2026-01-01');
    const t1 = r.termijnen.find((t) => t.vervaldatum === '2027-02-01');
    const t2 = r.termijnen.find((t) => t.vervaldatum === '2027-03-01');
    assert.ok(t2.rente < t1.rente); // rente daalt met het saldo
    assert.equal(som(r.termijnen, 'aflossing'), 5000000);
  });

  // W-036: geen ongeldige combinaties; bestaande gegevens nalopen.
  test('W-036: vast termijnbedrag bij aflossingsvrij wordt geweigerd', () => {
    assert.match(controleerLening({ ...vrij, termijnbedrag: 500 }, data).join(' '), /hoort niet bij aflossingsvrij/);
    assert.match(combinatieFouten({ ...vrij, wijzigingen: [{ datum: '2026-06-01', aflossingsvorm: 'aflossingsvrij', termijnbedrag: 500 }] }).map((c) => c.tekst).join(' '), /aflossingsvrij: een vast termijnbedrag/);
  });

  test('W-036: bestaande gegevens nalopen: elke soort precies één keer, alleen leningnummers', () => {
    const fictief = {
      ...data,
      leningen: [
        { ...vrij, id: 'l1', nummer: 'T-001', wijzigingen: [{ id: 'w', datum: '2026-06-01', aflossingsvorm: 'lineair' }] },
        { ...vast, id: 'l2', nummer: 'T-002', lener_ids: ['a'], einddatum: '2026-12-01' },
        { ...vrij, id: 'l3', nummer: 'T-003', termijnbedrag: 500 },
        { ...vrij, id: 'l4', nummer: 'T-004', aflossingsvorm: 'annuitair', einddatum: '2100-01-01' },
        { ...vrij, id: 'l5', nummer: 'T-005', aflossingsvorm: 'lineair', einddatum: null },
        { ...vrij, id: 'l6', nummer: 'T-006' },
      ],
    };
    const uit = controleerCombinaties(fictief);
    const per = Object.fromEntries(uit.map((x) => [x.nummer, [...x.fouten, ...x.waarschuwingen].map((f) => f.soort)]));
    assert.deepEqual(per, {
      'T-001': ['wijziging_zonder_einddatum'],
      'T-002': ['lineair_einddatum_en_bedrag'],
      'T-003': ['aflossingsvrij_met_bedrag'],
      'T-004': ['einddatum_na_2100'],
      'T-005': ['lening_zonder_einddatum'],
    });
    // Geen namen of bedragen in de uitkomst.
    assert.ok(!/Proef|10500|12000/.test(JSON.stringify(uit)));
    assert.deepEqual(controleerCombinaties(testdata), []);
  });
}

// W-026: vergelijking met een echte annuïteit (effectieve-rentemethode)
{
  const { vergelijkAnnuiteit, afgeleideRente, isAnnuitair, renteInJaar, renteOpDatum } = await import('../js/engine/annuiteit.js');
  const ann = {
    ...basis, hoofdsom: 50000, rente: 10, aflossingsvorm: 'annuitair', eerste_vervaldatum: '2026-01-31', einddatum: '2030-12-31',
  };
  const peil = '2026-12-06';
  const vergelijk = (l, regels = []) => vergelijkAnnuiteit(verwerkLening(l, regels, peil), regels, peil);
  const jaar = (v, j) => v.jaren.find((x) => x.jaar === j);

  test('W-026: afgeleide rente van een gewone annuïteit is de rente zelf', () => {
    const i = 0.1 / 12;
    const bedrag = (5000000 * i) / (1 - (1 + i) ** -60);
    assert.ok(Math.abs(afgeleideRente(5000000, Array(60).fill(bedrag)) - i) < 1e-9);
    assert.equal(afgeleideRente(5000000, Array(60).fill(50000)), null); // dekt de schuld niet
    assert.equal(afgeleideRente(6000, Array(60).fill(100)), 0); // precies zonder rente
  });

  test('W-026: 50.000 tegen 10% over 5 jaar: afgeleide rente 9,15% en dezelfde totale rente', () => {
    const v = vergelijk(ann);
    assert.equal(v.beschikbaar, true);
    assert.equal(v.perioden.length, 1);
    assert.ok(Math.abs(v.perioden[0].rente_jaar - 9.1542) < 0.0001, v.perioden[0].rente_jaar);
    assert.ok(Math.abs(v.perioden[0].effectief_jaar - 9.5482) < 0.0001, v.perioden[0].effectief_jaar);
    assert.deepEqual({ ...v.termijnen.get(1), saldo_praktijk: undefined }, { rente: 38142, aflossing: 66024, saldo: 4933976, saldo_praktijk: undefined, correctie: 0 });
    assert.deepEqual(v.jaren.map((j) => j.rente_annuitair), [423607, 344702, 258263, 163572, 59836]);
    assert.deepEqual(v.jaren.map((j) => j.rente_praktijk), [249996, 249996, 249996, 249996, 249996]);
    assert.equal(jaar(v, '2026').saldo_annuitair, 4173615);
    assert.equal(jaar(v, '2026').saldo_praktijk, 4000004);
    assert.equal(jaar(v, '2030').saldo_annuitair, 0);
    assert.equal(v.totaal.rente_annuitair, 1249980);
    assert.equal(v.totaal.rente_praktijk, 1249980);
    const r = verwerkLening(ann, [], peil);
    for (const t of r.termijnen) {
      const a = v.termijnen.get(t.nr);
      assert.equal(a.rente + a.aflossing, t.rente + t.aflossing);
    }
    assert.deepEqual(renteInJaar(v, 2027), { praktijk: 249996, annuitair: 344702 });
    assert.equal(renteOpDatum(v, peil).vanaf_nr, 1);
  });

  test('W-026: de vergelijking verandert niets aan de verwerking', () => {
    const regels = [{ ontvangst_id: 'o1', datum: '2026-01-31', bedrag: 1041.66 }, { ontvangst_id: 'o2', datum: '2026-02-28', bedrag: 11041.66, keuze: 'alles_extra' }];
    const voor = JSON.stringify(verwerkLening(ann, regels, peil));
    const r = verwerkLening(ann, regels, peil);
    vergelijkAnnuiteit(r, regels, peil);
    assert.equal(JSON.stringify(r), voor);
  });

  test('W-026: alleen bij Annuïtair eenvoudig, niet bij standaard, lineair of aflossingsvrij', () => {
    assert.equal(vergelijk({ ...ann, aflossingsvorm: 'lineair' }), null);
    assert.equal(vergelijk({ ...ann, aflossingsvorm: 'aflossingsvrij', einddatum: '' }), null);
    assert.equal(vergelijk({ ...ann, aflossingsvorm: 'annuitair_standaard' }), null);
    assert.equal(isAnnuitair({ ...ann, wijzigingen: [{ datum: '2027-01-01', aflossingsvorm: 'lineair' }] }), false);
    assert.equal(isAnnuitair({ ...ann, wijzigingen: [{ datum: '2027-01-01', rente: 5 }] }), true);
  });

  test('W-026: rente 0% geeft dezelfde verdeling als het schema', () => {
    const v = vergelijk({ ...ann, rente: 0 });
    assert.equal(v.perioden[0].rente_jaar, 0);
    for (const j of v.jaren) {
      assert.equal(j.rente_annuitair, 0);
      assert.equal(j.saldo_annuitair, j.saldo_praktijk);
    }
  });

  test('W-026: vast termijnbedrag zonder einddatum: looptijd volgt uit het schema', () => {
    const v = vergelijk({ ...ann, einddatum: '', termijnbedrag: 1500 });
    assert.equal(v.beschikbaar, true);
    assert.ok(Math.abs(v.perioden[0].rente_jaar - 9.3538) < 0.0001, v.perioden[0].rente_jaar);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
    assert.equal(v.jaren[v.jaren.length - 1].saldo_annuitair, 0);
  });

  test('W-026: termijnbedrag dekt de rente niet: geen vergelijking, wel een melding', () => {
    const v = vergelijk({ ...ann, einddatum: '', termijnbedrag: 150 });
    assert.equal(v.beschikbaar, false);
    assert.match(v.melding, /lost de lening niet helemaal af/);
  });

  test('W-026/V-01: beginstand: vergelijking vanaf het beginsaldo, afgeleide rente 15,12%', () => {
    const l = { ...ann, ingangsdatum: '2024-01-01', eerste_vervaldatum: '2024-01-31', einddatum: '2028-12-31', beginstand: { datum: '2026-01-01', saldo: 30000.08 } };
    const v = vergelijk(l);
    assert.equal(v.basis, 'beginsaldo');
    assert.ok(Math.abs(v.perioden[0].rente_jaar - 15.1158) < 0.001, v.perioden[0].rente_jaar);
    assert.equal(v.beginsaldo_vergelijking, 3000008);
    assert.equal(jaar(v, '2028').saldo_annuitair, 0);
    // Vanaf de beginstand is de totale rente gelijk aan die van het schema.
    assert.equal(v.totaal.rente_praktijk, 749988);
    assert.equal(v.totaal.rente_annuitair, 749988);
  });

  test('W-026/V-01: beginsaldo dat afwijkt van het schema: vergelijking begint bij dat saldo', () => {
    const l = { ...ann, ingangsdatum: '2024-01-01', eerste_vervaldatum: '2024-01-31', einddatum: '2028-12-31', beginstand: { datum: '2026-01-01', saldo: 28000 } };
    const v = vergelijk(l);
    assert.equal(v.basis, 'beginsaldo');
    assert.equal(v.beginsaldo_vergelijking, 2800000);
    assert.equal(jaar(v, '2028').saldo_annuitair, 0);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
  });

  test('W-026: renteherziening: nieuwe afgeleide rente en een correctie in het jaar van de wijziging', () => {
    const v = vergelijk({ ...ann, wijzigingen: [{ datum: '2028-01-01', rente: 5 }] });
    assert.equal(v.perioden.length, 2);
    assert.ok(Math.abs(v.perioden[0].rente_jaar - 9.1542) < 0.0001);
    assert.equal(v.perioden[1].vanaf_datum, '2028-01-31');
    assert.ok(Math.abs(v.perioden[1].rente_jaar - 4.7552) < 0.0001, v.perioden[1].rente_jaar);
    assert.equal(jaar(v, '2028').correctie, -(3268325 - 3000008));
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
    assert.equal(jaar(v, '2030').saldo_annuitair, 0);
  });

  test('W-026: extra aflossing: vergelijking volgt het nieuwe schema met een correctie', () => {
    const regels = [{ ontvangst_id: 'o1', datum: '2026-01-31', bedrag: 1041.66 }, { ontvangst_id: 'o2', datum: '2026-02-28', bedrag: 11041.66, keuze: 'alles_extra' }];
    const v = vergelijk(ann, regels);
    assert.equal(v.perioden.length, 2);
    assert.equal(v.perioden[1].vanaf_nr, 3);
    assert.ok(v.perioden[1].rente_jaar > 9 && v.perioden[1].rente_jaar < 9.3, v.perioden[1].rente_jaar);
    assert.equal(v.correcties, 1);
    assert.ok(jaar(v, '2026').correctie < 0);
    assert.equal(v.termijnen.get(3).correctie, jaar(v, '2026').correctie);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
  });

  test('W-026: vervroegd helemaal afgelost: slotcorrectie, totale rente gelijk', () => {
    const regels = [{ ontvangst_id: 'o1', datum: '2026-01-31', bedrag: 1041.66 }, { ontvangst_id: 'o2', datum: '2026-02-28', bedrag: 49375.00, keuze: 'alles_extra' }];
    const v = vergelijk(ann, regels);
    assert.equal(v.beschikbaar, true);
    assert.ok(v.slotcorrectie < 0, v.slotcorrectie);
    assert.equal(jaar(v, '2026').saldo_annuitair, 0);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
  });

  test('W-026: gedeeltelijke kwijtschelding en extra opname', () => {
    for (const w of [{ datum: '2027-06-01', kwijtschelding: 5000 }, { datum: '2027-06-01', extra_opname: 5000 }]) {
      const v = vergelijk({ ...ann, wijzigingen: [w] });
      assert.equal(v.beschikbaar, true);
      assert.equal(v.perioden.length, 2);
      assert.ok(Math.abs(v.perioden[1].rente_jaar - 9.27) < 0.01, v.perioden[1].rente_jaar);
      assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
      assert.equal(jaar(v, '2030').saldo_annuitair, 0);
    }
  });

  test('W-026: volledig kwijtgescholden: vergelijking stopt, totale rente gelijk', () => {
    const v = vergelijk({ ...ann, status: 'kwijtgescholden', kwijtschelding_datum: '2027-03-15' });
    assert.equal(v.beschikbaar, true);
    assert.equal(v.jaren[v.jaren.length - 1].jaar, '2027');
    assert.equal(jaar(v, '2027').saldo_annuitair, 0);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
  });

  test('W-026: nieuwe einddatum na achterstand', () => {
    const v = vergelijk({ ...ann, einddatum: '2026-06-30', wijzigingen: [{ datum: '2026-09-01', einddatum: '2028-08-31' }] });
    assert.equal(v.beschikbaar, true);
    assert.equal(v.perioden.length, 2);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
    assert.equal(v.jaren[v.jaren.length - 1].saldo_annuitair, 0);
  });

  test('W-026: kwartaaltermijnen', () => {
    const v = vergelijk({ ...ann, frequentie: 'kwartaal', eerste_vervaldatum: '2026-03-31' });
    assert.ok(Math.abs(v.perioden[0].rente_jaar - 8.9049) < 0.0001, v.perioden[0].rente_jaar);
    assert.equal(v.totaal.rente_annuitair, v.totaal.rente_praktijk);
  });
}
