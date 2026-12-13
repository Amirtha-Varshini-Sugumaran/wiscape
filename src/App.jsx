import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { supabase, isCloud } from './lib/supabase.js';
import { openDb, db, getMeta, setMeta } from './lib/db.js';
import { setSyncUser, startAutoSync, syncNow, onSyncStatus, getSyncStatus } from './lib/sync.js';
import { setAttachmentUser } from './lib/attachments.js';
import { createNotebook, createPage } from './lib/actions.js';
import { WELCOME } from './lib/welcome.js';
import Auth from './components/Auth.jsx';
import Sidebar from './components/Sidebar.jsx';
import PageView from './components/PageView.jsx';
import { ImportDialog, ExportButton } from './components/Transfer.jsx';

// ---------- theme ----------
function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('wiscape:theme') ||
    (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('wiscape:theme', theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    if (!isCloud) { setSession(null); return; }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!recovery) return;
    const pw = prompt('Choose a new password (min 6 characters)');
    if (pw && pw.length >= 6) supabase.auth.updateUser({ password: pw }).then(({ error }) => alert(error ? error.message : 'Password updated ✔'));
    setRecovery(false);
  }, [recovery]);

  if (session === undefined) return <div className="splash"><img src="/icon.svg" alt="" /></div>;
  if (isCloud && !session) return <Auth />;
  const userKey = session?.user?.id || 'local';
  return <Workspace key={userKey} userKey={userKey} email={session?.user?.email} />;
}

function Workspace({ userKey, email }) {
  // Open this user's local database synchronously before first render.
  useMemo(() => {
    openDb(userKey);
    setSyncUser(isCloud ? userKey : null);
    setAttachmentUser(userKey);
  }, [userKey]);

  const [theme, toggleTheme] = useTheme();
  const [currentId, setCurrentId] = useState(() => localStorage.getItem(`wiscape:current:${userKey}`));
  const [mode, setModeState] = useState(() => localStorage.getItem('wiscape:mode') || (innerWidth < 800 ? 'read' : 'split'));
  const [navOpen, setNavOpen] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [sync, setSync] = useState(getSyncStatus());

  const notebooks = useLiveQuery(() => db().notebooks.toArray(), [userKey]);
  const pages = useLiveQuery(() => db().pages.toArray(), [userKey]);

  useEffect(() => onSyncStatus(setSync), []);
  useEffect(() => startAutoSync(), [userKey]);

  // First run: create a welcome notebook (after checking the cloud, so a
  // new device doesn't add a second copy).
  useEffect(() => {
    (async () => {
      if (await getMeta('seeded')) return;
      if (isCloud) {
        await syncNow();
        if (getSyncStatus().state !== 'synced') return;
      }
      if ((await db().notebooks.count()) > 0) { await setMeta('seeded', true); return; }
      await setMeta('seeded', true);
      const nb = await createNotebook('Getting started', { icon: '🌄' });
      const p = await createPage(nb.id, null, 'Welcome to Wiscape', { icon: '👋', content: WELCOME });
      open(p.id);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey]);

  const setMode = (m) => { setModeState(m); localStorage.setItem('wiscape:mode', m); };
  const open = (id) => {
    setCurrentId(id);
    localStorage.setItem(`wiscape:current:${userKey}`, id);
    setNavOpen(false);
  };

  const page = pages?.find((p) => p.id === currentId && !p.deleted);
  const notebook = page && notebooks?.find((n) => n.id === page.notebook_id);
  const crumbs = useMemo(() => {
    if (!page || !pages) return [];
    const out = []; let p = page; let guard = 0;
    while (p && guard++ < 50) { out.unshift(p); p = p.parent_id && pages.find((x) => x.id === p.parent_id); }
    return out.slice(0, -1);
  }, [page, pages]);
  const kids = useMemo(() => (pages || []).filter((p) => p.parent_id === currentId && !p.deleted).sort((a, b) => a.position - b.position), [pages, currentId]);

  const onWikiLink = async (title) => {
    const t = title.toLowerCase();
    const found = pages.find((p) => !p.deleted && p.title.toLowerCase() === t);
    if (found) return open(found.id);
    if (confirm(`"${title}" doesn't exist yet. Create it?`)) {
      const p = await createPage(page.notebook_id, null, title);
      open(p.id);
    }
  };

  const signOut = async () => {
    if (!confirm('Sign out of Wiscape on this device?')) return;
    await syncNow();
    await supabase.auth.signOut();
  };

  if (!notebooks || !pages) return <div className="splash"><img src="/icon.svg" alt="" /></div>;

  const footer = (
    <>
      <SyncBadge sync={sync} />
      <div className="foot-buttons">
        <button className="btn small" onClick={() => setShowImport(true)}>⬆ Import</button>
        <ExportButton />
        <button className="btn small icon" onClick={toggleTheme} title="Dark / light">{theme === 'dark' ? '☀️' : '🌙'}</button>
      </div>
      {isCloud && (
        <div className="account">
          <span className="muted small ellipsis">{email}</span>
          <button className="link small" onClick={signOut}>Sign out</button>
        </div>
      )}
    </>
  );

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''}`}>
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <Sidebar notebooks={notebooks} pages={pages} currentId={currentId} onOpen={open} footer={footer} />
      <main className="main">
        <div className="mobile-bar">
          <button className="icon-btn big" onClick={() => setNavOpen(true)} aria-label="Menu">☰</button>
          <span className="mobile-title ellipsis">{page ? `${page.icon || '📄'} ${page.title}` : 'Wiscape'}</span>
          <button className="icon-btn big" onClick={toggleTheme}>{theme === 'dark' ? '☀️' : '🌙'}</button>
        </div>
        {page ? (
          <PageView key={page.id} page={page} notebook={notebook} crumbs={crumbs} children={kids}
            onOpen={open} onWikiLink={onWikiLink} mode={mode} setMode={setMode} />
        ) : (
          <div className="nothing">
            <img src="/icon.svg" alt="" />
            <h2>Pick a page</h2>
            <p className="muted">Choose a page from the sidebar, or create a notebook to begin.</p>
            <button className="btn primary" onClick={() => setNavOpen(true)}>Open notebooks</button>
          </div>
        )}
      </main>
      {showImport && <ImportDialog onClose={() => setShowImport(false)} onOpen={open} />}
    </div>
  );
}

function SyncBadge({ sync }) {
  const map = {
    local: ['🟡', 'Local mode — saved on this device only'],
    idle: ['⚪', 'Ready'],
    syncing: ['🔄', 'Syncing…'],
    synced: ['🟢', 'All changes saved to the cloud'],
    offline: ['🟠', 'Offline — changes will sync later'],
    error: ['🔴', 'Sync problem — will retry'],
  };
  const [dot, label] = map[sync.state] || map.idle;
  return <div className="sync" title={sync.error || ''}><span>{dot}</span><span className="small">{label}</span></div>;
}
