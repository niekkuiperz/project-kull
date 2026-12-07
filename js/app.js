import { CONFIG } from './config.js';
import { VERSIE } from './versie.js';
import { LokaleOpslag, ConflictFout } from './opslag/lokaal.js';
import { verwerkAlles, legeAdministratie } from './engine/administratie.js';
import { normaliseerVorm } from './engine/verwerking.js';
import { ruimGeenLeningOp } from './engine/inlezen.js';
import { vandaag, MIN_DATUM, MAX_DATUM } from './engine/datum.js';
import { esc } from './ui/hulp.js';
import * as dashboard from './ui/dashboard.js';
import * as leners from './ui/leners.js';
import * as leningen from './ui/leningen.js';
import * as leningkaart from './ui/leningkaart.js';
import * as invoer from './ui/invoer.js';
import * as inlezen from './ui/inlezen.js';
import * as rapporten from './ui/rapporten.js';
import * as instellingen from './ui/instellingen.js';
import * as hulpScherm from './ui/help.js';
import * as gebruikers from './ui/gebruikers.js';
import * as account from './ui/account.js';
import * as wensen from './ui/wensen.js';
import * as versies from './ui/versies.js';
import { toonInloggen } from './ui/inloggen.js';
import { ServerOpslag, SessieVerlopen } from './opslag/server.js';

const ROUTES = [
  { patroon: /^#\/?$/, scherm: dashboard, hulp: 'overzicht' },
  { patroon: /^#\/overzicht$/, scherm: dashboard, hulp: 'overzicht' },
  { patroon: /^#\/leners(?:\/([\w-]+))?$/, scherm: leners, hulp: 'leners' },
  { patroon: /^#\/leningen$/, scherm: leningen, hulp: 'leningen' },
  { patroon: /^#\/leningen\/(nieuw|[\w-]+)$/, scherm: leningen, bewerk: true, hulp: 'lening-bewerken' },
  { patroon: /^#\/lening\/([\w-]+)$/, scherm: leningkaart, hulp: 'leningkaart' },
  { patroon: /^#\/invoer\/inlezen$/, scherm: inlezen, hulp: 'inlezen' },
  { patroon: /^#\/invoer(?:\/([\w-]+))?$/, scherm: invoer, hulp: 'invoer' },
  { patroon: /^#\/rapporten$/, scherm: rapporten, hulp: 'rapporten' },
  { patroon: /^#\/instellingen$/, scherm: instellingen, hulp: 'instellingen' },
  { patroon: /^#\/help$/, scherm: hulpScherm },
  { patroon: /^#\/versies$/, scherm: versies },
  { patroon: /^#\/gebruikers$/, scherm: gebruikers, hulp: 'gebruikers' },
  { patroon: /^#\/account$/, scherm: account, hulp: 'account' },
  { patroon: /^#\/wensen$/, scherm: wensen, hulp: 'wensen' },
];

function normaliseer(data) {
  const d = data || legeAdministratie();
  d.geldgevers ||= legeAdministratie().geldgevers;
  d.leners ||= [];
  d.leningen ||= [];
  d.ontvangsten ||= [];
  for (const l of d.leningen) {
    l.wijzigingen ||= [];
    // "Vrij aflossen" bestaat niet meer; zulke leningen zijn aflossingsvrij.
    l.aflossingsvorm = normaliseerVorm(l.aflossingsvorm);
    for (const w of l.wijzigingen) if (w.aflossingsvorm) w.aflossingsvorm = normaliseerVorm(w.aflossingsvorm);
  }
  for (const l of d.leners) l.tegenrekeningen ||= [];
  // W-004: eigen rekeningen per geldgever en de inleesgegevens.
  for (const g of d.geldgevers) g.rekeningen ||= [];
  d.afschriftboekingen ||= [];
  d.afschriften ||= [];
  d.geen_lening_ibans ||= [];
  return d;
}

export const app = {
  opslag: null,
  data: null,
  versie: 0,
  gebruiker: null,
  verwerking: null,
  peildatum: vandaag(),
  // W-011: om gegevens uit een back-up te kunnen doorrekenen zonder ze terug te zetten.
  normaliseer: (data) => normaliseer(structuredClone(data)),
  root: null,

  toast(tekst, soort) {
    toast(tekst, soort);
  },

  kanBewerken() {
    return this.gebruiker?.rol === 'beheerder' || this.gebruiker?.rol === 'eigenaar';
  },

  herbereken() {
    this.verwerking = verwerkAlles(this.data, this.peildatum);
  },

  // Voert een wijziging uit op een kopie, slaat op en werkt pas daarna het
  // scherm bij. Mislukt het opslaan, dan blijft de oude stand staan.
  async wijzig(aanpassing, melding) {
    if (!this.kanBewerken()) throw new Error('Je hebt alleen leesrechten.');
    const kopie = structuredClone(this.data);
    aanpassing(kopie);
    ruimGeenLeningOp(kopie);
    try {
      this.versie = await this.opslag.bewaar(kopie, this.versie, this.gebruiker?.naam || '', melding || '');
      this.data = kopie;
      this.herbereken();
      if (melding) toast(melding);
      return true;
    } catch (e) {
      toast(e.message, 'fout');
      if (e instanceof ConflictFout || e instanceof SessieVerlopen) setTimeout(() => location.reload(), 4000);
      return false;
    }
  },

  async vervangAlles(nieuweData, melding) {
    return this.wijzig((d) => {
      const n = normaliseer(structuredClone(nieuweData));
      for (const k of Object.keys(d)) delete d[k];
      Object.assign(d, n);
    }, melding);
  },

  // W-031: terugzetten naar de stand na een eerdere datamutatie.
  async zetTerug(versie) {
    if (!this.kanBewerken()) throw new Error('Je hebt alleen leesrechten.');
    if (!this.opslag.terugzetten) {
      const data = await this.opslag.laadVersie(versie);
      return this.vervangAlles(data, `Teruggezet naar de stand na datamutatie ${versie}`);
    }
    try {
      const r = await this.opslag.terugzetten(versie, this.versie);
      this.versie = r.versie;
      this.data = normaliseer(r.data);
      this.herbereken();
      toast(`Teruggezet naar de stand na datamutatie ${versie}`);
      return true;
    } catch (e) {
      toast(e.message, 'fout');
      if (e instanceof ConflictFout || e instanceof SessieVerlopen) setTimeout(() => location.reload(), 4000);
      return false;
    }
  },

  ga(hash) {
    if (location.hash === hash) this.toon();
    else location.hash = hash;
  },

  toon() {
    const [hash, query] = (location.hash || '#/').split('?');
    const route = ROUTES.find((r) => r.patroon.test(hash));
    const main = document.getElementById('inhoud');
    document.querySelectorAll('nav a').forEach((a) => {
      const doel = a.getAttribute('href');
      a.classList.toggle('actief', doel === hash || (doel !== '#/' && hash.startsWith(doel)) || (doel === '#/' && hash === '#/overzicht'));
    });
    document.getElementById('kop-hulp')?.classList.toggle('actief', hash === '#/help' || hash === '#/versies');
    if (!route) {
      main.innerHTML = '<h1>Pagina niet gevonden</h1>';
      return;
    }
    const params = hash.match(route.patroon).slice(1);
    const fout = (e) => {
      console.error(e);
      main.innerHTML = `<div class="melding fout">Er ging iets mis bij het tonen van deze pagina: ${esc(e.message)}</div>`;
      if (e instanceof SessieVerlopen) setTimeout(() => location.reload(), 3000);
    };
    this.hulpSleutel = route.hulp || null;
    try {
      Promise.resolve(route.scherm.toon(this, main, params, route, new URLSearchParams(query || ''))).catch(fout);
    } catch (e) {
      fout(e);
    }
    window.scrollTo(0, 0);
  },
};

export function toast(tekst, soort = 'ok') {
  const el = document.getElementById('toast');
  el.textContent = tekst;
  el.className = `toast zichtbaar ${soort}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.className = 'toast'; }, soort === 'fout' ? 7000 : 3000);
}

function toonKop() {
  const info = document.getElementById('gebruiker');
  const modus = app.opslag.modus === 'lokaal'
    ? '<span class="label waarschuwing" title="Gegevens staan alleen in deze browser">Lokaal op deze computer</span>'
    : '<span class="label">Gedeelde database</span>';
  const rol = { beheerder: 'beheerder', eigenaar: 'bewerken', lezer: 'alleen lezen' }[app.gebruiker.rol] || app.gebruiker.rol;
  const server = app.opslag.modus === 'server';
  info.innerHTML = `${modus} ${server ? `<a href="#/account">${esc(app.gebruiker.naam)}</a>` : `<span>${esc(app.gebruiker.naam)}</span>`} <span>(${esc(rol)})</span>${server ? ' <button type="button" class="link" id="uitloggen">Uitloggen</button>' : ''} <a href="#/versies" class="hint" title="Versiegeschiedenis">v${esc(VERSIE)}</a>`;
  // W-023: Hulp apart, rechts in de kop, voor iedereen.
  info.insertAdjacentHTML('afterbegin', '<a href="#/help" class="kop-hulp" id="kop-hulp"><span class="kop-hulp-icoon" aria-hidden="true">?</span> Hulp</a>');
  document.getElementById('nav-gebruikers').hidden = !(server && app.gebruiker.rol === 'beheerder');
  wensen.werkMeldingBij(app);
  document.getElementById('uitloggen')?.addEventListener('click', async () => {
    await app.opslag.uitloggen();
    location.reload();
  });
  document.body.classList.toggle('alleen-lezen', !app.kanBewerken());
}

// Past elk formulier aan zodra het op het scherm komt, ook rijen die later
// worden toegevoegd:
// - W-015: datumvelden laten alleen 2000 tot en met 2200 toe (een eigen max,
//   zoals "niet in de toekomst", blijft staan);
// - W-017: de browser onthoudt en suggereert geen eerder getypte waarden,
//   behalve bij inloggen en wachtwoorden (daar helpt een wachtwoordbeheerder).
function pasVeldenAan(wortel) {
  for (const f of wortel.querySelectorAll('form')) {
    if (!f.hasAttribute('autocomplete') && !f.querySelector('input[type=password]')) f.setAttribute('autocomplete', 'off');
  }
  for (const i of wortel.querySelectorAll('input, textarea')) {
    if (!i.hasAttribute('autocomplete') && !i.closest('form')?.querySelector('input[type=password]')) i.setAttribute('autocomplete', 'off');
    if (i.type === 'date') {
      if (!i.min) i.min = MIN_DATUM;
      if (!i.max) i.max = MAX_DATUM;
    }
  }
}

// W-016: vraagteken bij de titel dat naar de uitleg van dit scherm springt.
function zetHulpKnop(main) {
  const h1 = app.hulpSleutel && main.querySelector('h1:not(.alleen-print)');
  if (h1 && !h1.querySelector('.hulp-knop')) {
    h1.insertAdjacentHTML('beforeend', ` <a class="hulp-knop geen-print" href="#/help?over=${app.hulpSleutel}" title="Uitleg over dit scherm" aria-label="Uitleg over dit scherm">?</a>`);
  }
}

function bewaakVelden(main) {
  pasVeldenAan(main);
  new MutationObserver((lijst) => {
    for (const m of lijst) for (const n of m.addedNodes) if (n.nodeType === 1) pasVeldenAan(n.parentElement || n);
    zetHulpKnop(main);
  }).observe(main, { childList: true, subtree: true });
}

// W-025: bij een verlopen sessie direct alle gegevens van het scherm en uit het
// geheugen, en het inlogscherm tonen. De server bepaalt of de sessie verlopen
// is. Typen en klikken tellen als activiteit; de app meldt dat hooguit eens per
// twee minuten. Tussendoor gaat de app elke minuut na of de sessie nog geldig
// is (dat telt niet als activiteit), en meteen als het tabblad weer actief wordt.
const ACTIVITEIT_MELDEN_MS = 120_000;
const CONTROLE_MS = 60_000;
function bewaakSessie() {
  if (app.opslag.modus !== 'server') return;
  let laatsteActiviteit = Date.now();
  let laatstGemeld = Date.now();
  let bezig = false;
  const afschermen = () => {
    app.data = null;
    app.verwerking = null;
    document.querySelector('nav').hidden = true;
    document.getElementById('inhoud').innerHTML = '<div class="melding info">Je sessie is verlopen. Log opnieuw in.</div>';
    document.getElementById('gebruiker').innerHTML = '';
    location.reload();
  };
  const controleer = async () => {
    if (bezig || !app.data) return;
    bezig = true;
    try {
      if (laatsteActiviteit > laatstGemeld && Date.now() - laatstGemeld >= ACTIVITEIT_MELDEN_MS) {
        laatstGemeld = Date.now();
        await app.opslag.meldActiviteit();
      }
      if (!(await app.opslag.sessieGeldig())) afschermen();
    } finally {
      bezig = false;
    }
  };
  for (const soort of ['keydown', 'pointerdown', 'input']) {
    document.addEventListener(soort, () => {
      laatsteActiviteit = Date.now();
      if (Date.now() - laatstGemeld >= ACTIVITEIT_MELDEN_MS) controleer();
    }, { capture: true, passive: true });
  }
  setInterval(controleer, CONTROLE_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') controleer(); });
}

async function start() {
  const main = document.getElementById('inhoud');
  bewaakVelden(main);
  try {
    if (CONFIG.api) {
      app.opslag = new ServerOpslag(CONFIG.api);
      await toonInloggen(app.opslag, main);
    } else {
      app.opslag = new LokaleOpslag();
    }
    app.gebruiker = await app.opslag.gebruiker();
    const { data, versie } = await app.opslag.laad();
    app.data = normaliseer(data);
    app.versie = versie;
    app.herbereken();
    toonKop();
    document.querySelector('nav').hidden = false;
    window.addEventListener('hashchange', () => app.toon());
    bewaakSessie();
    app.toon();
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="melding fout"><strong>De administratie kon niet worden geladen.</strong><p>${esc(e.message)}</p></div>`;
    if (e instanceof SessieVerlopen) setTimeout(() => location.reload(), 3000);
  }
}

start();
