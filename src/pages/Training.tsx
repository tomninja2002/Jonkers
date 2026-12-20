import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ResponsiveContainer, ComposedChart, Line, Scatter, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { autoCheck, db, live, remove, save, type ExerciseLog, type Plan, type Session } from '../lib/db';
import { est1RM, exerciseKey, nextInRotation, parseWorkbook, startFromFilename } from '../lib/training';
import { fmtDate, round, today } from '../lib/util';
import { Empty, Sheet, toast } from '../components/ui';

type Tab = 'log' | 'progress' | 'plans';

export default function Training() {
  const [tab, setTab] = useState<Tab>('log');
  const plans = useLiveQuery(async () => live(await db.plans.orderBy('startDate').reverse().toArray()), []) ?? [];
  const sessions = useLiveQuery(async () => live(await db.sessions.orderBy('date').reverse().toArray()), []) ?? [];
  return (
    <>
      <div className="topbar"><h1>Training</h1></div>
      <div className="tabs">
        {(['log', 'progress', 'plans'] as Tab[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {{ log: 'Log', progress: 'Progress', plans: 'Blocks' }[t]}
          </button>
        ))}
      </div>
      {tab === 'log' && <LogTab plans={plans} sessions={sessions} goPlans={() => setTab('plans')} />}
      {tab === 'progress' && <ProgressTab sessions={sessions} />}
      {tab === 'plans' && <PlansTab plans={plans} sessions={sessions} />}
    </>
  );
}

const sessionTitle = (s: Session, plans: Plan[]) =>
  s.kind === 'boxing'
    ? 'Boxing'
    : s.kind === 'other'
      ? s.note || 'Training'
      : `${s.dayName ?? `Day ${s.day}`}${s.rotation ? ` · R${s.rotation}` : ''}${plans.length > 1 && s.planId && s.planId !== plans[0].id ? ' · earlier block' : ''}`;

function LogTab({ plans, sessions, goPlans }: { plans: Plan[]; sessions: Session[]; goPlans: () => void }) {
  const plan = plans[0];
  const last = plan ? sessions.find((s) => s.planId === plan.id && s.kind === 'gym') : undefined;
  const next = plan ? nextInRotation(plan, last) : null;
  const [pick, setPick] = useState<{ rotation: number; day: number } | null>(null);
  const [open, setOpen] = useState<Session | 'new' | 'boxing' | null>(null);
  const [choose, setChoose] = useState(false);
  const target = pick ?? next;

  return (
    <>
      {!plan ? (
        <div className="card stack">
          <div style={{ fontWeight: 600 }}>No training block yet</div>
          <div className="muted small">Upload your current Excel schema under Blocks. Your logged history comes along with it.</div>
          <button className="btn primary" onClick={goPlans}>Go to Blocks</button>
        </div>
      ) : (
        target && (
          <div className="card stack">
            <div className="tile-label">{pick ? 'Selected' : 'Next up'}</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 650 }}>
              Day {target.day} · {plan.dayNames[target.day]}
            </div>
            <div className="muted small">
              {plan.name} · rotation {target.rotation} of {plan.rotations}
              {!pick && next?.restDue && last?.date === today() ? ' · rest day due after today' : ''}
              {!pick && last ? ` · last: ${fmtDate(last.date)} (Day ${last.day})` : ''}
            </div>
            <div className="row wrap">
              <button className="btn primary" onClick={() => setOpen('new')}>Start session</button>
              <button className="btn" onClick={() => setChoose(true)}>Pick another day</button>
              <button className="btn ghost" onClick={() => setOpen('boxing')}>Log boxing</button>
            </div>
          </div>
        )
      )}
      {!plan && (
        <button className="btn block" style={{ marginTop: 10 }} onClick={() => setOpen('boxing')}>Log boxing</button>
      )}

      <h2>Recent sessions</h2>
      <div className="card">
        <ul className="list">
          {sessions.slice(0, 40).map((s) => (
            <li key={s.id} className="item" style={{ cursor: 'pointer' }} onClick={() => setOpen(s)}>
              <div className="title">
                <div>{sessionTitle(s, plans)}</div>
                <div className="faint small">
                  {fmtDate(s.date)}
                  {s.estimated ? ' (approx. date)' : ''}
                  {s.kind === 'gym' ? ` · ${s.exercises.filter((e) => e.sets.length).length} exercises` : ''}
                  {s.durationMin ? ` · ${s.durationMin} min` : ''}
                </div>
              </div>
              <span className="faint">›</span>
            </li>
          ))}
        </ul>
        {sessions.length === 0 && <Empty>No sessions yet.</Empty>}
      </div>

      {choose && plan && (
        <Sheet open onClose={() => setChoose(false)} title="Pick a session">
          <PickDay plan={plan} initial={target ?? { rotation: 1, day: 1 }} onPick={(p) => { setPick(p); setChoose(false); }} />
        </Sheet>
      )}
      {open === 'boxing' && <BoxingForm onClose={() => setOpen(null)} />}
      {open === 'new' && plan && target && (
        <SessionForm plan={plan} rotation={target.rotation} day={target.day} history={sessions} onClose={() => { setOpen(null); setPick(null); }} />
      )}
      {open && typeof open === 'object' && (open.kind === 'boxing' ? (
        <BoxingForm s={open} onClose={() => setOpen(null)} />
      ) : (
        <SessionForm existing={open} plan={plans.find((p) => p.id === open.planId)} rotation={open.rotation ?? 1} day={open.day ?? 1} history={sessions} onClose={() => setOpen(null)} />
      ))}
    </>
  );
}

function PickDay({ plan, initial, onPick }: { plan: Plan; initial: { rotation: number; day: number }; onPick: (p: { rotation: number; day: number }) => void }) {
  const [rotation, setRotation] = useState(initial.rotation);
  const days = Object.keys(plan.dayNames).map(Number).sort();
  return (
    <div className="stack">
      <label className="field">
        <span>Rotation</span>
        <select value={rotation} onChange={(e) => setRotation(Number(e.target.value))}>
          {Array.from({ length: plan.rotations }, (_, i) => i + 1).map((r) => <option key={r} value={r}>Rotation {r}</option>)}
        </select>
      </label>
      <ul className="list">
        {days.map((d) => (
          <li key={d} className="item" style={{ cursor: 'pointer' }} onClick={() => onPick({ rotation, day: d })}>
            <span className="title">Day {d} · {plan.dayNames[d]}</span>
            <span className="faint">›</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Last logged sets for an exercise (by name across blocks). */
function lastFor(name: string, history: Session[], excludeId?: string) {
  const key = exerciseKey(name);
  for (const s of history) {
    if (s.id === excludeId) continue;
    const e = s.exercises.find((x) => exerciseKey(x.name) === key && x.sets.some((y) => y.reps || y.kg));
    if (e) return { date: s.date, e };
  }
  return null;
}

const fmtSets = (e: ExerciseLog) => {
  const kgs = [...new Set(e.sets.map((s) => s.kg).filter((x) => x != null))];
  const reps = e.sets.map((s) => s.reps ?? '–').join(',');
  return kgs.length === 1 ? `${kgs[0]} kg × ${reps}` : e.sets.map((s) => `${s.kg ?? '–'}×${s.reps ?? '–'}`).join(', ');
};

function SessionForm({ plan, rotation, day, history, existing, onClose }: { plan?: Plan; rotation: number; day: number; history: Session[]; existing?: Session; onClose: () => void }) {
  const initial = useMemo<ExerciseLog[]>(() => {
    if (existing) return existing.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) }));
    const rows = plan?.rows.filter((r) => r.rotation === rotation && r.day === day) ?? [];
    return rows.map((r) => {
      const prev = lastFor(r.exercise, history);
      const n = r.sets && r.sets > 0 && r.sets < 10 ? r.sets : 3;
      const kg = r.kg ?? prev?.e.sets.find((s) => s.kg != null)?.kg;
      return { name: r.exercise, target: { sets: r.sets, reps: r.reps, kg: r.kg }, sets: Array.from({ length: n }, () => ({ kg })), note: undefined };
    });
  }, [existing, plan, rotation, day, history]);
  const [ex, setEx] = useState<ExerciseLog[]>(initial);
  const [date, setDate] = useState(existing?.date ?? today());
  const [note, setNote] = useState(existing?.note ?? '');
  const [newEx, setNewEx] = useState('');

  const upd = (i: number, fn: (e: ExerciseLog) => ExerciseLog) => setEx(ex.map((e, j) => (j === i ? fn(e) : e)));
  const n = (v: string) => (v === '' ? undefined : Number(v.replace(',', '.')));

  const submit = async () => {
    const cleaned = ex.map((e) => ({ ...e, sets: e.sets.filter((s) => s.reps != null) }));
    await save(db.sessions, {
      ...(existing ?? {}),
      id: existing?.id,
      date,
      kind: 'gym',
      planId: existing?.planId ?? plan?.id,
      rotation: existing?.rotation ?? rotation,
      day: existing?.day ?? day,
      dayName: existing?.dayName ?? plan?.dayNames[day],
      exercises: cleaned,
      note: note || undefined,
      estimated: existing && date === existing.date ? existing.estimated : false,
    } as Session);
    await autoCheck('training', date);
    toast('Session saved');
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={`Day ${existing?.day ?? day} · ${existing?.dayName ?? plan?.dayNames[day] ?? ''} · R${existing?.rotation ?? rotation}`}>
      <div className="stack">
        <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <p className="faint small" style={{ margin: 0 }}>Fill in reps for the sets you did. Sets without reps are left out.</p>
        {ex.map((e, i) => {
          const prev = lastFor(e.name, history, existing?.id);
          return (
            <div key={i} className="card" style={{ background: 'var(--bg)' }}>
              <div className="row spread">
                <b style={{ fontSize: '.95rem' }}>{e.name}</b>
                <button className="icon-btn" onClick={() => setEx(ex.filter((_, j) => j !== i))} aria-label="Remove exercise">✕</button>
              </div>
              <div className="faint small">
                {e.target && (e.target.sets || e.target.reps) ? `Target ${e.target.sets ?? '?'} × ${e.target.reps ?? '?'}${e.target.kg ? ` @ ${e.target.kg} kg` : ''}` : ''}
                {prev ? ` · Last (${fmtDate(prev.date, { day: 'numeric', month: 'short' })}): ${fmtSets(prev.e)}` : ''}
              </div>
              <div style={{ marginTop: 8 }}>
                {e.sets.map((s, k) => (
                  <div key={k} className="row" style={{ marginBottom: 6 }}>
                    <span className="faint small" style={{ width: 18 }}>{k + 1}</span>
                    <input inputMode="decimal" placeholder="kg" value={s.kg ?? ''} onChange={(x) => upd(i, (e) => ({ ...e, sets: e.sets.map((y, m) => (m === k ? { ...y, kg: n(x.target.value) } : y)) }))} />
                    <input inputMode="numeric" placeholder={`reps${e.target?.reps ? ` (${e.target.reps})` : ''}`} value={s.reps ?? ''} onChange={(x) => upd(i, (e) => ({ ...e, sets: e.sets.map((y, m) => (m === k ? { ...y, reps: n(x.target.value) } : y)) }))} />
                    <button className="icon-btn" onClick={() => upd(i, (e) => ({ ...e, sets: e.sets.filter((_, m) => m !== k) }))} aria-label="Remove set">−</button>
                  </div>
                ))}
                <div className="row">
                  <button className="btn sm ghost" onClick={() => upd(i, (e) => ({ ...e, sets: [...e.sets, { kg: e.sets.at(-1)?.kg }] }))}>+ Set</button>
                  <input placeholder="Note (e.g. did leg extension)" value={e.note ?? ''} onChange={(x) => upd(i, (e) => ({ ...e, note: x.target.value || undefined }))} />
                </div>
              </div>
            </div>
          );
        })}
        <form className="row" onSubmit={(x) => { x.preventDefault(); if (newEx.trim()) { setEx([...ex, { name: newEx.trim(), sets: [{}, {}, {}] }]); setNewEx(''); } }}>
          <input placeholder="Add an exercise" value={newEx} onChange={(x) => setNewEx(x.target.value)} />
          <button className="btn">Add</button>
        </form>
        <label className="field"><span>Session note</span><textarea value={note} onChange={(x) => setNote(x.target.value)} /></label>
        <div className="row wrap">
          <button className="btn primary" onClick={submit}>Save session</button>
          {existing && <button className="btn ghost danger" onClick={async () => { await remove(db.sessions, existing.id); onClose(); }}>Delete</button>}
        </div>
      </div>
    </Sheet>
  );
}

function BoxingForm({ s, onClose }: { s?: Session; onClose: () => void }) {
  const [date, setDate] = useState(s?.date ?? today());
  const [mins, setMins] = useState(String(s?.durationMin ?? 60));
  const [rpe, setRpe] = useState<number | undefined>(s?.rpe);
  const [note, setNote] = useState(s?.note ?? '');
  return (
    <Sheet open onClose={onClose} title="Boxing">
      <div className="stack">
        <div className="grid2">
          <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field"><span>Minutes</span><input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        </div>
        <div>
          <div className="muted small" style={{ marginBottom: 6 }}>Effort (1 easy – 10 max)</div>
          <div className="scale">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} className={rpe === n ? 'on' : ''} onClick={() => setRpe(n)}>{n}</button>)}
          </div>
        </div>
        <label className="field"><span>Note</span><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Sparring, pads, technique…" /></label>
        <div className="row">
          <button
            className="btn primary"
            onClick={async () => {
              await save(db.sessions, { id: s?.id, date, kind: 'boxing', exercises: [], durationMin: Number(mins) || undefined, rpe, note: note || undefined });
              await autoCheck('training', date);
              toast('Boxing logged');
              onClose();
            }}
          >
            Save
          </button>
          {s && <button className="btn ghost danger" onClick={async () => { await remove(db.sessions, s.id); onClose(); }}>Delete</button>}
        </div>
      </div>
    </Sheet>
  );
}

function ProgressTab({ sessions }: { sessions: Session[] }) {
  const names = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const s of sessions) for (const e of s.exercises) {
      if (!e.sets.some((x) => x.kg && x.reps)) continue;
      const k = exerciseKey(e.name);
      const cur = m.get(k);
      m.set(k, { name: cur?.name ?? e.name.split(/\s+[—–-]\s+/)[0], n: (cur?.n ?? 0) + 1 });
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [sessions]);
  const [key, setKey] = useState<string>('');
  const k = key || names[0]?.[0] || '';
  const points = useMemo(
    () =>
      sessions
        .flatMap((s) =>
          s.exercises
            .filter((e) => exerciseKey(e.name) === k)
            .map((e) => {
              const valid = e.sets.filter((x) => x.kg && x.reps && x.reps <= 15);
              if (!valid.length) return null;
              const best = Math.max(...valid.map((x) => est1RM(x.kg!, x.reps!)));
              const top = Math.max(...valid.map((x) => x.kg!));
              const vol = valid.reduce((a, x) => a + x.kg! * x.reps!, 0);
              return { date: s.date, e1rm: round(best, 1), top, vol, sets: fmtSets(e) };
            }),
        )
        .filter((p): p is NonNullable<typeof p> => !!p)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [sessions, k],
  );
  if (!names.length) return <Empty>Progress shows up once sessions with weights are logged or imported.</Empty>;
  const first = points[0];
  const lastP = points.at(-1);
  return (
    <>
      <select value={k} onChange={(e) => setKey(e.target.value)}>
        {names.map(([key, v]) => <option key={key} value={key}>{v.name} ({v.n})</option>)}
      </select>
      {first && lastP && (
        <div className="grid2" style={{ marginTop: 12 }}>
          <div className="card">
            <div className="tile-label">Est. max now</div>
            <div className="tile-value">{lastP.e1rm} <small>kg</small></div>
          </div>
          <div className="card">
            <div className="tile-label">Since {fmtDate(first.date, { day: 'numeric', month: 'short' })}</div>
            <div className="tile-value">{lastP.e1rm - first.e1rm >= 0 ? '+' : ''}{round(lastP.e1rm - first.e1rm, 1)} <small>kg</small></div>
          </div>
        </div>
      )}
      <div className="card" style={{ height: 240, marginTop: 12 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#243046" />
            <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis domain={['dataMin - 5', 'dataMax + 5']} tickLine={false} axisLine={false} tickFormatter={(v) => String(Math.round(v))} />
            <Tooltip contentStyle={{ background: '#111723', border: '1px solid #243046', borderRadius: 8 }} labelFormatter={(d) => fmtDate(String(d))} />
            <Line dataKey="e1rm" name="Est. max (kg)" stroke="#8fa8d2" strokeWidth={2.5} dot={{ r: 2 }} type="monotone" />
            <Scatter dataKey="top" name="Top set (kg)" fill="#6b7385" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="faint small">Estimated max uses the Epley formula on each set up to 15 reps. Dates of imported sessions are estimated from the rotation.</p>
      <div className="card">
        <ul className="list">
          {[...points].reverse().map((p, i) => (
            <li key={i} className="item">
              <span className="title small">{fmtDate(p.date)}<div className="faint">{p.sets}</div></span>
              <span className="small muted">{p.e1rm}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function PlansTab({ plans, sessions }: { plans: Plan[]; sessions: Session[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [busy, setBusy] = useState(false);

  const doImport = async () => {
    if (!file || !start) return;
    setBusy(true);
    try {
      const parsed = await parseWorkbook(file, name || file.name.replace(/\.xlsx?$/i, ''), start);
      if (!parsed.plan.rows.length) throw new Error('No program rows found. Is this the Excel with the Programma sheet?');
      const existing = plans.find((p) => p.startDate === start);
      const plan = await save(db.plans, { ...parsed.plan, id: existing?.id } as Plan);
      // History: skip rotation/day combos already in the app for this block.
      const have = new Set(sessions.filter((s) => s.planId === plan.id).map((s) => `${s.rotation}-${s.day}`));
      let added = 0;
      for (const s of parsed.sessions) {
        if (have.has(`${s.rotation}-${s.day}`)) continue;
        await save(db.sessions, { ...s, planId: plan.id } as Session);
        added++;
      }
      toast(`Imported ${parsed.plan.rows.length} program rows and ${added} past sessions`);
      setFile(null);
      setName('');
      setStart('');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card stack">
        <div style={{ fontWeight: 600 }}>Upload a block (Excel)</div>
        <div className="muted small">Your Trainingsschema file. The app reads the Programma sheet: the plan, plus everything you logged in it. Upload the older block first, then the current one. Re-uploading an updated file adds only new sessions.</div>
        <input
          type="file"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            if (f) {
              const st = startFromFilename(f.name) ?? '';
              setStart(st);
              setName(st ? `Block from ${fmtDate(st, { day: 'numeric', month: 'short', year: 'numeric' })}` : f.name.replace(/\.xlsx?$/i, ''));
            }
          }}
        />
        {file && (
          <>
            <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Start date of the block</span><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <button className="btn primary" disabled={busy || !start} onClick={doImport}>{busy ? 'Importing…' : 'Import'}</button>
          </>
        )}
      </div>
      <h2>Blocks</h2>
      <div className="card">
        <ul className="list">
          {plans.map((p, i) => (
            <li key={p.id} className="item">
              <div className="title">
                <div>{p.name} {i === 0 && <span className="badge accent">current</span>}</div>
                <div className="faint small">Start {fmtDate(p.startDate)} · {p.rotations} rotations · {sessions.filter((s) => s.planId === p.id).length} sessions logged</div>
              </div>
              <button className="icon-btn" onClick={() => remove(db.plans, p.id)} aria-label="Delete block (logged sessions stay)">✕</button>
            </li>
          ))}
        </ul>
        {plans.length === 0 && <Empty>No blocks yet.</Empty>}
      </div>
    </>
  );
}
