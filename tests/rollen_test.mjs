// Rechten per rol: de lezer (alleen bekijken) en de eigenaar (bewerken) mogen
// niets doen wat bij hun rol niet hoort. Getest op twee niveaus:
//   1. de API (de server beslist; dit is de echte beveiliging);
//   2. de schermen in een onzichtbare Chrome, ingelogd als lezer en als eigenaar
//      (geen knoppen om te wijzigen, en ook een geforceerde opslag vanuit de
//      browser wordt door de server geweigerd).
//
// Gebruik (met een LEGE testdatabase en installatiecode 'geheim-install-123'):
//   KULL_CONFIG=/pad/naar/test-config.php php -S 127.0.0.1:8796 -t .
//   node tests/rollen_test.mjs http://127.0.0.1:8796/
// Vereist google-chrome. Alleen fictieve gegevens (js/testdata.js). Draait
// lokaal; nooit tegen kuparium.nl of de testomgeving.

import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testdata } from '../js/testdata.js';

const basis = (process.argv[2] || 'http://127.0.0.1:8796/').replace(/\/?$/, '/');
const API = `${basis}api/index.php`;
const CODE = 'geheim-install-123';
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

const controles = [];
const check = (naam, ok, info) => {
  controles.push([naam, !!ok]);
  console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}`);
  if (!ok && info !== undefined) console.log(`     ${String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 600)}`);
};

// ---- TOTP (RFC 6238) ------------------------------------------------------
function base32(tekst) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of tekst.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(geheim) {
  const stap = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(stap));
  const h = createHmac('sha1', base32(geheim)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}

// ---- API-client met sessiecookie ------------------------------------------
class Client {
  constructor() { this.cookie = ''; this.csrf = ''; }
  async verzoek(actie, { methode = 'GET', data, extra = '' } = {}) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (methode === 'POST') {
      headers['Content-Type'] = 'application/json';
      if (this.csrf) headers['X-CSRF'] = this.csrf;
    }
    const r = await fetch(`${API}?actie=${actie}${extra}`, { method: methode, headers, body: methode === 'POST' ? JSON.stringify(data || {}) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) {
      const m = c.match(/^kull_sessie=([^;]*)/);
      if (m) this.cookie = `kull_sessie=${m[1]}`;
    }
    let body = {};
    try { body = await r.json(); } catch { /* geen json */ }
    if (body.csrf) this.csrf = body.csrf;
    return { s: r.status, r: body };
  }
  get(actie, extra = '') { return this.verzoek(actie, { extra }); }
  post(actie, data) { return this.verzoek(actie, { methode: 'POST', data }); }
  sessiewaarde() { return this.cookie.split('=')[1] || ''; }
}

async function nieuweGebruiker(beheerder, naam, email, rol) {
  const { r } = await beheerder.post('gebruiker_toevoegen', { naam, email, rol });
  const c = new Client();
  await c.get('sessie');
  await c.post('inloggen', { email, wachtwoord: r.tijdelijk_wachtwoord });
  const { r: start } = await c.post('totp_start');
  await c.post('totp_bevestigen', { code: totp(start.geheim) });
  // Het nieuwe wachtwoord mag niets van het e-mailadres bevatten.
  const { r: klaar } = await c.post('wachtwoord', { nieuw: `paarse olifanten dansen ${rol.length} keer in de regen` });
  return { client: c, klaar: klaar.stap === 'klaar' };
}

// ---- Opzet: beheerder, fictieve gegevens, lezer en eigenaar ---------------
const b = new Client();
await b.get('sessie');
let res = await b.post('installeren', { code: CODE, naam: 'Beheer', email: 'beheer@test.nl', wachtwoord: 'een lang wachtwoord 1' });
if (res.s !== 200) { console.error('Installatie mislukt; is de testdatabase leeg?', res); process.exit(1); }
res = await b.post('totp_start');
await b.post('totp_bevestigen', { code: totp(res.r.geheim) });
res = await b.post('opslaan', { vorige: 0, data: testdata });
check('opzet: beheerder slaat fictieve testgegevens op', res.s === 200 && res.r.versie === 1, res);
const lz = await nieuweGebruiker(b, 'Lezer (fictief)', 'lezer@test.nl', 'lezer');
check('opzet: lezer ingelogd met tweestapsverificatie', lz.klaar);
const eg = await nieuweGebruiker(b, 'Eigenaar (fictief)', 'eigenaar@test.nl', 'eigenaar');
check('opzet: eigenaar ingelogd met tweestapsverificatie', eg.klaar);
res = await lz.client.post('wens_indienen', { tekst: 'Fictieve wens van de lezer.' });
const wensId = res.r.id;

const { r: lijst0 } = await b.get('gebruikers');
const beheerderId = lijst0.gebruikers.find((g) => g.email === 'beheer@test.nl').id;
const lezerId = lijst0.gebruikers.find((g) => g.email === 'lezer@test.nl').id;
const eigenaarId = lijst0.gebruikers.find((g) => g.email === 'eigenaar@test.nl').id;
const stand = async () => {
  const { r: laad } = await b.get('laad');
  const { r: gl } = await b.get('gebruikers');
  const { r: w } = await b.get('wensen');
  return JSON.stringify({ versie: laad.versie, data: laad.data, gebruikers: gl.gebruikers.map((g) => [g.id, g.email, g.rol, g.actief]), wensen: (w.wensen || []).map((x) => [x.id, x.status]) });
};

// ---- 1. API: wat de lezer niet mag ----------------------------------------
const voor = await stand();
const { r: huidig } = await lz.client.get('laad');
const verboden = [
  ['opslaan (gegevens wijzigen)', () => lz.client.post('opslaan', { vorige: huidig.versie, data: { ...huidig.data, leningen: [] } })],
  ['eerdere stand terugzetten', () => lz.client.post('opslaan', { vorige: huidig.versie, data: testdata })],
  ['gebruikerslijst bekijken', () => lz.client.get('gebruikers')],
  ['gebruiker toevoegen als beheerder', () => lz.client.post('gebruiker_toevoegen', { naam: 'X', email: 'x@test.nl', rol: 'beheerder' })],
  ['zichzelf beheerder maken', () => lz.client.post('gebruiker_wijzigen', { id: lezerId, rol: 'beheerder' })],
  ['beheerder blokkeren', () => lz.client.post('gebruiker_wijzigen', { id: beheerderId, actief: false })],
  ['wachtwoord van de beheerder herstellen', () => lz.client.post('gebruiker_herstel', { id: beheerderId })],
  ['beheerder verwijderen', () => lz.client.post('gebruiker_verwijderen', { id: beheerderId })],
  ['eigenaar verwijderen', () => lz.client.post('gebruiker_verwijderen', { id: eigenaarId })],
  ['logboek bekijken', () => lz.client.get('gebeurtenissen')],
  ['ingediende wensen bekijken', () => lz.client.get('wensen')],
  ['status van een wens wijzigen', () => lz.client.post('wens_status', { id: wensId, status: 'afgehandeld' })],
];
for (const [naam, doe] of verboden) {
  const { s, r } = await doe();
  check(`rollen: lezer kan niet: ${naam} (403)`, s === 403, { s, r });
}
check('rollen: na de pogingen van de lezer zijn gegevens, gebruikers en wensen ongewijzigd', (await stand()) === voor);

// Wat de lezer wel mag.
res = await lz.client.get('laad');
check('rollen: lezer kan de gegevens lezen', res.s === 200 && res.r.data?.leningen?.length === testdata.leningen.length, res.s);
res = await lz.client.get('historie');
check('rollen: lezer kan de opgeslagen standen zien', res.s === 200 && Array.isArray(res.r.versies), res);
res = await lz.client.get('versie', '&id=1');
check('rollen: lezer kan een eerdere stand bekijken', res.s === 200 && !!res.r.data, res.s);
res = await lz.client.post('wens_indienen', { tekst: 'Nog een fictieve wens van de lezer.' });
check('rollen: lezer kan een wens indienen', res.s === 200, res);

// ---- 1b. API: wat de eigenaar (bewerken) niet mag --------------------------
const verbodenEigenaar = [
  ['gebruikerslijst bekijken', () => eg.client.get('gebruikers')],
  ['gebruiker toevoegen', () => eg.client.post('gebruiker_toevoegen', { naam: 'Y', email: 'y@test.nl', rol: 'lezer' })],
  ['zichzelf beheerder maken', () => eg.client.post('gebruiker_wijzigen', { id: eigenaarId, rol: 'beheerder' })],
  ['wachtwoord van de lezer herstellen', () => eg.client.post('gebruiker_herstel', { id: lezerId })],
  ['lezer verwijderen', () => eg.client.post('gebruiker_verwijderen', { id: lezerId })],
  ['logboek bekijken', () => eg.client.get('gebeurtenissen')],
  ['ingediende wensen bekijken', () => eg.client.get('wensen')],
  ['status van een wens wijzigen', () => eg.client.post('wens_status', { id: wensId, status: 'afgehandeld' })],
];
const voorEigenaar = await stand();
for (const [naam, doe] of verbodenEigenaar) {
  const { s, r } = await doe();
  check(`rollen: eigenaar kan niet: ${naam} (403)`, s === 403, { s, r });
}
check('rollen: na de pogingen van de eigenaar zijn gegevens, gebruikers en wensen ongewijzigd', (await stand()) === voorEigenaar);
const { r: eigenLaad } = await eg.client.get('laad');
res = await eg.client.post('opslaan', { vorige: eigenLaad.versie, data: { ...eigenLaad.data, leners: [...eigenLaad.data.leners, { id: 'rol-p', naam: 'Fictief door eigenaar', tegenrekeningen: [] }] } });
check('rollen: eigenaar kan gegevens opslaan', res.s === 200 && res.r.versie === eigenLaad.versie + 1, res);

// ---- 2. Schermen: ingelogd als lezer en als eigenaar ------------------------
const poort = 9334;
const profiel = mkdtempSync(join(tmpdir(), 'rollentest-'));
const chrome = spawn('google-chrome', [
  '--headless=new', `--remote-debugging-port=${poort}`, `--user-data-dir=${profiel}`,
  '--no-first-run', '--no-sandbox', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });
let doel;
for (let i = 0; i < 50 && !doel; i += 1) {
  await wacht(200);
  try { doel = (await (await fetch(`http://127.0.0.1:${poort}/json`)).json()).find((t) => t.type === 'page'); } catch { /* nog niet klaar */ }
}
if (!doel) { console.error('Chrome start niet'); chrome.kill(); process.exit(1); }
const ws = new WebSocket(doel.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let volgnr = 0;
const wachtend = new Map();
const fouten = [];
ws.addEventListener('message', async (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wachtend.has(m.id)) { wachtend.get(m.id)(m); wachtend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') fouten.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') fouten.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  // De repo staat in de proefmodus (js/config.js zonder api); voor deze test
  // krijgt de browser een config met de server, zonder bestanden te wijzigen.
  if (m.method === 'Fetch.requestPaused') {
    const body = Buffer.from("export const CONFIG = { api: 'api/index.php' };\n").toString('base64');
    stuur('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body });
  }
});
function stuur(method, params = {}) {
  volgnr += 1;
  const id = volgnr;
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
  await wacht(500);
  return js('document.getElementById("inhoud").innerText');
}
// Knoppen en velden waarmee je iets kunt wijzigen, zichtbaar en niet uitgeschakeld.
const actieveWijzigknoppen = `[...document.querySelectorAll('#inhoud button, #inhoud a.knop, #inhoud label.knop, #inhoud input[type=submit]')]
  .filter((x) => x.offsetParent !== null && !x.disabled && !x.closest('fieldset[disabled]'))
  .map((x) => x.textContent.trim())
  .filter((t) => /opslaan|toevoegen|verwijder|wijzig|terugzetten|nieuwe|bewerken|invoeren|afgehandeld|blokkeer|herstel|leegmaken|laden|controleren/i.test(t))`;
const actieveVelden = `[...document.querySelectorAll('#inhoud form input, #inhoud form select, #inhoud form textarea')]
  .filter((x) => x.offsetParent !== null && !x.disabled && !x.closest('fieldset[disabled]') && x.type !== 'hidden' && x.type !== 'search').length`;

async function alsGebruiker(client) {
  await stuur('Network.setCookie', { name: 'kull_sessie', value: client.sessiewaarde(), url: basis, path: '/', httpOnly: true, sameSite: 'Strict' });
  await stuur('Page.navigate', { url: basis });
  await wacht(1500);
}

await stuur('Runtime.enable');
await stuur('Page.enable');
await stuur('Network.enable');
await stuur('Fetch.enable', { patterns: [{ urlPattern: '*/js/config.js*' }] });

// -- Lezer --
await alsGebruiker(lz.client);
const kop = await js('document.getElementById("gebruiker")?.innerText || ""');
check('scherm lezer: ingelogd als lezer, met de vermelding alleen lezen', /Lezer \(fictief\)/.test(kop) && /alleen lezen/.test(kop), kop);
check('scherm lezer: pagina in alleen-lezen', await js('document.body.classList.contains("alleen-lezen")'));
check('scherm lezer: menu Gebruikers verborgen', await js('document.getElementById("nav-gebruikers").hidden'));
const leningId = testdata.leningen[0].id;
const ontvangstId = testdata.ontvangsten[0].id;
const lenerId = testdata.leners[0].id;
const schermen = [
  ['overzicht', '#/'],
  ['leningen', '#/leningen'],
  ['leningkaart', `#/lening/${leningId}`],
  ['lening bewerken', `#/leningen/${leningId}`],
  ['nieuwe lening', '#/leningen/nieuw'],
  ['leners', '#/leners'],
  ['lener bewerken', `#/leners/${lenerId}`],
  ['nieuwe lener', '#/leners/nieuw'],
  ['invoer', '#/invoer'],
  ['ontvangst wijzigen', `#/invoer/${ontvangstId}`],
  ['rapporten', '#/rapporten'],
  ['instellingen', '#/instellingen'],
];
for (const [naam, hash] of schermen) {
  await ga(hash);
  const knoppen = await js(actieveWijzigknoppen);
  const velden = await js(actieveVelden);
  // Filters en keuzes om te bekijken mogen: jaar en soort overzicht bij rapporten,
  // status, geldgever en (sinds 2.1.0, W-026) het vinkje voor de vergelijking
  // met een echte annuïteit bij leningen.
  const toegestaan = naam === 'rapporten' ? 2 : naam === 'leningen' ? 3 : 0;
  check(`scherm lezer: ${naam} zonder knoppen om te wijzigen`, knoppen.length === 0, knoppen);
  check(`scherm lezer: ${naam} zonder invulbare velden`, velden <= toegestaan, velden);
}
let t = await ga('#/invoer');
check('scherm lezer: geen ontvangstformulier', await js('!document.getElementById("ontvangst-form")'));
t = await ga('#/gebruikers');
check('scherm lezer: gebruikersbeheer toont geen gebruikers', !/beheer@test\.nl|eigenaar@test\.nl/.test(t), t.slice(0, 300));
t = await ga('#/wensen');
check('scherm lezer: wensen toont geen wensen van anderen of statusknoppen', !/Afgehandeld|Gezien/.test(await js(actieveWijzigknoppen).then((k) => k.join(' '))), t.slice(0, 300));
check('scherm lezer: wens indienen kan wel', await js('!!document.querySelector("#inhoud form textarea, #inhoud form input")'));
// Geforceerd vanuit de browser: de app zelf weigert, en de server ook.
const viaApp = await js(`(async () => { const { app } = await import('/js/app.js'); try { await app.wijzig((d) => { d.leningen = []; }); return 'gelukt'; } catch (e) { return e.message; } })()`);
check('scherm lezer: wijzigen via de app geweigerd', /leesrechten/i.test(viaApp), viaApp);
const viaServer = await js(`(async () => { const { app } = await import('/js/app.js');
  const r = await fetch('api/index.php?actie=opslaan', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF': app.opslag.csrf || '' }, body: JSON.stringify({ vorige: app.versie, data: { ...app.data, leningen: [] } }) });
  return r.status; })()`);
check('scherm lezer: geforceerde opslag vanuit de browser geweigerd door de server (403)', viaServer === 403, viaServer);
const viaServerBeheer = await js(`(async () => { const { app } = await import('/js/app.js');
  const r = await fetch('api/index.php?actie=gebruiker_wijzigen', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF': app.opslag.csrf || '' }, body: JSON.stringify({ id: ${lezerId}, rol: 'beheerder' }) });
  return r.status; })()`);
check('scherm lezer: zichzelf beheerder maken vanuit de browser geweigerd (403)', viaServerBeheer === 403, viaServerBeheer);
const { r: naLezer } = await b.get('laad');
check('scherm lezer: gegevens op de server ongewijzigd', naLezer.data.leningen.length === testdata.leningen.length);

// -- Eigenaar --
await alsGebruiker(eg.client);
const kopE = await js('document.getElementById("gebruiker")?.innerText || ""');
check('scherm eigenaar: ingelogd als eigenaar', /Eigenaar \(fictief\)/.test(kopE), kopE);
check('scherm eigenaar: menu Gebruikers verborgen', await js('document.getElementById("nav-gebruikers").hidden'));
t = await ga('#/leningen');
check('scherm eigenaar: kan een nieuwe lening maken', /Nieuwe lening/.test(t));
await ga(`#/lening/${leningId}`);
check('scherm eigenaar: kan afspraken bewerken en een ontvangst invoeren', (await js(actieveWijzigknoppen)).join(' ').match(/Afspraken bewerken.*Ontvangst invoeren|Ontvangst invoeren.*Afspraken bewerken/));
await ga('#/invoer');
check('scherm eigenaar: ontvangstformulier beschikbaar', await js('!!document.getElementById("ontvangst-form")'));
t = await ga('#/gebruikers');
check('scherm eigenaar: gebruikersbeheer toont geen gebruikers', !/beheer@test\.nl|lezer@test\.nl/.test(t), t.slice(0, 300));
t = await ga('#/wensen');
check('scherm eigenaar: geen statusknoppen voor wensen', !(await js(actieveWijzigknoppen)).some((k) => /Afgehandeld|Gezien/.test(k)));

check('schermen: geen JavaScript-fouten', fouten.length === 0, fouten.join(' | '));

ws.close();
chrome.kill();
const geslaagd = controles.filter(([, ok]) => ok).length;
console.log(`\n${geslaagd} van ${controles.length} controles geslaagd`);
process.exit(geslaagd === controles.length ? 0 : 1);
