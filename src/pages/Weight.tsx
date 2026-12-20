import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ResponsiveContainer, ComposedChart, Line, Scatter, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { autoCheck, db, live, remove, save, type Weight } from '../lib/db';
import { addDays, fmtDate, round, today } from '../lib/util';
import { Empty, toast } from '../components/ui';

/** 7-day trailing average for each logged day. */
export function withTrend(ws: Weight[]) {
  return ws.map((w) => {
    const from = addDays(w.date, -6);
    const win = ws.filter((x) => x.date >= from && x.date <= w.date);
    return { id: w.id, date: w.date, kg: w.kg, avg: round(win.reduce((a, x) => a + x.kg, 0) / win.length, 2) };
  });
}

export default function WeightPage() {
  const all = useLiveQuery(async () => live(await db.weights.orderBy('date').toArray()), []) ?? [];
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(today());
  const [range, setRange] = useState(90);
  const trend = withTrend(all);
  const shown = trend.filter((p) => p.date >= addDays(today(), -range));
  const last = trend.at(-1);
  const weekAgo = trend.filter((p) => p.date <= addDays(last?.date ?? today(), -7)).at(-1);

  const add = async () => {
    const v = Number(kg.replace(',', '.'));
    if (!v) return;
    await save(db.weights, { id: `w-${date}`, date, kg: v } as Weight);
    await autoCheck('weight', date);
    setKg('');
    toast(`Saved ${v} kg`);
  };

  return (
    <>
      <div className="topbar"><h1>Body weight</h1></div>
      <form className="card row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 160 }} />
        <input inputMode="decimal" placeholder="kg" value={kg} onChange={(e) => setKg(e.target.value)} />
        <button className="btn primary">Save</button>
      </form>

      {last && (
        <div className="grid2" style={{ marginTop: 12 }}>
          <div className="card">
            <div className="tile-label">7-day average</div>
            <div className="tile-value">{last.avg} <small>kg</small></div>
          </div>
          <div className="card">
            <div className="tile-label">vs a week ago</div>
            <div className="tile-value">
              {weekAgo ? `${last.avg - weekAgo.avg >= 0 ? '+' : ''}${round(last.avg - weekAgo.avg, 2)}` : '–'} <small>kg</small>
            </div>
          </div>
        </div>
      )}

      <h2 className="row spread">
        <span>Trend</span>
        <span className="row" style={{ gap: 4 }}>
          {[30, 90, 365].map((r) => <button key={r} className={`chip ${range === r ? 'on' : ''}`} onClick={() => setRange(r)}>{r === 365 ? '1y' : `${r}d`}</button>)}
        </span>
      </h2>
      <div className="card" style={{ height: 240 }}>
        {shown.length < 2 ? (
          <Empty>Log a few mornings to see the trend. The line is the 7-day average, which smooths out water and food swings.</Empty>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={shown} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#243046" />
              <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis domain={['dataMin - 1', 'dataMax + 1']} tickLine={false} axisLine={false} tickFormatter={(v) => round(v, 1).toString()} />
              <Tooltip contentStyle={{ background: '#111723', border: '1px solid #243046', borderRadius: 8 }} labelFormatter={(d) => fmtDate(String(d))} />
              <Scatter dataKey="kg" name="Weight" fill="#5d6779" />
              <Line dataKey="avg" name="7-day avg" stroke="#d6a935" strokeWidth={2.5} dot={false} type="monotone" />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <h2>History</h2>
      <div className="card">
        <ul className="list">
          {[...trend].reverse().slice(0, 60).map((p) => (
            <li key={p.date} className="item">
              <span className="title">{fmtDate(p.date)}</span>
              <span>{p.kg} kg</span>
              <span className="faint small" style={{ width: 70, textAlign: 'right' }}>avg {p.avg}</span>
              <button className="icon-btn" onClick={() => remove(db.weights, p.id)} aria-label="Delete">✕</button>
            </li>
          ))}
        </ul>
        {trend.length === 0 && <Empty>No weigh-ins yet.</Empty>}
      </div>
    </>
  );
}
