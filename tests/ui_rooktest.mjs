// Rooktest van de schermen in de proefmodus, met een onzichtbare Chrome.
// Gebruik: node tests/ui_rooktest.mjs http://127.0.0.1:PORT/ [map-voor-schermafdrukken]
// Vereist: google-chrome en een webserver die de repo serveert (proefmodus,
// dus js/config.js met api: ''). Faalt bij JavaScript-fouten of ontbrekende teksten.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VERSIE } from '../js/versie.js';
import { maakDagafschrift, maakZip } from './camt_maker.mjs';

const basis = process.argv[2] || 'http://127.0.0.1:8795/';
const schermMap = process.argv[3] || null;
const poort = 9333;
const profiel = mkdtempSync(join(tmpdir(), 'rooktest-'));
const chrome = spawn('google-chrome', [
  '--headless=new', `--remote-debugging-port=${poort}`, `--user-data-dir=${profiel}`,
  '--no-first-run', '--no-sandbox', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
let doel;
for (let i = 0; i < 50 && !doel; i += 1) {
  await wacht(200);
  try {
    const lijst = await (await fetch(`http://127.0.0.1:${poort}/json`)).json();
    doel = lijst.find((t) => t.type === 'page');
  } catch { /* nog niet klaar */ }
}
if (!doel) { console.error('Chrome start niet'); chrome.kill(); process.exit(1); }

const ws = new WebSocket(doel.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let volgnr = 0;
const wachtend = new Map();
const fouten = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wachtend.has(m.id)) { wachtend.get(m.id)(m); wachtend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') fouten.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') fouten.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Page.javascriptDialogOpening') stuur('Page.handleJavaScriptDialog', { accept: true });
});
function stuur(method, params = {}) {
  const id = ++volgnr;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((r) => wachtend.set(id, r));
}
async function js(expr) {
  const r = await stuur('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'fout in evaluatie');
  return r.result?.result?.value;
}
async function ga(hash) {
  await js(`location.hash = ${JSON.stringify(hash)}`);
  await wacht(400);
  return js('document.getElementById("inhoud").innerText');
}
async function foto(naam) {
  if (!schermMap) return;
  const r = await stuur('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(join(schermMap, `${naam}.png`), Buffer.from(r.result.data, 'base64'));
}

await stuur('Runtime.enable');
await stuur('Page.enable');
await stuur('Page.navigate', { url: basis });
await wacht(1500);

// Gegevens: fictieve testset plus een fictieve aflossingsvrije lening met een schenking.
await js(`(async () => {
  const { testdata } = await import('./js/testdata.js');
  const { LokaleOpslag } = await import('./js/opslag/lokaal.js');
  const d = structuredClone(testdata);
  d.leners.push({ id: 'pg', naam: 'Proef G (fictief)', tegenrekeningen: [], email: '', telefoon: '', adres: '', notities: '' });
  d.leningen.push({
    id: 'lg', nummer: 'G-1', lener_ids: ['pg'], geldgever_id: d.geldgevers[0].id, contractsoort: 'onderhands',
    hoofdsom: 48000, ingangsdatum: '2021-03-05', einddatum: null, rente: 2, rentetype: 'vast',
    aflossingsvorm: 'aflossingsvrij', frequentie: 'maand', betaalwijze: 'samen', eerste_vervaldatum: '2021-04-12',
    termijnbedrag: null, status: 'lopend', beginstand: { datum: '2026-01-01', saldo: 48000 },
    wijzigingen: [{ id: 'wg', datum: '2026-06-01', kwijtschelding: 8000, toelichting: 'schenking' }],
  });
  // Oude gegevens: een fictieve lening die nog als "vrij aflossen" is opgeslagen.
  d.leningen.push({
    id: 'lv', nummer: 'V-1', lener_ids: ['pg'], geldgever_id: d.geldgevers[0].id, contractsoort: 'onderhands',
    hoofdsom: 5000, ingangsdatum: '2025-01-01', einddatum: null, rente: 3, rentetype: 'vast',
    aflossingsvorm: 'vrij', frequentie: 'kwartaal', betaalwijze: 'samen', eerste_vervaldatum: '',
    termijnbedrag: null, status: 'lopend', beginstand: null,
    wijzigingen: [{ id: 'wv', datum: '2026-01-01', aflossingsvorm: 'vrij', rente: 2.5, toelichting: 'fictief' }],
  });
  // Oude gegevens: een fictieve lening met twee leners (W-018).
  d.leningen.push({ ...structuredClone(d.leningen.find((x) => x.id === 'lv')), id: 'l2', nummer: 'T-2', lener_ids: ['pg', d.leners[0].id], aflossingsvorm: 'aflossingsvrij', wijzigingen: [] });
  for (let m = 1; m <= 5; m += 1) {
    d.ontvangsten.push({ id: 'og' + m, datum: '2026-0' + m + '-12', bedrag: 80, lener_id: 'pg', tegenrekening: '', omschrijving: 'rente',
      regels: [{ lening_id: 'lg', bedrag: 80 }], ingevoerd_door: 'Rooktest', ingevoerd_op: '2026-11-23T10:00:00Z',
      ...(m === 5 ? { gewijzigd_door: 'Rooktest 2', gewijzigd_op: '2026-11-23T11:00:00Z' } : {}) });
  }
  const o = new LokaleOpslag();
  await o.wisAlles();
  await o.bewaar(d, 0, 'rooktest');
})()`);
await stuur('Page.reload');
await wacht(1500);

const controles = [];
const check = (naam, ok, info) => { controles.push([naam, ok]); console.log(`${ok ? "OK  " : "FOUT"} ${naam}`); if (!ok && info !== undefined) console.log(`     ${String(info).slice(0, 600)}`); };

const kop = await js('document.getElementById("gebruiker").innerText');
check('versienummer zichtbaar', kop.includes(`v${VERSIE}`));

let t = await ga('#/');
check('overzicht laadt', /Overzicht/.test(t));
await foto('1-overzicht');

t = await ga('#/lening/lg');
check('leningkaart G-1 laadt', /G-1/.test(t));
check('einddatum "Geen"', /Einddatum\s+Geen/.test(t));
await foto('2-leningkaart-g1');

t = await ga('#/leningen/lg');
check('bewerkscherm toont kwijtschelding in wijzigingen', /kwijtschelding of schenking €\s?8\.000,00/.test(t));
check('veld kwijtschelding aanwezig', await js('!!document.querySelector("[data-w=kwijtschelding]")'));
await js('document.querySelector("#bereken").click()');
await wacht(300);
t = await js('document.getElementById("inhoud").innerText');
check('schema berekenen zonder einddatum geeft geen foutmelding', /Berekend schema/.test(t) && !/Einddatum is verplicht/.test(t));
await foto('3-lening-bewerken');

t = await ga('#/leningen/lv');
check('oude lening met vrij aflossen wordt aflossingsvrij', (await js('document.getElementById("lening-form").aflossingsvorm.value')) === 'aflossingsvrij');
check('keuzelijst aflossingsvorm: annuïtair eenvoudig, annuïtair standaard, lineair, aflossingsvrij, geen vrij aflossen (W-035)',
  (await js('[...document.getElementById("lening-form").aflossingsvorm.options].map(o => o.value + "=" + o.textContent).join(",")')) === 'annuitair=Annuïtair eenvoudig,annuitair_standaard=Annuïtair standaard,lineair=Lineair,aflossingsvrij=Aflossingsvrij');
check('geen "Vrij aflossen" meer op het scherm', !/vrij aflossen/i.test(t));
t = await ga('#/lening/lv');
check('leningkaart V-1 toont aflossingsvrij zonder foutmelding', /Aflossingsvrij/.test(t) && !/Onbekende aflossingsvorm/.test(t));

await js(`sessionStorage.setItem('invoer.maand', '2026-05')`);
t = await ga('#/invoer');
check('ontvangstenlijst laadt', /Ingevoerde ontvangsten/.test(t));
check('knop Wijzigen in lijst', await js('[...document.querySelectorAll("a.knop")].some(a => a.textContent.trim() === "Wijzigen")'));
check('lijst toont "gewijzigd door"', /gewijzigd door Rooktest 2/.test(t));
await foto('4-invoer');

t = await ga('#/invoer/og5');
check('wijzigscherm toont ingevoerd en gewijzigd door', /Ingevoerd door Rooktest op .*laatst gewijzigd door Rooktest 2 op/.test(t));
await foto('5-ontvangst-wijzigen');

await ga('#/leningen/nieuw');
await js(`(() => { const f = document.getElementById('lening-form'); f.ingangsdatum.value = '2026-06-01'; f.ingangsdatum.dispatchEvent(new Event('change', { bubbles: true })); })()`);
check('nieuwe lening: eerste vervaldatum voorgesteld als einde maand', (await js('document.getElementById("lening-form").eerste_vervaldatum.value')) === '2026-06-30');

t = await ga('#/rapporten');
check('rapporten laden', /Jaaroverzicht/.test(t));
await foto('6-rapporten');

t = await ga('#/instellingen');
check('proefmodus: testknoppen zichtbaar', /Fictieve testgegevens laden/.test(t));

t = await ga('#/help');
check('hulp laadt met werkinstructie en uitleg per scherm', /Werkinstructie/.test(t) && /Uitleg per scherm/.test(t) && /Lening bewerken/.test(t));

// ---- 1.2.0 ----------------------------------------------------------------
// W-016: vraagteken bij de titel springt naar de uitleg van dat scherm.
for (const [hash, sleutel] of [['#/', 'overzicht'], ['#/leningen', 'leningen'], ['#/leningen/lg', 'lening-bewerken'], ['#/lening/lg', 'leningkaart'], ['#/invoer', 'invoer'], ['#/rapporten', 'rapporten'], ['#/instellingen', 'instellingen'], ['#/leners', 'leners'], ['#/wensen', 'wensen']]) {
  await ga(hash);
  const href = await js('document.querySelector("#inhoud h1 .hulp-knop")?.getAttribute("href")');
  check(`vraagteken op ${hash} wijst naar ${sleutel}`, href === `#/help?over=${sleutel}`);
}
await ga('#/rapporten');
await js(`(() => { const s = document.querySelector('[name=jaar]') || document.querySelector('select'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(300);
check('vraagteken blijft na opnieuw tekenen van rapporten', await js('!!document.querySelector("#inhoud h1 .hulp-knop")'));
await ga('#/help?over=leningkaart');
await wacht(300);
check('hulp springt naar het juiste stuk', await js('(() => { const r = document.getElementById("hulp-leningkaart").getBoundingClientRect(); return r.top >= -2 && r.top < 80; })()'));

// W-015 en W-017 op het leningformulier.
await ga('#/leningen/lg');
check('datumvelden: min 2000-01-01 en max 2200-12-31', await js('[...document.querySelectorAll("#lening-form input[type=date]")].every(i => i.min === "2000-01-01" && i.max === "2200-12-31")'));
check('formulier zonder browsersuggesties', await js('document.getElementById("lening-form").getAttribute("autocomplete") === "off" && document.querySelector("[name=rente]").getAttribute("autocomplete") === "off"'));
await js(`(() => { const f = document.getElementById('lening-form'); f.ingangsdatum.value = '1999-01-01'; f.requestSubmit(); })()`);
await wacht(300);
check('ingangsdatum in 1999 geweigerd bij opslaan', /Ingangsdatum: het jaartal moet tussen 2000 en 2200 liggen/.test(await js('document.getElementById("meldingen").innerText')));

// W-018: één lener met zoeken.
await ga('#/leningen/lg');
check('geen vinkjes meer voor leners', await js('!document.querySelector("[name=lener_ids]")'));
check('keuzelijst met de huidige lener', (await js('document.querySelector("[name=lener_id]").value')) === 'pg');
await js(`(() => { const z = document.getElementById('zoek-lener'); z.value = 'Proef G'; z.dispatchEvent(new Event('input')); })()`);
check('zoeken verbergt niet-passende leners', await js('[...document.querySelector("[name=lener_id]").options].filter(o => o.value && !o.hidden).every(o => /Proef G/.test(o.textContent))'));
await ga('#/leningen/l2');
check('lening met twee leners toont waarschuwing', /had meer dan één lener/.test(await js('document.getElementById("inhoud").innerText')));

// W-017 op het invoerscherm: eigen max (vandaag) blijft staan.
await ga('#/invoer');
check('ontvangstdatum: min 2000, max blijft vandaag', await js('(() => { const i = document.querySelector("[name=datum]"); return i.min === "2000-01-01" && i.max !== "2200-12-31"; })()'));

// W-006: wens indienen in de proefmodus en melding in het menu.
await ga('#/wensen');
await js(`(() => { const f = document.getElementById('wens-form'); f.tekst.value = 'Fictieve proefwens voor de rooktest.'; f.requestSubmit(); })()`);
await wacht(500);
check('wens staat in de lijst', /Fictieve proefwens voor de rooktest/.test(await js('document.getElementById("wensenlijst").innerText')));
check('menu toont 1 nieuwe wens', (await js('document.querySelector("#nav-wensen .teller")?.textContent')) === '1');
await js(`(() => { const s = document.querySelector('select[data-wens]'); s.value = 'afgehandeld'; s.dispatchEvent(new Event('change')); })()`);
await wacht(400);
check('na afhandelen geen teller meer', await js('!document.querySelector("#nav-wensen .teller")'));
await foto('7-wensen');

// ---- 1.4.0 ----------------------------------------------------------------
// W-023: Hulp rechts in de kop, niet meer in het menu.
check('Hulp niet meer in het menu', await js('![...document.querySelectorAll("nav a")].some(a => a.getAttribute("href") === "#/help")'));
check('Hulp rechts in de kop', (await js('document.getElementById("kop-hulp")?.getAttribute("href")')) === '#/help');
await js('document.getElementById("kop-hulp").click()');
await wacht(400);
check('Hulp-knop in de kop opent de hulp en is actief', await js('location.hash === "#/help" && document.getElementById("kop-hulp").classList.contains("actief")'));
check('hulp linkt naar Versiegeschiedenis', await js('!!document.querySelector("#inhoud a[href=\'#/versies\']")'));

// W-024: Versiegeschiedenis via het versienummer, voor iedereen.
await js('document.querySelector(".gebruiker a[href=\'#/versies\']").click()');
await wacht(400);
t = await js('document.getElementById("inhoud").innerText');
check('versienummer opent Versiegeschiedenis', /Versiegeschiedenis/.test(t) && /Versie 1\.4\.0/.test(t) && /Versie 1\.0\.0/.test(t));
check('per versie functioneel en beveiliging', /Functioneel/.test(t) && /Beveiliging/.test(t));
check('versiegeschiedenis zonder namen uit de testgegevens', !/Proef|L-0\d\d/.test(t));
t = await ga('#/instellingen');
check('W-031: Instellingen toont Datamutaties en niet meer Versiebeheer', /Datamutaties/.test(t) && !/Versiebeheer/.test(t));

// W-019: keuze bij te veel betaald en herleidbaarheid.
await ga('#/invoer');
await js(`(() => { const s = document.querySelector('[name=lener_id]'); s.value = 'pg'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(300);
check('ontvangstformulier heeft de keuze bij te veel betaald', (await js('document.querySelector("select.keuze")?.options.length')) === 6);
t = await ga('#/lening/n3');
check('leningkaart: kolommen Betaald met en Gebruikt voor', /Betaald met/.test(t) && /Gebruikt voor/.test(t));
check('termijnschema noemt de ontvangstdatum per termijn', /\d\d-\d\d-2026: €/.test(t));
check('afwijkende ontvangst blijft zichtbaar als te beoordelen', /Te beoordelen|restant te beoordelen/.test(t));
await foto('8-leningkaart-herleidbaar');

// ---- 1.5.0 ----------------------------------------------------------------
// W-011: back-up met kerncijfers en het verschillenoverzicht.
const leningenVoor = await ga('#/leningen');
t = await ga('#/instellingen');
check('Instellingen: Nieuwe versie controleren', /Nieuwe versie controleren/.test(t));
// De echte knop "Download back-up", met de download opgevangen.
const backup = await js(`(async () => {
  const orig = HTMLAnchorElement.prototype.click;
  let href = null;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { href = this.href; return; } return orig.call(this); };
  document.getElementById('export').click();
  HTMLAnchorElement.prototype.click = orig;
  return (await fetch(href)).text();
})()`);
check('back-up bevat kerncijfers en appversie', (() => { const b = JSON.parse(backup); return b.app_versie === VERSIE && b.kerncijfers.app_versie === VERSIE && Object.keys(b.kerncijfers.leningen).length === b.data.leningen.length; })());
await js(`window.__b = ${JSON.stringify(backup)}`);
const kiesTekst = async (expr) => js(`(async () => {
  const dt = new DataTransfer();
  dt.items.add(new File([${expr}], 'b.json', { type: 'application/json' }));
  const i = document.getElementById('vergelijk'); i.files = dt.files; i.dispatchEvent(new Event('change'));
  await new Promise((r) => setTimeout(r, 400));
  return document.getElementById('vergelijking').innerText;
})()`);
t = await kiesTekst('window.__b');
check('zelfde versie: niets te vergelijken', /dezelfde versie/.test(t), t);
t = await kiesTekst(`(() => { const b = JSON.parse(window.__b); b.app_versie = '1.4.0'; b.kerncijfers.app_versie = '1.4.0'; return JSON.stringify(b); })()`);
check('vorige versie zonder verschillen: alles gelijk', /Geen verschillen/.test(t), t);
t = await kiesTekst(`(() => { const b = JSON.parse(window.__b); b.kerncijfers.app_versie = '1.4.0'; const k = Object.values(b.kerncijfers.leningen)[0]; k.saldo += 100; return JSON.stringify(b); })()`);
await js('document.getElementById("vergelijking").scrollIntoView()');
await foto('9-vergelijken');
check('verschil wordt per lening getoond', /1 lening met verschillen/.test(t) && /Saldo/.test(t) && /Oud \(1\.4\.0\)/.test(t), t);
t = await kiesTekst(`(() => { const b = JSON.parse(window.__b); delete b.kerncijfers; return JSON.stringify(b); })()`);
check('oude back-up zonder kerncijfers: duidelijke melding', /geen kerncijfers/.test(t), t);
check('vergelijken verandert de gegevens niet', (await ga('#/leningen')) === leningenVoor);

// W-011: testbalk.
await js(`import('./js/ui/omgeving.js').then((m) => m.markeerOmgeving('test'))`);
await wacht(200);
check('testomgeving: balk en andere kopkleur', await js('!!document.getElementById("testbalk") && document.body.classList.contains("testomgeving") && document.title.startsWith("TEST")'));
await foto('10-testomgeving');
await js(`import('./js/ui/omgeving.js').then((m) => m.markeerOmgeving('productie'))`);
check('productie: geen testbalk', await js('!document.getElementById("testbalk")'));

// ---- 2.0.0 ----------------------------------------------------------------
// W-030: een onbekende IBAN alleen na een vraag aan de lener toevoegen.
await ga('#/invoer');
let invoerNr = 0;
const vulIn = async (iban, lener) => js(`(() => {
  const f = document.getElementById('ontvangst-form');
  f.datum.value = '2026-05-2${invoerNr++}'; f.bedrag.value = '8${invoerNr}';
  f.tegenrekening.value = ${JSON.stringify(iban)}; f.tegenrekening.dispatchEvent(new Event('input', { bubbles: true }));
  if (${JSON.stringify(lener)}) { f.lener_id.value = ${JSON.stringify(lener)}; f.lener_id.dispatchEvent(new Event('change', { bubbles: true })); }
  const k = document.querySelector('#regels input.kies');
  if (k && !k.checked) k.click();
})()`);
await vulIn('NL00 TEST 0000 0009 99', 'pg');
await wacht(300);
check('W-030: onbekende IBAN geeft de vraag om hem toe te voegen', await js('!!document.querySelector("[name=iban_toevoegen]") && /Proef G/.test(document.getElementById("iban-vraag").innerText)'));
check('W-004/T-04: keuzerondjes van de IBAN-vraag op gewone maat, naast hun tekst', await js(`(() => { const r = document.querySelector('[name=iban_toevoegen]'); const l = r.closest('label'); return r.getBoundingClientRect().width < 30 && getComputedStyle(l).display === 'flex'; })()`));
await js(`document.querySelector('#ontvangst-form button[type=submit]').click()`);
await wacht(400);
check('W-030: zonder keuze niet opslaan', /Kies of de IBAN/.test(await js('document.getElementById("meldingen").innerText')));
await js(`document.querySelector('[name=iban_toevoegen][value=nee]').click(); document.querySelector('#ontvangst-form button[type=submit]').click()`);
await wacht(600);
const lenerG = async () => js(`JSON.parse(localStorage.getItem('leningadministratie.v1')).data.leners.find((l) => l.id === 'pg').tegenrekeningen`);
check('W-030: niet toevoegen laat de lener ongewijzigd', (await lenerG()).length === 0);
await ga('#/invoer');
await vulIn('NL00 TEST 0000 0009 98', 'pg');
await wacht(300);
await js(`document.querySelector('[name=iban_toevoegen][value=ja]').click(); document.querySelector('#ontvangst-form button[type=submit]').click()`);
await wacht(600);
check('W-030: toevoegen legt de IBAN bij de lener vast, in dezelfde opslag', JSON.stringify(await lenerG()) === JSON.stringify(['NL00 TEST 0000 0009 98']));
await ga('#/invoer');
await vulIn('NL00 TEST 0000 0009 98', null);
await js(`(() => { const s = document.querySelector('[name=lener_id]'); s.value = s.options[1].value === 'pg' ? s.options[2].value : s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(300);
check('W-030: IBAN van een andere lener geeft een waarschuwing met die lener', /andere lener: Proef G/.test(await js('document.getElementById("iban-vraag").innerText')));

// W-004: afschrift inlezen (fictieve camt.053-afschriften).
const PRIVE = 'NL00TEST0000009001';
await js(`(() => { const x = JSON.parse(localStorage.getItem('leningadministratie.v1')); x.data.geldgevers[0].rekeningen = ['${PRIVE}']; localStorage.setItem('leningadministratie.v1', JSON.stringify(x)); })()`);
await stuur('Page.reload');
await wacht(1500);
t = await ga('#/invoer');
check('W-004: onder Invoer de knop Afschrift inlezen en ingelezen tot per rekening', await js('!!document.getElementById("naar-inlezen")') && /ingelezen tot nog niets ingelezen/.test(t));
const d1 = maakDagafschrift({ iban: PRIVE, datum: '2026-11-02', code: 'UI-P-1102', begin: 0, boekingen: [
  { kenmerk: 'UI-K1', bij: true, bedrag: 50000, boekdatum: '2026-11-02', valutadatum: '2026-11-01', naam: 'Fam. Bakker', iban: 'NL00TEST0000000003', omschrijving: 'rente november L-003' },
  { kenmerk: 'UI-K2', bij: true, bedrag: 150000, naam: 'Pensioenfonds (fictief)', iban: 'NL00TEST0000000888', omschrijving: 'pensioen' },
  { kenmerk: 'UI-K3', bij: true, bedrag: 1234, naam: 'Fam. Bakker', iban: 'NL00TEST0000000003', omschrijving: 'iets anders' },
  { kenmerk: 'UI-K4', bij: true, bedrag: 43750, boekdatum: '2026-11-02', valutadatum: '2026-11-01', naam: 'Fam. Bakker', iban: 'NL00TEST0000000003', omschrijving: 'rente' },
  { bij: false, bedrag: 2500, bankcode: 'PMNT/CCRD/POSD', naam: 'Winkel' },
] });
const d2 = maakDagafschrift({ iban: PRIVE, datum: '2026-11-03', code: 'UI-P-1103', begin: d1.eind, boekingen: [{ bij: false, bedrag: 300, bankcode: 'ACMT/MDOP/CHRG', naam: 'Bank' }] });
const zipB64 = Buffer.from(maakZip([{ naam: 'a.xml', tekst: d1.xml }, { naam: 'b.xml', tekst: d2.xml }])).toString('base64');
t = await ga('#/invoer/inlezen');
check('W-004/T-03: inleesscherm met afschriften toevoegen, kaart per rekening en tabbladen', /Afschriften toevoegen \(zip van de bank\)/.test(t) && /Te beoordelen \(0\)/.test(t) && await js('document.querySelectorAll(".rek-kaart").length === 1'), t.slice(0, 600));
await js(`(async () => {
  const bytes = Uint8Array.from(atob('${zipB64}'), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([bytes], 'afschriften.zip', { type: 'application/zip' }));
  const i = document.getElementById('zip'); i.files = dt.files; i.dispatchEvent(new Event('change'));
  await new Promise((r) => setTimeout(r, 1500));
})()`);
t = await js('document.getElementById("inhoud").innerText');
check('W-004/T-03: upload toont per rekening een korte melding met de nieuwe betalingen', /2 afschriften gelezen, 2 bewaard om te beoordelen/.test(t) && /4 nieuwe betalingen om te beoordelen/.test(await js('document.getElementById("upload-overzicht").innerText')), t.slice(0, 600));
check('W-004: vier te beoordelen betalingen, afschrijvingen niet aangeboden', /Te beoordelen \(4\)/.test(t) && await js('document.querySelectorAll("#lijst .werkitem").length === 4') && !/Winkel/.test(await js('document.getElementById("lijst").innerText')));
check('W-004/T-03: lijst per rekening gegroepeerd, eerste betaling geopend', await js('document.querySelectorAll("#lijst .groep-kop").length === 1 && document.querySelectorAll("#lijst .werkitem.gekozen").length === 1') && /rente november L-003/.test(await js('document.getElementById("detail").innerText')));
check('W-004/T-01: hoofdknop volgt het voorstel: Ontvangst opslaan', await js(`(() => { const k = document.querySelector('#detail [data-actie=bevestigen]'); return k.textContent.trim() === 'Ontvangst opslaan' && !k.classList.contains('secundair'); })()`));
const termijnTekst = await js('document.querySelector("#detail .termijn-rond")?.innerText || ""');
check('W-004/T-02: termijn rond de ontvangstdatum met status en eerstvolgende open termijn', /Termijn 01-11-2026/.test(termijnTekst) && /al voldaan/.test(termijnTekst) && /Eerstvolgende open termijn: 01-12-2026/.test(termijnTekst), termijnTekst);
check('W-004: voorstel met reden zichtbaar', /leningnummer L-003 in de omschrijving/.test(t));
check('W-004: dagafschrift zonder bijschrijvingen is direct verwerkt en uit de tijdelijke tabel', await js(`JSON.parse(localStorage.getItem('leningadministratie.afschriften')).map((x) => x.code).join() === 'UI-P-1102'`));
await foto('11-inlezen');
const klik = async (actie) => { await js(`document.querySelector('#detail [data-actie=${actie}]').click()`); await wacht(700); };
// T-06: eerst de tweede betaling (al ingevoerd) kiezen en koppelen; daarna gaat de bovenste open.
const aantalOntv = (await js(`JSON.parse(localStorage.getItem('leningadministratie.v1')).data`)).ontvangsten.length;
await js(`document.querySelectorAll('#lijst .werkitem')[1].click()`);
await wacht(200);
t = await js('document.getElementById("detail").innerText');
check('W-004/T-01: bij al ingevoerd is Koppelen de hoofdknop, het formulier ingeklapt', await js(`(() => { const k = document.querySelector('#detail [data-actie=koppelen]'); const b = document.querySelector('#detail [data-actie=bevestigen]'); const d = document.querySelector('#detail .toch-nieuw'); return !!k && !k.classList.contains('secundair') && /Koppelen aan ontvangst van 01-11-2026/.test(k.textContent) && b.classList.contains('secundair') && /Toch een nieuwe ontvangst maken/.test(b.textContent) && d && !d.open; })()`), t.slice(0, 500));
await klik('koppelen');
const naKoppelen = await js(`JSON.parse(localStorage.getItem('leningadministratie.v1')).data`);
check('W-004/V-03: koppelen maakt geen tweede ontvangst', naKoppelen.ontvangsten.length === aantalOntv && !!naKoppelen.afschriftboekingen.find((x) => x.id === PRIVE + '|UI-K4')?.ontvangst_id);
check('W-004/T-06: na een keuze gaat de bovenste betaling in de lijst open', await js(`(() => { const eerste = document.querySelector('#lijst .werkitem'); return eerste.classList.contains('gekozen'); })()`) && /rente november L-003/.test(await js('document.getElementById("detail").innerText')));
await klik('bevestigen');
const opgeslagen = await js(`JSON.parse(localStorage.getItem('leningadministratie.v1')).data`);
const ontv = opgeslagen.ontvangsten.find((o) => o.afschrift_kenmerk === PRIVE + '|UI-K1');
check('W-004: bevestigen maakt één ontvangst met de valutadatum en bron afschrift', ontv && ontv.datum === '2026-11-01' && ontv.bron === 'afschrift' && ontv.regels[0].lening_id === 'n3' && ontv.bedrag === 500, JSON.stringify(ontv));
// T-05: een lener met alleen een afgeloste lening: die staat er pas met het vinkje bij, en verdwijnt weer zonder.
await js(`(() => { const s = document.querySelector('#detail [name=lener]'); s.value = 'p6'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(200);
const rijen = async () => js('document.querySelectorAll("#detail tr[data-lening]").length');
const zonder = await rijen();
await js(`(() => { const c = document.querySelector('#detail [name=afgelost]'); c.click(); })()`);
await wacht(200);
const met = await rijen();
await js(`(() => { const c = document.querySelector('#detail [name=afgelost]'); c.click(); })()`);
await wacht(200);
check('W-004/T-05: afgeloste lening alleen zichtbaar met het vinkje', zonder === 0 && met === 1 && (await rijen()) === 0 && /geen lopende lening/.test(await js('document.querySelector("#detail .leningen-paneel").innerText')), `${zonder} ${met}`);
await js(`document.querySelector('#detail [name=onthoud]').click()`);
await klik('geen_lening');
await klik('later');
t = await js('document.getElementById("inhoud").innerText');
check('W-004: na de beslissingen één te beoordelen, met het label op later', /Te beoordelen \(1\)/.test(t) && /op later/.test(await js('document.getElementById("lijst").innerText')), t.slice(0, 800));
check('W-004: op later blijft het dagafschrift in de tijdelijke tabel', await js(`JSON.parse(localStorage.getItem('leningadministratie.afschriften')).length === 1`));
await js(`document.getElementById('tab-eerder').click()`);
await wacht(300);
t = await js('document.getElementById("paneel-eerder").innerText');
check('W-004: eerder ingelezen toont de statussen met terugdraaien bij geen lening', /ontvangst/.test(t) && /geen lening/.test(t) && /later/.test(t) && await js('document.querySelectorAll(".terugdraaien").length === 1'));
t = await ga('#/instellingen');
check('W-004: onthouden IBAN staat onder Instellingen', /NL00TEST0000000888/.test(t));
t = await ga(`#/invoer/${ontv.id}`);
check('W-004/V-05: ontvangst uit een afschrift: datum, bedrag en IBAN vergrendeld', /komt uit een bankafschrift/.test(t) && await js('document.querySelector("[name=bedrag]").readOnly && document.querySelector("[name=datum]").readOnly && document.querySelector("[name=tegenrekening]").readOnly'));
await js(`document.getElementById('verwijder').click()`);
await wacht(700);
check('W-004/V-04: verwijderde ontvangst uit een afschrift blijft afgehandeld met status', await js(`JSON.parse(localStorage.getItem('leningadministratie.v1')).data.afschriftboekingen.find((x) => x.id === '${PRIVE}|UI-K1').status === 'ontvangst_verwijderd'`));
await ga('#/invoer/inlezen');
await klik('geen_lening');
t = await js('document.getElementById("inhoud").innerText');
check('W-004: na de laatste beslissing is het dagafschrift verwerkt en ingelezen tot bijgewerkt', /Alles beoordeeld/.test(t) && await js(`JSON.parse(localStorage.getItem('leningadministratie.afschriften')).length === 0`) && /Ingelezen tot 03-11-2026/.test(await js('document.getElementById("rekeningen").innerText')));

// W-031: de datamutatie krijgt de melding van het scherm als omschrijving.
t = await ga('#/instellingen');
await wacht(500);
t = await js('document.getElementById("inhoud").innerText');
check('W-031: datamutaties tonen wat er veranderde', /Ontvangst bevestigd uit afschrift|Ontvangst ingevoerd/.test(t), t.slice(0, 400));

// Versie 2.1.0
t = await ga('#/leningen');
check('W-035: bestaande annuïtaire lening heet Annuïtair eenvoudig', /Annuïtair eenvoudig/.test(t) && !/Annuïtair,/.test(t));
await js(`(() => { const v = document.querySelector('#filters [name=annuiteit]'); v.checked = true; v.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(400);
t = await js('document.getElementById("inhoud").innerText');
check('W-026: vinkje onder Leningen geeft de kolommen rente annuïtair en afgeleide rente', /Afgeleide rente/.test(t) && /annuïtair/.test(t) && /\d+,\d\d%/.test(t), t.slice(0, 500));
await js(`(() => { const v = document.querySelector('#filters [name=annuiteit]'); v.checked = false; v.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(300);

t = await ga('#/lening/n1');
check('W-026: leningkaart van Annuïtair eenvoudig toont de vergelijking met de afgeleide rente', /Vergelijking met echte annuïteit/.test(t) && /Afgeleide rente/.test(t) && /beginsaldo/.test(t), t.slice(0, 800));
check('W-026: termijnschema standaard zonder kolommen annuïtair', !/Rente annuïtair/.test(t));
await js(`(() => { const v = document.getElementById('toon-annuiteit'); v.checked = true; v.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(400);
t = await js('document.getElementById("inhoud").innerText');
check('W-026: schakelaar toont de kolommen rente, aflossing en saldo annuïtair', /Rente annuïtair/.test(t) && /Saldo annuïtair/.test(t));
await foto('21-leningkaart-vergelijking');
await js(`(() => { const v = document.getElementById('toon-annuiteit'); v.checked = false; v.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wacht(300);
t = await ga('#/lening/lg');
check('W-026: geen vergelijking bij aflossingsvrij', !/Vergelijking met echte annuïteit/.test(t));

t = await ga('#/leningen/nieuw');
const zet = (naam, waarde) => js(`(() => { const f = document.getElementById('lening-form'); const e = f[${JSON.stringify(naam)}]; e.value = ${JSON.stringify(waarde)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const status = () => js(`(() => { const f = document.getElementById('lening-form'); return { eind: f.einddatum.disabled, bedrag: f.termijnbedrag.disabled, label: document.getElementById('label-termijnbedrag').textContent, hintE: document.getElementById('hint-einddatum').textContent, hintB: document.getElementById('hint-termijnbedrag').textContent }; })()`);
await zet('aflossingsvorm', 'aflossingsvrij');
let st = await status();
check('W-036: aflossingsvrij: vast termijnbedrag grijs met uitleg', st.bedrag && !st.eind && /Niet bij aflossingsvrij/.test(st.hintB), JSON.stringify(st));
await zet('aflossingsvorm', 'lineair');
st = await status();
check('W-033: lineair: veld heet Aflossing per termijn, beide velden open', st.label === 'Aflossing per termijn (€)' && !st.bedrag && !st.eind, JSON.stringify(st));
await zet('termijnbedrag', '1000');
st = await status();
await foto('22-lineair-aflossing-per-termijn');
check('W-036: lineair met aflossing per termijn: einddatum grijs met uitleg', st.eind && !st.bedrag && /looptijd volgt uit de aflossing per termijn/.test(st.hintE), JSON.stringify(st));
await zet('termijnbedrag', '');
await zet('einddatum', '2027-12-01');
st = await status();
check('W-036: lineair met einddatum: aflossing per termijn grijs', st.bedrag && !st.eind, JSON.stringify(st));
await zet('einddatum', '');
await zet('aflossingsvorm', 'annuitair_standaard');
st = await status();
check('W-035: annuïtair standaard: vast termijnbedrag en einddatum allebei open', !st.bedrag && !st.eind && st.label === 'Vast termijnbedrag (€)', JSON.stringify(st));
await js(`(() => { const f = document.getElementById('lening-form'); f.lener_id.value = f.lener_id.options[1].value; })()`);
await zet('hoofdsom', '50.000');
await zet('rente', '10');
await zet('ingangsdatum', '2026-01-01');
await zet('einddatum', '2031-01-01');
await zet('eerste_vervaldatum', '2026-02-01');
await js('document.querySelector("#bereken").click()');
await wacht(300);
t = await js('document.getElementById("inhoud").innerText');
check('W-035: schema berekenen bij annuïtair standaard: 1.062,35 per maand met rente 416,67', /Berekend schema/.test(t) && /€\s?1\.062,35 \(rente €\s?416,67, aflossing €\s?645,68\)/.test(t), t.match(/Berekend schema[^\n]*/)?.[0]);

// W-034: een wijziging naar lineair zonder einddatum kan niet worden toegevoegd.
t = await ga('#/leningen/lg');
await js(`(() => { document.querySelector('details.nieuwe-wijziging').open = true; const k = document.querySelector('[data-w=aflossingsvorm]'); k.value = 'lineair'; k.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('[data-w=datum]').value = '2026-09-01'; })()`);
await wacht(200);
check('W-034: bij een wijziging naar lineair staat dat een einddatum of aflossing verplicht is', await js('!document.getElementById("hint-wijziging").hidden && /verplicht/.test(document.getElementById("hint-wijziging").textContent)'));
await js('document.getElementById("wijziging-toevoegen").click()');
await wacht(200);
check('W-034: toevoegen zonder einddatum geeft een melding en voegt niets toe', /eigen nieuwe einddatum nodig/.test(await js('document.getElementById("meldingen").innerText')) && !/lineair/.test(await js('document.getElementById("wijzigingen").innerText')));
await js(`(() => { document.querySelector('[data-w=einddatum]').value = '2030-09-01'; document.getElementById('wijziging-toevoegen').click(); })()`);
await wacht(200);
check('W-034: met eigen einddatum wordt de wijziging toegevoegd', /lineair, einddatum 01-09-2030/.test(await js('document.getElementById("wijzigingen").innerText')));
await js(`(() => { const k = document.querySelector('[data-w=aflossingsvorm]'); k.value = 'aflossingsvrij'; k.dispatchEvent(new Event('change', { bubbles: true })); })()`);
check('W-036: wijziging naar aflossingsvrij: vast termijnbedrag grijs', await js('document.querySelector("[data-w=termijnbedrag]").disabled'));

check('geen JavaScript-fouten', fouten.length === 0);
if (fouten.length) console.log(fouten.join('\n'));

ws.close();
chrome.kill();
const mislukt = controles.filter(([, ok]) => !ok).length;
console.log(`\n${controles.length - mislukt} van ${controles.length} controles geslaagd`);
process.exit(mislukt ? 1 : 0);
