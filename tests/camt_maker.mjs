// Maakt fictieve camt.053-afschriften en zip-bestanden voor de tests (W-004).
// Alle namen, IBAN's en bedragen zijn verzonnen; de opbouw volgt camt.053.001.02.
import { deflateRawSync, crc32 } from 'node:zlib';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const bedrag = (c) => (Math.abs(c) / 100).toFixed(2);
const saldo = (cd, c, dt) => `<Bal><Tp><CdOrPrtry><Cd>${cd}</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">${bedrag(c)}</Amt><CdtDbtInd>${c < 0 ? 'DBIT' : 'CRDT'}</CdtDbtInd><Dt><Dt>${dt}</Dt></Dt></Bal>`;

/**
 * boekingen: [{ kenmerk, bij (bool), bedrag (centen), boekdatum, valutadatum,
 *   bankcode ('PMNT/RCDT/ESCT'), naam, iban, omschrijving }]
 */
export function maakDagafschrift({ iban, datum, code, begin, boekingen = [], opvulling = 0 }) {
  let eind = begin;
  const ntry = boekingen.map((b) => {
    eind += b.bij ? b.bedrag : -b.bedrag;
    const [d, f, s] = (b.bankcode || (b.bij ? 'PMNT/RCDT/ESCT' : 'PMNT/ICDT/ESCT')).split('/');
    const partij = b.bij ? 'Dbtr' : 'Cdtr';
    return `<Ntry><Amt Ccy="EUR">${bedrag(b.bedrag)}</Amt><CdtDbtInd>${b.bij ? 'CRDT' : 'DBIT'}</CdtDbtInd><Sts>BOOK</Sts>
<BookgDt><Dt>${b.boekdatum || datum}</Dt></BookgDt><ValDt><Dt>${b.valutadatum || b.boekdatum || datum}</Dt></ValDt>
${b.kenmerk ? `<AcctSvcrRef>${esc(b.kenmerk)}</AcctSvcrRef>` : ''}
<BkTxCd><Domn><Cd>${d}</Cd><Fmly><Cd>${f}</Cd><SubFmlyCd>${s}</SubFmlyCd></Fmly></Domn></BkTxCd>
<NtryDtls><TxDtls><Refs><EndToEndId>NOTPROVIDED</EndToEndId></Refs>
<RltdPties><${partij}><Nm>${esc(b.naam || '')}</Nm></${partij}>${b.iban ? `<${partij}Acct><Id><IBAN>${esc(b.iban)}</IBAN></Id></${partij}Acct>` : ''}</RltdPties>
<RmtInf><Ustrd>${esc(b.omschrijving || '')}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
  }).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<BkToCstmrStmt><GrpHdr><MsgId>${esc(code)}</MsgId><CreDtTm>${datum}T23:59:00</CreDtTm></GrpHdr>
<Stmt><Id>${esc(code)}</Id><ElctrncSeqNb>1</ElctrncSeqNb><CreDtTm>${datum}T23:59:00</CreDtTm>
<Acct><Id><IBAN>${esc(iban)}</IBAN></Id><Ccy>EUR</Ccy></Acct>
${saldo('OPBD', begin, datum)}
${saldo('CLBD', eind, datum)}
${ntry}
</Stmt></BkToCstmrStmt></Document>`;
  return { xml: xml + ' '.repeat(opvulling), eind };
}

/** Bouwt een zip (methode 'deflate' of 'stored'; andere nummers om fouten te testen). */
export function maakZip(bestanden, methode = 'deflate') {
  const lokaal = [];
  const centraal = [];
  let positie = 0;
  for (const { naam, tekst } of bestanden) {
    const ruw = Buffer.from(tekst, 'utf8');
    const nummer = methode === 'deflate' ? 8 : methode === 'stored' ? 0 : methode;
    const data = nummer === 8 ? deflateRawSync(ruw) : ruw;
    const n = Buffer.from(naam, 'utf8');
    const kop = Buffer.alloc(30);
    kop.writeUInt32LE(0x04034b50, 0); kop.writeUInt16LE(20, 4); kop.writeUInt16LE(0, 6); kop.writeUInt16LE(nummer, 8);
    kop.writeUInt32LE(crc32(ruw), 14); kop.writeUInt32LE(data.length, 18); kop.writeUInt32LE(ruw.length, 22); kop.writeUInt16LE(n.length, 26);
    lokaal.push(kop, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(nummer, 10);
    c.writeUInt32LE(crc32(ruw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(ruw.length, 24); c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(positie, 42);
    centraal.push(c, n);
    positie += 30 + n.length + data.length;
  }
  const cBuf = Buffer.concat(centraal);
  const eind = Buffer.alloc(22);
  eind.writeUInt32LE(0x06054b50, 0); eind.writeUInt16LE(bestanden.length, 8); eind.writeUInt16LE(bestanden.length, 10);
  eind.writeUInt32LE(cBuf.length, 12); eind.writeUInt32LE(positie, 16);
  return new Uint8Array(Buffer.concat([...lokaal, cBuf, eind]));
}
