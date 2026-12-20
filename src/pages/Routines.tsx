import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, live, patch, remove, save, type Routine } from '../lib/db';
import { icsFor, targetOf } from '../lib/routines';
import { DAY_SHORT, WEEK_ORDER, download, today } from '../lib/util';
import { Empty, Sheet } from '../components/ui';

export default function Routines() {
  const routines = useLiveQuery(async () => live(await db.routines.orderBy('order').toArray()), []) ?? [];
  const [editing, setEditing] = useState<Routine | 'new' | null>(null);
  const active = routines.filter((r) => !r.archived);
  const archived = routines.filter((r) => r.archived);

  const move = async (r: Routine, dir: -1 | 1) => {
    const i = active.indexOf(r);
    const other = active[i + dir];
    if (!other) return;
    await patch(db.routines, r.id, { order: other.order });
    await patch(db.routines, other.id, { order: r.order });
  };

  return (
    <>
      <div className="topbar">
        <h1>Routines</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>+ New</button>
      </div>
      <p className="muted small">Daily and day-specific items. Each one counts toward a weekly target, by default the number of days it's scheduled.</p>
      <div className="card">
        {active.length === 0 && <Empty>No routines yet. Add one, or import your setup file in Settings.</Empty>}
        <ul className="list">
          {active.map((r, i) => (
            <li key={r.id} className="item">
              <div className="title" onClick={() => setEditing(r)} style={{ cursor: 'pointer' }}>
                <div>{r.title}</div>
                <div className="faint small">
                  {r.days.length === 7 ? 'Every day' : WEEK_ORDER.filter((d) => r.days.includes(d)).map((d) => DAY_SHORT[d]).join(', ')}
                  {' · '}target {targetOf(r)}/week{r.allowRest ? ' · rest allowed' : ''}{r.time ? ` · ${r.time}` : ''}
                </div>
              </div>
              <button className="icon-btn" disabled={i === 0} onClick={() => move(r, -1)} aria-label="Move up">↑</button>
              <button className="icon-btn" disabled={i === active.length - 1} onClick={() => move(r, 1)} aria-label="Move down">↓</button>
            </li>
          ))}
        </ul>
      </div>
      {archived.length > 0 && (
        <>
          <h2>Archived</h2>
          <div className="card">
            <ul className="list">
              {archived.map((r) => (
                <li key={r.id} className="item">
                  <span className="title faint">{r.title}</span>
                  <button className="btn sm" onClick={() => patch(db.routines, r.id, { archived: 0 })}>Restore</button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      {editing && (
        <RoutineForm
          r={editing === 'new' ? undefined : editing}
          nextOrder={(routines.at(-1)?.order ?? 0) + 1}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function RoutineForm({ r, nextOrder, onClose }: { r?: Routine; nextOrder: number; onClose: () => void }) {
  const [title, setTitle] = useState(r?.title ?? '');
  const [days, setDays] = useState<number[]>(r?.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [target, setTarget] = useState<string>(r?.weeklyTarget != null ? String(r.weeklyTarget) : '');
  const [allowRest, setAllowRest] = useState(!!r?.allowRest);
  const [time, setTime] = useState(r?.time ?? '');

  const submit = async () => {
    if (!title.trim() || days.length === 0) return;
    const data = {
      title: title.trim(),
      days: [...days].sort(),
      weeklyTarget: target === '' ? undefined : Math.max(0, Number(target)),
      allowRest,
      time: time || undefined,
    };
    if (r) await patch(db.routines, r.id, data);
    else await save(db.routines, { ...data, order: nextOrder } as Routine);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={r ? 'Edit routine' : 'New routine'}>
      <div className="stack">
        <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!r} /></label>
        <div>
          <div className="muted small" style={{ marginBottom: 6 }}>Days</div>
          <div className="row wrap" style={{ gap: 6 }}>
            {WEEK_ORDER.map((d) => (
              <button key={d} className={`chip ${days.includes(d) ? 'on' : ''}`} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>
                {DAY_SHORT[d]}
              </button>
            ))}
            <button className="chip" onClick={() => setDays(days.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6])}>All</button>
          </div>
        </div>
        <div className="grid2">
          <label className="field"><span>Weekly target (default {days.length})</span><input type="number" inputMode="numeric" value={target} placeholder={String(days.length)} onChange={(e) => setTarget(e.target.value)} /></label>
          <label className="field"><span>Time (optional)</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <label className="row small"><input type="checkbox" checked={allowRest} onChange={(e) => setAllowRest(e.target.checked)} style={{ width: 20, minHeight: 20 }} /> A marked rest day counts as done (for training)</label>
        <div className="row wrap">
          <button className="btn primary" onClick={submit}>Save</button>
          {r && time && (
            <button className="btn" onClick={() => download(`${title}.ics`, icsFor(title, today(), time, 30, days), 'text/calendar')}>Add to calendar</button>
          )}
          {r && <button className="btn ghost" onClick={async () => { await patch(db.routines, r.id, { archived: 1 }); onClose(); }}>Archive</button>}
          {r && <button className="btn ghost danger" onClick={async () => { await remove(db.routines, r.id); onClose(); }}>Delete</button>}
        </div>
      </div>
    </Sheet>
  );
}
