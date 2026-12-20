import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db, live, patch, remove, save, type Check, type Routine, type Task } from '../lib/db';
import { icsFor, openTasksOn, scheduledOn, weekProgress } from '../lib/routines';
import { daysBetween, download, fmtDate, today, weekDates } from '../lib/util';
import { Bar, DateNav, Empty, Sheet, toast } from '../components/ui';

export default function Today() {
  const [date, setDate] = useState(today());
  const routines = useLiveQuery(async () => live(await db.routines.orderBy('order').toArray()).filter((r) => !r.archived), []) ?? [];
  const week = weekDates(date);
  const checks = useLiveQuery(async () => live(await db.checks.where('date').between(week[0], week[6], true, true).toArray()), [week[0]]) ?? [];
  const tasks = useLiveQuery(async () => live(await db.tasks.where('date').belowOrEqual(date).toArray()), [date]) ?? [];

  const scheduled = routines.filter((r) => scheduledOn(r, date));
  const dayChecks = checks.filter((c) => c.date === date);
  const progress = weekProgress(routines, checks, week);
  const catchUp = progress.filter((p) => !scheduledOn(p.routine, date) && p.done + p.rest < p.target);
  const open = openTasksOn(tasks, date).sort((a, b) => (a.doneDate ? 1 : 0) - (b.doneDate ? 1 : 0) || a.date.localeCompare(b.date));

  const doneCount = scheduled.filter((r) => dayChecks.some((c) => c.routineId === r.id && !c.extra)).length + open.filter((t) => t.doneDate === date).length;
  const total = scheduled.length + open.length;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{fmtDate(date, { weekday: 'long' })}</h1>
          <div className="sub">{fmtDate(date, { day: 'numeric', month: 'long' })} · {doneCount}/{total} done</div>
        </div>
        <DateNav date={date} setDate={setDate} />
      </div>
      <Bar value={doneCount} max={total || 1} kind="good" />

      <h2>Routines</h2>
      <div className="card">
        {scheduled.length === 0 ? (
          <Empty>
            No routines for this day. <Link to="/routines" className="muted" style={{ textDecoration: 'underline' }}>Set them up</Link>
          </Empty>
        ) : (
          <ul className="list">
            {scheduled.map((r) => (
              <RoutineItem key={r.id} r={r} date={date} check={dayChecks.find((c) => c.routineId === r.id && !c.extra)} />
            ))}
          </ul>
        )}
      </div>

      <h2>To-dos</h2>
      <div className="card">
        <AddTask date={date} />
        <ul className="list" style={{ marginTop: 6 }}>
          {open.map((t) => (
            <TaskItem key={t.id} t={t} date={date} />
          ))}
        </ul>
        {open.length === 0 && <Empty>Nothing on the list. Unfinished to-dos roll over to the next day.</Empty>}
      </div>

      {catchUp.length > 0 && (
        <>
          <h2>Catch up this week</h2>
          <div className="card">
            <p className="muted small" style={{ marginTop: 0 }}>Not scheduled today, but still open for the week. Doing one now counts fully.</p>
            <ul className="list">
              {catchUp.map((p) => (
                <li key={p.routine.id} className="item">
                  <span className="title">{p.routine.title}</span>
                  <span className="badge">{p.done + p.rest}/{p.target}</span>
                  <button
                    className="btn sm"
                    onClick={async () => {
                      await save(db.checks, { date, routineId: p.routine.id, status: 'done', extra: true } as Check);
                      toast(`Logged: ${p.routine.title}`);
                    }}
                  >
                    + Did it
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}

function RoutineItem({ r, date, check }: { r: Routine; date: string; check?: Check }) {
  const set = async (status: Check['status'] | null) => {
    if (check) {
      if (status === null || status === check.status) await remove(db.checks, check.id);
      else await patch(db.checks, check.id, { status });
    } else if (status) {
      await save(db.checks, { date, routineId: r.id, status } as Check);
    }
  };
  const on = check?.status === 'done';
  const rest = check?.status === 'rest';
  return (
    <li className={`item ${on ? 'done' : ''}`}>
      <button className={`check ${on ? 'on' : rest ? 'rest' : ''}`} onClick={() => set(on ? null : 'done')} aria-label={on ? 'Mark not done' : 'Mark done'}>
        {on ? '✓' : rest ? 'R' : ''}
      </button>
      <span className="title">
        {r.title}
        {rest && <span className="muted small"> · rest day</span>}
      </span>
      {r.time && <span className="badge">{r.time}</span>}
      {r.allowRest && !on && (
        <button className="btn sm ghost" onClick={() => set('rest')}>{rest ? 'Undo rest' : 'Rest'}</button>
      )}
    </li>
  );
}

function TaskItem({ t, date }: { t: Task; date: string }) {
  const [edit, setEdit] = useState(false);
  const done = t.doneDate === date;
  const age = daysBetween(t.date, date);
  return (
    <li className={`item ${done ? 'done' : ''}`}>
      <button className={`check ${done ? 'on' : ''}`} onClick={() => patch(db.tasks, t.id, { doneDate: done ? undefined : date })} aria-label="Toggle done">
        {done ? '✓' : ''}
      </button>
      <span className="title" onClick={() => setEdit(true)}>
        {t.title}
        {t.note && <div className="faint small">{t.note}</div>}
      </span>
      {age > 0 && !done && <span className="badge warn">+{age}d</span>}
      {t.time && <span className="badge accent">{t.time}</span>}
      <EditTask t={t} open={edit} onClose={() => setEdit(false)} />
    </li>
  );
}

function EditTask({ t, open, onClose }: { t: Task; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState(t.title);
  const [d, setD] = useState(t.date);
  const [time, setTime] = useState(t.time ?? '');
  const [note, setNote] = useState(t.note ?? '');
  return (
    <Sheet open={open} onClose={onClose} title="Edit to-do">
      <div className="stack">
        <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="grid2">
          <label className="field"><span>Date</span><input type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>
          <label className="field"><span>Time (optional)</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <label className="field"><span>Note</span><textarea value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="row wrap">
          <button className="btn primary" onClick={async () => { await patch(db.tasks, t.id, { title, date: d, time: time || undefined, note: note || undefined }); onClose(); }}>Save</button>
          {time && (
            <button className="btn" onClick={() => download(`${title}.ics`, icsFor(title, d, time), 'text/calendar')}>Add to calendar</button>
          )}
          <button className="btn danger ghost" onClick={async () => { await remove(db.tasks, t.id); onClose(); }}>Delete</button>
        </div>
      </div>
    </Sheet>
  );
}

function AddTask({ date }: { date: string }) {
  const [title, setTitle] = useState('');
  const [more, setMore] = useState(false);
  const [d, setD] = useState(date);
  const [time, setTime] = useState('');
  const add = async () => {
    if (!title.trim()) return;
    await save(db.tasks, { title: title.trim(), date: more ? d : date, time: (more && time) || undefined } as Task);
    if (more && time) download(`${title.trim()}.ics`, icsFor(title.trim(), d, time), 'text/calendar');
    setTitle('');
    setTime('');
    setMore(false);
  };
  return (
    <div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input placeholder="Add a to-do…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" className="icon-btn" onClick={() => { setD(date); setMore(!more); }} aria-label="Date and time">🕑</button>
        <button className="btn primary" type="submit">Add</button>
      </form>
      {more && (
        <div className="grid2" style={{ marginTop: 8 }}>
          <label className="field"><span>Date</span><input type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>
          <label className="field"><span>Time (adds a calendar reminder)</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
      )}
    </div>
  );
}

