import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, live } from '../lib/db';
import { openTasksOn, scheduledOn } from '../lib/routines';
import { computeWeek } from '../lib/score';
import { onSyncStatus, type SyncStatus } from '../lib/sync';
import { addDays, fmtDate, round, sum, today } from '../lib/util';
import { Bar, Ring, toast, useTargets } from '../components/ui';
import { withTrend } from './Weight';

const greeting = () => {
  const h = new Date().getHours();
  return h < 6 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

export default function Dashboard() {
  const d = today();
  const t = useTargets();
  const [sync, setSync] = useState<SyncStatus>({ state: 'off' });
  useEffect(() => onSyncStatus(setSync), []);

  const data = useLiveQuery(async () => {
    const [routines, checks, tasks, food, weights, journal, yesterdayJ] = await Promise.all([
      db.routines.toArray(),
      db.checks.where('date').equals(d).toArray(),
      db.tasks.where('date').belowOrEqual(d).toArray(),
      db.foodLog.where('date').equals(d).toArray(),
      db.weights.where('date').above(addDays(d, -21)).toArray(),
      db.journal.get(`j-${d}`),
      db.journal.get(`j-${addDays(d, -1)}`),
    ]);
    const sched = live(routines).filter((r) => scheduledOn(r, d));
    const c = live(checks).filter((x) => !x.extra);
    const open = openTasksOn(live(tasks), d);
    const items = [
      ...sched.map((r) => ({ id: r.id, title: r.title, done: c.some((x) => x.routineId === r.id) })),
      ...open.map((x) => ({ id: x.id, title: x.title, done: x.doneDate === d })),
    ];
    const f = live(food);
    return {
      noRoutines: live(routines).length === 0,
      items,
      kcal: sum(f.map((x) => x.kcal)),
      protein: sum(f.map((x) => x.protein)),
      weight: withTrend(live(weights).sort((a, b) => a.date.localeCompare(b.date))).at(-1),
      journal: journal && !journal.deleted ? journal : null,
      focus: yesterdayJ && !yesterdayJ.deleted ? yesterdayJ.tomorrow : '',
    };
  }, [d]);
  const week = useLiveQuery(() => computeWeek(d, t), [d, t.kcal, t.protein]);

  if (!data) return null;
  const done = data.items.filter((i) => i.done).length;
  const next = data.items.filter((i) => !i.done).slice(0, 4);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{greeting()}</h1>
          <div className="sub">{fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
        <Link to="/settings" className="row small muted" title={sync.message ?? ''}>
          <span className={`sync-dot ${sync.state}`} />
          {sync.state === 'off' ? 'Local' : sync.state === 'syncing' ? 'Syncing' : sync.state === 'error' ? 'Sync error' : 'Synced'}
        </Link>
      </div>

      {data.noRoutines && <SetupCard />}

      {data.focus && (
        <div className="card" style={{ borderColor: '#2f4673', marginBottom: 12 }}>
          <div className="tile-label" style={{ color: 'var(--accent)' }}>Today's focus</div>
          <div style={{ marginTop: 2 }}>{data.focus}</div>
        </div>
      )}

      <Link to="/today" className="card link row">
        <Ring pct={data.items.length ? done / data.items.length : 0} label={`${done}/${data.items.length}`} />
        <div className="grow">
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Today</div>
          {next.length === 0 ? (
            <div className="muted small">{data.items.length ? 'Everything done. Well played.' : 'Nothing planned.'}</div>
          ) : (
            next.map((i) => <div key={i.id} className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>○ {i.title}</div>)
          )}
        </div>
      </Link>

      <div className="grid2" style={{ marginTop: 12 }}>
        <Link to="/food" className="card link">
          <div className="tile-label">Calories</div>
          <div className="tile-value">{round(data.kcal)} <small>/ {t.kcal}</small></div>
          <div style={{ marginTop: 8 }}><Bar value={data.kcal} max={t.kcal} /></div>
          <div className="small muted" style={{ marginTop: 10 }}>Protein {round(data.protein)} / {t.protein} g</div>
          <div style={{ marginTop: 6 }}><Bar value={data.protein} max={t.protein} kind="good" /></div>
        </Link>
        <Link to="/week" className="card link">
          <div className="tile-label">This week</div>
          <div className="tile-value">{week ? Math.round(week.score * 100) : 0}<small>%</small></div>
          <div style={{ marginTop: 8 }}><Bar value={week?.score ?? 0} max={1} kind="good" /></div>
          <div className="small muted" style={{ marginTop: 10 }}>
            {week ? `${week.rows.filter((r) => r.pct >= 1).length}/${week.rows.length} targets met` : ''}
          </div>
        </Link>
        <Link to="/weight" className="card link">
          <div className="tile-label">Weight, 7-day avg</div>
          <div className="tile-value">{data.weight ? data.weight.avg : '–'} <small>kg</small></div>
          <div className="small muted" style={{ marginTop: 6 }}>{data.weight?.date === d ? `Today ${data.weight.kg} kg` : 'Not weighed in today'}</div>
        </Link>
        <Link to="/journal" className="card link">
          <div className="tile-label">Journal</div>
          <div className="tile-value">{data.journal?.mood ?? '–'}<small>/10</small></div>
          <div className="small muted" style={{ marginTop: 6 }}>{data.journal ? 'Written today' : 'Five minutes tonight'}</div>
        </Link>
      </div>

      <div className="grid2" style={{ marginTop: 12, opacity: 0.5 }}>
        <div className="card"><div className="tile-label">Training</div><div className="small muted" style={{ marginTop: 4 }}>Next stage</div></div>
        <div className="card"><div className="tile-label">Finances</div><div className="small muted" style={{ marginTop: 4 }}>Coming after training</div></div>
      </div>
    </>
  );
}

function SetupCard() {
  return (
    <div className="card stack" style={{ borderColor: 'var(--accent-border)', marginBottom: 12 }}>
      <div style={{ fontWeight: 600 }}>Load your routines and targets</div>
      <div className="muted small">
        Pick your setup file (jonkers-setup.json). Once OneDrive is connected, your other devices get them through sync.
      </div>
      <input
        type="file"
        accept=".json,application/json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const { importJson } = await import('../lib/export');
            const n = await importJson(await f.text());
            toast(`Loaded ${n} items`);
          } catch (err) {
            toast(`Could not load: ${(err as Error).message}`);
          }
        }}
      />
    </div>
  );
}
