import { esc, download, meldingen, euro } from './hulp.js';
import { verwerkAlles } from '../engine/administratie.js';
import { kerncijfers, vergelijkKerncijfers } from '../engine/vergelijk.js';
import { VERSIE } from '../versie.js';
import { formatDatum } from '../engine/datum.js';
import { legeAdministratie } from '../engine/administratie.js';
import { vandaag } from '../engine/datum.js';

export function toon(app, root) {
  const lokaal = app.opslag.modus === 'lokaal';
  // W-003: testknoppen nooit op productie; wel in de proefmodus en (W-011) in de testomgeving.
  const testknoppen = lokaal || app.opslag.omgeving === 'test';
  const bewerk = app.kanBewerken();
  root.innerHTML = `
    <h1>Instellingen</h1>
    <div id="meldingen"></div>

    <section>
      <h2>Opslag</h2>
      ${lokaal
        ? `<div class="melding waarschuwing"><strong>Lokale proefmodus.</strong> De gegevens staan alleen in deze browser op deze computer. Wis je de browsergegevens, dan ben je ze kwijt. Gebruik dit om uit te proberen; voor echt gebruik koppel je de gedeelde database (zie README).</div>`
        : '<p>Gegevens staan in de gedeelde database. Elke wijziging wordt vastgelegd als datamutatie; een eerdere stand is hieronder terug te zetten.</p>'}
    </section>

    ${bewerk ? `<section>
      <h2>Geldgevers</h2>
      <form id="geldgevers" class="formulier smal">
        ${app.data.geldgevers.map((g) => `<label>Naam voor "${esc(g.id)}"<input name="${esc(g.id)}" value="${esc(g.naam)}" required></label>
          <label>Eigen rekeningen van "${esc(g.naam)}" (IBAN, één per regel)<textarea name="rek_${esc(g.id)}" rows="2">${esc((g.rekeningen || []).join('\n'))}</textarea><span class="hint">Alleen afschriften van deze rekeningen worden ingelezen (Invoer, Afschrift inlezen).</span></label>`).join('')}
        <button class="knop" type="submit">Opslaan</button>
      </form>
    </section>
    <section>
      <h2>Geen lening onthouden</h2>
      <p>IBAN's waarvan je bij het inlezen van een afschrift hebt gekozen dat ze nooit een lening zijn. Bij een bijschrijving van zo'n IBAN stelt Kuparium "geen lening" voor; je beslist toch per bijschrijving. Komt een IBAN bij een lener te staan, dan verdwijnt hij uit deze lijst.</p>
      <div id="geen-lening">${geenLeningHtml(app)}</div>
    </section>` : ''}

    <section>
      <h2>Back-up</h2>
      <p>Download regelmatig een volledige kopie en bewaar die op een tweede, losse plek (eis N-03). Het bestand bevat alle gegevens in leesbare vorm (JSON).</p>
      <div class="knoppen">
        <button class="knop" type="button" id="export">Download back-up</button>
        ${bewerk ? '<label class="knop secundair bestand">Back-up terugzetten<input type="file" id="import" accept="application/json,.json" hidden></label>' : ''}
      </div>
    </section>

    <section>
      <h2>Nieuwe versie controleren</h2>
      <p>Kies een back-up die met de vorige versie is gemaakt. Deze versie rekent dezelfde gegevens opnieuw door, op dezelfde peildatum, en toont per lening wat er anders uitkomt. Elk verschil moet verklaard zijn voordat de nieuwe versie live gaat. De back-up wordt alleen in deze browser gelezen; er wordt niets opgeslagen of verstuurd.</p>
      <div class="knoppen"><label class="knop secundair bestand">Back-up kiezen om te vergelijken<input type="file" id="vergelijk" accept="application/json,.json" hidden></label></div>
      <div id="vergelijking"></div>
    </section>

    <section>
      <h2>Datamutaties</h2>
      <p class="hint">Elke opslag is één datamutatie: wie, wanneer, met welke versie van de app en wat er veranderde. Terugzetten zet de gegevens terug naar de stand vlak na die datamutatie; dat terugzetten is zelf ook een datamutatie, dus niets gaat verloren. Dit is iets anders dan de <a href="#/versies">Versiegeschiedenis</a> van de app.</p>
      <div id="historie"><p class="leeg">Laden...</p></div>
    </section>

    ${bewerk && testknoppen ? `<section>
      <h2>Testen</h2>
      <p>Laad een set verzonnen leningen en ontvangsten om de berekeningen en meldingen te bekijken. Dit vervangt alle huidige gegevens.</p>
      <div class="knoppen">
        <button class="knop secundair" type="button" id="testdata">Fictieve testgegevens laden</button>
        <button class="knop gevaar" type="button" id="leeg">Alles leegmaken</button>
      </div>
    </section>` : ''}`;

  const melding = root.querySelector('#meldingen');

  root.querySelector('#geldgevers')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const rekeningen = Object.fromEntries(app.data.geldgevers.map((g) => [g.id, String(f.get(`rek_${g.id}`) || '').split(/[\n,;]+/).map((r) => r.replace(/\s+/g, '').toUpperCase()).filter(Boolean)]));
    const alle = Object.values(rekeningen).flat();
    if (new Set(alle).size !== alle.length) { melding.innerHTML = meldingen(['Een eigen rekening kan maar bij één geldgever horen.']); return; }
    if (alle.some((r) => !/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(r))) { melding.innerHTML = meldingen(['Een eigen rekening is geen geldige IBAN.']); return; }
    melding.innerHTML = '';
    await app.wijzig((d) => {
      for (const g of d.geldgevers) {
        g.naam = String(f.get(g.id) || g.naam).trim();
        g.rekeningen = rekeningen[g.id] || [];
      }
    }, 'Geldgevers opgeslagen');
  });

  root.querySelector('#geen-lening')?.addEventListener('click', async (e) => {
    const iban = e.target.dataset?.iban;
    if (!iban) return;
    if (await app.wijzig((d) => { d.geen_lening_ibans = d.geen_lening_ibans.filter((x) => x.id !== iban); }, 'Onthouden IBAN verwijderd')) {
      root.querySelector('#geen-lening').innerHTML = geenLeningHtml(app);
    }
  });

  root.querySelector('#export').addEventListener('click', () => {
    // W-011: de kerncijfers per lening reizen mee, zodat een volgende versie
    // kan laten zien wat er door de nieuwe versie anders wordt.
    const inhoud = JSON.stringify({
      soort: 'leningadministratie-backup', gemaakt_op: new Date().toISOString(), versie: app.versie,
      app_versie: VERSIE, kerncijfers: kerncijfers(app.data, app.verwerking, VERSIE), data: app.data,
    }, null, 2);
    download(`leningadministratie-backup-${vandaag()}.json`, inhoud, 'application/json');
  });

  root.querySelector('#import')?.addEventListener('change', async (e) => {
    const bestand = e.target.files[0];
    if (!bestand) return;
    try {
      const json = JSON.parse(await bestand.text());
      const data = json.soort === 'leningadministratie-backup' ? json.data : json;
      if (!Array.isArray(data?.leningen) || !Array.isArray(data?.ontvangsten) || !Array.isArray(data?.leners)) throw new Error('Dit is geen back-up van de leningadministratie.');
      if (!confirm(`Back-up terugzetten met ${data.leningen.length} leningen en ${data.ontvangsten.length} ontvangsten? De huidige gegevens worden vervangen (de huidige stand blijft terug te zetten via Datamutaties).`)) return;
      if (await app.vervangAlles(data, 'Back-up teruggezet')) app.ga('#/');
    } catch (fout) {
      melding.innerHTML = meldingen([fout.message]);
    }
  });

  root.querySelector('#vergelijk').addEventListener('change', async (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    if (!bestand) return;
    const doel = root.querySelector('#vergelijking');
    try {
      doel.innerHTML = vergelijkingHtml(JSON.parse(await bestand.text()), app);
    } catch (fout) {
      doel.innerHTML = meldingen([fout.message]);
    }
  });

  root.querySelector('#testdata')?.addEventListener('click', async () => {
    if (!confirm('Alle huidige gegevens vervangen door fictieve testgegevens?')) return;
    const { testdata } = await import('../testdata.js');
    if (await app.vervangAlles(testdata, 'Fictieve testgegevens geladen')) app.ga('#/');
  });

  root.querySelector('#leeg')?.addEventListener('click', async () => {
    if (!confirm('Alle leners, leningen en ontvangsten verwijderen? Download eerst een back-up als je die nog nodig hebt.')) return;
    if (await app.vervangAlles(legeAdministratie(), 'Administratie leeggemaakt')) app.ga('#/');
  });

  toonHistorie(app, root.querySelector('#historie'));
}

function geenLeningHtml(app) {
  const lijst = app.data.geen_lening_ibans || [];
  if (!lijst.length) return '<p class="leeg">Geen onthouden IBAN\'s.</p>';
  return `<table class="tabel compact"><thead><tr><th>IBAN</th><th>Sinds</th><th>Door</th><th></th></tr></thead><tbody>
    ${lijst.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc(formatDatum(x.datum))}</td><td>${esc(x.door || '')}</td><td><button type="button" class="link" data-iban="${esc(x.id)}">Verwijderen</button></td></tr>`).join('')}</tbody></table>`;
}

async function toonHistorie(app, el) {
  const server = app.opslag.modus === 'server';
  const rij = (h) => `<tr><td>${h.versie}</td><td>${esc(new Date(h.opgeslagen_op).toLocaleString('nl-NL'))}</td><td>${esc(h.door || '')}</td>
    ${server ? `<td>${esc(h.app_versie || '')}</td>` : ''}<td>${esc(h.omschrijving || '')}</td>
    <td>${h.versie === app.versie ? '<span class="label">huidig</span>' : app.kanBewerken() ? `<button type="button" class="link" data-versie="${h.versie}">Terugzetten</button>` : ''}</td></tr>`;
  try {
    const lijst = await app.opslag.historie();
    if (!lijst.length) { el.innerHTML = '<p class="leeg">Nog geen datamutaties.</p>'; return; }
    el.innerHTML = `${app.opslag.modus === 'lokaal' ? '<p class="hint">In de proefmodus worden alleen de laatste 15 datamutaties bewaard.</p>' : ''}
      <table class="tabel compact" id="mutaties"><thead><tr><th>Nr</th><th>Wanneer</th><th>Door</th>${server ? '<th>App-versie</th>' : ''}<th>Wat</th><th></th></tr></thead><tbody>
      ${lijst.map(rij).join('')}</tbody></table>
      ${lijst.meer ? '<div class="knoppen"><button type="button" class="knop secundair" id="meer-mutaties">Oudere datamutaties</button></div>' : ''}`;
    let laatste = lijst[lijst.length - 1].versie;
    el.addEventListener('click', async (e) => {
      if (e.target.id === 'meer-mutaties') {
        const volgende = await app.opslag.historie(laatste);
        el.querySelector('#mutaties tbody').insertAdjacentHTML('beforeend', volgende.map(rij).join(''));
        if (volgende.length) laatste = volgende[volgende.length - 1].versie;
        if (!volgende.meer) e.target.remove();
        return;
      }
      const v = e.target.dataset.versie;
      if (!v) return;
      if (!confirm(`Terugzetten naar de stand vlak na datamutatie ${v}? Dat wordt een nieuwe datamutatie; niets gaat verloren.`)) return;
      if (await app.zetTerug(Number(v))) app.ga('#/');
    });
  } catch (e) {
    el.innerHTML = `<div class="melding fout">${esc(e.message)}</div>`;
  }
}

// W-011: oud (uit de back-up) naast nieuw (deze versie).
function vergelijkingHtml(json, app) {
  if (json?.soort !== 'leningadministratie-backup' || !Array.isArray(json.data?.leningen)) {
    throw new Error('Dit is geen back-up van de leningadministratie.');
  }
  const oud = json.kerncijfers;
  if (!oud?.leningen || !oud.peildatum) {
    throw new Error('Deze back-up bevat geen kerncijfers. Die zitten in back-ups vanaf versie 1.5.0; download een nieuwe back-up met de huidige versie op de server.');
  }
  const data = app.normaliseer(json.data);
  const nieuw = kerncijfers(data, verwerkAlles(data, oud.peildatum), VERSIE);
  const v = vergelijkKerncijfers(oud, nieuw);
  const waarde = (soort, x) => (x === null || x === '' ? '' : soort === 'euro' ? euro(x) : soort === 'tekst' ? esc(formatDatum(x)) : esc(String(x)));
  const kop = `<p>Back-up van ${esc(formatDatum(json.gemaakt_op.slice(0, 10)))}, gemaakt met versie <strong>${esc(oud.app_versie || '?')}</strong>, vergeleken met versie <strong>${esc(VERSIE)}</strong>, peildatum ${esc(formatDatum(oud.peildatum))}. ${data.leningen.length} leningen, ${data.ontvangsten.length} ontvangsten.</p>`;
  if (oud.app_versie === VERSIE) {
    return `${kop}<div class="melding waarschuwing">De back-up is met dezelfde versie gemaakt. Er valt niets te vergelijken; kies een back-up van de vorige versie.</div>`;
  }
  if (!v.metVerschil) return `${kop}<div class="melding ok">Geen verschillen: alle ${v.gelijk} leningen komen precies hetzelfde uit.</div>`;
  const rijen = v.rijen.flatMap((r) => (r.alleen
    ? [`<tr class="ernst-hoog"><td>${esc(r.nummer)}</td><td colspan="4">Komt alleen voor in ${r.alleen === 'oud' ? 'de oude' : 'de nieuwe'} berekening.</td></tr>`]
    : r.verschillen.map((d, i) => `<tr>
        <td>${i === 0 ? esc(r.nummer) : ''}</td>
        <td>${esc(d.label)}</td>
        <td class="getal">${waarde(d.soort, d.oud)}</td>
        <td class="getal">${waarde(d.soort, d.nieuw)}</td>
        <td class="getal">${d.verschil === null ? '' : d.soort === 'euro' ? euro(d.verschil) : esc(String(d.verschil))}</td>
      </tr>`)));
  return `${kop}
    <div class="melding waarschuwing">${v.metVerschil} lening${v.metVerschil > 1 ? 'en' : ''} met verschillen, ${v.gelijk} gelijk. Verklaar elk verschil (bijvoorbeeld uit de wijzigingen in de Versiegeschiedenis) voordat de nieuwe versie live gaat.</div>
    <table class="tabel compact"><thead><tr><th>Lening</th><th>Gegeven</th><th class="getal">Oud (${esc(oud.app_versie)})</th><th class="getal">Nieuw (${esc(VERSIE)})</th><th class="getal">Verschil</th></tr></thead>
    <tbody>${rijen.join('')}</tbody></table>`;
}
