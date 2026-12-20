import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

/** Loads a setup passed in the link itself (#/setup?d=<base64url JSON>), so nothing personal lives in the code. */
export default function Setup() {
  const [params] = useSearchParams();
  const [msg, setMsg] = useState('Loading your setup…');
  useEffect(() => {
    const d = params.get('d');
    if (!d) {
      setMsg('This link has no setup data in it.');
      return;
    }
    (async () => {
      try {
        const b64 = d.replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const json = new TextDecoder().decode(bytes);
        const { importJson } = await import('../lib/export');
        const n = await importJson(json);
        setMsg(`Done. Loaded ${n} items: your routines and targets are in.`);
      } catch (e) {
        setMsg(`Could not load the setup: ${(e as Error).message}`);
      }
    })();
  }, [params]);
  return (
    <>
      <div className="topbar"><h1>Setup</h1></div>
      <div className="card stack">
        <div>{msg}</div>
        <Link to="/" className="btn primary block">Go to the home screen</Link>
      </div>
    </>
  );
}
