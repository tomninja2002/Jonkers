import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { autoCheck, db, live, save, type Journal } from '../lib/db';
import { addDays, fmtDate, isoWeek, today, weekday } from '../lib/util';
import { DateNav, Empty, Sheet, toast } from '../components/ui';

const MOOD_TAGS = ['Trained', 'Social', 'Outside', 'Productive', 'Ate well', 'Slept well', 'Slept badly', 'Stressed', 'Tired', 'Lonely', 'Grateful', 'Proud'];

const emptyEntry = (date: string): Journal => ({
  id: `j-${date}`,
  date,
  tags: [],
  good: ['', '', ''],
  grateful: '',
  free: '',
  tomorrow: '',
  kind: 'daily',
  updatedAt: 0,
  deleted: 0,
});

export default function JournalPage() {
  const [date, setDate] = useState(today());
  const stored = useLiveQuery(() => db.journal.get(`j-${date}`), [date]);
  const history = useLiveQuery(async () => live(await db.journal.orderBy('date').reverse().limit(120).toArray()), []) ?? [];
  const [e, setE] = useState<Journal>(emptyEntry(date));
  const [dirty, setDirty] = useState(false);
  const [review, setReview] = useState(false);
  const [view, setView] = useState<Journal | null>(null);

  useEffect(() => {
    if (!dirty) setE(stored && !stored.deleted ? { ...emptyEntry(date), ...stored } : emptyEntry(date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, date]);

  const upd = (p: Partial<Journal>) => {
    setE({ ...e, ...p });
    setDirty(true);
  };
  const submit = async () => {
    await save(db.journal, { ...e, id: `j-${date}`, date, kind: 'daily' });
    await autoCheck('journal', date);
    setDirty(false);
    toast('Entry saved');
  };
  const hard = e.mood != null && e.mood <= 4;
  const chart = history
    .filter((h) => h.kind !== 'weekly' && h.mood != null && h.date >= addDays(today(), -60))
    .map((h) => ({ date: h.date, mood: h.mood, energy: h.energy != null ? h.energy * 2 : null }))
    .reverse();

  return (
    <>
      <div className="topbar">
        <h1>Journal</h1>
        <DateNav date={date} setDate={(d) => { setDirty(false); setDate(d); }} />
      </div>

      {weekday(date) === 0 && (
        <button className="card link" style={{ width: '100%', textAlign: 'left', borderColor: '#2f4673' }} onClick={() => setReview(true)}>
          <div style={{ fontWeight: 600, color: 'var(--accent)' }}>Sunday review</div>
          <div className="muted small">Look back at the week and set next week's focus.</div>
        </button>
      )}

      <div className="card stack">
        <div>
          <div className="row spread small"><span>Mood</span><span className="muted">{e.mood ?? '–'}/10</span></div>
          <div className="scale" style={{ marginTop: 6 }}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={e.mood === n ? 'on' : ''} onClick={() => upd({ mood: n })}>{n}</button>
            ))}
          </div>
        </div>
        <div>
          <div className="row spread small"><span>Energy</span><span className="muted">{e.energy ?? '–'}/5</span></div>
          <div className="scale" style={{ marginTop: 6 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className={e.energy === n ? 'on' : ''} onClick={() => upd({ energy: n })}>{n}</button>
            ))}
          </div>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {MOOD_TAGS.map((t) => (
            <button key={t} className={`chip ${e.tags.includes(t) ? 'on' : ''}`} onClick={() => upd({ tags: e.tags.includes(t) ? e.tags.filter((x) => x !== t) : [...e.tags, t] })}>{t}</button>
          ))}
        </div>
      </div>

      <h2>Three good things</h2>
      <div className="card stack">
        <p className="muted small" style={{ margin: 0 }}>What went well today, and why did it happen? Small things count.</p>
        {[0, 1, 2].map((i) => (
          <input key={i} placeholder={`${i + 1}.`} value={e.good[i] ?? ''} onChange={(x) => { const g = [...e.good]; g[i] = x.target.value; upd({ good: g }); }} />
        ))}
      </div>

      <h2>Grateful for</h2>
      <div className="card"><input placeholder="One line" value={e.grateful} onChange={(x) => upd({ grateful: x.target.value })} /></div>

      {hard && (
        <>
          <h2>A harder day</h2>
          <div className="card stack">
            <p className="muted small" style={{ margin: 0 }}>What would you say to a friend who had this day? Write that to yourself.</p>
            <textarea value={e.compassion ?? ''} onChange={(x) => upd({ compassion: x.target.value })} />
          </div>
        </>
      )}

      <h2>Free write</h2>
      <div className="card">
        <textarea style={{ minHeight: 160 }} placeholder="Anything on your mind, in English or Dutch." value={e.free} onChange={(x) => upd({ free: x.target.value })} spellCheck />
      </div>

      <h2>Tomorrow</h2>
      <div className="card"><input placeholder="The one thing that matters most" value={e.tomorrow} onChange={(x) => upd({ tomorrow: x.target.value })} /></div>

      <div style={{ position: 'sticky', bottom: 'calc(var(--nav-h) + 12px + env(safe-area-inset-bottom))', marginTop: 16 }}>
        <button className="btn primary block" onClick={submit} disabled={!dirty}>{dirty ? 'Save entry' : stored ? 'Saved' : 'Save entry'}</button>
      </div>

      <h2>Mood, last 60 days</h2>
      <div className="card" style={{ height: 200 }}>
        {chart.length < 2 ? (
          <Empty>Your mood and energy chart appears after a few entries.</Empty>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#243046" />
              <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis domain={[0, 10]} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: '#111723', border: '1px solid #243046', borderRadius: 8 }} labelFormatter={(d) => fmtDate(String(d))} formatter={(v, n) => (n === 'Energy' ? [Number(v) / 2, 'Energy (1–5)'] : [v, n])} />
              <Line dataKey="mood" name="Mood" stroke="#8fa8d2" strokeWidth={2.5} dot={false} type="monotone" connectNulls />
              <Line dataKey="energy" name="Energy" stroke="#6b7385" strokeWidth={1.5} dot={false} type="monotone" connectNulls />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <h2>Past entries</h2>
      <div className="card">
        <ul className="list">
          {history.map((h) => (
            <li key={h.id} className="item" style={{ cursor: 'pointer' }} onClick={() => setView(h)}>
              <div className="title">
                <div>{h.kind === 'weekly' ? `Sunday review · ${h.date}` : fmtDate(h.date)}</div>
                <div className="faint small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.good.filter(Boolean)[0] || h.free || h.tomorrow}</div>
              </div>
              {h.mood != null && <span className="badge">{h.mood}/10</span>}
            </li>
          ))}
        </ul>
        {history.length === 0 && <Empty>No entries yet. Five minutes tonight is enough.</Empty>}
      </div>

      {review && <SundayReview date={date} onClose={() => setReview(false)} />}
      {view && <ViewEntry e={view} onClose={() => setView(null)} />}
    </>
  );
}

function ViewEntry({ e, onClose }: { e: Journal; onClose: () => void }) {
    return (
    <Sheet open onClose={onClose} title={e.kind === 'weekly' ? 'Sunday review' : fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long' })}>
      <div className="stack prewrap">
        {e.mood != null && <div className="muted">Mood {e.mood}/10{e.energy != null ? ` · Energy ${e.energy}/5` : ''}{e.tags.length ? ` · ${e.tags.join(', ')}` : ''}</div>}
        {e.good.some(Boolean) && <div><b>{e.kind === 'weekly' ? 'Wins' : 'Good things'}</b><br />{e.good.filter(Boolean).map((g) => `• ${g}`).join('\n')}</div>}
        {e.grateful && <div><b>Grateful</b><br />{e.grateful}</div>}
        {e.compassion && <div><b>To a friend</b><br />{e.compassion}</div>}
        {e.obstacles && <div><b>What got in the way</b><br />{e.obstacles}</div>}
        {e.change && <div><b>One change</b><br />{e.change}</div>}
        {e.bestSelf && <div><b>Best possible self</b><br />{e.bestSelf}</div>}
        {e.free && <div><b>Notes</b><br />{e.free}</div>}
        {e.tomorrow && <div><b>{e.kind === 'weekly' ? 'Next week focus' : 'Tomorrow'}</b><br />{e.tomorrow}</div>}
      </div>
    </Sheet>
  );
}

function SundayReview({ date, onClose }: { date: string; onClose: () => void }) {
  const id = `r-${isoWeek(date)}`;
  const stored = useLiveQuery(() => db.journal.get(id), [id]);
  const [r, setR] = useState<Record<string, string>>({ w1: '', w2: '', w3: '', obstacles: '', change: '', bestSelf: '', focus: '' });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (stored && !loaded) {
      const s = stored;
      setR({ w1: s.good[0] ?? '', w2: s.good[1] ?? '', w3: s.good[2] ?? '', obstacles: s.obstacles ?? '', change: s.change ?? '', bestSelf: s.bestSelf ?? '', focus: s.tomorrow ?? '' });
      setLoaded(true);
    }
  }, [stored, loaded]);
  const monthly = Number(date.slice(8, 10)) <= 7; // first Sunday of the month
  const f = (k: string) => ({ value: r[k], onChange: (e: { target: { value: string } }) => setR({ ...r, [k]: e.target.value }) });
  return (
    <Sheet open onClose={onClose} title="Sunday review">
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>Check your week's numbers on the Week page first, then answer briefly.</p>
        <div className="muted small">Three things you did well this week</div>
        <input placeholder="1." {...f('w1')} />
        <input placeholder="2." {...f('w2')} />
        <input placeholder="3." {...f('w3')} />
        <label className="field"><span>What got in the way?</span><textarea {...f('obstacles')} /></label>
        <label className="field"><span>One small change for next week</span><input {...f('change')} /></label>
        <label className="field">
          <span>Best possible self{monthly ? ' (first Sunday of the month)' : ' (optional)'}: your life a year from now if things go well</span>
          <textarea style={{ minHeight: monthly ? 140 : 70 }} {...f('bestSelf')} />
        </label>
        <label className="field"><span>Next week's focus: one to three priorities</span><textarea {...f('focus')} /></label>
        <button
          className="btn primary block"
          onClick={async () => {
            await save(db.journal, {
              id, date, kind: 'weekly', tags: [], good: [r.w1, r.w2, r.w3], grateful: '', free: '', tomorrow: r.focus,
              obstacles: r.obstacles, change: r.change, bestSelf: r.bestSelf,
            });
            toast('Review saved');
            onClose();
          }}
        >
          Save review
        </button>
      </div>
    </Sheet>
  );
}
