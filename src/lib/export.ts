import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { db, DATA_TABLES, tableOf, live, notify, type Base, type DataTable } from './db';
import { download, isoDate, sum, round } from './util';

const SHEET_NAMES: Record<DataTable, string> = {
  routines: 'Routines',
  checks: 'Routine checks',
  tasks: 'Tasks',
  foodLog: 'Food log',
  foods: 'My foods',
  meals: 'Saved meals',
  weights: 'Body weight',
  journal: 'Journal',
  notes: 'Notes',
  settings: 'Settings',
  sessions: 'Training sets',
  plans: 'Training plans',
  txns: 'Transactions',
  budgets: 'Budgets',
  goals: 'Savings goals',
  investments: 'Investments',
};

type Row = Record<string, string | number | boolean | null>;

function flatten(rec: Record<string, unknown>, prefix = ''): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(rec)) {
    if (k === 'deleted') continue;
    const key = prefix + k;
    if (v == null) out[key] = null;
    else if (Array.isArray(v)) out[key] = v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join('; ');
    else if (typeof v === 'object') Object.assign(out, flatten(v as Record<string, unknown>, key + '.'));
    else if (k === 'updatedAt' || k === 'createdAt' || k === 'lastUsed') out[key] = new Date(v as number).toISOString();
    else out[key] = v as string | number | boolean;
  }
  return out;
}

async function rowsFor(table: DataTable): Promise<Row[]> {
  const recs = live(await tableOf(table).toArray());
  if (table === 'sessions') {
    // One row per set: the shape you want for analysis.
    return (recs as unknown as import('./db').Session[]).flatMap((s): Row[] => {
      const base = { date: s.date, kind: s.kind, rotation: s.rotation ?? null, day: s.day ?? null, day_name: s.dayName ?? null, duration_min: s.durationMin ?? null, rpe: s.rpe ?? null, estimated_date: !!s.estimated };
      if (!s.exercises.length) return [{ ...base, exercise: null, set: null, kg: null, reps: null, note: s.note ?? null }];
      return s.exercises.flatMap((e) =>
        (e.sets.length ? e.sets : [{}]).map((set, i) => ({ ...base, exercise: e.name, set: i + 1, kg: set.kg ?? null, reps: set.reps ?? null, target_sets: e.target?.sets ?? null, target_reps: e.target?.reps ?? null, target_kg: e.target?.kg ?? null, note: e.note ?? null })),
      );
    });
  }
  if (table === 'plans') {
    return (recs as unknown as import('./db').Plan[]).flatMap((p) => p.rows.map((r) => ({ plan: p.name, start: p.startDate, rotation: r.rotation, day: r.day, day_name: p.dayNames[r.day] ?? '', exercise: r.exercise, sets: r.sets ?? null, reps: r.reps ?? null, kg: r.kg ?? null, note: r.note ?? null })));
  }
  if (table === 'investments') {
    return (recs as unknown as import('./db').Investment[]).flatMap((x) => x.history.map((h) => ({ name: x.name, date: h.date, value: h.value })));
  }
  if (table === 'checks') {
    const routines = new Map((await db.routines.toArray()).map((r) => [r.id, r.title]));
    return recs.map((r) => flatten({ ...r, routine: routines.get(r.routineId as string) ?? '' }));
  }
  return recs.map((r) => flatten(r));
}

/** One row per day: the table most people want for analysis. */
async function dailySummary(): Promise<Row[]> {
  const [food, weights, journal, checks] = await Promise.all([
    db.foodLog.toArray(),
    db.weights.toArray(),
    db.journal.toArray(),
    db.checks.toArray(),
  ]);
  const dates = new Set<string>();
  [food, weights, journal, checks].forEach((t) => live(t as Base[] as (Base & { date: string })[]).forEach((r) => dates.add(r.date)));
  return [...dates].sort().map((date) => {
    const f = live(food).filter((x) => x.date === date);
    const w = live(weights).find((x) => x.date === date);
    const j = live(journal).find((x) => x.date === date);
    const c = live(checks).filter((x) => x.date === date);
    return {
      date,
      kcal: round(sum(f.map((x) => x.kcal))),
      protein_g: round(sum(f.map((x) => x.protein)), 1),
      carbs_g: round(sum(f.map((x) => x.carbs)), 1),
      fat_g: round(sum(f.map((x) => x.fat)), 1),
      weight_kg: w?.kg ?? null,
      mood: j?.mood ?? null,
      energy: j?.energy ?? null,
      routines_done: c.filter((x) => x.status === 'done').length,
      rest_days: c.filter((x) => x.status === 'rest').length,
    };
  });
}

function addSheet(wb: ExcelJS.Workbook, name: string, rows: Row[]) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.min(40, Math.max(10, c.length + 2)) }));
  rows.forEach((r) => ws.addRow(r));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function buildWorkbook(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Jonkers';
  addSheet(wb, 'Daily summary', await dailySummary());
  for (const t of DATA_TABLES) addSheet(wb, SHEET_NAMES[t], await rowsFor(t));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

const csvCell = (v: unknown) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows: Row[]) => {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n');
};

export async function exportExcel() {
  download(`Jonkers-${isoDate()}.xlsx`, await buildWorkbook(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export async function buildCsvZip(): Promise<Blob> {
  const zip = new JSZip();
  zip.file('daily_summary.csv', toCsv(await dailySummary()));
  for (const t of DATA_TABLES) zip.file(`${t}.csv`, toCsv(await rowsFor(t)));
  return zip.generateAsync({ type: 'blob' });
}

export async function exportCsv() {
  download(`Jonkers-csv-${isoDate()}.zip`, await buildCsvZip(), 'application/zip');
}

export async function buildBackup(): Promise<string> {
  const data: Record<string, unknown[]> = {};
  for (const t of DATA_TABLES) data[t] = await tableOf(t).toArray();
  return JSON.stringify({ app: 'jonkers', version: 1, exportedAt: new Date().toISOString(), data });
}

export async function exportBackup() {
  download(`Jonkers-backup-${isoDate()}.json`, await buildBackup(), 'application/json');
}

/**
 * Restores a backup or a setup file. Records merge by id; the newer one wins.
 * A setup file may omit ids, updatedAt and deleted; they are filled in.
 */
export async function importJson(text: string): Promise<number> {
  const j = JSON.parse(text);
  const data = (j.data ?? j) as Record<string, Record<string, unknown>[]>;
  let n = 0;
  const now = Date.now();
  for (const t of DATA_TABLES) {
    const recs = data[t];
    if (!Array.isArray(recs)) continue;
    const table = tableOf(t);
    const prepared = recs.map((r, i) => ({
      ...r,
      id: (r.id as string) ?? `${t}-${i}-${now}`,
      updatedAt: (r.updatedAt as number) ?? now,
      deleted: (r.deleted as 0 | 1) ?? 0,
    })) as (Base & Record<string, unknown>)[];
    const existing = new Map((await table.bulkGet(prepared.map((r) => r.id))).filter(Boolean).map((r) => [r!.id, r!]));
    const newer = prepared.filter((r) => !existing.has(r.id) || r.updatedAt >= existing.get(r.id)!.updatedAt);
    await table.bulkPut(newer);
    n += newer.length;
  }
  notify();
  return n;
}
