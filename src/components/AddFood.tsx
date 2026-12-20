import { useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, live, patch, save, type Food, type FoodEntry, type MealSlot } from '../lib/db';
import { GENERIC_FOODS, lookupBarcode, scale, searchFoods } from '../lib/food';
import { Empty, Sheet, toast } from './ui';
import Scanner from './Scanner';

type Pick = Omit<Food, 'id' | 'updatedAt' | 'deleted'> & { id?: string };
type Tab = 'recent' | 'search' | 'scan' | 'meals' | 'quick';

export default function AddFood({ date, slot, onClose }: { date: string; slot: MealSlot; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('recent');
  const [picked, setPicked] = useState<Pick | null>(null);

  return (
    <Sheet open onClose={onClose} title={`Add to ${slot}`}>
      {picked ? (
        <Portion food={picked} date={date} slot={slot} onBack={() => setPicked(null)} onDone={onClose} />
      ) : (
        <>
          <div className="tabs">
            {(['recent', 'search', 'scan', 'meals', 'quick'] as Tab[]).map((t) => (
              <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
                {{ recent: 'My foods', search: 'Search', scan: 'Scan', meals: 'Meals', quick: 'Quick add' }[t]}
              </button>
            ))}
          </div>
          {tab === 'recent' && <MyFoods onPick={setPicked} />}
          {tab === 'search' && <Search onPick={setPicked} />}
          {tab === 'scan' && <Scan onPick={setPicked} />}
          {tab === 'meals' && <Meals date={date} slot={slot} onDone={onClose} />}
          {tab === 'quick' && <Quick date={date} slot={slot} onDone={onClose} />}
        </>
      )}
    </Sheet>
  );
}

function FoodRow({ f, onPick }: { f: Pick; onPick: (f: Pick) => void }) {
  return (
    <li className="item" onClick={() => onPick(f)} style={{ cursor: 'pointer' }}>
      <div className="title">
        <div>{f.name}</div>
        <div className="faint small">
          {f.brand ? `${f.brand} · ` : ''}per 100 g: {f.per100.kcal} kcal · {f.per100.protein} P · {f.per100.carbs} C · {f.per100.fat} F
          {f.source === 'generic' ? ' · approx.' : ''}
        </div>
      </div>
      <span className="faint">›</span>
    </li>
  );
}

function MyFoods({ onPick }: { onPick: (f: Pick) => void }) {
  const [q, setQ] = useState('');
  const foods = useLiveQuery(async () => live(await db.foods.orderBy('lastUsed').reverse().toArray()), []) ?? [];
  const ql = q.toLowerCase();
  const mine = foods.filter((f) => !ql || f.name.toLowerCase().includes(ql) || f.brand?.toLowerCase().includes(ql));
  const names = new Set(foods.map((f) => f.name));
  const generic = ql ? GENERIC_FOODS.filter((g) => g.name.toLowerCase().includes(ql) && !names.has(g.name)) : [];
  return (
    <>
      <input type="search" placeholder="Filter your foods and basics…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="list">
        {mine.slice(0, 60).map((f) => <FoodRow key={f.id} f={f} onPick={onPick} />)}
        {generic.map((f) => <FoodRow key={f.name} f={f} onPick={onPick} />)}
      </ul>
      {mine.length === 0 && generic.length === 0 && (
        <Empty>{q ? 'No match. Try the Search tab for branded products.' : 'Foods you use show up here. Start with Search or Scan, or type to filter the built-in basics.'}</Empty>
      )}
    </>
  );
}

function Search({ onPick }: { onPick: (f: Pick) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Pick[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const generic = useMemo(() => (q.length > 1 ? GENERIC_FOODS.filter((g) => g.name.toLowerCase().includes(q.toLowerCase())) : []), [q]);
  const run = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      setResults(await searchFoods(q.trim()));
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : 'You are offline. Basics and your own foods still work.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <input type="search" placeholder="e.g. Albert Heijn skyr" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button className="btn primary" disabled={busy}>{busy ? '…' : 'Search'}</button>
      </form>
      <p className="faint small">Products from Open Food Facts. Press Search to look up; basics appear as you type.</p>
      {err && <p className="small" style={{ color: 'var(--warn)' }}>{err}</p>}
      <ul className="list">
        {generic.map((f) => <FoodRow key={f.name} f={f} onPick={onPick} />)}
        {results?.map((f, i) => <FoodRow key={(f.barcode ?? '') + i} f={f} onPick={onPick} />)}
      </ul>
      {results && results.length === 0 && <Empty>No products found. Try fewer words, or use Quick add.</Empty>}
    </>
  );
}

function Scan({ onPick }: { onPick: (f: Pick) => void }) {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const lookup = useCallback(
    async (c: string) => {
      setStatus(`Looking up ${c}…`);
      const local = live(await db.foods.where('barcode').equals(c).toArray())[0];
      if (local) return onPick(local);
      try {
        const f = await lookupBarcode(c);
        if (f) onPick(f);
        else setStatus(`Barcode ${c} isn't in the database. Use Quick add, and it's saved as your own food.`);
      } catch (e) {
        setStatus((e as Error).message);
      }
    },
    [onPick],
  );
  return (
    <>
      <Scanner key={key} onCode={lookup} />
      {status && (
        <div className="row spread" style={{ marginTop: 8 }}>
          <span className="small muted">{status}</span>
          <button className="btn sm" onClick={() => { setStatus(null); setKey(key + 1); }}>Scan again</button>
        </div>
      )}
      <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (code.trim()) void lookup(code.trim()); }}>
        <input inputMode="numeric" placeholder="Or type the barcode" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn">Look up</button>
      </form>
    </>
  );
}

function Portion({ food, date, slot, onBack, onDone }: { food: Pick; date: string; slot: MealSlot; onBack: () => void; onDone: () => void }) {
  const [grams, setGrams] = useState(String(food.portion ?? 100));
  const g = Number(grams) || 0;
  const m = scale(food.per100, g);
  const add = async () => {
    let foodId = food.id;
    if (foodId) await patch(db.foods, foodId, { lastUsed: Date.now(), portion: g });
    else foodId = (await save(db.foods, { ...food, portion: g, lastUsed: Date.now() } as Food)).id;
    await save(db.foodLog, { date, slot, name: food.brand ? `${food.name} (${food.brand})` : food.name, grams: g, foodId, ...m } as FoodEntry);
    toast(`Added ${food.name}`);
    onDone();
  };
  return (
    <div className="stack">
      <button className="btn ghost sm" onClick={onBack}>‹ Back</button>
      <div>
        <div style={{ fontWeight: 600 }}>{food.name}</div>
        {food.brand && <div className="muted small">{food.brand}</div>}
      </div>
      <label className="field"><span>Amount (g or ml)</span><input type="number" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} autoFocus /></label>
      <div className="row wrap" style={{ gap: 6 }}>
        {[50, 100, 150, 200, 250].map((x) => <button key={x} className="chip" onClick={() => setGrams(String(x))}>{x} g</button>)}
        {food.portion && ![50, 100, 150, 200, 250].includes(food.portion) && <button className="chip" onClick={() => setGrams(String(food.portion))}>{food.portion} g</button>}
      </div>
      <div className="macro-grid card">
        <div><div className="tile-label">kcal</div><div style={{ fontWeight: 650 }}>{m.kcal}</div></div>
        <div><div className="tile-label">Protein</div><div style={{ fontWeight: 650 }}>{m.protein} g</div></div>
        <div><div className="tile-label">Carbs / Fat</div><div style={{ fontWeight: 650 }}>{m.carbs} / {m.fat}</div></div>
      </div>
      <button className="btn primary block" onClick={add} disabled={g <= 0}>Add</button>
    </div>
  );
}

function Meals({ date, slot, onDone }: { date: string; slot: MealSlot; onDone: () => void }) {
  const meals = useLiveQuery(async () => live(await db.meals.orderBy('name').toArray()), []) ?? [];
  const add = async (id: string) => {
    const meal = meals.find((m) => m.id === id)!;
    for (const it of meal.items) await save(db.foodLog, { date, slot, ...it } as FoodEntry);
    toast(`Added ${meal.name}`);
    onDone();
  };
  return (
    <>
      <ul className="list">
        {meals.map((m) => (
          <li key={m.id} className="item">
            <div className="title">
              <div>{m.name}</div>
              <div className="faint small">
                {m.items.length} items · {Math.round(m.items.reduce((a, i) => a + i.kcal, 0))} kcal · {Math.round(m.items.reduce((a, i) => a + i.protein, 0))} g protein
              </div>
            </div>
            <button className="btn sm primary" onClick={() => add(m.id)}>Add</button>
          </li>
        ))}
      </ul>
      {meals.length === 0 && <Empty>No saved meals yet. Log a meal once, then tap "Save as meal" under it.</Empty>}
    </>
  );
}

function Quick({ date, slot, onDone }: { date: string; slot: MealSlot; onDone: () => void }) {
  const [name, setName] = useState('');
  const [grams, setGrams] = useState('100');
  const [v, setV] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const [asFood, setAsFood] = useState(true);
  const n = (s: string) => Number(s.replace(',', '.')) || 0;
  const add = async () => {
    const g = n(grams) || 100;
    const per = { kcal: n(v.kcal), protein: n(v.protein), carbs: n(v.carbs), fat: n(v.fat) };
    let foodId: string | undefined;
    if (asFood && name.trim()) foodId = (await save(db.foods, { name: name.trim(), per100: per, portion: g, source: 'manual', lastUsed: Date.now() } as Food)).id;
    await save(db.foodLog, { date, slot, name: name.trim() || 'Quick add', grams: g, foodId, ...scale(per, g) } as FoodEntry);
    toast('Added');
    onDone();
  };
  return (
    <div className="stack">
      <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Amount eaten (g)</span><input type="number" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} /></label>
      <div className="muted small">Values per 100 g (from the label)</div>
      <div className="grid2">
        {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
          <label key={k} className="field"><span>{k === 'kcal' ? 'kcal' : `${k[0].toUpperCase()}${k.slice(1)} (g)`}</span><input inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>
        ))}
      </div>
      <label className="row small"><input type="checkbox" checked={asFood} onChange={(e) => setAsFood(e.target.checked)} style={{ width: 20, minHeight: 20 }} /> Save to my foods</label>
      <button className="btn primary block" onClick={add} disabled={!v.kcal}>Add</button>
    </div>
  );
}
