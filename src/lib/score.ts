import { db, live, type Targets } from './db';
import { weekProgress, weekScore, type RoutineWeek } from './routines';
import { addDays, sum, weekDates } from './util';

export interface NutritionWeek {
  kcalDays: number;
  proteinDays: number;
  loggedDays: number;
  avgKcal: number;
  avgProtein: number;
}

export interface WeekResult {
  start: string;
  dates: string[];
  rows: RoutineWeek[];
  nutrition: NutritionWeek;
  score: number;
}

/** kcal within ±10% of target, protein at least 95% of target. */
export const kcalOk = (kcal: number, t: Targets) => kcal >= t.kcal * 0.9 && kcal <= t.kcal * 1.1;
export const proteinOk = (p: number, t: Targets) => p >= t.protein * 0.95;

export async function computeWeek(anyDate: string, targets: Targets): Promise<WeekResult> {
  const dates = weekDates(anyDate);
  const [routines, checks, food] = await Promise.all([
    db.routines.toArray(),
    db.checks.where('date').between(dates[0], dates[6], true, true).toArray(),
    db.foodLog.where('date').between(dates[0], dates[6], true, true).toArray(),
  ]);
  const rows = weekProgress(live(routines).sort((a, b) => a.order - b.order), live(checks), dates);
  const perDay = dates.map((d) => {
    const f = live(food).filter((x) => x.date === d);
    return { n: f.length, kcal: sum(f.map((x) => x.kcal)), protein: sum(f.map((x) => x.protein)) };
  });
  const logged = perDay.filter((d) => d.n > 0);
  const nutrition: NutritionWeek = {
    kcalDays: perDay.filter((d) => d.n && kcalOk(d.kcal, targets)).length,
    proteinDays: perDay.filter((d) => d.n && proteinOk(d.protein, targets)).length,
    loggedDays: logged.length,
    avgKcal: logged.length ? sum(logged.map((d) => d.kcal)) / logged.length : 0,
    avgProtein: logged.length ? sum(logged.map((d) => d.protein)) / logged.length : 0,
  };
  const all = [...rows.map((r) => r.pct), Math.min(1, nutrition.kcalDays / 7), Math.min(1, nutrition.proteinDays / 7)];
  const score = rows.length ? sum(all) / all.length : weekScore(rows);
  return { start: dates[0], dates, rows, nutrition, score };
}

export async function scoreHistory(weeks: number, fromDate: string, targets: Targets) {
  const out: { week: string; score: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const w = await computeWeek(addDays(fromDate, -7 * i), targets);
    out.push({ week: w.start.slice(5), score: Math.round(w.score * 100) });
  }
  return out;
}
