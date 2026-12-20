import type { Check, Routine, Task } from './db';
import { weekday } from './util';

export const targetOf = (r: Routine) => r.weeklyTarget ?? r.days.length;

export const scheduledOn = (r: Routine, date: string) => !r.archived && r.days.includes(weekday(date));

export interface RoutineWeek {
  routine: Routine;
  target: number;
  done: number;
  rest: number;
  pct: number;
}

/** Weekly progress: every check in the week counts, wherever it happened (catch-up friendly). */
export function weekProgress(routines: Routine[], checks: Check[], dates: string[]): RoutineWeek[] {
  const inWeek = new Set(dates);
  return routines
    .filter((r) => !r.archived && targetOf(r) > 0)
    .map((r) => {
      const mine = checks.filter((c) => c.routineId === r.id && inWeek.has(c.date) && !c.deleted);
      const done = mine.filter((c) => c.status === 'done').length;
      const rest = r.allowRest ? mine.filter((c) => c.status === 'rest').length : 0;
      const target = targetOf(r);
      return { routine: r, target, done, rest, pct: Math.min(1, (done + rest) / target) };
    });
}

export const weekScore = (rows: RoutineWeek[]) =>
  rows.length ? rows.reduce((a, r) => a + r.pct, 0) / rows.length : 0;

/** One-off tasks visible on a date: planned on/before it and not done before it. */
export const openTasksOn = (tasks: Task[], date: string) =>
  tasks.filter((t) => !t.deleted && t.date <= date && (!t.doneDate || t.doneDate >= date));

/** Builds an .ics file for a timed task or routine so the phone calendar reminds you. */
export function icsFor(title: string, date: string, time = '09:00', minutes = 60, weeklyDays?: number[]) {
  const [h, m] = time.split(':').map(Number);
  const start = date.replace(/-/g, '') + 'T' + String(h).padStart(2, '0') + String(m).padStart(2, '0') + '00';
  const endD = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), h, m + minutes);
  const p = (n: number) => String(n).padStart(2, '0');
  const end = `${endD.getFullYear()}${p(endD.getMonth() + 1)}${p(endD.getDate())}T${p(endD.getHours())}${p(endD.getMinutes())}00`;
  const byday = weeklyDays?.length
    ? `RRULE:FREQ=WEEKLY;BYDAY=${weeklyDays.map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',')}\r\n`
    : '';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jonkers//EN',
    'BEGIN:VEVENT',
    `UID:${Date.now()}@jonkers`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    byday.trim(),
    `SUMMARY:${title.replace(/[,;]/g, ' ')}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${title.replace(/[,;]/g, ' ')}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
}
