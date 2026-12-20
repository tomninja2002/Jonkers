import { useState } from 'react';
import { db } from '../lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bar, Empty, Ring, useTargets } from '../components/ui';
import { computeWeek, scoreHistory } from '../lib/score';
import { addDays, fmtDate, isoWeek, round, today } from '../lib/util';
import { ResponsiveContainer, BarChart, Bar as RBar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function Week() {
  const [date, setDate] = useState(today());
  const targets = useTargets();
  // Re-run whenever routine checks or food change.
  const tick = useLiveQuery(async () => (await db.checks.orderBy('updatedAt').last())?.updatedAt ?? 0, []);
  const foodTick = useLiveQuery(async () => (await db.foodLog.orderBy('updatedAt').last())?.updatedAt ?? 0, []);
  const w = useLiveQuery(() => computeWeek(date, targets), [date, targets.kcal, targets.protein, tick, foodTick]);
  const hist = useLiveQuery(() => scoreHistory(8, date, targets), [date, targets.kcal, targets.protein, tick, foodTick]);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Week {isoWeek(date).split('W')[1]}</h1>
          {w && <div className="sub">{fmtDate(w.dates[0], { day: 'numeric', month: 'short' })} – {fmtDate(w.dates[6], { day: 'numeric', month: 'short' })}</div>}
        </div>
        <div className="row" style={{ gap: 4 }}>
          <button className="icon-btn" onClick={() => setDate(addDays(date, -7))} aria-label="Previous week">‹</button>
          <button className="btn ghost sm" onClick={() => setDate(today())}>This week</button>
          <button className="icon-btn" onClick={() => setDate(addDays(date, 7))} aria-label="Next week">›</button>
        </div>
      </div>
      {!w ? null : (
        <>
          <div className="card row">
            <Ring pct={w.score} />
            <div className="grow">
              <div style={{ fontWeight: 600 }}>Weekly score</div>
              <div className="muted small">Each target counts up to 100%. Catching up on the weekend counts fully, and there are no streaks to break.</div>
            </div>
          </div>

          <h2>Targets</h2>
          <div className="card">
            {w.rows.length === 0 && <Empty>No routines yet.</Empty>}
            <ul className="list">
              {w.rows.map((r) => (
                <li key={r.routine.id} className="item" style={{ display: 'block' }}>
                  <div className="row spread small">
                    <span>{r.routine.title}</span>
                    <span className="muted">
                      {r.done + r.rest}/{r.target}
                      {r.rest > 0 && ` (${r.rest} rest)`}
                    </span>
                  </div>
                  <div style={{ marginTop: 6 }}><Bar value={r.done + r.rest} max={r.target} kind="good" /></div>
                </li>
              ))}
              <li className="item" style={{ display: 'block' }}>
                <div className="row spread small"><span>Days on kcal target (±10%)</span><span className="muted">{w.nutrition.kcalDays}/7</span></div>
                <div style={{ marginTop: 6 }}><Bar value={w.nutrition.kcalDays} max={7} kind="good" /></div>
              </li>
              <li className="item" style={{ display: 'block' }}>
                <div className="row spread small"><span>Days on protein target</span><span className="muted">{w.nutrition.proteinDays}/7</span></div>
                <div style={{ marginTop: 6 }}><Bar value={w.nutrition.proteinDays} max={7} kind="good" /></div>
              </li>
            </ul>
            {w.nutrition.loggedDays > 0 && (
              <div className="muted small" style={{ marginTop: 8 }}>
                Average on logged days: {round(w.nutrition.avgKcal)} kcal, {round(w.nutrition.avgProtein)} g protein.
              </div>
            )}
          </div>

          <h2>Last 8 weeks</h2>
          <div className="card" style={{ height: 220 }}>
            {hist && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hist} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#243046" />
                  <XAxis dataKey="week" tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ background: '#111723', border: '1px solid #243046', borderRadius: 8 }} formatter={(v) => [`${v}%`, 'Score']} labelFormatter={(l) => `Week of ${l}`} />
                  <RBar dataKey="score" fill="#8fa8d2" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </>
      )}
    </>
  );
}
