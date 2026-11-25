// W-011: verschillenoverzicht tussen twee versies van Kuparium.
//
// Elke back-up bevat de kerncijfers per lening zoals de versie die de
// back-up maakte ze berekende. Een nieuwe versie rekent dezelfde gegevens
// opnieuw door, op dezelfde peildatum, en zet oud en nieuw naast elkaar.
// Elk verschil moet verklaard zijn voordat de nieuwe versie live gaat.
// Alles gebeurt in de browser; er gaat niets naar de server.

export const KERNCIJFERS_VERSIE = 1;

// Wat per lening wordt vergeleken. Bedragen in centen.
export const VELDEN = [
  ['saldo', 'Saldo', 'euro'],
  ['achterstand', 'Achterstand', 'euro'],
  ['termijnen_achterstand', 'Termijnen in achterstand', 'aantal'],
  ['rente_jaar', 'Rente ontvangen dit jaar', 'euro'],
  ['rente_vorig_jaar', 'Rente ontvangen vorig jaar', 'euro'],
  ['afgelost_jaar', 'Afgelost dit jaar', 'euro'],
  ['volgende_datum', 'Volgende termijn: datum', 'tekst'],
  ['volgende_rente', 'Volgende termijn: rente', 'euro'],
  ['volgende_aflossing', 'Volgende termijn: aflossing', 'euro'],
  ['te_beoordelen', 'Ontvangsten te beoordelen', 'aantal'],
];

function somMutaties(r, soort, jaar) {
  return r.mutaties
    .filter((m) => m.soort === soort && m.datum.startsWith(`${jaar}-`))
    .reduce((s, m) => s + m.centen, 0);
}

// Kerncijfers van alle leningen op de peildatum van de verwerking.
export function kerncijfers(data, verwerking, appVersie) {
  const peildatum = verwerking.peildatum;
  const jaar = Number(peildatum.slice(0, 4));
  const leningen = {};
  for (const lening of data.leningen) {
    const r = verwerking.resultaten.get(lening.id);
    if (!r) continue;
    const achter = r.termijnen.filter((t) => t.status === 'achterstand');
    const volgende = r.termijnen.find((t) => t.vervaldatum > peildatum);
    leningen[lening.id] = {
      nummer: lening.nummer,
      saldo: r.saldo,
      achterstand: achter.reduce((s, t) => s + t.open, 0),
      termijnen_achterstand: achter.length,
      rente_jaar: somMutaties(r, 'rente', jaar),
      rente_vorig_jaar: somMutaties(r, 'rente', jaar - 1),
      afgelost_jaar: somMutaties(r, 'aflossing', jaar),
      volgende_datum: volgende ? volgende.vervaldatum : '',
      volgende_rente: volgende ? volgende.rente : 0,
      volgende_aflossing: volgende ? volgende.aflossing : 0,
      te_beoordelen: r.ontvangsten.filter((o) => o.wijze === 'te_beoordelen' || o.wijze === 'deels').length,
    };
  }
  return { opzet: KERNCIJFERS_VERSIE, app_versie: appVersie, peildatum, leningen };
}

// Vergelijkt de kerncijfers van een oude versie met die van de huidige.
// Geeft per lening de velden die verschillen, plus leningen die maar aan één
// kant voorkomen.
export function vergelijkKerncijfers(oud, nieuw) {
  const ids = [...new Set([...Object.keys(oud.leningen), ...Object.keys(nieuw.leningen)])];
  const rijen = [];
  let gelijk = 0;
  for (const id of ids) {
    const a = oud.leningen[id];
    const b = nieuw.leningen[id];
    if (!a || !b) {
      rijen.push({ id, nummer: (a || b).nummer, alleen: a ? 'oud' : 'nieuw', verschillen: [] });
      continue;
    }
    const verschillen = VELDEN
      .filter(([veld]) => (a[veld] ?? null) !== (b[veld] ?? null))
      .map(([veld, label, soort]) => ({
        veld, label, soort, oud: a[veld] ?? null, nieuw: b[veld] ?? null,
        verschil: soort === 'tekst' ? null : (b[veld] ?? 0) - (a[veld] ?? 0),
      }));
    if (verschillen.length) rijen.push({ id, nummer: b.nummer, alleen: null, verschillen });
    else gelijk += 1;
  }
  rijen.sort((x, y) => String(x.nummer).localeCompare(String(y.nummer), 'nl', { numeric: true }));
  return { gelijk, metVerschil: rijen.length, rijen };
}
