import type { Txn } from './db';

export const CATEGORIES = [
  'Rent',
  'Groceries',
  'Eating & going out',
  'Sport',
  'Insurance',
  'Health',
  'Personal care',
  'Clothing',
  'Transport',
  'Subscriptions',
  'Gifts',
  'Travel',
  'Home',
  'Hobbies & books',
  'Motorcycle',
  'Charity',
  'Other',
];
export const INCOME_CATEGORIES = ['Salary', 'Side income', 'Refund', 'Other income'];

const RULES: [RegExp, string][] = [
  [/huur|rent/i, 'Rent'],
  [/boodschap|grocer|supermarkt|albert|jumbo|lidl/i, 'Groceries'],
  [/uitgaan|restaurant|cafe|bar\b|milkshake|taart|eten|lunch|diner|koffie/i, 'Eating & going out'],
  [/sportschool|gym|boks|box|fitness/i, 'Sport'],
  [/tandarts|huisarts|apotheek|dokter|fysio/i, 'Health'],
  [/verzekering|insurance/i, 'Insurance'],
  [/verzorging|kapper|barber/i, 'Personal care'],
  [/kleding|cloth|schoen/i, 'Clothing'],
  [/reis|ov\b|trein|uber|taxi|swapfiets|fiets|benzine|parkeer|ns\b/i, 'Transport'],
  [/abonnement|subscription|anthropic|claude|revolut|spotify|netflix|icloud|premium/i, 'Subscriptions'],
  [/cadeau|verjaardag|gift|present/i, 'Gifts'],
  [/vlieg|hotel|vakantie|flight|airbnb|ijsland|iceland/i, 'Travel'],
  [/motor/i, 'Motorcycle'],
  [/goed doel|charity|donat/i, 'Charity'],
  [/game|gta|playstation|steam/i, 'Hobbies & books'],
  [/ikea|wc|weegschaal|naai|huis|meubel|action|hema|gamma/i, 'Home'],
  [/boek|book|bladmuziek|muziek|piano|hobby/i, 'Hobbies & books'],
];

export const guessCategory = (label: string) => RULES.find(([re]) => re.test(label))?.[1] ?? 'Other';

export interface RawRow {
  date: string;
  label: string;
  amount: number;
  regular: boolean;
}

type Cell = string | number | Date | null | undefined;

const toDate = (v: Cell): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'string') {
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(v);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    // Excel serial date
    return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  }
  return null;
};

/**
 * Parses a costs sheet: columns Date (only on the first row of a day), Category, Amount, Regular/One-off.
 * Columns to the right (pivot tables) are ignored.
 */
export function parseCostRows(rows: Cell[][]): RawRow[] {
  const out: RawRow[] = [];
  let current: string | null = null;
  // The table may not start in column A: find the "Datum"/"Date" header.
  const header = rows.find((r) => r.some((c) => /^(datum|date)$/i.test(String(c ?? '').trim())));
  const off = header ? header.findIndex((c) => /^(datum|date)$/i.test(String(c ?? '').trim())) : 0;
  for (const r of rows) {
    const [d, cat, amt, kind] = r.slice(off, off + 4);
    const date = toDate(d ?? null);
    if (date) current = date;
    if (!current || cat == null || cat === '' || /^categor/i.test(String(cat))) continue;
    const amount = typeof amt === 'number' ? amt : typeof amt === 'string' ? parseFloat(amt.replace(',', '.')) : NaN;
    if (!Number.isFinite(amount) || amount === 0) continue;
    out.push({ date: current, label: String(cat).trim(), amount: Math.round(amount * 100) / 100, regular: !/eenmalig|one/i.test(String(kind ?? '')) });
  }
  return out;
}

export async function parseCostWorkbook(file: File): Promise<RawRow[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const all: RawRow[] = [];
  for (const ws of wb.worksheets) {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: Cell[] = [];
      for (let c = 1; c <= 8; c++) {
        const v = row.getCell(c).value as unknown;
        if (v && typeof v === 'object' && !(v instanceof Date)) {
          const o = v as { result?: Cell; text?: Cell; richText?: { text: string }[] };
          vals.push(o.richText ? o.richText.map((t) => t.text).join('') : (o.result ?? o.text ?? null));
        } else vals.push(v as Cell);
      }
      rows.push(vals);
    });
    all.push(...parseCostRows(rows));
  }
  return all;
}

export const importKeyOf = (r: RawRow, n: number) => `${r.date}|${r.label.toLowerCase()}|${r.amount}|${n}`;

/** Fingerprints with a running count, so two identical purchases on one day both import. */
export function withKeys(rows: RawRow[]) {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${r.date}|${r.label.toLowerCase()}|${r.amount}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...r, key: importKeyOf(r, n) };
  });
}

export const monthOf = (d: string) => d.slice(0, 7);
export const eur = (n: number) => n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' });

export function spendByCategory(txns: Txn[]) {
  const m = new Map<string, number>();
  for (const t of txns) if (t.type === 'expense') m.set(t.category, (m.get(t.category) ?? 0) + t.amount);
  return m;
}
