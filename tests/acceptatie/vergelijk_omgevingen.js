// W-011: vergelijk productie en testomgeving zonder gegevens te tonen.
//
// Gebruik: log in op productie en op de testomgeving (nadat de back-up van
// productie in de test is teruggezet), open in beide de ontwikkelaarsconsole
// (F12, tabblad Console), plak dit script en druk op Enter. Vergelijk de
// uitkomsten van beide kanten.
//
// Het script leest de gegevens die de app al heeft geladen, rekent ze door met
// de rekenkern van die omgeving op dezelfde peildatum, en toont alleen
// aantallen en controlegetallen (de eerste 16 tekens van een SHA-256), geen
// namen of bedragen. Gelijke controlegetallen betekenen: dezelfde gegevens en
// dezelfde uitkomsten. Een verschil per lening moet verklaard zijn uit de
// Versiegeschiedenis voordat de nieuwe versie live gaat.
//
// Er wordt niets opgeslagen of verstuurd.

(async () => {
  const PEILDATUM = new Date().toISOString().slice(0, 10); // zet op beide kanten dezelfde datum
  const { app } = await import('/js/app.js');
  const { verwerkAlles } = await import('/js/engine/administratie.js');
  const { VERSIE } = await import('/js/versie.js');
  const v = verwerkAlles(app.data, PEILDATUM);
  const jaar = Number(PEILDATUM.slice(0, 4));
  const som = (r, soort, j) => r.mutaties.filter((m) => m.soort === soort && m.datum.startsWith(`${j}-`)).reduce((s, m) => s + m.centen, 0);
  const kern = {};
  for (const l of app.data.leningen) {
    const r = v.resultaten.get(l.id);
    const achter = r.termijnen.filter((t) => t.status === 'achterstand');
    const volgende = r.termijnen.find((t) => t.vervaldatum > PEILDATUM);
    kern[l.nummer] = [
      r.saldo, achter.reduce((s, t) => s + t.open, 0), achter.length,
      som(r, 'rente', jaar), som(r, 'rente', jaar - 1), som(r, 'aflossing', jaar),
      volgende ? volgende.vervaldatum : '', volgende ? volgende.rente : 0, volgende ? volgende.aflossing : 0,
      r.ontvangsten.filter((o) => o.wijze === 'te_beoordelen' || o.wijze === 'deels').length,
      r.termijnen.length, r.signalen.length,
    ];
  }
  const h = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
    .map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  const perLening = {};
  for (const [nummer, x] of Object.entries(kern)) perLening[nummer] = await h(JSON.stringify(x));
  const uitkomst = {
    app: VERSIE.replaceAll('.', '-'),
    peildatum: PEILDATUM,
    leners: app.data.leners.length,
    leningen: app.data.leningen.length,
    ontvangsten: app.data.ontvangsten.length,
    gegevens: await h(JSON.stringify([app.data.geldgevers, app.data.leners, app.data.leningen, app.data.ontvangsten])),
    uitkomsten: await h(JSON.stringify(kern)),
    aandachtNodig: await h(JSON.stringify(v.aandacht.map((a) => [a.lening_nummer, a.soort, a.tekst, a.verschil]))),
    aantalMeldingen: v.aandacht.length,
    perLening,
  };
  console.log(JSON.stringify(uitkomst, null, 2));
  return uitkomst;
})();
