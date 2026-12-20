import { useEffect, useState } from 'react';
import type { AccountInfo } from '@azure/msal-browser';
import { DEFAULT_TARGETS, setSetting, type Targets } from '../lib/db';
import { account, getClientId, onSyncStatus, redirectUris, setClientId, signIn, signOut, syncNow, uploadExport, type SyncStatus } from '../lib/sync';
const ex = () => import('../lib/export');
import { isoDate } from '../lib/util';
import { toast, useTargets } from '../components/ui';

export default function Settings() {
  return (
    <>
      <div className="topbar"><h1>Settings</h1></div>
      <TargetsCard />
      <SyncCard />
      <ExportCard />
      <ImportCard />
      <p className="faint small" style={{ textAlign: 'center', marginTop: 24 }}>
        Jonkers · your data lives on this device and in your own OneDrive.
      </p>
    </>
  );
}

function TargetsCard() {
  const t = useTargets();
  const [v, setV] = useState<Record<keyof Targets, string>>({ kcal: '', protein: '', carbs: '', fat: '', weightGoal: '' });
  useEffect(() => {
    setV({ kcal: String(t.kcal), protein: String(t.protein), carbs: String(t.carbs), fat: String(t.fat), weightGoal: t.weightGoal ? String(t.weightGoal) : '' });
  }, [t.kcal, t.protein, t.carbs, t.fat, t.weightGoal]);
  const n = (s: string) => Number(s.replace(',', '.')) || 0;
  const carbsFill = Math.max(0, Math.round((n(v.kcal) - n(v.protein) * 4 - n(v.fat) * 9) / 4));
  return (
    <>
      <h2>Daily targets</h2>
      <div className="card stack">
        <div className="grid2">
          <label className="field"><span>Calories (kcal)</span><input inputMode="numeric" value={v.kcal} onChange={(e) => setV({ ...v, kcal: e.target.value })} /></label>
          <label className="field"><span>Protein (g)</span><input inputMode="numeric" value={v.protein} onChange={(e) => setV({ ...v, protein: e.target.value })} /></label>
          <label className="field"><span>Fat (g)</span><input inputMode="numeric" value={v.fat} onChange={(e) => setV({ ...v, fat: e.target.value })} /></label>
          <label className="field"><span>Carbs (g)</span><input inputMode="numeric" value={v.carbs} onChange={(e) => setV({ ...v, carbs: e.target.value })} /></label>
        </div>
        <button className="btn sm ghost" onClick={() => setV({ ...v, carbs: String(carbsFill) })}>Fill carbs from the rest: {carbsFill} g</button>
        <button
          className="btn primary"
          onClick={async () => {
            await setSetting('targets', { ...DEFAULT_TARGETS, kcal: n(v.kcal), protein: n(v.protein), carbs: n(v.carbs), fat: n(v.fat), weightGoal: n(v.weightGoal) || undefined });
            toast('Targets saved');
          }}
        >
          Save targets
        </button>
      </div>
    </>
  );
}

function SyncCard() {
  const [clientId, setId] = useState(getClientId());
  const [acc, setAcc] = useState<AccountInfo | null>(null);
  const [status, setStatus] = useState<SyncStatus>({ state: 'off' });
  useEffect(() => onSyncStatus(setStatus), []);
  useEffect(() => {
    account().then(setAcc).catch(() => setAcc(null));
  }, [clientId, status.state]);

  return (
    <>
      <h2>OneDrive sync</h2>
      <div className="card stack">
        {acc ? (
          <>
            <div className="row spread">
              <div>
                <div>{acc.username}</div>
                <div className="muted small">
                  <span className={`sync-dot ${status.state}`} />{' '}
                  {status.state === 'syncing' ? 'Syncing…' : status.state === 'error' ? `Error: ${status.message}` : status.at ? `Last synced ${new Date(status.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : status.message ?? 'Ready'}
                </div>
              </div>
              <button className="btn sm" onClick={() => void syncNow()}>Sync now</button>
            </div>
            <div className="muted small">Data is stored in OneDrive › Apps › Jonkers. A weekly Excel export lands in its exports folder each Sunday.</div>
            <button className="btn ghost sm" onClick={() => void signOut()}>Sign out</button>
          </>
        ) : (
          <>
            <label className="field">
              <span>Application (client) ID from your Azure app registration</span>
              <input value={clientId} onChange={(e) => setId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
            </label>
            <div className="muted small">
              Redirect URIs to register as "Single-page application":
              {redirectUris().map((u) => <div key={u} style={{ fontFamily: 'monospace', color: 'var(--text)', wordBreak: 'break-all' }}>{u}</div>)}
            </div>
            <button
              className="btn primary"
              disabled={!clientId.trim()}
              onClick={async () => {
                setClientId(clientId);
                try {
                  await signIn();
                } catch (e) {
                  toast((e as Error).message);
                }
              }}
            >
              Sign in with Microsoft
            </button>
          </>
        )}
      </div>
    </>
  );
}

function ExportCard() {
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    account().then((a) => setSignedIn(!!a)).catch(() => {});
  }, []);
  const run = (fn: () => Promise<void>, ok: string) => async () => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h2>Export</h2>
      <div className="card stack">
        <div className="muted small">Excel has a daily summary sheet plus one sheet per section. CSV gives one file per section, for Python, Power BI and so on.</div>
        <div className="row wrap">
          <button className="btn" disabled={busy} onClick={run(async () => (await ex()).exportExcel(), 'Excel downloaded')}>Excel</button>
          <button className="btn" disabled={busy} onClick={run(async () => (await ex()).exportCsv(), 'CSV zip downloaded')}>CSV</button>
          <button className="btn" disabled={busy} onClick={run(async () => (await ex()).exportBackup(), 'Backup downloaded')}>Full backup</button>
        </div>
        {signedIn && (
          <button
            className="btn ghost"
            disabled={busy}
            onClick={run(async () => {
              const d = isoDate();
              const { buildWorkbook, buildCsvZip, buildBackup } = await ex();
              await uploadExport(`Jonkers-${d}.xlsx`, await buildWorkbook(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
              await uploadExport(`Jonkers-csv-${d}.zip`, await buildCsvZip(), 'application/zip');
              await uploadExport(`Jonkers-backup-${d}.json`, await buildBackup(), 'application/json');
            }, 'Saved to OneDrive › Apps › Jonkers › exports')}
          >
            Save all three to OneDrive
          </button>
        )}
      </div>
    </>
  );
}

function ImportCard() {
  return (
    <>
      <h2>Import</h2>
      <div className="card stack">
        <div className="muted small">Load a setup file (routines and targets) or restore a backup. Entries merge by id, and the newest version wins.</div>
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const n = await (await ex()).importJson(await f.text());
              toast(`Imported ${n} items`);
            } catch (err) {
              toast(`Import failed: ${(err as Error).message}`);
            }
            e.target.value = '';
          }}
        />
      </div>
    </>
  );
}
