// W-004: camt.053-afschriften lezen, in de browser (en in de tests in Node).
//
// - uitpakken: de zip van ABN AMRO (per rekening per dag één bestand), met de
//   ingebouwde DecompressionStream; ondersteund: opgeslagen en deflate;
// - lezen: een kleine eigen XML-lezer zonder DTD of externe entiteiten (geen
//   bibliotheek van derden, geen XXE), naamruimten worden genegeerd;
// - omzetten: per dagafschrift rekening, datum, afschriftcode, begin- en
//   eindsaldo en alle boekingen (ook afschrijvingen; W-004/V-20).
// Bedragen in centen.

export class AfschriftFout extends Error {}

// ---- Zip ---------------------------------------------------------------------
function u16(b, o) { return b[o] | (b[o + 1] << 8); }
function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

async function inflate(data) {
  if (typeof DecompressionStream === 'undefined') throw new AfschriftFout('Deze browser kan geen zip-bestanden uitpakken. Gebruik een recente versie van Chrome, Edge, Firefox of Safari.');
  const stroom = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stroom).arrayBuffer());
}

/** Pakt een zip uit. Geeft [{ naam, data: Uint8Array }] voor elk bestand. */
export async function pakZipUit(buffer) {
  const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  // Einde van de centrale map zoeken (achteraan, eventueel met commentaar).
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i -= 1) {
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new AfschriftFout('Dit is geen geldig zip-bestand.');
  const aantal = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const uit = [];
  for (let n = 0; n < aantal; n += 1) {
    if (u32(b, p) !== 0x02014b50) throw new AfschriftFout('Het zip-bestand is beschadigd.');
    const methode = u16(b, p + 10);
    const gecomprimeerd = u32(b, p + 20);
    const naamLengte = u16(b, p + 28);
    const extraLengte = u16(b, p + 30);
    const commentaarLengte = u16(b, p + 32);
    const lokaal = u32(b, p + 42);
    const naam = new TextDecoder().decode(b.subarray(p + 46, p + 46 + naamLengte));
    p += 46 + naamLengte + extraLengte + commentaarLengte;
    if (naam.endsWith('/')) continue; // map
    if (u32(b, lokaal) !== 0x04034b50) throw new AfschriftFout('Het zip-bestand is beschadigd.');
    const begin = lokaal + 30 + u16(b, lokaal + 26) + u16(b, lokaal + 28);
    const ruw = b.subarray(begin, begin + gecomprimeerd);
    if (methode === 0) uit.push({ naam, data: ruw.slice() });
    else if (methode === 8) uit.push({ naam, data: await inflate(ruw) });
    else throw new AfschriftFout(`Het bestand ${naam} in de zip gebruikt een vorm van compressie die niet wordt ondersteund (methode ${methode}). Download de afschriften opnieuw bij de bank.`);
  }
  return uit;
}

// ---- XML ---------------------------------------------------------------------
const ENTITEITEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function ontsnap(t) {
  return t.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (heel, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    if (e in ENTITEITEN) return ENTITEITEN[e];
    throw new AfschriftFout('Het afschrift bevat een onbekende XML-entiteit.');
  });
}

/** Leest XML naar { naam, kinderen, tekst }. Naamruimte-voorvoegsels vallen weg. */
export function leesXml(tekst) {
  let i = 0;
  const n = tekst.length;
  const fout = () => { throw new AfschriftFout('Het afschrift is geen geldige XML.'); };
  const wortel = { naam: '#document', kinderen: [], tekst: '' };
  const stapel = [wortel];
  while (i < n) {
    const lt = tekst.indexOf('<', i);
    if (lt < 0) {
      if (tekst.slice(i).trim()) stapel[stapel.length - 1].tekst += ontsnap(tekst.slice(i));
      break;
    }
    if (lt > i) stapel[stapel.length - 1].tekst += ontsnap(tekst.slice(i, lt));
    if (tekst.startsWith('<?', lt)) { const e = tekst.indexOf('?>', lt); if (e < 0) fout(); i = e + 2; continue; }
    if (tekst.startsWith('<!--', lt)) { const e = tekst.indexOf('-->', lt); if (e < 0) fout(); i = e + 3; continue; }
    if (tekst.startsWith('<![CDATA[', lt)) {
      const e = tekst.indexOf(']]>', lt); if (e < 0) fout();
      stapel[stapel.length - 1].tekst += tekst.slice(lt + 9, e); i = e + 3; continue;
    }
    if (tekst.startsWith('<!', lt)) throw new AfschriftFout('Het afschrift bevat een DTD; dat wordt om veiligheidsredenen niet gelezen.');
    const gt = tekst.indexOf('>', lt);
    if (gt < 0) fout();
    let inhoud = tekst.slice(lt + 1, gt);
    if (inhoud.startsWith('/')) {
      const naam = inhoud.slice(1).trim().replace(/^.*:/, '');
      const top = stapel.pop();
      if (!top || top.naam !== naam || !stapel.length) fout();
      i = gt + 1;
      continue;
    }
    const zelfsluitend = inhoud.endsWith('/');
    if (zelfsluitend) inhoud = inhoud.slice(0, -1);
    const m = inhoud.match(/^\s*([^\s/>]+)/);
    if (!m) fout();
    const el = { naam: m[1].replace(/^.*:/, ''), kinderen: [], tekst: '' };
    stapel[stapel.length - 1].kinderen.push(el);
    if (!zelfsluitend) stapel.push(el);
    i = gt + 1;
  }
  if (stapel.length !== 1 || wortel.kinderen.length !== 1) fout();
  return wortel.kinderen[0];
}

const kind = (el, ...pad) => {
  let x = el;
  for (const naam of pad) { x = x?.kinderen.find((k) => k.naam === naam); if (!x) return null; }
  return x;
};
const kinderen = (el, naam) => (el?.kinderen || []).filter((k) => k.naam === naam);
const tekstVan = (el, ...pad) => { const x = kind(el, ...pad); return x ? x.tekst.trim() : ''; };

function centen(tekst) {
  const m = String(tekst).trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) throw new AfschriftFout(`Ongeldig bedrag in het afschrift: ${tekst}`);
  return Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0'));
}

const normIban = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();

/** Zet één camt.053-document om naar dagafschriften. */
export function leesCamt053(xmlTekst, bestandsnaam = '') {
  const doc = leesXml(xmlTekst);
  if (doc.naam !== 'Document') throw new AfschriftFout(`${bestandsnaam || 'Dit bestand'} is geen camt.053-afschrift.`);
  const bericht = kind(doc, 'BkToCstmrStmt');
  if (!bericht) throw new AfschriftFout(`${bestandsnaam || 'Dit bestand'} is geen camt.053-afschrift (geen BkToCstmrStmt).`);
  return kinderen(bericht, 'Stmt').map((stmt) => {
    const iban = normIban(tekstVan(stmt, 'Acct', 'Id', 'IBAN'));
    const code = tekstVan(stmt, 'Id');
    if (!iban || !code) throw new AfschriftFout(`${bestandsnaam}: afschrift zonder rekening of afschriftcode.`);
    const saldo = (soort) => {
      const bal = kinderen(stmt, 'Bal').find((b) => tekstVan(b, 'Tp', 'CdOrPrtry', 'Cd') === soort);
      if (!bal) return null;
      const bedrag = centen(tekstVan(bal, 'Amt'));
      return { bedrag: tekstVan(bal, 'CdtDbtInd') === 'DBIT' ? -bedrag : bedrag, datum: tekstVan(bal, 'Dt', 'Dt') || tekstVan(bal, 'Dt', 'DtTm').slice(0, 10) };
    };
    const begin = saldo('OPBD') || saldo('PRCD');
    const eind = saldo('CLBD');
    if (!begin || !eind) throw new AfschriftFout(`${bestandsnaam}: afschrift zonder begin- of eindsaldo.`);
    const boekingen = kinderen(stmt, 'Ntry').map((ntry, nr) => {
      const bij = tekstVan(ntry, 'CdtDbtInd') === 'CRDT';
      const tx = kind(ntry, 'NtryDtls', 'TxDtls');
      const partij = bij ? 'Dbtr' : 'Cdtr';
      const domein = kind(ntry, 'BkTxCd', 'Domn');
      const bankcode = [tekstVan(domein, 'Cd'), tekstVan(domein, 'Fmly', 'Cd'), tekstVan(domein, 'Fmly', 'SubFmlyCd')].filter(Boolean).join('/');
      const omschrijving = kinderen(kind(tx, 'RmtInf'), 'Ustrd').map((u) => u.tekst.trim()).join(' ').replace(/\s+/g, ' ').trim()
        || tekstVan(tx, 'RmtInf', 'Strd', 'CdtrRefInf', 'Ref') || tekstVan(ntry, 'AddtlNtryInf');
      return {
        nr,
        kenmerk: tekstVan(ntry, 'AcctSvcrRef') || tekstVan(tx, 'Refs', 'AcctSvcrRef') || '',
        richting: bij ? 'bij' : 'af',
        bedrag: centen(tekstVan(ntry, 'Amt')),
        boekdatum: tekstVan(ntry, 'BookgDt', 'Dt') || tekstVan(ntry, 'BookgDt', 'DtTm').slice(0, 10),
        valutadatum: tekstVan(ntry, 'ValDt', 'Dt') || tekstVan(ntry, 'ValDt', 'DtTm').slice(0, 10) || tekstVan(ntry, 'BookgDt', 'Dt'),
        bankcode,
        naam: tekstVan(tx, 'RltdPties', partij, 'Nm'),
        iban: normIban(tekstVan(tx, 'RltdPties', `${partij}Acct`, 'Id', 'IBAN')),
        omschrijving,
      };
    });
    return { code, iban, datum: eind.datum || begin.datum, beginsaldo: begin.bedrag, eindsaldo: eind.bedrag, boekingen };
  });
}

/**
 * Leest een hele zip (of een los XML-bestand). Geeft { dagafschriften, meldingen }.
 * Bestanden die geen camt.053 zijn, komen als melding terug en worden overgeslagen.
 */
export async function leesAfschriften(naam, buffer) {
  const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const bestanden = /\.xml$/i.test(naam) ? [{ naam, data: b }] : await pakZipUit(b);
  const dagafschriften = [];
  const meldingen = [];
  for (const f of bestanden) {
    // De bank vult elk bestand met spaties aan tot een vaste lengte.
    const tekst = new TextDecoder('utf-8').decode(f.data).replace(/^﻿/, '').trim();
    try {
      dagafschriften.push(...leesCamt053(tekst, f.naam));
    } catch (e) {
      if (!(e instanceof AfschriftFout)) throw e;
      meldingen.push(e.message.startsWith(f.naam) ? e.message : `${f.naam}: ${e.message}`);
    }
  }
  return { dagafschriften, meldingen };
}
