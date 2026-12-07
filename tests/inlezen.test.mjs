// W-004: afschrift inlezen. Alle afschriften, namen, IBAN's en bedragen zijn verzonnen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakDagafschrift, maakZip } from './camt_maker.mjs';
import { leesAfschriften, leesXml, AfschriftFout } from '../js/engine/camt.js';
import {
  beoordeelUpload, openBoekingen, stelVoor, pasBeslissingToe, dagafschriftKlaar, ingelezenTot, gatenIn, boekingSleutel,
  draaiGeenLeningTerug, markeerOntvangstVerwijderd, ruimGeenLeningOp, isTeBeslissen, markeerVerwerkt, registreerAfschriften, termijnRond,
} from '../js/engine/inlezen.js';
import { verwerkAlles, legeAdministratie } from '../js/engine/administratie.js';

const PRIVE = 'NL00TEST0000009001';
const BV = 'NL00TEST0000009002';
const IBAN_A = 'NL00TEST0000000101';
const IBAN_B = 'NL00TEST0000000102';

function basisData() {
  const d = legeAdministratie();
  d.geldgevers[0].rekeningen = [PRIVE];
  d.geldgevers[1].rekeningen = [BV];
  d.leners = [
    { id: 'pa', naam: 'A. Fictief', tegenrekeningen: [IBAN_A] },
    { id: 'pb', naam: 'B. Verzonnen', tegenrekeningen: [IBAN_B] },
    { id: 'pc', naam: 'C. Nergens', tegenrekeningen: [] },
  ];
  const lening = (id, nummer, lener, hoofdsom, extra = {}) => ({
    id, nummer, lener_ids: [lener], geldgever_id: 'prive', betaalwijze: 'samen', aflossingsvorm: 'aflossingsvrij',
    hoofdsom, rente: 6, frequentie: 'maand', ingangsdatum: '2025-12-01', eerste_vervaldatum: '2026-01-31', wijzigingen: [], status: 'lopend', ...extra,
  });
  d.leningen = [
    lening('l1', 'L-901', 'pa', 100000), // rente 500 per maand
    lening('l2', 'L-902', 'pb', 50000), // 250
    lening('l3', 'L-903', 'pb', 20000), // 100
    lening('l4', 'L-904', 'pb', 80000, { status: 'afgelost' }),
  ];
  d.afschriftboekingen = [];
  d.afschriften = [];
  d.geen_lening_ibans = [];
  return d;
}
const verw = (d) => verwerkAlles(d, '2026-06-30');
const ctx = (extra) => ({ door: 'Test', nu: '2026-06-30T10:00:00Z', nieuwId: (() => { let n = 0; return () => `o${++n}`; })(), ...extra });
const bij = (bedrag, extra = {}) => ({ bij: true, bedrag, ...extra });

async function lees(dagen, methode = 'deflate') {
  const zip = maakZip(dagen.map((x, i) => ({ naam: `afschrift-${i}.xml`, tekst: x.xml })), methode);
  return leesAfschriften('afschriften.zip', zip);
}

test('W-004: zip met deflate en opgeslagen bestanden, opvulling met spaties', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-02-02', code: 'P-0202', begin: 0, opvulling: 300, boekingen: [bij(50000, { kenmerk: 'K1', naam: 'A', iban: IBAN_A })] });
  for (const methode of ['deflate', 'stored']) {
    const r = await lees([a], methode);
    assert.equal(r.dagafschriften.length, 1);
    assert.equal(r.dagafschriften[0].eindsaldo, 50000);
    assert.deepEqual(r.meldingen, []);
  }
});

test('W-004: niet ondersteunde compressie en een bestand dat geen camt.053 is geven een duidelijke melding', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-02-02', code: 'P', begin: 0 });
  await assert.rejects(leesAfschriften('x.zip', maakZip([{ naam: 'a.xml', tekst: a.xml }], 12)), /compressie die niet wordt ondersteund/);
  const r = await leesAfschriften('x.zip', maakZip([{ naam: 'leesmij.txt', tekst: 'hallo' }, { naam: 'a.xml', tekst: a.xml }]));
  assert.equal(r.dagafschriften.length, 1);
  assert.match(r.meldingen[0], /leesmij\.txt/);
  await assert.rejects(leesAfschriften('x.zip', new Uint8Array([1, 2, 3])), /geen geldig zip-bestand/);
});

test('W-004: XML met een DTD wordt niet gelezen (geen externe entiteiten)', () => {
  assert.throws(() => leesXml('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>'), AfschriftFout);
});

test('W-004: betaling in het weekend krijgt de valutadatum, niet de boekdatum', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-06-01', code: 'P-0601', begin: 0, boekingen: [bij(50000, { kenmerk: 'K1', iban: IBAN_A, boekdatum: '2026-06-01', valutadatum: '2026-05-31' })] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'bevestigen', lener_id: 'pa', regels: [{ lening_id: 'l1', bedrag: 500 }] }));
  assert.equal(d.ontvangsten[0].datum, '2026-05-31');
});

test('W-004: alleen inkomende overboekingen; afschrijvingen, pin en bankkosten worden niet aangeboden', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-03-02', code: 'P-0302', begin: 100000, boekingen: [
    bij(50000, { kenmerk: 'K1', iban: IBAN_A }), bij(30000, { kenmerk: 'K2', iban: IBAN_B }),
    { bij: false, bedrag: 1250, bankcode: 'PMNT/CCRD/POSD', naam: 'Winkel' }, { bij: false, bedrag: 300, bankcode: 'ACMT/MDOP/CHRG', naam: 'Bank' },
    { bij: false, bedrag: 9999, naam: 'Overboeking aan iemand', iban: 'NL00TEST0000000999', kenmerk: 'K3' },
    bij(12345, { kenmerk: 'K4', bankcode: 'PMNT/RCDT/SALA', naam: 'Andere soort bijschrijving' }),
  ] });
  const { dagafschriften: [dag] } = await lees([a]);
  assert.equal(dag.boekingen.length, 6, 'het hele afschrift blijft bewaard (V-20)');
  const open = openBoekingen(basisData(), [dag]);
  assert.deepEqual(open.map((x) => x.boeking.kenmerk), ['K1', 'K2']);
});

test('W-004: meerdere betalingen op één dag, dag zonder boekingen, zip met twee rekeningen en een onbekende rekening', async () => {
  const p1 = maakDagafschrift({ iban: PRIVE, datum: '2026-03-02', code: 'P-0302', begin: 0, boekingen: [bij(50000, { kenmerk: 'K1', iban: IBAN_A }), bij(25000, { kenmerk: 'K2', iban: IBAN_B })] });
  const p2 = maakDagafschrift({ iban: PRIVE, datum: '2026-03-03', code: 'P-0303', begin: p1.eind, boekingen: [] });
  const b1 = maakDagafschrift({ iban: BV, datum: '2026-03-02', code: 'B-0302', begin: 0, boekingen: [bij(10000, { kenmerk: 'K9', iban: IBAN_B })] });
  const x1 = maakDagafschrift({ iban: 'NL00TEST0000007777', datum: '2026-03-02', code: 'X-0302', begin: 0, boekingen: [bij(1, { kenmerk: 'KX' })] });
  const { dagafschriften } = await lees([p1, p2, b1, x1]);
  const d = basisData();
  const u = beoordeelUpload(d, dagafschriften, []);
  assert.equal(u.opslaan.length, 3);
  assert.equal(u.perRekening.length, 2);
  assert.equal(u.perRekening.find((r) => r.iban === PRIVE).nieuw, 2);
  assert.match(u.meldingen[0], /niet onder Instellingen/);
  assert.equal(dagafschriftKlaar(d, dagafschriften[1]), true, 'dag zonder bijschrijvingen is meteen verwerkt');
  assert.equal(openBoekingen(d, u.opslaan).length, 3);
});

test('W-004/V-02: boekingen en dagafschriften van vóór 1-1-2026 worden genegeerd', async () => {
  const oud = maakDagafschrift({ iban: PRIVE, datum: '2025-12-31', code: 'P-1231', begin: 0, boekingen: [bij(500, { kenmerk: 'K0', iban: IBAN_A })] });
  const nieuw = maakDagafschrift({ iban: PRIVE, datum: '2026-01-02', code: 'P-0102', begin: oud.eind, boekingen: [bij(700, { kenmerk: 'K1', iban: IBAN_A, valutadatum: '2025-12-31', boekdatum: '2026-01-02' }), bij(900, { kenmerk: 'K2', iban: IBAN_A })] });
  const { dagafschriften } = await lees([oud, nieuw]);
  const u = beoordeelUpload(basisData(), dagafschriften, []);
  assert.equal(u.opslaan.length, 1);
  assert.equal(u.perRekening[0].voorStart, 2);
  assert.deepEqual(openBoekingen(basisData(), u.opslaan).map((x) => x.boeking.kenmerk), ['K2']);
  assert.equal(isTeBeslissen(dagafschriften[1].boekingen[0]), false);
});

test('W-004: voorstel lening, elke regel apart', () => {
  const d = basisData();
  const v = verw(d);
  const b = (bedrag, extra) => ({ richting: 'bij', bankcode: 'PMNT/RCDT/ESCT', bedrag, valutadatum: '2026-03-31', iban: IBAN_B, omschrijving: '', ...extra });
  let r = stelVoor(b(12345, { omschrijving: 'rente maart l-903' }), d, v);
  assert.equal(r.soort, 'lening'); assert.equal(r.regels[0].lening_id, 'l3'); assert.match(r.reden, /leningnummer L-903/);
  r = stelVoor(b(25000), d, v);
  assert.equal(r.regels[0].lening_id, 'l2'); assert.match(r.reden, /verwachte termijn/);
  r = stelVoor(b(35000), d, v);
  assert.equal(r.soort, 'verdeling'); assert.deepEqual(r.regels.map((x) => [x.lening_id, x.bedrag]).sort(), [['l2', 250], ['l3', 100]]);
  r = stelVoor(b(77700), d, v);
  assert.equal(r.soort, 'keuze'); assert.match(r.reden, /geen verwachte termijn/);
  d.ontvangsten.push({ id: 'ov', datum: '2026-02-27', bedrag: 777, lener_id: 'pb', tegenrekening: IBAN_B, regels: [{ lening_id: 'l3', bedrag: 777 }] });
  r = stelVoor(b(77700), d, verw(d));
  assert.equal(r.regels[0].lening_id, 'l3'); assert.match(r.reden, /vorige ontvangst van deze IBAN/);
  r = stelVoor({ ...b(50000), iban: IBAN_A }, d, v);
  assert.equal(r.regels[0].lening_id, 'l1'); assert.match(r.reden, /enige lopende lening/);
  r = stelVoor({ ...b(500), iban: 'NL00TEST0000000555' }, d, v);
  assert.equal(r.soort, 'onbekend'); assert.match(r.reden, /onbekende IBAN/);
});

test('W-004: twee leningen even waarschijnlijk geeft geen voorstel maar een keuze', () => {
  const d = basisData();
  d.leningen.find((l) => l.id === 'l3').hoofdsom = 50000;
  const r = stelVoor({ richting: 'bij', bankcode: 'PMNT/RCDT/ESCT', bedrag: 25000, valutadatum: '2026-03-31', iban: IBAN_B, omschrijving: '' }, d, verw(d));
  assert.equal(r.soort, 'keuze'); assert.match(r.reden, /even goed/);
});

test('W-004/V-03: al met de hand ingevoerd binnen 4 dagen wordt herkend; op 5 dagen niet; koppelen maakt geen tweede ontvangst', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(50000, { kenmerk: 'K1', iban: IBAN_A, valutadatum: '2026-03-30' })] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  d.ontvangsten.push({ id: 'h1', datum: '2026-04-03', bedrag: 500, lener_id: 'pa', tegenrekening: IBAN_A, regels: [{ lening_id: 'l1', bedrag: 500 }] });
  let r = stelVoor(dag.boekingen[0], d, verw(d));
  assert.equal(r.soort, 'al_ingevoerd'); assert.equal(r.ontvangst_id, 'h1');
  d.ontvangsten[0].datum = '2026-04-04';
  r = stelVoor(dag.boekingen[0], d, verw(d));
  assert.notEqual(r.soort, 'al_ingevoerd');
  d.ontvangsten[0].datum = '2026-04-03';
  pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'koppelen', ontvangst_id: 'h1' }));
  assert.equal(d.ontvangsten.length, 1);
  assert.equal(d.ontvangsten[0].afschrift_kenmerk, boekingSleutel(dag, dag.boekingen[0]));
  assert.equal(d.afschriftboekingen[0].status, 'gekoppeld');
});

test('W-004: bevestigen maakt precies één ontvangst met bron afschrift en kenmerk; W-030 IBAN alleen na de vraag', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [
    bij(10000, { kenmerk: 'K1', iban: 'NL00TEST0000000301', naam: 'Iemand namens C' }), bij(10000, { kenmerk: 'K2', iban: 'NL00TEST0000000302' }),
  ] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  d.leningen.push({ ...d.leningen[2], id: 'l5', nummer: 'L-905', lener_ids: ['pc'] });
  let r = pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'bevestigen', lener_id: 'pc', regels: [{ lening_id: 'l5', bedrag: 100 }], iban_toevoegen: false }));
  assert.equal(d.ontvangsten.length, 1);
  assert.equal(d.ontvangsten[0].bron, 'afschrift');
  assert.equal(d.ontvangsten[0].tegenrekening, 'NL00TEST0000000301');
  assert.deepEqual(d.leners.find((l) => l.id === 'pc').tegenrekeningen, []);
  assert.equal(r.klaar, false);
  r = pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[1], actie: 'bevestigen', lener_id: 'pc', regels: [{ lening_id: 'l5', bedrag: 100 }], iban_toevoegen: true }));
  assert.deepEqual(d.leners.find((l) => l.id === 'pc').tegenrekeningen, ['NL00TEST0000000302']);
  assert.equal(r.klaar, true);
  assert.equal(d.afschriften[0].id, 'P-0401');
  assert.throws(() => pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[1], actie: 'later' })), /al beslist/);
});

test('W-004: dubbel bestand of overlappende periode: afgehandelde boekingen overgeslagen, al ingelezen dagafschrift gemeld', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(50000, { kenmerk: 'K1', iban: IBAN_A })] });
  const b = maakDagafschrift({ iban: PRIVE, datum: '2026-04-02', code: 'P-0402', begin: a.eind, boekingen: [bij(50000, { kenmerk: 'K2', iban: IBAN_A })] });
  const { dagafschriften } = await lees([a, b]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag: dagafschriften[0], boeking: dagafschriften[0].boekingen[0], actie: 'geen_lening' }));
  const u = beoordeelUpload(d, [...dagafschriften, ...dagafschriften], [dagafschriften[1]]);
  const r = u.perRekening[0];
  assert.equal(r.alIngelezen, 2, 'het verwerkte dagafschrift (twee keer in de zip)');
  assert.equal(r.alInTabel, 2, 'het dagafschrift dat al in de tijdelijke tabel staat');
  assert.equal(u.opslaan.length, 0);
});

test('W-004: boeking zonder kenmerk: twee gelijke boekingen op één dag blijven uit elkaar', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(500, { iban: IBAN_A, omschrijving: 'x' }), bij(500, { iban: IBAN_A, omschrijving: 'x' })] });
  const { dagafschriften: [dag] } = await lees([a]);
  const k = dag.boekingen.map((b) => boekingSleutel(dag, b));
  assert.notEqual(k[0], k[1]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'geen_lening' }));
  assert.equal(openBoekingen(d, [dag]).length, 1);
});

test('W-004: boeking op later komt terug als eerder aangeboden en houdt ingelezen tot tegen', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(500, { kenmerk: 'K1', iban: IBAN_A })] });
  const b = maakDagafschrift({ iban: PRIVE, datum: '2026-04-02', code: 'P-0402', begin: a.eind, boekingen: [bij(600, { kenmerk: 'K2', iban: IBAN_A })] });
  const c = maakDagafschrift({ iban: PRIVE, datum: '2026-04-03', code: 'P-0403', begin: b.eind, boekingen: [bij(700, { kenmerk: 'K3', iban: IBAN_A })] });
  const { dagafschriften: [da, db, dc] } = await lees([a, b, c]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag: da, boeking: da.boekingen[0], actie: 'geen_lening' }));
  pasBeslissingToe(d, ctx({ dag: db, boeking: db.boekingen[0], actie: 'later' }));
  pasBeslissingToe(d, ctx({ dag: dc, boeking: dc.boekingen[0], actie: 'geen_lening' }));
  assert.equal(ingelezenTot(d, PRIVE), '2026-04-01');
  const open = openBoekingen(d, [db]);
  assert.equal(open.length, 1); assert.equal(open[0].eerderLater, true);
  assert.equal(beoordeelUpload(d, [db], []).perRekening[0].later, 1);
  pasBeslissingToe(d, ctx({ dag: db, boeking: db.boekingen[0], actie: 'geen_lening' }));
  assert.equal(ingelezenTot(d, PRIVE), '2026-04-03');
});

test('W-004/V-15: gat tussen twee uploads: de saldocontrole meldt de ontbrekende periode', () => {
  const g = gatenIn([{ datum: '2026-05-01', beginsaldo: 0, eindsaldo: 100 }, { datum: '2026-05-04', beginsaldo: 250, eindsaldo: 300 }, { datum: '2026-05-02', beginsaldo: 100, eindsaldo: 100 }]);
  assert.deepEqual(g, [{ na: '2026-05-02', voor: '2026-05-04' }]);
});

test('W-004: geen lening met onthouden IBAN wordt voorgesteld en vervalt als de IBAN bij een lener komt', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(150000, { kenmerk: 'K1', iban: 'NL00TEST0000000888', naam: 'Pensioenfonds' })] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'geen_lening', onthoud_geen_lening: true }));
  assert.deepEqual(d.geen_lening_ibans.map((x) => x.id), ['NL00TEST0000000888']);
  assert.equal(stelVoor({ ...dag.boekingen[0], kenmerk: 'K2' }, d, verw(d)).soort, 'geen_lening');
  d.leners[2].tegenrekeningen.push('NL00 TEST 0000 0008 88');
  ruimGeenLeningOp(d);
  assert.deepEqual(d.geen_lening_ibans, []);
});

test('W-004/V-06: geen lening terugdraaien: de boeking komt bij de volgende upload terug', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(500, { kenmerk: 'K1', iban: IBAN_A })] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'geen_lening' }));
  assert.equal(d.afschriften.length, 1);
  draaiGeenLeningTerug(d, boekingSleutel(dag, dag.boekingen[0]));
  assert.equal(d.afschriftboekingen.length, 0);
  assert.equal(d.afschriften[0].verwerkt, false);
  const u = beoordeelUpload(d, [dag], []);
  assert.equal(u.opslaan.length, 1);
  assert.equal(u.perRekening[0].nieuw, 1);
});

test('W-004/V-04: ontvangst uit een afschrift verwijderen: boeking blijft afgehandeld met status, wie en wanneer', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 0, boekingen: [bij(50000, { kenmerk: 'K1', iban: IBAN_A })] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  pasBeslissingToe(d, ctx({ dag, boeking: dag.boekingen[0], actie: 'bevestigen', lener_id: 'pa', regels: [{ lening_id: 'l1', bedrag: 500 }] }));
  const o = d.ontvangsten[0];
  d.ontvangsten = [];
  markeerOntvangstVerwijderd(d, o, 'Test', '2026-07-01T09:00:00Z');
  assert.equal(d.afschriftboekingen[0].status, 'ontvangst_verwijderd');
  assert.equal(d.afschriftboekingen[0].verwijderd_door, 'Test');
  assert.equal(openBoekingen(d, [dag]).length, 0);
  assert.equal(beoordeelUpload(d, [dag], []).perRekening[0].alIngelezen, 1);
});

test('W-004/V-11: afgeloste leningen tellen niet mee in het voorstel', () => {
  const d = basisData();
  const r = stelVoor({ richting: 'bij', bankcode: 'PMNT/RCDT/ESCT', bedrag: 40000, valutadatum: '2026-03-31', iban: IBAN_B, omschrijving: '' }, d, verw(d));
  assert.ok(!(r.regels || []).some((x) => x.lening_id === 'l4'));
});

test('W-004/T-05: leningnummer van een afgeloste lening in de omschrijving geeft geen voorstel maar een keuze', () => {
  const d = basisData();
  const r = stelVoor({ richting: 'bij', bankcode: 'PMNT/RCDT/ESCT', bedrag: 100000, valutadatum: '2026-03-31', iban: IBAN_B, omschrijving: 'aflossing L-904' }, d, verw(d));
  assert.equal(r.soort, 'keuze');
  assert.equal(r.lener_id, 'pb');
  assert.equal(r.niet_lopend, 'l4');
  assert.ok(!r.regels);
  assert.match(r.reden, /L-904 staat in de omschrijving, maar die lening is al afgelost/);
  // Een lopende lening met het nummer in de omschrijving wordt wel voorgesteld.
  const s = stelVoor({ richting: 'bij', bankcode: 'PMNT/RCDT/ESCT', bedrag: 100000, valutadatum: '2026-03-31', iban: IBAN_B, omschrijving: 'aflossing L-903' }, d, verw(d));
  assert.equal(s.soort, 'lening');
  assert.equal(s.regels[0].lening_id, 'l3');
});

test('W-004: een dagafschrift zonder bijschrijvingen wordt als verwerkt vastgelegd', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-04-01', code: 'P-0401', begin: 100, boekingen: [{ bij: false, bedrag: 50, bankcode: 'PMNT/CCRD/POSD' }] });
  const { dagafschriften: [dag] } = await lees([a]);
  const d = basisData();
  assert.equal(dagafschriftKlaar(d, dag), true);
  markeerVerwerkt(d, dag, ctx({}));
  assert.equal(ingelezenTot(d, PRIVE), '2026-04-01');
});

test('W-004: ingelezen tot schuift niet voorbij een ingelezen dagafschrift met open bijschrijvingen', async () => {
  const a = maakDagafschrift({ iban: PRIVE, datum: '2026-11-02', code: 'P-1102', begin: 0, boekingen: [bij(500, { kenmerk: 'K1', iban: IBAN_A })] });
  const b = maakDagafschrift({ iban: PRIVE, datum: '2026-11-03', code: 'P-1103', begin: a.eind, boekingen: [] });
  const { dagafschriften: [da, db] } = await lees([a, b]);
  const d = basisData();
  registreerAfschriften(d, [da, db], ctx({}));
  markeerVerwerkt(d, db, ctx({}));
  assert.equal(ingelezenTot(d, PRIVE), null);
  pasBeslissingToe(d, ctx({ dag: da, boeking: da.boekingen[0], actie: 'geen_lening' }));
  assert.equal(ingelezenTot(d, PRIVE), '2026-11-03');
});

test('W-004/T-02: termijn rond de ontvangstdatum, met de eerstvolgende open termijn als hij al voldaan is', () => {
  // L-901: aflossingsvrij, 6% over 100.000,00: elke maand 500,00 rente, vervaldatum de laatste dag van de maand (eerste 31-01-2026).
  const d = basisData();
  let r = termijnRond(verw(d), 'l1', '2026-03-02');
  assert.equal(r.termijn.vervaldatum, '2026-02-28');
  assert.equal(r.termijn.totaal, 50000);
  assert.equal(r.termijn.rente, 50000);
  assert.equal(r.termijn.open, 50000);
  assert.equal(r.volgende, null, 'open termijn: geen eerstvolgende nodig');
  // Januari en februari met de hand betaald (een betaling gaat naar de oudste open termijn): termijn rond 02-03 is voldaan, eerstvolgende open termijn is maart.
  d.ontvangsten = ['2026-01-31', '2026-02-28'].map((datum, i) => ({ id: `t${i}`, datum, bedrag: 500, lener_id: 'pa', tegenrekening: IBAN_A, regels: [{ lening_id: 'l1', bedrag: 500 }] }));
  r = termijnRond(verw(d), 'l1', '2026-03-02');
  assert.equal(r.termijn.vervaldatum, '2026-02-28');
  assert.equal(r.termijn.open, 0);
  assert.equal(r.volgende.vervaldatum, '2026-03-31');
  assert.equal(r.volgende.open, 50000);
  // 14-02 ligt even ver van 31-01 als van 28-02: dan de eerdere. Een onbekende lening geeft null.
  assert.equal(termijnRond(verw(d), 'l1', '2026-02-14').termijn.vervaldatum, '2026-01-31');
  assert.equal(termijnRond(verw(d), 'bestaat-niet', '2026-03-02'), null);
});
