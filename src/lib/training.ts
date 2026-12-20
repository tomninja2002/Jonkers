import type { ExerciseLog, Plan, PlanRow, Session, SetLog } from './db';
import { addDays } from './util';

/** Days in the 8-day rotation: 3 on, rest, 3 on, rest. Offsets from the rotation start. */
export const DAY_OFFSET: Record<number, number> = { 1: 0, 2: 1, 3: 2, 4: 4, 5: 5, 6: 6 };
export const ROTATION_LENGTH = 8;

const DAY_EN: [RegExp, string][] = [
  [/benen a/i, 'Legs A'],
  [/benen b/i, 'Legs B'],
  [/borst\s*&\s*rug/i, 'Chest & Back'],
  [/schouders\s*&\s*armen/i, 'Shoulders & Arms'],
  [/push/i, 'Push'],
  [/pull/i, 'Pull'],
];
export const dayNameEn = (s: string) => DAY_EN.find(([re]) => re.test(s))?.[1] ?? s.replace(/^dag\s*\d+\s*[—-]\s*/i, '').trim();

/** Exercise key for progress across blocks: "Back squat — zwaar" and "Back squat" match. */
export const exerciseKey = (name: string) => name.split(/\s+[—–-]\s+/)[0].trim().toLowerCase();

const num = (v: unknown): number | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace(',', '.'));
    return Number.isFinite(n) && /^\s*\d+([.,]\d+)?\s*(kg)?\s*$/i.test(v) ? n : undefined;
  }
  return undefined;
};

/**
 * Parses the "reps achieved" cell. Excel turned "6,6" into 6.6 and "10,10" into 10.1,
 * so a decimal is read as two sets.
 */
export function parseReps(v: unknown): number[] | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return [v];
    const [a, b] = String(v).split('.');
    const first = Number(a);
    let second = Number(b);
    if (b.length === 1 && first >= 10 && second <= 2) second *= 10; // 10.1 -> 10,10
    return [first, second];
  }
  const parts = String(v).split(/[,/\s]+/).map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0 && x < 100);
  return parts.length ? parts : null;
}

export interface ParsedBlock {
  plan: Omit<Plan, 'id' | 'updatedAt' | 'deleted'>;
  sessions: Omit<Session, 'id' | 'updatedAt' | 'deleted'>[];
}

type Cell = string | number | null | undefined;

/** Parses a "Programma" sheet (columns: rotation/week, day, exercise, sets, reps, index, target kg, achieved kg, achieved reps, notes). */
export function parseProgramRows(rows: Cell[][], name: string, startDate: string): ParsedBlock {
  const planRows: PlanRow[] = [];
  const dayNames: Record<number, string> = {};
  const logs = new Map<string, { rotation: number; day: number; exercises: ExerciseLog[] }>();

  for (const r of rows) {
    const [rot, dayCell, ex, sets, reps, , target, gotKg, gotReps, note] = r;
    const rm = /(?:rotatie|week)\s*(\d+)/i.exec(String(rot ?? ''));
    const dm = /dag\s*(\d)/i.exec(String(dayCell ?? ''));
    if (!rm || !dm || !ex) continue;
    const rotation = Number(rm[1]);
    const day = Number(dm[1]);
    dayNames[day] ??= dayNameEn(String(dayCell));
    const exercise = String(ex).trim();
    const nSets = num(sets);
    const repsStr = reps == null ? undefined : String(reps).replace(/\.0$/, '');
    planRows.push({ rotation, day, exercise, sets: nSets, reps: repsStr === '—' ? undefined : repsStr, kg: num(target), note: note ? String(note) : undefined });

    // History: anything in "achieved" becomes a logged exercise.
    const kg = num(gotKg);
    const repList = parseReps(gotReps);
    const textKg = gotKg != null && kg === undefined ? String(gotKg) : '';
    const textReps = gotReps != null && !repList ? String(gotReps) : '';
    if (kg === undefined && !repList && !textKg && !textReps) continue;
    const key = `${rotation}-${day}`;
    if (!logs.has(key)) logs.set(key, { rotation, day, exercises: [] });
    const setsLogged: SetLog[] = repList ? repList.map((n) => ({ kg, reps: n })) : kg !== undefined ? [{ kg }] : [];
    logs.get(key)!.exercises.push({
      name: exercise,
      target: { sets: nSets, reps: repsStr, kg: num(target) },
      sets: setsLogged,
      note: [textKg, textReps].filter(Boolean).join(' · ') || undefined,
    });
  }

  const rotations = Math.max(0, ...planRows.map((p) => p.rotation));
  const sessions = [...logs.values()].map((l) => ({
    date: addDays(startDate, (l.rotation - 1) * ROTATION_LENGTH + DAY_OFFSET[l.day]),
    kind: 'gym' as const,
    rotation: l.rotation,
    day: l.day,
    dayName: dayNames[l.day],
    exercises: l.exercises,
    estimated: true,
  }));
  return { plan: { name, startDate, dayNames, rotations, rows: planRows }, sessions };
}

/** Reads the Programma sheet from an uploaded workbook (browser). */
export async function parseWorkbook(file: File, name: string, startDate: string): Promise<ParsedBlock> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets.find((w) => /programma|program/i.test(w.name)) ?? wb.worksheets[0];
  const rows: Cell[][] = [];
  ws.eachRow((row) => {
    const vals = (row.values as unknown[]).slice(1).map((v) => {
      if (v && typeof v === 'object') {
        const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
        if (o.richText) return o.richText.map((t) => t.text).join('');
        return (o.result ?? o.text ?? null) as Cell;
      }
      return v as Cell;
    });
    rows.push(vals);
  });
  return parseProgramRows(rows, name, startDate);
}

/** Guesses the start date from a file name like "Trainingsschema start 24-11-2026.xlsx". */
export function startFromFilename(n: string): string | null {
  const m = /(\d{1,2})[-_.](\d{1,2})[-_.](\d{4})/.exec(n);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** Next session in the rotation after the last logged gym session of a plan. */
export function nextInRotation(plan: Plan, last?: Session): { rotation: number; day: number; restDue: boolean } {
  if (!last || last.rotation == null || last.day == null) return { rotation: 1, day: 1, restDue: false };
  const days = Object.keys(plan.dayNames).map(Number).sort((a, b) => a - b);
  const maxDay = days.at(-1) ?? 6;
  let { rotation, day } = { rotation: last.rotation, day: last.day + 1 };
  if (day > maxDay) {
    rotation += 1;
    day = days[0] ?? 1;
  }
  return { rotation: Math.min(rotation, plan.rotations || rotation), day, restDue: last.day === 3 || last.day === maxDay };
}

/** Epley-style estimate; k = 30 is standard Epley. */
export const est1RM = (kg: number, reps: number, k = 30) => kg * (1 + reps / k);
