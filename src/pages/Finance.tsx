import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ResponsiveContainer, BarChart, Bar as RBar, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { db, getSetting, live, patch, remove, save, setSetting, type Budget, type Investment, type SavingsGoal, type Txn } from '../lib/db';
import { CATEGORIES, INCOME_CATEGORIES, eur, guessCategory, monthOf, parseCostWorkbook, spendByCategory, withKeys, type RawRow } from '../lib/finance';
import { fmtDate, round, sum, today } from '../lib/util';
import { Bar, Empty, Sheet, toast } from '../components/ui';

type Tab = 'month' | 'txns' | 'budgets' | 'saving' | 'import';

const addMonths = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (m: string) => new Date(m + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export default function Finance() {
  const [tab, setTab] = useState<Tab>('month');
  const [month, setMonth] = useState(monthOf(today()));
  const txns = useLiveQuery(async () => live(await db.txns.orderBy('date').reverse().toArray()), []) ?? [];
  const budgets = useLiveQuery(async () => live(await db.budgets.toArray()), []) ?? [];
  return (
    <>
      <div className="topbar"><h1>Finances</h1></div>
      <div className="tabs">
        {(['month', 'txns', 'budgets', 'saving', 'import'] as Tab[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {{ month: 'Month', txns: 'Transactions', budgets: 'Budgets', saving: 'Savings & investments', import: 'Import' }[t]}
          </button>
        ))}
      </div>
      {(tab === 'month' || tab === 'txns') && (
        <div className="row spread" style={{ marginBottom: 10 }}>
          <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">‹</button>
          <b>{monthLabel(month)}</b>
          <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">›</button>
        </div>
      )}
      {tab === 'month' && <MonthTab month={month} txns={txns} budgets={budgets} />}
      {tab === 'txns' && <TxnTab month={month} txns={txns} />}
      {tab === 'budgets' && <BudgetTab txns={txns} budgets={budgets} />}
      {tab === 'saving' && <SavingTab />}
      {tab === 'import' && <ImportTab txns={txns} />}
    </>
  );
}

function MonthTab({ month, txns, budgets }: { month: string; txns: Txn[]; budgets: Budget[] }) {
  const [adding, setAdding] = useState(false);
  const m = txns.filter((t) => monthOf(t.date) === month);
  const income = sum(m.filter((t) => t.type === 'income').map((t) => t.amount));
  const spent = sum(m.filter((t) => t.type === 'expense').map((t) => t.amount));
  const regular = sum(m.filter((t) => t.type === 'expense' && t.regular).map((t) => t.amount));
  const byCat = spendByCategory(m);
  const cats = [...new Set([...byCat.keys(), ...budgets.filter((b) => b.monthly > 0).map((b) => b.category)])].sort((a, b) => (byCat.get(b) ?? 0) - (byCat.get(a) ?? 0));
  const budgetOf = (c: string) => budgets.find((b) => b.category === c)?.monthly;
  const totalBudget = sum(budgets.map((b) => b.monthly));
  const hist = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map((mm) => {
    const x = txns.filter((t) => monthOf(t.date) === mm);
    return { month: mm.slice(5), spent: round(sum(x.filter((t) => t.type === 'expense').map((t) => t.amount))), income: round(sum(x.filter((t) => t.type === 'income').map((t) => t.amount))) };
  });

  return (
    <>
      <div className="grid2">
        <div className="card"><div className="tile-label">Spent</div><div className="tile-value" style={{ fontSize: '1.3rem' }}>{eur(spent)}</div><div className="faint small">{eur(regular)} regular</div></div>
        <div className="card"><div className="tile-label">{income ? 'Left' : 'Budget left'}</div><div className="tile-value" style={{ fontSize: '1.3rem' }}>{income ? eur(income - spent) : totalBudget ? eur(totalBudget - spent) : '–'}</div><div className="faint small">{income ? `of ${eur(income)} income` : totalBudget ? `of ${eur(totalBudget)} budget` : 'Add income or budgets'}</div></div>
      </div>
      <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>+ Add spending or income</button>

      <h2>By category</h2>
      <div className="card">
        {cats.length === 0 && <Empty>Nothing this month yet.</Empty>}
        <ul className="list">
          {cats.map((c) => {
            const v = byCat.get(c) ?? 0;
            const b = budgetOf(c);
            return (
              <li key={c} className="item" style={{ display: 'block' }}>
                <div className="row spread small"><span>{c}</span><span className="muted">{eur(v)}{b ? ` / ${eur(b)}` : ''}</span></div>
                {b ? <div style={{ marginTop: 6 }}><Bar value={v} max={b} kind={v > b ? 'over' : undefined} /></div> : null}
              </li>
            );
          })}
        </ul>
      </div>

      <h2>Last 6 months</h2>
      <div className="card" style={{ height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={hist} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#243046" />
            <XAxis dataKey="month" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => `€${Math.round(v / 100) / 10}k`} />
            <Tooltip contentStyle={{ background: '#111723', border: '1px solid #243046', borderRadius: 8 }} formatter={(v, n) => [eur(Number(v)), n === 'spent' ? 'Spent' : 'Income']} />
            <RBar dataKey="income" fill="#3d5c94" radius={[4, 4, 0, 0]} />
            <RBar dataKey="spent" fill="#8fa8d2" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {adding && <TxnForm onClose={() => setAdding(false)} />}
    </>
  );
}

function TxnTab({ month, txns }: { month: string; txns: Txn[] }) {
  const [edit, setEdit] = useState<Txn | 'new' | null>(null);
  const m = txns.filter((t) => monthOf(t.date) === month);
  return (
    <>
      <button className="btn primary block" onClick={() => setEdit('new')}>+ Add</button>
      <div className="card" style={{ marginTop: 12 }}>
        <ul className="list">
          {m.map((t) => (
            <li key={t.id} className="item" style={{ cursor: 'pointer' }} onClick={() => setEdit(t)}>
              <div className="title">
                <div>{t.note || t.category}</div>
                <div className="faint small">{fmtDate(t.date)} · {t.category}{t.regular ? ' · regular' : ''}</div>
              </div>
              <span style={{ color: t.type === 'income' ? 'var(--good)' : undefined }}>{t.type === 'income' ? '+' : ''}{eur(t.amount)}</span>
            </li>
          ))}
        </ul>
        {m.length === 0 && <Empty>No transactions this month.</Empty>}
      </div>
      {edit && <TxnForm t={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function TxnForm({ t, onClose }: { t?: Txn; onClose: () => void }) {
  const [type, setType] = useState<Txn['type']>(t?.type ?? 'expense');
  const [amount, setAmount] = useState(t ? String(t.amount) : '');
  const [date, setDate] = useState(t?.date ?? today());
  const [category, setCategory] = useState(t?.category ?? 'Groceries');
  const [note, setNote] = useState(t?.note ?? '');
  const [regular, setRegular] = useState(t?.regular ?? false);
  const cats = type === 'income' ? INCOME_CATEGORIES : CATEGORIES;
  const submit = async () => {
    const a = Number(amount.replace(',', '.'));
    if (!a) return;
    const data = { type, amount: Math.abs(a), date, category: cats.includes(category) ? category : cats[0], note: note || undefined, regular };
    if (t) await patch(db.txns, t.id, data);
    else await save(db.txns, { ...data, source: 'manual' } as Txn);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={t ? 'Edit' : 'Add'}>
      <div className="stack">
        <div className="row">
          {(['expense', 'income'] as const).map((x) => (
            <button key={x} className={`chip ${type === x ? 'on' : ''}`} onClick={() => { setType(x); setCategory(x === 'income' ? 'Salary' : 'Groceries'); }}>{x === 'expense' ? 'Spending' : 'Income'}</button>
          ))}
        </div>
        <div className="grid2">
          <label className="field"><span>Amount (€)</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus={!t} /></label>
          <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <label className="field"><span>Category</span><select value={category} onChange={(e) => setCategory(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>Description</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <label className="row small"><input type="checkbox" checked={regular} onChange={(e) => setRegular(e.target.checked)} style={{ width: 20, minHeight: 20 }} /> Regular (monthly / recurring)</label>
        <div className="row">
          <button className="btn primary" onClick={submit}>Save</button>
          {t && <button className="btn ghost danger" onClick={async () => { await remove(db.txns, t.id); onClose(); }}>Delete</button>}
        </div>
      </div>
    </Sheet>
  );
}

function BudgetTab({ txns, budgets }: { txns: Txn[]; budgets: Budget[] }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const val = (c: string) => vals[c] ?? String(budgets.find((b) => b.category === c)?.monthly ?? '');
  // Average of the last 3 full months, rounded up to €10.
  const suggest = () => {
    const cur = monthOf(today());
    const months = [1, 2, 3].map((i) => addMonths(cur, -i));
    const next: Record<string, string> = {};
    for (const c of CATEGORIES) {
      const avg = sum(months.map((m) => sum(txns.filter((t) => t.type === 'expense' && t.category === c && monthOf(t.date) === m).map((t) => t.amount)))) / 3;
      if (avg > 0) next[c] = String(Math.ceil(avg / 10) * 10);
    }
    setVals(next);
    toast('Filled from your 3-month average. Adjust, then save.');
  };
  const saveAll = async () => {
    for (const c of CATEGORIES) {
      const v = Number(val(c).replace(',', '.')) || 0;
      const existing = budgets.find((b) => b.category === c);
      if (existing) await patch(db.budgets, existing.id, { monthly: v });
      else if (v) await save(db.budgets, { id: `b-${c}`, category: c, monthly: v } as Budget);
    }
    setVals({});
    toast('Budgets saved');
  };
  return (
    <>
      <p className="muted small">Monthly budget per category. Leave a category empty to skip it.</p>
      <button className="btn block" onClick={suggest}>Suggest from my last 3 months</button>
      <div className="card" style={{ marginTop: 12 }}>
        {CATEGORIES.map((c) => (
          <div key={c} className="row" style={{ marginBottom: 8 }}>
            <span className="grow small">{c}</span>
            <input inputMode="decimal" placeholder="€" value={val(c)} onChange={(e) => setVals({ ...vals, [c]: e.target.value })} style={{ maxWidth: 120 }} />
          </div>
        ))}
        <div className="faint small">Total: {eur(sum(CATEGORIES.map((c) => Number(val(c).replace(',', '.')) || 0)))} per month</div>
      </div>
      <button className="btn primary block" style={{ marginTop: 12 }} onClick={saveAll}>Save budgets</button>
    </>
  );
}

function SavingTab() {
  const goals = useLiveQuery(async () => live(await db.goals.toArray()), []) ?? [];
  const invs = useLiveQuery(async () => live(await db.investments.toArray()), []) ?? [];
  const [goalEdit, setGoalEdit] = useState<SavingsGoal | 'new' | null>(null);
  const [invEdit, setInvEdit] = useState<Investment | 'new' | null>(null);
  const totalSeries = useMemo(() => {
    const dates = [...new Set(invs.flatMap((i) => i.history.map((h) => h.date)))].sort();
    return dates.map((d) => ({
      date: d,
      total: round(sum(invs.map((i) => [...i.history].filter((h) => h.date <= d).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.value ?? 0))),
    }));
  }, [invs]);
  const latest = totalSeries.at(-1)?.total ?? 0;
  return (
    <>
      <h2 className="row spread" style={{ marginTop: 0 }}><span>Savings goals</span><button className="btn sm" onClick={() => setGoalEdit('new')}>+ Goal</button></h2>
      {goals.map((g) => (
        <button key={g.id} className="card link" style={{ width: '100%', textAlign: 'left' }} onClick={() => setGoalEdit(g)}>
          <div className="row spread small"><b>{g.name}</b><span className="muted">{eur(g.saved)} / {eur(g.target)}</span></div>
          <div style={{ marginTop: 6 }}><Bar value={g.saved} max={g.target} kind="good" /></div>
          {g.targetDate && (
            <div className="faint small" style={{ marginTop: 6 }}>
              By {fmtDate(g.targetDate, { month: 'short', year: 'numeric' })}
              {(() => {
                const months = Math.max(1, (new Date(g.targetDate).getTime() - Date.now()) / (30.4 * 86400000));
                const left = g.target - g.saved;
                return left > 0 ? ` · ${eur(left / months)} per month to get there` : ' · reached';
              })()}
            </div>
          )}
        </button>
      ))}
      {goals.length === 0 && <Empty>No savings goals yet.</Empty>}

      <h2 className="row spread"><span>Investments</span><button className="btn sm" onClick={() => setInvEdit('new')}>+ Holding</button></h2>
      {invs.length > 0 && (
        <div className="card">
          <div className="tile-label">Portfolio value</div>
          <div className="tile-value">{eur(latest)}</div>
          {totalSeries.length > 1 && (
            <div style={{ height: 160, marginTop: 8 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={totalSeries} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#243046" />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(2, 7)} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => `€${Math.round(v / 100) / 10}k`} domain={['dataMin', 'dataMax']} />
                  <Tooltip contentStyle={{ background: '#111723', border: '1px solid #243046', borderRadius: 8 }} formatter={(v) => [eur(Number(v)), 'Total']} />
                  <Line dataKey="total" stroke="#8fa8d2" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
      <div className="card" style={{ marginTop: 12 }}>
        <ul className="list">
          {invs.map((i) => {
            const h = [...i.history].sort((a, b) => a.date.localeCompare(b.date));
            return (
              <li key={i.id} className="item" style={{ cursor: 'pointer' }} onClick={() => setInvEdit(i)}>
                <div className="title"><div>{i.name}</div><div className="faint small">Updated {h.at(-1) ? fmtDate(h.at(-1)!.date) : 'never'}</div></div>
                <span>{h.at(-1) ? eur(h.at(-1)!.value) : '–'}</span>
              </li>
            );
          })}
        </ul>
        {invs.length === 0 && <Empty>Add each holding (an ETF, a broker account) and update its value once a month.</Empty>}
      </div>
      {goalEdit && <GoalForm g={goalEdit === 'new' ? undefined : goalEdit} onClose={() => setGoalEdit(null)} />}
      {invEdit && <InvForm inv={invEdit === 'new' ? undefined : invEdit} onClose={() => setInvEdit(null)} />}
    </>
  );
}

function GoalForm({ g, onClose }: { g?: SavingsGoal; onClose: () => void }) {
  const [name, setName] = useState(g?.name ?? '');
  const [target, setTarget] = useState(g ? String(g.target) : '');
  const [saved, setSaved] = useState(g ? String(g.saved) : '0');
  const [add, setAdd] = useState('');
  const [date, setDate] = useState(g?.targetDate ?? '');
  const n = (s: string) => Number(s.replace(',', '.')) || 0;
  return (
    <Sheet open onClose={onClose} title={g ? g.name : 'New savings goal'}>
      <div className="stack">
        <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="grid2">
          <label className="field"><span>Target (€)</span><input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label className="field"><span>Target date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field"><span>Saved so far (€)</span><input inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} /></label>
          {g && <label className="field"><span>Add a deposit (€)</span><input inputMode="decimal" value={add} onChange={(e) => setAdd(e.target.value)} /></label>}
        </div>
        <div className="row">
          <button
            className="btn primary"
            onClick={async () => {
              const data = { name: name.trim() || 'Goal', target: n(target), saved: n(saved) + n(add), targetDate: date || undefined };
              if (g) await patch(db.goals, g.id, data);
              else await save(db.goals, data as SavingsGoal);
              onClose();
            }}
          >
            Save
          </button>
          {g && <button className="btn ghost danger" onClick={async () => { await remove(db.goals, g.id); onClose(); }}>Delete</button>}
        </div>
      </div>
    </Sheet>
  );
}

function InvForm({ inv, onClose }: { inv?: Investment; onClose: () => void }) {
  const [name, setName] = useState(inv?.name ?? '');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  return (
    <Sheet open onClose={onClose} title={inv ? inv.name : 'New holding'}>
      <div className="stack">
        {!inv && <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. VWRL at DEGIRO" /></label>}
        <div className="grid2">
          <label className="field"><span>Current value (€)</span><input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></label>
          <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <div className="row">
          <button
            className="btn primary"
            onClick={async () => {
              const v = Number(value.replace(',', '.'));
              const point = Number.isFinite(v) && value ? [{ date, value: v }] : [];
              if (inv) await patch(db.investments, inv.id, { history: [...inv.history.filter((h) => h.date !== date), ...point] });
              else await save(db.investments, { name: name.trim() || 'Holding', history: point } as Investment);
              onClose();
            }}
          >
            Save
          </button>
          {inv && <button className="btn ghost danger" onClick={async () => { await remove(db.investments, inv.id); onClose(); }}>Delete</button>}
        </div>
        {inv && inv.history.length > 0 && (
          <ul className="list">
            {[...inv.history].sort((a, b) => b.date.localeCompare(a.date)).map((h) => (
              <li key={h.date} className="item small"><span className="title">{fmtDate(h.date)}</span><span>{eur(h.value)}</span></li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

function ImportTab({ txns }: { txns: Txn[] }) {
  const [rows, setRows] = useState<(RawRow & { key: string })[] | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const have = useMemo(() => new Set(txns.map((t) => t.importKey).filter(Boolean)), [txns]);
  const fresh = rows?.filter((r) => !have.has(r.key)) ?? [];
  const labels = [...new Set(fresh.map((r) => r.label))].sort();

  const load = async (f: File) => {
    setBusy(true);
    try {
      const parsed = withKeys(await parseCostWorkbook(f));
      if (!parsed.length) throw new Error('No rows found. Expected columns Datum, Categorie, Bedrag, Regulier/Eenmalig.');
      const saved = await getSetting<Record<string, string>>('categoryMap', {});
      const m: Record<string, string> = {};
      for (const r of parsed) m[r.label] = saved[r.label.toLowerCase()] ?? guessCategory(r.label);
      setMap(m);
      setRows(parsed);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    setBusy(true);
    for (const r of fresh) {
      await save(db.txns, { date: r.date, amount: r.amount, type: 'expense', category: map[r.label], regular: r.regular, note: r.label, source: 'import', importKey: r.key } as Txn);
    }
    const saved = await getSetting<Record<string, string>>('categoryMap', {});
    for (const [label, c] of Object.entries(map)) saved[label.toLowerCase()] = c;
    await setSetting('categoryMap', saved);
    toast(`Imported ${fresh.length} transactions`);
    setRows(null);
    setBusy(false);
  };

  return (
    <>
      <div className="card stack">
        <div style={{ fontWeight: 600 }}>Upload your costs Excel</div>
        <div className="muted small">One sheet per month with Datum, Categorie, Bedrag and Regulier/Eenmalig, like your current file. Rows already imported are skipped, so you can upload the same file every week.</div>
        <input type="file" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
      </div>
      {rows && (
        <>
          <h2>{fresh.length} new of {rows.length} rows</h2>
          {fresh.length > 0 ? (
            <>
              <p className="muted small">Check the category for each label. The app remembers your choices for next time.</p>
              <div className="card">
                {labels.map((l) => {
                  const n = fresh.filter((r) => r.label === l);
                  return (
                    <div key={l} className="row" style={{ marginBottom: 8 }}>
                      <div className="grow small">{l}<div className="faint">{n.length}× · {eur(sum(n.map((r) => r.amount)))}</div></div>
                      <select value={map[l]} onChange={(e) => setMap({ ...map, [l]: e.target.value })} style={{ maxWidth: 170 }}>
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
              <button className="btn primary block" style={{ marginTop: 12 }} disabled={busy} onClick={commit}>Import {fresh.length} transactions</button>
            </>
          ) : (
            <Empty>Everything in this file is already imported.</Empty>
          )}
        </>
      )}
    </>
  );
}
