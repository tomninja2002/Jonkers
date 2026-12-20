import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from '@azure/msal-browser';
import { db, DATA_TABLES, tableOf, onLocalChange, type Base, type DataTable } from './db';
import { isoWeek, addDays, today, weekday } from './util';

const SCOPES = ['Files.ReadWrite.AppFolder', 'User.Read'];
const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
// Public client ID of the Jonkers app registration (personal Microsoft accounts). Not a secret.
const DEFAULT_CLIENT_ID = 'ee758310-8480-418a-93f0-c6f6f480ce77';
const LS_CLIENT = 'jonkers.msClientId';
const LS_LASTPUSH = 'jonkers.lastPush';
const LS_EXPORTED = 'jonkers.lastAutoExport';

export const appBase = () => new URL(import.meta.env.BASE_URL, location.origin).href;
export const redirectUris = () => [appBase(), appBase() + 'auth.html'];

export const getClientId = () => localStorage.getItem(LS_CLIENT) || (import.meta.env.VITE_MS_CLIENT_ID as string | undefined) || DEFAULT_CLIENT_ID;
export const setClientId = (id: string) => {
  localStorage.setItem(LS_CLIENT, id.trim());
  pca = null;
};

let pca: PublicClientApplication | null = null;
let ready: Promise<void> | null = null;

async function client(): Promise<PublicClientApplication | null> {
  const clientId = getClientId();
  if (!clientId) return null;
  if (!pca) {
    pca = new PublicClientApplication({
      auth: {
        clientId,
        authority: 'https://login.microsoftonline.com/consumers',
        redirectUri: appBase(),
      },
      cache: { cacheLocation: 'localStorage' },
    });
    ready = pca.initialize().then(async () => {
      const res = await pca!.handleRedirectPromise();
      if (res?.account) pca!.setActiveAccount(res.account);
    });
  }
  await ready;
  return pca;
}

export async function account(): Promise<AccountInfo | null> {
  const c = await client();
  if (!c) return null;
  return c.getActiveAccount() ?? c.getAllAccounts()[0] ?? null;
}

export async function signIn() {
  const c = await client();
  if (!c) throw new Error('Add your Microsoft client ID in Settings first.');
  await c.loginRedirect({ scopes: SCOPES });
}

export async function signOut() {
  const c = await client();
  const acc = await account();
  if (c && acc) await c.logoutRedirect({ account: acc, postLogoutRedirectUri: appBase() });
}

async function token(): Promise<string> {
  const c = await client();
  const acc = await account();
  if (!c || !acc) throw new Error('Not signed in to OneDrive');
  try {
    const r = await c.acquireTokenSilent({ scopes: SCOPES, account: acc, redirectUri: appBase() + 'auth.html' });
    return r.accessToken;
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError) {
      await c.acquireTokenRedirect({ scopes: SCOPES, account: acc });
    }
    throw e;
  }
}

async function graph(path: string, init: RequestInit = {}, tok?: string) {
  const t = tok ?? (await token());
  const r = await fetch(GRAPH + path, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init.headers ?? {}) } });
  return r;
}

// ---- Partitioning: one JSON file per table, or per month / year for logs ----
const MONTHLY: DataTable[] = ['checks', 'tasks', 'foodLog', 'journal', 'sessions', 'txns'];
const YEARLY: DataTable[] = ['weights'];

export function fileKey(table: DataTable, rec: Base & Record<string, unknown>): string {
  const date = (rec.date as string | undefined) ?? '';
  if (MONTHLY.includes(table) && date) return `${table}__${date.slice(0, 7)}.json`;
  if (YEARLY.includes(table) && date) return `${table}__${date.slice(0, 4)}.json`;
  return `${table}.json`;
}
const tableOfKey = (key: string) => key.split('__')[0].replace('.json', '') as DataTable;

interface RemoteFile {
  name: string;
  eTag: string;
  '@microsoft.graph.downloadUrl'?: string;
}

async function listRemote(tok: string): Promise<RemoteFile[]> {
  const out: RemoteFile[] = [];
  let url: string | null = GRAPH + ':/data:/children?$top=999';
  while (url) {
    const r: Response = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`OneDrive list failed (${r.status})`);
    const j = await r.json();
    out.push(...(j.value as RemoteFile[]).filter((f) => f.name.endsWith('.json')));
    url = j['@odata.nextLink'] ?? null;
  }
  return out;
}

export type SyncStatus = { state: 'idle' | 'syncing' | 'error' | 'off'; message?: string; at?: number };
let status: SyncStatus = { state: 'off' };
const statusListeners = new Set<(s: SyncStatus) => void>();
export const onSyncStatus = (fn: (s: SyncStatus) => void) => {
  statusListeners.add(fn);
  fn(status);
  return () => {
    statusListeners.delete(fn);
  };
};
const setStatus = (s: SyncStatus) => {
  status = s;
  statusListeners.forEach((fn) => fn(s));
};

let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (!running) running = doSync().finally(() => (running = null));
  return running;
}

async function doSync() {
  const acc = await account().catch(() => null);
  if (!acc) {
    setStatus({ state: 'off' });
    return;
  }
  if (!navigator.onLine) {
    setStatus({ state: 'idle', message: 'Offline, will sync later', at: status.at });
    return;
  }
  setStatus({ state: 'syncing' });
  const started = Date.now();
  try {
    const tok = await token();
    const states = new Map((await db.syncState.toArray()).map((s) => [s.key, s]));

    // 1. Pull files that changed remotely and merge (newest updatedAt wins per record).
    const remote = await listRemote(tok);
    for (const f of remote) {
      if (states.get(f.name)?.eTag === f.eTag) continue;
      const table = tableOfKey(f.name);
      if (!DATA_TABLES.includes(table)) continue;
      const r = f['@microsoft.graph.downloadUrl']
        ? await fetch(f['@microsoft.graph.downloadUrl'])
        : await graph(`:/data/${f.name}:/content`, {}, tok);
      if (!r.ok) throw new Error(`Download ${f.name} failed (${r.status})`);
      const { records } = (await r.json()) as { records: (Base & Record<string, unknown>)[] };
      const t = tableOf(table);
      const local = new Map((await t.bulkGet(records.map((x) => x.id))).filter(Boolean).map((x) => [x!.id, x!]));
      const newer = records.filter((rec) => !local.has(rec.id) || rec.updatedAt > local.get(rec.id)!.updatedAt);
      if (newer.length) await t.bulkPut(newer);
      // Remote copy is merged; remember its eTag but keep lastSynced so local-only changes still push.
      const prev = states.get(f.name);
      const s = { key: f.name, eTag: f.eTag, lastSynced: prev?.lastSynced ?? 0 };
      states.set(f.name, s);
      await db.syncState.put(s);
    }

    // 2. Push files that have local changes since the last push.
    const lastPush = Number(localStorage.getItem(LS_LASTPUSH) || 0);
    const remoteNames = new Set(remote.map((f) => f.name));
    for (const table of DATA_TABLES) {
      const t = tableOf(table);
      const changed = await t.where('updatedAt').above(lastPush).toArray();
      const keys = new Set(changed.map((r) => fileKey(table, r)));
      if (!lastPush) {
        // First sync on this device: also push files missing remotely.
        (await t.toArray()).forEach((r) => {
          const k = fileKey(table, r);
          if (!remoteNames.has(k)) keys.add(k);
        });
      }
      if (!keys.size) continue;
      const all = await t.toArray();
      for (const key of keys) {
        const records = all.filter((r) => fileKey(table, r) === key);
        const r = await graph(
          `:/data/${key}:/content`,
          { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ table, records }) },
          tok,
        );
        if (!r.ok) throw new Error(`Upload ${key} failed (${r.status})`);
        const item = await r.json();
        await db.syncState.put({ key, eTag: item.eTag, lastSynced: started });
      }
    }
    localStorage.setItem(LS_LASTPUSH, String(started));

    // 3. Weekly Excel export into OneDrive (on Sunday for this week, or later for the week before).
    await maybeAutoExport(tok);

    setStatus({ state: 'idle', at: Date.now() });
  } catch (e) {
    console.error(e);
    setStatus({ state: 'error', message: (e as Error).message, at: status.at });
  }
}

async function maybeAutoExport(tok: string) {
  const d = today();
  const week = weekday(d) === 0 ? isoWeek(d) : isoWeek(addDays(d, -weekday(d)));
  if (localStorage.getItem(LS_EXPORTED) === week) return;
  const { buildWorkbook } = await import('./export');
  const buf = await buildWorkbook();
  const r = await graph(
    `:/exports/Jonkers-${week}.xlsx:/content`,
    { method: 'PUT', headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: buf },
    tok,
  );
  if (r.ok) localStorage.setItem(LS_EXPORTED, week);
}

/** Upload a file the user exports manually to OneDrive/Apps/Jonkers/exports. */
export async function uploadExport(name: string, data: BlobPart, type: string) {
  const r = await graph(`:/exports/${name}:/content`, { method: 'PUT', headers: { 'Content-Type': type }, body: new Blob([data]) });
  if (!r.ok) throw new Error(`Upload failed (${r.status})`);
}

/** Wire up automatic syncing: on start, when the app becomes visible, when back online, and after edits. */
export function startAutoSync() {
  let timer: number | undefined;
  const soon = (ms = 4000) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void syncNow(), ms);
  };
  onLocalChange(() => soon());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && soon(500));
  window.addEventListener('online', () => soon(500));
  soon(300);
}
