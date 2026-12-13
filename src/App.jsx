import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { supabase, isCloud } from './lib/supabase.js';
import { openDb, db, getMeta, setMeta } from './lib/db.js';
import { setSyncUser, startAutoSync, syncNow, onSyncStatus, getSyncStatus } from './lib/sync.js';
import { setAttachmentUser } from './lib/attachments.js';
import { createNotebook, createPage } from './lib/actions.js';
import { WELCOME, SAMPLE_PAGES } from './lib/welcome.js';
import Auth from './components/Auth.jsx';
import Sidebar from './components/Sidebar.jsx';
import PageView from './components/PageView.jsx';
import { ImportDialog } from './components/Transfer.jsx';
import Settings from './components/Settings.jsx';
import GraphView from './components/Graph.jsx';

const ICON = import.meta.env.BASE_URL + 'icon.svg';

// ---------- theme ----------
// 'dark' | 'light' | 'system' (follow the device)
function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('wiscape:theme') || 'system');
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (mq.matches ? 'light' : 'dark') : theme;
    };
    apply();
    localStorage.setItem('wiscape:theme', theme);
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return [theme, setTheme];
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

  if (session === undefined) return <div className="splash"><img src={ICON} alt="" /></div>;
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

  const [theme, setTheme] = useTheme();
  const [currentId, setCurrentId] = useState(() => localStorage.getItem(`wiscape:current:${userKey}`));
  const [mode, setModeState] = useState(() => localStorage.getItem('wiscape:mode') || (innerWidth < 800 ? 'read' : 'split'));
  const [navOpen, setNavOpen] = useState(false);
  const [view, setView] = useState('page'); // page | graph | settings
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
      for (const [title, icon, content] of SAMPLE_PAGES) await createPage(nb.id, p.id, title, { icon, content });
      open(p.id);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey]);

  const setMode = (m) => { setModeState(m); localStorage.setItem('wiscape:mode', m); };
  const open = (id) => {
    setView('page');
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
    // Like Obsidian: clicking a link to a page that doesn't exist yet creates it.
    const p = await createPage(page.notebook_id, null, title);
    open(p.id);
  };

  const signOut = async () => {
    if (!confirm('Sign out of Wiscape on this device?')) return;
    await syncNow();
    await supabase.auth.signOut();
  };

  if (!notebooks || !pages) return <div className="splash"><img src={ICON} alt="" /></div>;

  const footer = <SyncBadge sync={sync} />;
  const nav = (v) => { setView(v); setNavOpen(false); };
  const titles = { graph: '🕸 Graph view', settings: '⚙️ Settings' };

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''}`}>
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <Sidebar notebooks={notebooks} pages={pages} currentId={currentId} onOpen={open} footer={footer}
        view={view} onNav={nav} onImport={() => { setShowImport(true); setNavOpen(false); }} />
      <main className="main">
        <div className="mobile-bar">
          <button className="icon-btn big" onClick={() => setNavOpen(true)} aria-label="Menu">☰</button>
          <span className="mobile-title ellipsis">{titles[view] || (page ? `${page.icon || '📄'} ${page.title}` : 'Wiscape')}</span>
          <button className="icon-btn big" onClick={() => nav(view === 'settings' ? 'page' : 'settings')} aria-label="Settings">⚙️</button>
        </div>
        {view === 'graph' ? (
          <GraphView pages={pages} notebooks={notebooks} currentId={currentId} onOpen={open} />
        ) : view === 'settings' ? (
          <Settings theme={theme} setTheme={setTheme} mode={mode} setMode={setMode} sync={sync} email={email}
            onSignOut={signOut} onImport={() => setShowImport(true)} notebooks={notebooks} pages={pages} />
        ) : page ? (
          <PageView key={page.id} page={page} notebook={notebook} crumbs={crumbs} children={kids}
            onOpen={open} onWikiLink={onWikiLink} mode={mode} setMode={setMode} allPages={pages} notebooks={notebooks} />
        ) : (
          <div className="nothing">
            <img src={ICON} alt="" />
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
