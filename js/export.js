import { accountOf, categoryOf, expenseAccount, monthKey, sourceOf } from './finance.js';

// Өрхийн хуулга. Мөрүүд RLS-ээр аль хэдийн шүүгдсэн байх ёстой.
// Энд дахин household_id-аар шүүж, өөр өрхийн мөр файлд орохгүй.

const GOAL_ACCOUNTS = new Set(['goal', 'savings', 'travel']);

function ownRows(rows, householdId) {
  return (rows || []).filter((row) => row && row.household_id === householdId);
}

export function buildHouseholdExport({
  householdId, household, members, incomes, expenses, transfers, items, incomeTypes, exportedAt,
} = {}) {
  const keptTransfers = ownRows(transfers, householdId);
  return {
    exportedAt: exportedAt || new Date().toISOString(),
    householdId,
    household: household?.id === householdId ? household : null,
    members: ownRows(members, householdId),
    incomes: ownRows(incomes, householdId),
    expenses: ownRows(expenses, householdId),
    transfers: keptTransfers,
    goals: keptTransfers.filter((row) => GOAL_ACCOUNTS.has(row.account)),
    // Гүйлгээн дэх c_… түлхүүр ямар нэртэйг тайлна
    items: ownRows(items, householdId),
    incomeTypes: ownRows(incomeTypes, householdId),
  };
}

// ---------- Excel (.xlsx) ----------
// Гадны сан ашиглахгүй: .xlsx бол XML файлуудтай zip. Шахалтгүй бичнэ.

const esc = (v) => String(v ?? '').replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const serial = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) + 25_569;
const localDay = (at) => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const STYLE = { text: 0, head: 1, date: 2, money: 3, total: 4, totalMoney: 5, headMoney: 6 };

function cellXml(ref, value, type) {
  if (value === '' || value == null) return '';
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `<c r="${ref}" s="${STYLE.date}"><v>${serial(value)}</v></c>`;
  if (type === 'money') return `<c r="${ref}" s="${STYLE.money}"><v>${Number(value) || 0}</v></c>`;
  return `<c r="${ref}" s="${STYLE[type] ?? 0}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

/** columns: [[гарчиг, төрөл, өргөн]], rows: [[утга]]. Доод мөрөнд мөнгөн баганын нийлбэр. */
function sheetXml({ columns, rows }) {
  const col = (i) => String.fromCharCode(65 + i);
  const last = rows.length + 1;
  const line = (n, cells) => `<row r="${n}">${cells.join('')}</row>`;
  const body = [
    line(1, columns.map(([name, type], i) => cellXml(`${col(i)}1`, name, type === 'money' ? 'headMoney' : 'head'))),
    ...rows.map((row, r) => line(r + 2, row.map((v, i) => cellXml(`${col(i)}${r + 2}`, v, columns[i][1])))),
  ];
  if (rows.length) {
    body.push(line(last + 1, columns.map(([, type], i) => {
      if (type !== 'money') return i ? '' : cellXml(`A${last + 1}`, 'Нийт', 'total');
      const sum = rows.reduce((a, row) => a + (Number(row[i]) || 0), 0);
      return `<c r="${col(i)}${last + 1}" s="${STYLE.totalMoney}"><f>SUM(${col(i)}2:${col(i)}${last})</f><v>${sum}</v></c>`;
    })));
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns.map(([, , w], i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body.join('')}</sheetData></worksheet>`;
}

/** Хүн уншихаар: сараар нэгтгэл, орлого, зарлага, хуваарилалт. Шинэ нь дээрээ. */
export function exportSheets(bundle) {
  const who = (id) => bundle.members.find((m) => m.user_id === id)?.name || '';
  const newest = (rows) => [...rows].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.created_at).localeCompare(String(a.created_at)));
  const months = new Map();
  const add = (row, i) => {
    const key = monthKey(row.date);
    if (!months.has(key)) months.set(key, [0, 0]);
    months.get(key)[i] += Number(row.amount) || 0;
  };
  bundle.incomes.forEach((r) => add(r, 0));
  bundle.expenses.forEach((r) => add(r, 1));
  return [
    {
      name: 'Сараар',
      columns: [['Сар', 'text', 12], ['Орлого', 'money', 16], ['Зарлага', 'money', 16], ['Зөрүү', 'money', 16]],
      rows: [...months].sort(([a], [b]) => b.localeCompare(a)).map(([m, [inc, exp]]) => [m, inc, exp, inc - exp]),
    },
    {
      name: 'Орлого',
      columns: [['Огноо', 'date', 12], ['Дүн', 'money', 16], ['Төрөл', 'text', 20], ['Тайлбар', 'text', 34], ['Хэн', 'text', 16]],
      rows: newest(bundle.incomes).map((r) => [r.date, r.amount, sourceOf(r.source).name, r.note, who(r.created_by)]),
    },
    {
      name: 'Зарлага',
      columns: [['Огноо', 'date', 12], ['Дүн', 'money', 16], ['Төрөл', 'text', 20], ['Данс', 'text', 20], ['Тайлбар', 'text', 34], ['Хэн', 'text', 16]],
      rows: newest(bundle.expenses).map((r) => [r.date, r.amount, categoryOf(r.category).name, accountOf(expenseAccount(r)).name, r.note, who(r.created_by)]),
    },
    {
      name: 'Хуваарилалт',
      columns: [['Огноо', 'date', 12], ['Дүн', 'money', 16], ['Данс', 'text', 20], ['Хэн', 'text', 16]],
      rows: newest(bundle.transfers.map((r) => ({ ...r, date: localDay(r.created_at) }))).map((r) => [r.date, r.amount, accountOf(r.account).name, who(r.created_by)]),
    },
  ];
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const te = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const record = (sig, size, fields) => {
    const view = new DataView(new ArrayBuffer(size));
    view.setUint32(0, sig, true);
    for (const [at, bytes, value] of fields) (bytes === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true));
    return new Uint8Array(view.buffer);
  };
  for (const [path, text] of files) {
    const name = te.encode(path);
    const data = te.encode(text);
    const crc = crc32(data);
    // 0x0021 = 1980-01-01: zip-д огноо заавал хэрэгтэй
    parts.push(record(0x04034b50, 30, [[4, 2, 20], [12, 2, 0x21], [14, 4, crc], [18, 4, data.length], [22, 4, data.length], [26, 2, name.length]]), name, data);
    central.push(record(0x02014b50, 46, [[4, 2, 20], [6, 2, 20], [14, 2, 0x21], [16, 4, crc], [20, 4, data.length], [24, 4, data.length], [28, 2, name.length], [42, 4, offset]]), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, p) => a + p.length, 0);
  const all = [...parts, ...central, record(0x06054b50, 22, [[8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, offset]])];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

export function toXlsx(sheets) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${mime}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${pkg}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    // cellXfs-ийн дараалал STYLE-тай таарна
    ['xl/styles.xml', `${X}<styleSheet xmlns="${main}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="#,##0&quot;₮&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBE5AE"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color auto="1"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="165" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);
}

export function exportFile(bundle) {
  const day = localDay(bundle.exportedAt) || 'export';
  return {
    name: `bidnii-sanhuu-${day}.xlsx`,
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    data: toXlsx(exportSheets(bundle)),
  };
}

export function downloadFile(file) {
  const url = URL.createObjectURL(new Blob([file.data], { type: file.type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
