// Dependency-free minimal XLSX reader/writer (ZIP + SpreadsheetML).
// Reader: handles shared strings, inline strings, numbers and booleans.
// Writer: inline strings only, one or more sheets, bold header row, frozen header, autofilter.
import { inflateRawSync, deflateRawSync, crc32 } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";

// ---------------------------------------------------------------- ZIP read
export function unzip(buffer) {
  const eocdSig = 0x06054b50;
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === eocdSig) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a ZIP file (no end of central directory)");
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error("Bad central directory entry");
    const method = buffer.readUInt16LE(offset + 10);
    const compSize = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;
    if (size > 64 * 1024 * 1024) throw new Error(`ZIP entry too large: ${name}`);
    const lNameLen = buffer.readUInt16LE(local + 26);
    const lExtraLen = buffer.readUInt16LE(local + 28);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = buffer.subarray(start, start + compSize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: 64 * 1024 * 1024 });
    else throw new Error(`Unsupported ZIP method ${method} for ${name}`);
    files.set(name, data);
  }
  return files;
}

// ---------------------------------------------------------------- XML helpers
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function decodeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e]);
}
export function escapeXml(s) {
  return String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function textOf(fragment) {
  // Concatenate all <t> runs (handles rich text <r><t>..</t></r>).
  let out = "";
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += decodeXml(m[1] ?? "");
  return out;
}
function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decodeXml(m[1]) : undefined;
}
export function colIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function colName(i) {
  let s = "";
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

// ---------------------------------------------------------------- XLSX read
export function readWorkbook(path) {
  const files = unzip(readFileSync(path));
  // Strip element namespace prefixes (<x:row> -> <row>) so producers that prefix tags parse the same.
  const str = (n) => files.get(n)?.toString("utf8").replace(/^\uFEFF/, "").replace(/<(\/?)[A-Za-z][\w.-]*:(?=[A-Za-z])/g, "<$1");
  const shared = [];
  const sst = str("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  const wb = str("xl/workbook.xml") ?? "";
  const rels = str("xl/_rels/workbook.xml.rels") ?? "";
  const relMap = new Map();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) relMap.set(attr(m[0], "Id"), attr(m[0], "Target"));
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], "name");
    const rid = attr(m[0], "r:id");
    let target = relMap.get(rid) ?? "";
    target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
    const xml = str(target);
    sheets.push({ name, rows: xml ? parseSheet(xml, shared) : [] });
  }
  return sheets;
}

function parseSheet(xml, shared) {
  const rows = [];
  for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const rAttr = rm[1] ?? rm[3];
    const rIdx = Number(attr("<row" + rAttr + ">", "r")) - 1;
    const cells = [];
    const body = rm[2] ?? "";
    let auto = 0;
    for (const cm of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = "<c" + cm[1] + ">";
      const ref = attr(tag, "r");
      const ci = ref ? colIndex(ref) : auto;
      auto = ci + 1;
      const t = attr(tag, "t");
      const inner = cm[2] ?? "";
      let v = null;
      if (t === "inlineStr") v = textOf(inner);
      else {
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        const raw = vm ? decodeXml(vm[1]) : null;
        if (raw === null) v = null;
        else if (t === "s") v = shared[Number(raw)] ?? "";
        else if (t === "b") v = raw === "1";
        else if (t === "str" || t === "e") v = raw;
        else v = raw !== "" && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
      }
      cells[ci] = v;
    }
    rows[Number.isNaN(rIdx) ? rows.length : rIdx] = cells;
  }
  return Array.from(rows, (r) => r ?? []);
}

/** Convert a sheet's rows to objects using the first non-empty row as headers. */
export function sheetToObjects(rows) {
  const hi = rows.findIndex((r) => r && r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));
  if (hi < 0) return { headers: [], records: [] };
  const headers = rows[hi].map((h) => (h == null ? "" : String(h).trim()));
  const records = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r.some((c) => c !== null && c !== undefined && String(c).trim() !== "")) continue;
    const o = { __row: i + 1 };
    headers.forEach((h, j) => { if (h) o[h] = r[j] ?? null; });
    records.push(o);
  }
  return { headers, records };
}

// ---------------------------------------------------------------- ZIP write
function dosDateTime(d = new Date()) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}
export function zip(entries) {
  const { time, date } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const comp = deflateRawSync(data);
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data) >>> 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10); ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ---------------------------------------------------------------- XLSX write
// sheets: [{ name, columns: [{ header, key, width? }], rows: [object], statusKey? }]
const FILL = { Pass: 2, Fail: 3, "Needs Review": 4, Error: 5, Skipped: 6, Blocked: 6 };
export function writeWorkbook(path, sheets) {
  const safeName = (n, i) => (String(n).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || `Sheet${i + 1}`);
  const entries = [];
  entries.push(["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`]);
  entries.push(["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`]);
  entries.push(["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(safeName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`]);
  entries.push(["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`]);
  // styles: 0 default(wrap), 1 bold header, 2 pass green, 3 fail red, 4 review amber, 5 error purple, 6 grey
  const fills = ["FFC6EFCE", "FFFFC7CE", "FFFFEB9C", "FFE4D7F5", "FFE7E6E6"];
  entries.push(["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="${2 + fills.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join("")}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>${fills.map((_, i) => `<xf numFmtId="0" fontId="1" fillId="${i + 2}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top"/></xf>`).join("")}</cellXfs></styleSheet>`]);
  sheets.forEach((s, si) => {
    const cols = s.columns;
    const lastCol = colName(cols.length - 1);
    const rowsXml = [];
    rowsXml.push(`<row r="1">${cols.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="1"><is><t>${escapeXml(c.header)}</t></is></c>`).join("")}</row>`);
    s.rows.forEach((row, ri) => {
      const r = ri + 2;
      const cells = cols.map((c, i) => {
        let v = typeof c.value === "function" ? c.value(row) : row[c.key];
        const ref = `${colName(i)}${r}`;
        if (v === null || v === undefined || v === "") return "";
        const style = s.statusKey && c.key === s.statusKey && FILL[v] ? FILL[v] : 0;
        if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
        if (typeof v === "boolean") return `<c r="${ref}" t="b" s="${style}"><v>${v ? 1 : 0}</v></c>`;
        if (typeof v === "object") v = JSON.stringify(v);
        v = String(v);
        if (v.length > 32000) v = v.slice(0, 32000) + " …[truncated]";
        return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`;
      }).join("");
      rowsXml.push(`<row r="${r}">${cells}</row>`);
    });
    const colsXml = `<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? 18}" customWidth="1"/>`).join("")}</cols>`;
    const lastRow = Math.max(1, s.rows.length + 1);
    entries.push([`xl/worksheets/sheet${si + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${colsXml}<sheetData>${rowsXml.join("")}</sheetData>${s.rows.length ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>` : ""}</worksheet>`]);
  });
  writeFileSync(path, zip(entries));
}
