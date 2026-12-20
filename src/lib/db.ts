import Dexie, { type Table } from 'dexie';
import { uid } from './util';

/** Every synced record carries these. deleted is 0/1 so it can be indexed. */
export interface Base {
  id: string;
  updatedAt: number;
  deleted: 0 | 1;
}

export interface Routine extends Base {
  title: string;
  /** Weekdays it is scheduled, 0 = Sunday. */
  days: number[];
  /** Times per week; defaults to days.length. */
  weeklyTarget?: number;
  /** Allows "rest" to count as done (training). */
  allowRest?: boolean;
  /** HH:MM, optional, for add-to-calendar. */
  time?: string;
  order: number;
  archived?: 0 | 1;
  /** Checked automatically when you log weight or save a journal entry. */
  autoFrom?: 'weight' | 'journal' | 'training';
}

export interface Check extends Base {
  date: string;
  routineId: string;
  status: 'done' | 'rest';
  /** True when logged as a catch-up rather than on a scheduled day. */
  extra?: boolean;
}

export interface Task extends Base {
  title: string;
  /** Planned date. Shown from this date until done (rollover). */
  date: string;
  time?: string;
  doneDate?: string;
  note?: string;
}

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface Food extends Base {
  name: string;
  brand?: string;
  barcode?: string;
  /** Values per 100 g (or 100 ml). */
  per100: Macros;
  /** Typical portion in grams. */
  portion?: number;
  source: 'off' | 'generic' | 'manual';
  lastUsed?: number;
}

export interface MealItem extends Macros {
  name: string;
  grams: number;
  foodId?: string;
}

export interface Meal extends Base {
  name: string;
  items: MealItem[];
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

export interface FoodEntry extends Base, Macros {
  date: string;
  slot: MealSlot;
  name: string;
  grams: number;
  foodId?: string;
}

export interface Weight extends Base {
  date: string;
  kg: number;
}

export interface Note extends Base {
  title: string;
  body: string;
  folder: string;
  tags: string[];
  pinned: 0 | 1;
  createdAt: number;
}

export interface Journal extends Base {
  date: string;
  mood?: number;
  energy?: number;
  tags: string[];
  good: string[];
  grateful: string;
  free: string;
  tomorrow: string;
  kind?: 'daily' | 'weekly';
  compassion?: string;
  obstacles?: string;
  change?: string;
  bestSelf?: string;
}

export interface Setting extends Base {
  value: unknown;
}

export interface SyncState {
  key: string;
  eTag?: string;
  lastSynced: number;
}


// ---- Training ----
export interface PlanRow {
  rotation: number;
  day: number;
  exercise: string;
  sets?: number;
  reps?: string;
  kg?: number;
  note?: string;
}

export interface Plan extends Base {
  name: string;
  startDate: string;
  dayNames: Record<number, string>;
  rotations: number;
  rows: PlanRow[];
}

export interface SetLog {
  kg?: number;
  reps?: number;
}

export interface ExerciseLog {
  name: string;
  target?: { sets?: number; reps?: string; kg?: number };
  sets: SetLog[];
  note?: string;
}

export interface Session extends Base {
  date: string;
  kind: 'gym' | 'boxing' | 'other';
  planId?: string;
  rotation?: number;
  day?: number;
  dayName?: string;
  exercises: ExerciseLog[];
  durationMin?: number;
  rpe?: number;
  note?: string;
  /** Imported history: date estimated from rotation and day. */
  estimated?: boolean;
}

// ---- Finances ----
export interface Txn extends Base {
  date: string;
  amount: number;
  type: 'expense' | 'income';
  category: string;
  regular: boolean;
  note?: string;
  source: 'manual' | 'import';
  /** Fingerprint used to skip rows already imported. */
  importKey?: string;
}

export interface Budget extends Base {
  category: string;
  monthly: number;
}

export interface SavingsGoal extends Base {
  name: string;
  target: number;
  saved: number;
  targetDate?: string;
}

export interface Investment extends Base {
  name: string;
  history: { date: string; value: number }[];
}

class JonkersDB extends Dexie {
  routines!: Table<Routine, string>;
  checks!: Table<Check, string>;
  tasks!: Table<Task, string>;
  foods!: Table<Food, string>;
  meals!: Table<Meal, string>;
  foodLog!: Table<FoodEntry, string>;
  weights!: Table<Weight, string>;
  notes!: Table<Note, string>;
  journal!: Table<Journal, string>;
  settings!: Table<Setting, string>;
  syncState!: Table<SyncState, string>;
  plans!: Table<Plan, string>;
  sessions!: Table<Session, string>;
  txns!: Table<Txn, string>;
  budgets!: Table<Budget, string>;
  goals!: Table<SavingsGoal, string>;
  investments!: Table<Investment, string>;

  constructor() {
    super('jonkers');
    this.version(1).stores({
      routines: 'id, updatedAt, deleted, order',
      checks: 'id, updatedAt, deleted, date, routineId, [date+routineId]',
      tasks: 'id, updatedAt, deleted, date, doneDate',
      foods: 'id, updatedAt, deleted, barcode, name, lastUsed',
      meals: 'id, updatedAt, deleted, name',
      foodLog: 'id, updatedAt, deleted, date',
      weights: 'id, updatedAt, deleted, date',
      notes: 'id, updatedAt, deleted, folder, pinned',
      journal: 'id, updatedAt, deleted, date',
      settings: 'id, updatedAt',
      syncState: 'key',
    });
    this.version(2).stores({
      plans: 'id, updatedAt, deleted, startDate',
      sessions: 'id, updatedAt, deleted, date',
      txns: 'id, updatedAt, deleted, date, importKey',
      budgets: 'id, updatedAt, deleted',
      goals: 'id, updatedAt, deleted',
      investments: 'id, updatedAt, deleted',
    });
  }
}

export const db = new JonkersDB();

/** Tables that are synced and exported, in export order. */
export const DATA_TABLES = [
  'routines',
  'checks',
  'tasks',
  'foodLog',
  'foods',
  'meals',
  'weights',
  'journal',
  'notes',
  'sessions',
  'plans',
  'txns',
  'budgets',
  'goals',
  'investments',
  'settings',
] as const;
export type DataTable = (typeof DATA_TABLES)[number];

export const tableOf = (name: DataTable) => db.table(name) as Table<Base & Record<string, unknown>, string>;

/** Change listeners (used by sync to schedule an upload). */
const listeners = new Set<() => void>();
export const onLocalChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const notify = () => listeners.forEach((fn) => fn());

type NewRecord<T extends Base> = Omit<T, 'id' | 'updatedAt' | 'deleted'> & Partial<Base>;

export async function save<T extends Base>(table: Table<T, string>, rec: NewRecord<T>): Promise<T> {
  const full = { ...rec, id: rec.id ?? uid(), updatedAt: Date.now(), deleted: 0 } as T;
  await table.put(full);
  notify();
  return full;
}

export async function patch<T extends Base>(table: Table<T, string>, id: string, changes: Partial<T>) {
  await table.update(id, { ...changes, updatedAt: Date.now() } as never);
  notify();
}

export async function remove<T extends Base>(table: Table<T, string>, id: string) {
  await table.update(id, { deleted: 1, updatedAt: Date.now() } as never);
  notify();
}

export const live = <T extends Base>(rows: T[]) => rows.filter((r) => !r.deleted);

// ---- Settings ----
export interface Targets extends Macros {
  weightGoal?: number;
}

export const DEFAULT_TARGETS: Targets = { kcal: 2500, protein: 150, carbs: 300, fat: 80 };

export async function getSetting<T>(id: string, fallback: T): Promise<T> {
  const s = await db.settings.get(id);
  return s && !s.deleted ? (s.value as T) : fallback;
}

export async function setSetting(id: string, value: unknown) {
  await save(db.settings, { id, value });
}

export const NOTE_FOLDERS = ['Inbox', 'Training', 'Work', 'Ideas', 'Finance', 'Personal'];

/** Ticks routines linked to an action (e.g. "Weigh in" when weight is logged). */
export async function autoCheck(kind: 'weight' | 'journal' | 'training', date: string) {
  const rs = live(await db.routines.toArray()).filter(
    (r) => !r.archived && (r.autoFrom === kind || (kind === 'training' && !r.autoFrom && r.allowRest)),
  );
  for (const r of rs) {
    const existing = live(await db.checks.where('[date+routineId]').equals([date, r.id]).toArray());
    if (!existing.length) await save(db.checks, { date, routineId: r.id, status: 'done' } as Check);
  }
}
