import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, live, NOTE_FOLDERS, patch, remove, save, type Note } from '../lib/db';
import { Empty, Sheet } from '../components/ui';

export default function NotesPage() {
  const notes = useLiveQuery(async () => live(await db.notes.toArray()), []) ?? [];
  const [folder, setFolder] = useState<string>('All');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Note | 'new' | null>(null);
  const folders = [...new Set([...NOTE_FOLDERS, ...notes.map((n) => n.folder)])];
  const ql = q.toLowerCase();
  const shown = notes
    .filter((n) => folder === 'All' || n.folder === folder)
    .filter((n) => !ql || n.title.toLowerCase().includes(ql) || n.body.toLowerCase().includes(ql) || n.tags.some((t) => t.toLowerCase().includes(ql)))
    .sort((a, b) => b.pinned - a.pinned || b.updatedAt - a.updatedAt);

  return (
    <>
      <div className="topbar">
        <h1>Notes</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>+ New</button>
      </div>
      <input type="search" placeholder="Search notes and tags" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tabs" style={{ marginTop: 10 }}>
        {['All', ...folders].map((f) => (
          <button key={f} className={`tab ${folder === f ? 'on' : ''}`} onClick={() => setFolder(f)}>
            {f} {f !== 'All' && <span className="faint">{notes.filter((n) => n.folder === f).length || ''}</span>}
          </button>
        ))}
      </div>
      {shown.map((n) => (
        <button key={n.id} className="card link" style={{ width: '100%', textAlign: 'left' }} onClick={() => setEditing(n)}>
          <div className="row spread">
            <b>{n.pinned ? '📌 ' : ''}{n.title || 'Untitled'}</b>
            <span className="faint small">{new Date(n.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
          </div>
          <div className="muted small" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', marginTop: 4 }}>{n.body}</div>
          <div className="row wrap" style={{ gap: 4, marginTop: 6 }}>
            <span className="badge">{n.folder}</span>
            {n.tags.map((t) => <span key={t} className="badge accent">#{t}</span>)}
          </div>
        </button>
      ))}
      {shown.length === 0 && <Empty>{q ? 'No notes match.' : 'No notes here yet.'}</Empty>}
      {editing && <NoteEditor n={editing === 'new' ? undefined : editing} folder={folder === 'All' ? 'Inbox' : folder} folders={folders} onClose={() => setEditing(null)} />}
    </>
  );
}

function NoteEditor({ n, folder, folders, onClose }: { n?: Note; folder: string; folders: string[]; onClose: () => void }) {
  const [title, setTitle] = useState(n?.title ?? '');
  const [body, setBody] = useState(n?.body ?? '');
  const [f, setF] = useState(n?.folder ?? folder);
  const [newFolder, setNewFolder] = useState('');
  const [tags, setTags] = useState((n?.tags ?? []).join(', '));
  const [pinned, setPinned] = useState<0 | 1>(n?.pinned ?? 0);
  const submit = async () => {
    const data = {
      title: title.trim(),
      body,
      folder: newFolder.trim() || f,
      tags: tags.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean),
      pinned,
    };
    if (!data.title && !data.body.trim()) return onClose();
    if (n) await patch(db.notes, n.id, data);
    else await save(db.notes, { ...data, createdAt: Date.now() } as Note);
    onClose();
  };
  return (
    <Sheet open onClose={submit} title={n ? 'Edit note' : 'New note'}>
      <div className="stack">
        <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} style={{ fontWeight: 600 }} />
        <textarea placeholder="Write…" value={body} onChange={(e) => setBody(e.target.value)} style={{ minHeight: 220 }} autoFocus={!n} spellCheck />
        <div className="grid2">
          <label className="field">
            <span>Folder</span>
            <select value={f} onChange={(e) => setF(e.target.value)}>
              {folders.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="field"><span>Or a new folder</span><input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} /></label>
        </div>
        <label className="field"><span>Tags, separated by commas</span><input value={tags} onChange={(e) => setTags(e.target.value)} /></label>
        <div className="row wrap">
          <button className="btn primary" onClick={submit}>Save</button>
          <button className="btn ghost" onClick={() => setPinned(pinned ? 0 : 1)}>{pinned ? 'Unpin' : 'Pin'}</button>
          {n && <button className="btn ghost danger" onClick={async () => { await remove(db.notes, n.id); onClose(); }}>Delete</button>}
        </div>
      </div>
    </Sheet>
  );
}
