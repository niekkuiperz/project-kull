// W-036: bestaande gegevens nalopen op combinaties die volgens de rekenregels
// niet kunnen (eis gebruiker 30-12-2026: vóór de release op productie
// controleren en herstellen).
//
// Gebruik (vanuit de hoofdmap van de repo, op een back-up uit de app):
//   node tests/acceptatie/controleer_combinaties.mjs leningadministratie-backup-JJJJ-MM-DD.json
//
// Toont alleen leningnummers, status, de soort fout en de datum van de
// wijziging waar het om gaat; geen namen, bedragen of rekeningnummers.
// Afsluitcode 0 als er geen fouten zijn (waarschuwingen tellen niet mee),
// anders 1. De back-up wordt alleen gelezen; er wordt niets opgeslagen.

import { readFileSync } from 'node:fs';
import { controleerCombinaties } from '../../js/engine/administratie.js';

const UITLEG = {
  onbekende_vorm: 'onbekende aflossingsvorm',
  lening_zonder_einddatum: 'lening zonder einddatum en zonder vast bedrag, terwijl de vorm dat vraagt',
  lineair_einddatum_en_bedrag: 'lineair met zowel een einddatum als een aflossing per termijn',
  aflossingsvrij_met_bedrag: 'aflossingsvrij met een vast termijnbedrag',
  wijziging_zonder_einddatum: 'wijziging naar lineair of annuïtair zonder eigen einddatum of vast bedrag',
  wijziging_zonder_schema: 'na een wijziging is geen schema te berekenen',
  einddatum_na_2100: 'einddatum in of na 2100 (waarschijnlijk een oude, fictieve einddatum)',
};

const pad = process.argv[2];
if (!pad) {
  console.error('Gebruik: node tests/acceptatie/controleer_combinaties.mjs <back-up.json>');
  process.exit(2);
}
const json = JSON.parse(readFileSync(pad, 'utf8'));
const data = json.soort === 'leningadministratie-backup' ? json.data : json;
if (!Array.isArray(data?.leningen)) {
  console.error('Dit is geen back-up van de leningadministratie.');
  process.exit(2);
}

const uitkomst = controleerCombinaties(data);
const regel = (x) => `${UITLEG[x.soort] || x.soort}${x.datum ? ` (wijziging van ${x.datum.split('-').reverse().join('-')})` : ''}`;
let fouten = 0;
let waarschuwingen = 0;
for (const l of uitkomst) {
  for (const f of l.fouten) { console.log(`FOUT          ${l.nummer} (${l.status}): ${regel(f)}`); fouten += 1; }
  for (const w of l.waarschuwingen) { console.log(`WAARSCHUWING  ${l.nummer} (${l.status}): ${regel(w)}`); waarschuwingen += 1; }
}
console.log(`\n${data.leningen.length} leningen nagelopen: ${fouten} fouten, ${waarschuwingen} waarschuwingen.`);
process.exit(fouten ? 1 : 0);
