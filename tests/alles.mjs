// Draait alle testsuites en schrijft per app-versie een testrapport.
//
// Gebruik (vanuit de hoofdmap van de repo):
//   node tests/alles.mjs                 # alle suites
//   node tests/alles.mjs --zonder-aanval # zonder de aanvalstests (sneller)
//
// Vereist: node 22, php (met pdo_sqlite), python3 en google-chrome.
// Alles draait lokaal op 127.0.0.1 met tijdelijke SQLite-databases; er gaat
// niets naar kuparium.nl of de testomgeving (spelregel 1 uit de startprompt).
//
// Het rapport komt in tests/rapporten/testrapport-<versie>.md. Het bevat
// alleen namen van tests en eisen, nooit gegevens van leners.
// Afsluitcode 0 alleen als alle tests slagen, elk patroon in tests/eisen.mjs
// minstens één test vindt en elke gebouwde eis getest wordt.

import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { VERSIE } from '../js/versie.js';
import { EISEN, GELDIG_VOOR } from './eisen.mjs';

const zonderAanval = process.argv.includes('--zonder-aanval');

if (VERSIE !== GELDIG_VOOR) {
  console.error(`Het testplan (tests/eisen.mjs) is voor versie ${GELDIG_VOOR}, de app is versie ${VERSIE}.`);
  console.error('Werk eerst het testplan bij voor de nieuwe versie (GELDIG_VOOR, nieuwe eisen en tests).');
  process.exit(2);
}

const map = mkdtempSync(join(tmpdir(), 'kuparium-tests-'));
const CODE = 'geheim-install-123'; // de installatiecode die api_test.py en aanval_test.py verwachten
const config = (db) => {
  const pad = join(map, `${db}.php`);
  writeFileSync(pad, `<?php\nreturn [\n  'db_dsn' => 'sqlite:${join(map, `${db}.sqlite`)}',\n  'db_gebruiker' => '',\n  'db_wachtwoord' => '',\n  'sleutel' => 'alleen-voor-lokale-tests-0123456789abcdef',\n  'installatie_code' => '${CODE}',\n  'achter_proxy' => false,\n  'app_naam' => 'Project Kull',\n];\n`);
  return pad;
};

const servers = [];
function server(adres, configPad) {
  const env = { ...process.env };
  if (configPad) env.KULL_CONFIG = configPad;
  const p = spawn('php', ['-S', adres, '-t', '.'], { env, stdio: 'ignore' });
  servers.push(p);
}
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

function draai(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let uit = '';
    p.stdout.on('data', (d) => { uit += d; });
    p.stderr.on('data', (d) => { uit += d; });
    p.on('close', (code) => resolve({ code, uit }));
  });
}

function leesOkFout(uit) {
  const r = [];
  for (const regel of uit.split('\n')) {
    const m = regel.match(/^(OK|FOUT)\s+(.+?)\s*$/);
    if (m) r.push({ naam: m[2], ok: m[1] === 'OK' });
  }
  return r;
}
function leesTap(uit) {
  const r = [];
  for (const regel of uit.split('\n')) {
    const m = regel.match(/^(not ok|ok) \d+ - (.+?)\s*$/);
    if (m) r.push({ naam: m[2], ok: m[1] === 'ok' });
  }
  return r;
}

function extern() {
  for (const lijst of Object.values(networkInterfaces())) {
    for (const a of lijst || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}

const suites = [];
try {
  console.log('Rekenkern ...');
  let r = await draai('node', ['--test', '--test-reporter=tap', 'tests/engine.test.mjs', 'tests/inlezen.test.mjs']);
  suites.push({ naam: 'engine', titel: 'Rekenkern', code: r.code, tests: leesTap(r.uit) });

  console.log('Datamutaties ...');
  r = await draai('php', ['tests/mutaties_test.php']);
  const r2 = await draai('php', ['tests/omzetting_test.php']);
  suites.push({ naam: 'opslag', titel: 'Datamutaties (W-031)', code: r.code || r2.code, tests: [...leesOkFout(r.uit), ...leesOkFout(r2.uit)] });

  console.log('API ...');
  server('127.0.0.1:8790', config('api'));
  await wacht(800);
  r = await draai('python3', ['tests/api_test.py', 'http://127.0.0.1:8790/api/index.php']);
  suites.push({ naam: 'api', titel: 'API', code: r.code, tests: leesOkFout(r.uit) });

  if (!zonderAanval) {
    const ip = extern();
    console.log('Aanvalstests ...');
    server('0.0.0.0:8793', config('aanval'));
    await wacht(800);
    r = await draai('python3', ['tests/aanval_test.py', '127.0.0.1:8793', ip ? `${ip}:8793` : '', join(map, 'aanval.sqlite')]);
    suites.push({ naam: 'aanval', titel: 'Aanvalstests (lokaal)', code: r.code, tests: leesOkFout(r.uit) });
  }

  console.log('Sessie ...');
  const sessieConfig = config('sessie');
  writeFileSync(sessieConfig, readFileSync(sessieConfig, 'utf8').replace("'achter_proxy' => false,", "'achter_proxy' => false,\n  'sessie_inactief' => 4,"));
  server('127.0.0.1:8797', sessieConfig);
  await wacht(800);
  r = await draai('python3', ['tests/sessie_test.py', 'http://127.0.0.1:8797/api/index.php']);
  suites.push({ naam: 'sessie', titel: 'Sessie (W-025)', code: r.code, tests: leesOkFout(r.uit) });

  console.log('Rechten per rol ...');
  server('127.0.0.1:8796', config('rollen'));
  await wacht(800);
  r = await draai('node', ['tests/rollen_test.mjs', 'http://127.0.0.1:8796/']);
  suites.push({ naam: 'rollen', titel: 'Rechten per rol (API en schermen)', code: r.code, tests: leesOkFout(r.uit) });

  console.log('Schermen ...');
  server('127.0.0.1:8795', null);
  await wacht(800);
  r = await draai('node', ['tests/ui_rooktest.mjs', 'http://127.0.0.1:8795/']);
  suites.push({ naam: 'ui', titel: 'Schermen (proefmodus)', code: r.code, tests: leesOkFout(r.uit) });
} finally {
  for (const s of servers) s.kill();
  rmSync(map, { recursive: true, force: true });
}

// ---- Eisen koppelen aan tests ---------------------------------------------
const perSuite = Object.fromEntries(suites.map((s) => [s.naam, s.tests]));
const gebruikt = new Set();
const problemen = [];
const regels = [];

for (const e of EISEN) {
  const gevonden = [];
  for (const [suite, patroon] of e.auto || []) {
    if (!perSuite[suite]) continue; // suite niet gedraaid (bijvoorbeeld --zonder-aanval)
    const hits = perSuite[suite].filter((t) => patroon.test(t.naam));
    if (!hits.length) problemen.push(`${e.id}: patroon ${patroon} vindt geen test in suite ${suite}`);
    for (const t of hits) { gevonden.push({ suite, ...t }); gebruikt.add(`${suite}|${t.naam}`); }
  }
  const uniek = [...new Map(gevonden.map((t) => [`${t.suite}|${t.naam}`, t])).values()];
  const fout = uniek.filter((t) => !t.ok);
  const moetTesten = e.status === 'gebouwd' || e.status === 'deels';
  let uitslag;
  if (!moetTesten) uitslag = e.status.replace('_', ' ');
  else if (fout.length) uitslag = 'FOUT';
  else if (!uniek.length && !(e.hand || []).length) uitslag = 'NIET GETEST';
  else if (!uniek.length) uitslag = 'alleen met de hand';
  else uitslag = 'geslaagd';
  if (uitslag === 'FOUT' || uitslag === 'NIET GETEST') problemen.push(`${e.id}: ${uitslag}`);
  regels.push({ e, uniek, fout, uitslag });
}

// ---- Rapport --------------------------------------------------------------
const nu = new Date();
let commit = 'onbekend';
try { commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* geen git */ }
const totaal = suites.reduce((s, x) => s + x.tests.length, 0);
const geslaagd = suites.reduce((s, x) => s + x.tests.filter((t) => t.ok).length, 0);
const testFouten = suites.flatMap((s) => s.tests.filter((t) => !t.ok).map((t) => `${s.titel}: ${t.naam}`));
const suiteFouten = suites.filter((s) => s.code !== 0).map((s) => `${s.titel}: afsluitcode ${s.code}`);
const allesGoed = !testFouten.length && !suiteFouten.length && !problemen.length;

const md = [];
md.push(`# Testrapport Kuparium ${VERSIE}`, '');
md.push(`Gedraaid op ${nu.toISOString().slice(0, 16).replace('T', ' ')} UTC, commit ${commit}, testplan voor versie ${GELDIG_VOOR}${zonderAanval ? ', zonder aanvalstests' : ''}.`, '');
md.push(`**Uitslag: ${allesGoed ? 'GESLAAGD' : 'NIET GESLAAGD'}**`, '');
md.push('| Suite | Geslaagd | Totaal |', '|---|---|---|');
for (const s of suites) md.push(`| ${s.titel} | ${s.tests.filter((t) => t.ok).length} | ${s.tests.length} |`);
md.push(`| **Samen** | **${geslaagd}** | **${totaal}** |`, '');
if (testFouten.length || suiteFouten.length || problemen.length) {
  md.push('## Problemen', '');
  for (const p of [...suiteFouten, ...testFouten, ...problemen]) md.push(`- ${p}`);
  md.push('');
}
md.push('## Per eis', '');
md.push('| Eis | Omschrijving | Status | Automatisch | Uitslag |', '|---|---|---|---|---|');
for (const { e, uniek, fout, uitslag } of regels) {
  const auto = uniek.length ? `${uniek.length - fout.length} van ${uniek.length}` : '';
  md.push(`| ${e.id} | ${e.titel}${e.prio ? ` (${e.prio})` : ''} | ${e.status.replace('_', ' ')}${e.zie ? `, zie ${e.zie}` : ''} | ${auto} | ${uitslag} |`);
}
md.push('');
md.push('## Met de hand te controleren', '');
md.push('Vink af in de testomgeving voordat de versie naar productie gaat.', '');
for (const { e } of regels) {
  if (!['gebouwd', 'deels'].includes(e.status)) continue;
  for (const h of e.hand || []) md.push(`- [ ] ${e.id}: ${h}`);
}
md.push('');
const opm = regels.filter(({ e }) => e.beperking || e.opmerking);
if (opm.length) {
  md.push('## Bekende beperkingen en opmerkingen', '');
  for (const { e } of opm) md.push(`- ${e.id}: ${[e.beperking, e.opmerking].filter(Boolean).join(' ')}`);
  md.push('');
}
const los = suites.flatMap((s) => s.tests.filter((t) => !gebruikt.has(`${s.naam}|${t.naam}`)).map((t) => `${s.titel}: ${t.naam}`));
md.push('## Tests zonder gekoppelde eis', '');
md.push(los.length ? 'Geen fout, wel een signaal: koppel ze in tests/eisen.mjs als ze een eis afdekken.' : 'Geen.', '');
for (const l of los) md.push(`- ${l}`);
md.push('');

mkdirSync('tests/rapporten', { recursive: true });
const pad = `tests/rapporten/testrapport-${VERSIE}.md`;
writeFileSync(pad, md.join('\n'));
console.log(`\n${geslaagd} van ${totaal} tests geslaagd; ${problemen.length} problemen in de koppeling met eisen.`);
console.log(`Rapport: ${pad}`);
console.log(allesGoed ? 'GESLAAGD' : 'NIET GESLAAGD');
process.exit(allesGoed ? 0 : 1);
