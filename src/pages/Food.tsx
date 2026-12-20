import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, live, MEAL_SLOTS, patch, remove, save, type FoodEntry, type Meal, type MealSlot } from '../lib/db';
import { addDays, round, sum, today } from '../lib/util';
import { Bar, DateNav, Sheet, toast, useTargets } from '../components/ui';
import AddFood from '../components/AddFood';

const LABEL: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' };

export default function FoodPage() {
  const [date, setDate] = useState(today());
  const t = useTargets();
  const entries = useLiveQuery(async () => live(await db.foodLog.where('date').equals(date).toArray()), [date]) ?? [];
  const [adding, setAdding] = useState<MealSlot | null>(null);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const tot = {
    kcal: sum(entries.map((e) => e.kcal)),
    protein: sum(entries.map((e) => e.protein)),
    carbs: sum(entries.map((e) => e.carbs)),
    fat: sum(entries.map((e) => e.fat)),
  };

  return (
    <>
      <div className="topbar">
        <h1>Food</h1>
        <DateNav date={date} setDate={setDate} />
      </div>

      <div className="card stack">
        <Macro label="Calories" value={tot.kcal} target={t.kcal} unit="kcal" />
        <Macro label="Protein" value={tot.protein} target={t.protein} unit="g" />
        <div className="grid2">
          <Macro label="Carbs" value={tot.carbs} target={t.carbs} unit="g" />
          <Macro label="Fat" value={tot.fat} target={t.fat} unit="g" />
        </div>
      </div>

      {MEAL_SLOTS.map((slot) => {
        const items = entries.filter((e) => e.slot === slot);
        return (
          <div key={slot}>
            <h2 className="row spread">
              <span>{LABEL[slot]}</span>
              <span className="muted small" style={{ fontWeight: 400 }}>
                {items.length ? `${round(sum(items.map((i) => i.kcal)))} kcal · ${round(sum(items.map((i) => i.protein)))} g P` : ''}
              </span>
            </h2>
            <div className="card">
              <ul className="list">
                {items.map((e) => (
                  <li key={e.id} className="item" onClick={() => setEditing(e)} style={{ cursor: 'pointer' }}>
                    <div className="title">
                      <div>{e.name}</div>
                      <div className="faint small">{e.grams} g · {round(e.protein)} P · {round(e.carbs)} C · {round(e.fat)} F</div>
                    </div>
                    <span className="muted">{round(e.kcal)}</span>
                  </li>
                ))}
              </ul>
              <div className="row wrap" style={{ marginTop: items.length ? 8 : 0 }}>
                <button className="btn sm primary" onClick={() => setAdding(slot)}>+ Add</button>
                {items.length > 0 && <SaveMeal items={items} slot={slot} />}
                {items.length === 0 && <CopyYesterday date={date} slot={slot} />}
              </div>
            </div>
          </div>
        );
      })}

      {adding && <AddFood date={date} slot={adding} onClose={() => setAdding(null)} />}
      {editing && <EditEntry e={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function Macro({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const left = target - value;
  return (
    <div>
      <div className="row spread small">
        <span>{label}</span>
        <span className="muted">
          <b style={{ color: 'var(--text)' }}>{round(value)}</b> / {target} {unit}
          {' · '}
          {left >= 0 ? `${round(left)} left` : `${round(-left)} over`}
        </span>
      </div>
      <div style={{ marginTop: 6 }}><Bar value={value} max={target} /></div>
    </div>
  );
}

function SaveMeal({ items, slot }: { items: FoodEntry[]; slot: MealSlot }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`My ${slot}`);
  return (
    <>
      <button className="btn sm ghost" onClick={() => setOpen(true)}>Save as meal</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Save as meal">
        <div className="stack">
          <label className="field"><span>Meal name</span><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <button
            className="btn primary block"
            onClick={async () => {
              await save(db.meals, { name, items: items.map(({ name, grams, kcal, protein, carbs, fat, foodId }) => ({ name, grams, kcal, protein, carbs, fat, foodId })) } as Meal);
              toast('Meal saved');
              setOpen(false);
            }}
          >
            Save {items.length} items
          </button>
        </div>
      </Sheet>
    </>
  );
}

function CopyYesterday({ date, slot }: { date: string; slot: MealSlot }) {
  const prev = useLiveQuery(async () => live(await db.foodLog.where('date').equals(addDays(date, -1)).toArray()).filter((e) => e.slot === slot), [date, slot]) ?? [];
  if (!prev.length) return null;
  return (
    <button
      className="btn sm ghost"
      onClick={async () => {
        for (const { name, grams, kcal, protein, carbs, fat, foodId } of prev) await save(db.foodLog, { date, slot, name, grams, kcal, protein, carbs, fat, foodId } as FoodEntry);
        toast('Copied from yesterday');
      }}
    >
      Copy yesterday
    </button>
  );
}

function EditEntry({ e, onClose }: { e: FoodEntry; onClose: () => void }) {
  const [grams, setGrams] = useState(String(e.grams));
  const g = Number(grams) || 0;
  const f = e.grams ? g / e.grams : 0;
  return (
    <Sheet open onClose={onClose} title={e.name}>
      <div className="stack">
        <label className="field"><span>Amount (g)</span><input type="number" inputMode="decimal" value={grams} onChange={(x) => setGrams(x.target.value)} /></label>
        <div className="muted small">{round(e.kcal * f)} kcal · {round(e.protein * f, 1)} g protein · {round(e.carbs * f, 1)} g carbs · {round(e.fat * f, 1)} g fat</div>
        <div className="row">
          <button className="btn primary" onClick={async () => { await patch(db.foodLog, e.id, { grams: g, kcal: round(e.kcal * f), protein: round(e.protein * f, 1), carbs: round(e.carbs * f, 1), fat: round(e.fat * f, 1) }); onClose(); }}>Save</button>
          <button className="btn ghost danger" onClick={async () => { await remove(db.foodLog, e.id); onClose(); }}>Delete</button>
        </div>
      </div>
    </Sheet>
  );
}
