import { useEffect, useMemo, useRef, useState } from 'react';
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
import Icon from './components/Icons.jsx';
import { setPendingJump, jumpTo } from './lib/jump.js';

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

// 'studio' (clean, Obsidian-like) | 'alpine' (Alpine dusk)
function useLook() {
  const [look, setLook] = useState(() => localStorage.getItem('wiscape:look') || 'studio');
  useEffect(() => {
    document.documentElement.dataset.look = look;
    localStorage.setItem('wiscape:look', look);
  }, [look]);
  return [look, setLook];
}

// Open tabs and back/forward history, like a browser.
function useTabs(userKey) {
  const key = `wiscape:tabs:${userKey}`;
  const [state, setState] = useState(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key));
      if (s?.tabs?.length) return { tabs: s.tabs, active: Math.min(s.active || 0, s.tabs.length - 1) };
    } catch { /* ignore */ }
    return { tabs: [localStorage.getItem(`wiscape:current:${userKey}`) || null], active: 0 };
  });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(state)); }, [key, state]);
  const hist = useRef(null);
  if (!hist.current) { const first = state.tabs[state.active]; hist.current = first ? { list: [first], i: 0 } : { list: [], i: -1 }; }
  const [, bump] = useState(0);

  const show = (id, { newTab = false, fromHistory = false } = {}) => {
    setState(({ tabs, active }) => {
      const t = [...tabs];
      if (newTab) { t.push(id); return { tabs: t, active: t.length - 1 }; }
      const at = t.indexOf(id);
      if (at >= 0) return { tabs: t, active: at };
      t[active] = id;
      return { tabs: t, active };
    });
    if (!fromHistory && id) {
      const h = hist.current;
      if (h.list[h.i] !== id) { h.list = h.list.slice(0, h.i + 1).concat(id).slice(-100); h.i = h.list.length - 1; }
    }
    bump((n) => n + 1);
  };
  const go = (d) => {
    const h = hist.current;
    const i = h.i + d;
    if (i < 0 || i >= h.list.length) return null;
    h.i = i;
    return h.list[i];
  };
  const close = (i) => setState(({ tabs, active }) => {
    const t = tabs.filter((_, j) => j !== i);
    if (!t.length) return { tabs: [null], active: 0 };
    return { tabs: t, active: i < active ? active - 1 : Math.min(active, t.length - 1) };
  });
  const activate = (i) => setState((s) => ({ ...s, active: i }));
  const h = hist.current;
  return {
    tabs: state.tabs, active: state.active, currentId: state.tabs[state.active] ?? null,
    show, close, activate, go, canBack: h.i > 0, canFwd: h.i < h.list.length - 1,
  };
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
  const [look, setLook] = useLook();
  const tabs = useTabs(userKey);
  const currentId = tabs.currentId;
  const [sideHidden, setSideHidden] = useState(() => localStorage.getItem('wiscape:side-hidden') === '1');
  const toggleSide = () => setSideHidden((v) => { localStorage.setItem('wiscape:side-hidden', v ? '0' : '1'); return !v; });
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
  const open = (id, opts) => {
    setView('page');
    tabs.show(id, opts);
    if (id) localStorage.setItem(`wiscape:current:${userKey}`, id);
    setNavOpen(false);
  };
  const goHistory = (d) => { const id = tabs.go(d); if (id) open(id, { fromHistory: true }); };

  const page = pages?.find((p) => p.id === currentId && !p.deleted);
  const notebook = page && notebooks?.find((n) => n.id === page.notebook_id);
  const crumbs = useMemo(() => {
    if (!page || !pages) return [];
    const out = []; let p = page; let guard = 0;
    while (p && guard++ < 50) { out.unshift(p); p = p.parent_id && pages.find((x) => x.id === p.parent_id); }
    return out.slice(0, -1);
  }, [page, pages]);
  const kids = useMemo(() => (pages || []).filter((p) => p.parent_id === currentId && !p.deleted).sort((a, b) => a.position - b.position), [pages, currentId]);

  const onWikiLink = async (title, heading) => {
    const t = title.toLowerCase();
    const found = pages.find((p) => !p.deleted && p.title.toLowerCase() === t);
    if (found) {
      if (found.id === currentId) { if (heading) jumpTo(heading); return; }
      setPendingJump(heading);
      return open(found.id);
    }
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
  const newNote = async () => {
    const live = notebooks.filter((n) => !n.deleted).sort((a, b) => a.position - b.position);
    const nbId = page?.notebook_id || live[0]?.id || (await createNotebook('My notes')).id;
    const p = await createPage(nbId, null);
    open(p.id);
  };
  const focusSearch = () => {
    if (sideHidden) toggleSide();
    setNavOpen(true);
    setView((v) => v);
    setTimeout(() => document.querySelector('.search input')?.focus(), 60);
  };
  const tabTitle = (id) => { const p = id && pages.find((x) => x.id === id && !x.deleted); return p ? p.title : 'New tab'; };
  const nav = (v) => { setView(v); setNavOpen(false); };
  const titles = { graph: '🕸 Graph view', settings: '⚙️ Settings' };

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''} ${sideHidden ? 'side-hidden' : ''}`}>
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <nav className="ribbon" aria-label="Tools">
        <button className="rb" title={sideHidden ? 'Show file list' : 'Hide file list'} onClick={toggleSide}><Icon name="sidebar" /></button>
        <button className="rb" title="Search" onClick={focusSearch}><Icon name="search" /></button>
        <button className={`rb ${view === 'graph' ? 'on' : ''}`} title="Graph view" onClick={() => nav(view === 'graph' ? 'page' : 'graph')}><Icon name="graph" /></button>
        <button className="rb" title="New note" onClick={newNote}><Icon name="note" /></button>
        <button className="rb" title="Import notes" onClick={() => setShowImport(true)}><Icon name="upload" /></button>
        <span className="rb-gap" />
        <button className={`rb ${view === 'settings' ? 'on' : ''}`} title="Settings" onClick={() => nav(view === 'settings' ? 'page' : 'settings')}><Icon name="settings" /></button>
      </nav>
      <Sidebar notebooks={notebooks} pages={pages} currentId={currentId} onOpen={open} footer={footer}
        view={view} onNav={nav} onImport={() => { setShowImport(true); setNavOpen(false); }} onNewNote={newNote} />
      <main className="main">
        <div className="tabbar" role="tablist">
          {tabs.tabs.map((id, i) => {
            const on = i === tabs.active && view === 'page';
            return (
              <div key={i} role="tab" aria-selected={on} className={`tab ${on ? 'on' : ''}`}
                onClick={() => { setView('page'); tabs.activate(i); }}
                onAuxClick={(e) => { if (e.button === 1) tabs.close(i); }}>
                <span className="tab-title">{tabTitle(id)}</span>
                <button className="tab-x" title="Close tab" onClick={(e) => { e.stopPropagation(); tabs.close(i); }}><Icon name="x" size={14} /></button>
              </div>
            );
          })}
          <button className="tab-new" title="New tab" onClick={() => open(null, { newTab: true })}><Icon name="plus" size={16} /></button>
          <span className="tab-fill" />
          {view !== 'page' && <span className="tab-view">{titles[view]}</span>}
        </div>
        <div className="mobile-bar">
          <button className="icon-btn big" onClick={() => setNavOpen(true)} aria-label="Open file list"><Icon name="menu" size={20} /></button>
          <span className="mobile-title ellipsis">{titles[view] || (page ? `${page.icon || '📄'} ${page.title}` : 'Wiscape')}</span>
          <button className="icon-btn big" onClick={() => nav(view === 'settings' ? 'page' : 'settings')} aria-label="Settings"><Icon name="settings" size={19} /></button>
        </div>
        {view === 'graph' ? (
          <GraphView pages={pages} notebooks={notebooks} currentId={currentId} onOpen={open} />
        ) : view === 'settings' ? (
          <Settings theme={theme} setTheme={setTheme} look={look} setLook={setLook} mode={mode} setMode={setMode} sync={sync} email={email}
            onSignOut={signOut} onImport={() => setShowImport(true)} notebooks={notebooks} pages={pages} />
        ) : page ? (
          <PageView key={page.id} page={page} notebook={notebook} crumbs={crumbs} children={kids}
            onOpen={open} onWikiLink={onWikiLink} mode={mode} setMode={setMode} allPages={pages} notebooks={notebooks}
            nav={{ canBack: tabs.canBack, canFwd: tabs.canFwd, back: () => goHistory(-1), fwd: () => goHistory(1) }} />
        ) : (
          <div className="nothing">
            <img src={ICON} alt="" />
            <h2>Pick a page</h2>
            <p className="muted">Choose a page from the file list, or start a new note.</p>
            <div className="nothing-actions">
              <button className="btn primary" onClick={newNote}>New note</button>
              <button className="btn mobile-only" onClick={() => setNavOpen(true)}>Open notebooks</button>
            </div>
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
