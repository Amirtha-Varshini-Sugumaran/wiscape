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
import { MAIN, findRegistry, parseRegistry, vaultOf, isSystemNotebook, setCurrentVault, createVault, renameVault, deleteVault, toggleFavourite } from './lib/vaults.js';
import { TreeIndex } from './components/PageView.jsx';
import { VaultManager } from './components/Vaults.jsx';
import { findOtherNotes, copyOtherNotes, dismissOtherNotes } from './lib/localImport.js';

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

// Appearance and editor preferences, saved on this device.
const PREF_DEFAULTS = { accent: '', fontSize: 16, uiFont: '', textFont: '', monoFont: '', readable: true, inlineTitle: true, vaultName: 'Wiscape', newNoteIn: 'current' };
function usePrefs() {
  const [prefs, setPrefs] = useState(() => {
    try { return { ...PREF_DEFAULTS, ...JSON.parse(localStorage.getItem('wiscape:prefs') || '{}') }; } catch { return PREF_DEFAULTS; }
  });
  useEffect(() => {
    localStorage.setItem('wiscape:prefs', JSON.stringify(prefs));
    const r = document.documentElement;
    const set = (k, v, flag) => {
      if (v) { r.style.setProperty(k, v); if (flag) r.dataset[flag] = '1'; }
      else { r.style.removeProperty(k); if (flag) delete r.dataset[flag]; }
    };
    set('--accent', prefs.accent);
    set('--accent-soft', prefs.accent && `color-mix(in srgb, ${prefs.accent} 16%, transparent)`);
    set('--font', prefs.uiFont && `${prefs.uiFont}, system-ui, sans-serif`);
    set('--text-font', prefs.textFont && `${prefs.textFont}, system-ui, sans-serif`, 'textfont');
    set('--mono', prefs.monoFont && `${prefs.monoFont}, ui-monospace, monospace`);
    set('--md-size', prefs.fontSize !== 16 && `${prefs.fontSize}px`, 'mdsize');
    if (prefs.readable) delete r.dataset.wide; else r.dataset.wide = '1';
    if (prefs.inlineTitle) delete r.dataset.notitle; else r.dataset.notitle = '1';
  }, [prefs]);
  return [prefs, (k, v) => setPrefs((p) => ({ ...p, [k]: v }))];
}

/** Ctrl+O: type part of a note's name and press Enter to open it. */
function QuickSwitcher({ pages, notebooks, onOpen, onClose, onCreate }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const nbName = useMemo(() => Object.fromEntries(notebooks.map((n) => [n.id, n.title])), [notebooks]);
  const list = useMemo(() => {
    const live = pages.filter((p) => !p.deleted);
    const t = q.trim().toLowerCase();
    const hits = t ? live.filter((p) => p.title.toLowerCase().includes(t)) : [...live].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    return hits.slice(0, 40);
  }, [q, pages]);
  useEffect(() => setSel(0), [q]);
  const pick = (p) => { onOpen(p.id); onClose(); };
  return (
    <div className="qs-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="qs" role="dialog" aria-label="Go to note">
        <input autoFocus className="qs-input" placeholder="Find or create a note…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(i + 1, list.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)); }
            if (e.key === 'Enter') { if (list[sel]) pick(list[sel]); else if (q.trim()) { onCreate(q.trim()); onClose(); } }
          }} />
        <div className="qs-list">
          {list.map((p, i) => (
            <button key={p.id} className={`qs-item ${i === sel ? 'on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => pick(p)}>
              <span className="qs-title">{p.title}</span><span className="qs-path">{nbName[p.notebook_id]}</span>
            </button>
          ))}
          {!list.length && q.trim() && <div className="qs-empty">No note called “{q.trim()}”. Press Enter to create it.</div>}
        </div>
        <div className="qs-foot"><span><kbd>↑↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span><kbd>Esc</kbd> to close</span></div>
      </div>
    </div>
  );
}

// Open tabs and back/forward history, like a browser.
function loadTabs(userKey) {
  const key = `wiscape:tabs:${userKey}`;
  try {
    const s = JSON.parse(localStorage.getItem(key));
    if (s?.tabs?.length) return { key, tabs: s.tabs, active: Math.min(s.active || 0, s.tabs.length - 1) };
  } catch { /* ignore */ }
  return { key, tabs: [localStorage.getItem(`wiscape:current:${userKey}`) || null], active: 0 };
}
function useTabs(userKey) {
  const key = `wiscape:tabs:${userKey}`;
  let [state, setState] = useState(() => loadTabs(userKey));
  const hist = useRef(null);
  // Each vault keeps its own tabs: switching vaults swaps them over.
  if (state.key !== key) { state = loadTabs(userKey); setState(state); hist.current = null; }
  useEffect(() => { if (state.key === key) localStorage.setItem(key, JSON.stringify({ tabs: state.tabs, active: state.active })); }, [key, state]);
  if (!hist.current) { const first = state.tabs[state.active]; hist.current = first ? { list: [first], i: 0 } : { list: [], i: -1 }; }
  const [, bump] = useState(0);

  const show = (id, { newTab = false, fromHistory = false } = {}) => {
    setState(({ tabs, active }) => {
      const t = [...tabs];
      if (newTab) { t.push(id); return { key, tabs: t, active: t.length - 1 }; }
      const at = t.indexOf(id);
      if (at >= 0) return { key, tabs: t, active: at };
      t[active] = id;
      return { key, tabs: t, active };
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
    if (!t.length) return { key, tabs: [null], active: 0 };
    return { key, tabs: t, active: i < active ? active - 1 : Math.min(active, t.length - 1) };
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
  const [prefs, setPref] = usePrefs();
  const [showSwitcher, setShowSwitcher] = useState(false);
  const [settingsTab, setSettingsTab] = useState('general');
  const vaultKey = `wiscape:vault:${userKey}`;
  const [vault, setVault] = useState(() => localStorage.getItem(vaultKey) || MAIN);
  const [showVaults, setShowVaults] = useState(false); // false | true | { deleteId }
  const [focus, setFocus] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(() => localStorage.getItem('wiscape:outline') === '1');
  const toggleOutline = () => setOutlineOpen((v) => { localStorage.setItem('wiscape:outline', v ? '0' : '1'); return !v; });
  const [tagQuery, setTagQuery] = useState(null); // { q, n } asks the file list to search
  const [importAfter, setImportAfter] = useState(false);
  const notebooksAll = useLiveQuery(() => db().notebooks.toArray(), [userKey]);
  const pagesAll = useLiveQuery(() => db().pages.toArray(), [userKey]);
  const reg = useMemo(() => {
    if (!notebooksAll || !pagesAll) return null;
    const { sysIds, page: regPage, raw } = findRegistry(notebooksAll, pagesAll);
    return { ...parseRegistry(regPage, prefs.vaultName || 'Wiscape', raw), sysIds };
  }, [notebooksAll, pagesAll, prefs.vaultName]);
  const activeVault = !reg ? MAIN : reg.vaults.some((v) => v.id === vault) ? vault : (reg.vaults[0]?.id || MAIN);
  const vaultInfo = reg?.vaults.find((v) => v.id === activeVault);
  const vaultName = vaultInfo?.name || prefs.vaultName || 'Wiscape';
  setCurrentVault(activeVault, prefs.vaultName || 'Wiscape');
  // Only this vault's notebooks and pages are shown (the hidden system notebook never is).
  const notebooks = useMemo(() => notebooksAll && reg && notebooksAll.filter((n) => !reg.sysIds.has(n.id) && !isSystemNotebook(n) && vaultOf(reg, n.id) === activeVault), [notebooksAll, reg, activeVault]);
  const pages = useMemo(() => {
    if (!pagesAll || !notebooks) return undefined;
    const ok = new Set(notebooks.map((n) => n.id));
    return pagesAll.filter((p) => ok.has(p.notebook_id));
  }, [pagesAll, notebooks]);
  useEffect(() => { document.title = vaultName; }, [vaultName]);
  useEffect(() => { if (importAfter) { setImportAfter(false); setShowImport(true); } }, [importAfter]);
  const switchVault = (id) => { localStorage.setItem(vaultKey, id); setVault(id); setView('page'); setShowVaults(false); };
  const tabs = useTabs(activeVault === MAIN ? userKey : `${userKey}:${activeVault}`);
  const currentId = tabs.currentId;
  const [sideHidden, setSideHidden] = useState(() => localStorage.getItem('wiscape:side-hidden') === '1');
  const toggleSide = () => setSideHidden((v) => { localStorage.setItem('wiscape:side-hidden', v ? '0' : '1'); return !v; });
  const [mode, setModeState] = useState(() => localStorage.getItem('wiscape:mode') || (innerWidth < 800 ? 'read' : 'split'));
  const [navOpen, setNavOpen] = useState(false);
  const [view, setView] = useState('page'); // page | graph | settings
  const [showImport, setShowImport] = useState(false);
  const [sync, setSync] = useState(getSyncStatus());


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
      if ((await db().notebooks.filter((n) => n.title !== '.wiscape-system').count()) > 0) { await setMeta('seeded', true); return; }
      await setMeta('seeded', true);
      const nb = await createNotebook('Getting started', { icon: '🌄' });
      const p = await createPage(nb.id, null, 'Welcome to Wiscape', { icon: '👋', content: WELCOME });
      for (const [title, icon, content] of SAMPLE_PAGES) await createPage(nb.id, p.id, title, { icon, content });
      open(p.id);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey]);

  // Notes on this browser that live outside the signed-in account.
  const [otherNotes, setOtherNotes] = useState([]);
  const [copying, setCopying] = useState(false);
  useEffect(() => {
    if (!isCloud) return;
    let alive = true;
    const t = setTimeout(() => findOtherNotes(userKey).then((f) => alive && setOtherNotes(f)).catch(() => {}), 2500);
    return () => { alive = false; clearTimeout(t); };
  }, [userKey]);
  const otherCount = otherNotes.reduce((a, f) => a + f.pages, 0);
  const copyOther = async () => {
    setCopying(true);
    try {
      const n = await copyOtherNotes(userKey, otherNotes.map((f) => f.name));
      setOtherNotes([]);
      setTimeout(() => alert(`Copied ${n} note${n === 1 ? '' : 's'} into your account. They will appear on your other devices after the next sync.`), 50);
    } finally { setCopying(false); }
  };
  const skipOther = async () => { await dismissOtherNotes(otherNotes.map((f) => f.name)); setOtherNotes([]); };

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

  // Keyboard shortcuts, like a desktop notes app.
  const keyRef = useRef({});
  keyRef.current = { newNote: () => newNote(), mode, setMode };
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && document.querySelector('.app.focus') && !document.querySelector('.modal-back, .qs-back, .vm-back, .settings-back')) { setFocus(false); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setFocus((f) => !f); return; }
      const k = e.key.toLowerCase();
      if (k === 'o') { e.preventDefault(); setShowSwitcher(true); }
      else if (k === 'n' && !e.shiftKey) { e.preventDefault(); keyRef.current.newNote(); }
      else if (k === 'e') { e.preventDefault(); const { mode: m, setMode: sm } = keyRef.current; sm(m === 'read' ? 'edit' : 'read'); }
      else if (k === ',') { e.preventDefault(); setSettingsTab('general'); setView('settings'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!notebooks || !pages || !reg) return <div className="splash"><img src={ICON} alt="" /></div>;

  const footer = <SyncBadge sync={sync} />;
  const favIds = new Set(reg.fav || []);
  const favourites = pages.filter((p) => favIds.has(p.id) && !p.deleted);
  const showTag = (t) => { setTagQuery((q) => ({ q: '#' + t, n: (q?.n || 0) + 1 })); if (sideHidden) toggleSide(); setNavOpen(true); };
  const openNb = currentId?.startsWith?.('nb:') ? notebooks.find((n) => n.id === currentId.slice(3) && !n.deleted) : null;
  const newNote = async (title) => {
    const live = notebooks.filter((n) => !n.deleted).sort((a, b) => a.position - b.position);
    const nbId = (prefs.newNoteIn === 'current' && page?.notebook_id) || live[0]?.id || (await createNotebook('My notes')).id;
    const p = await createPage(nbId, null, typeof title === 'string' ? title : 'Untitled');
    open(p.id);
  };
  const closeCurrentTab = () => tabs.close(tabs.active);
  const focusSearch = () => {
    if (sideHidden) toggleSide();
    setNavOpen(true);
    setView((v) => v);
    setTimeout(() => document.querySelector('.search input')?.focus(), 60);
  };
  const tabTitle = (id) => {
    if (id?.startsWith?.('nb:')) { const n = notebooks.find((x) => x.id === id.slice(3)); return n ? n.title : 'Notebook'; }
    const p = id && pages.find((x) => x.id === id && !x.deleted); return p ? p.title : 'New tab';
  };
  const nav = (v) => { setView(v); setNavOpen(false); };
  const titles = { graph: '🕸 Graph view', settings: '⚙️ Settings' };

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''} ${sideHidden ? 'side-hidden' : ''} ${focus ? 'focus' : ''}`}>
      {focus && <button className="focus-exit" onClick={() => setFocus(false)} title="Leave focus mode (Esc)"><Icon name="focus" size={15} /> Exit focus</button>}
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <nav className="ribbon" aria-label="Tools">
        <button className="rb" title={sideHidden ? 'Show file list' : 'Hide file list'} onClick={toggleSide}><Icon name="sidebar" /></button>
        <button className="rb" title="Search" onClick={focusSearch}><Icon name="search" /></button>
        <button className={`rb ${view === 'graph' ? 'on' : ''}`} title="Graph view" onClick={() => nav(view === 'graph' ? 'page' : 'graph')}><Icon name="graph" /></button>
        <button className="rb" title="Quick switcher (Ctrl+O)" onClick={() => setShowSwitcher(true)}><Icon name="files" /></button>
        <button className="rb" title="New note (Ctrl+N)" onClick={() => newNote()}><Icon name="note" /></button>
        <button className="rb" title="Import notes" onClick={() => setShowImport(true)}><Icon name="upload" /></button>
        <span className="rb-gap" />
      </nav>
      <Sidebar notebooks={notebooks} pages={pages} currentId={currentId} onOpen={open} footer={footer}
        view={view} onNav={(v, t) => { if (t) setSettingsTab(t); nav(v); }} onImport={() => { setShowImport(true); setNavOpen(false); }}
        onNewNote={() => newNote()} vaultName={vaultName} favourites={favourites} tagQuery={tagQuery}
        vaults={reg.vaults} activeVault={activeVault} onSwitchVault={switchVault} onManageVaults={() => setShowVaults(true)} />
      <main className="main">
        {otherCount > 0 && (
          <div className="other-notes" role="status">
            <span>{otherCount} note{otherCount === 1 ? '' : 's'} on this device {otherCount === 1 ? "isn't" : "aren't"} in your account yet, so your other devices can't see {otherCount === 1 ? 'it' : 'them'}.</span>
            <span className="on-actions">
              <button className="btn primary" disabled={copying} onClick={copyOther}>{copying ? 'Copying…' : 'Copy to my account'}</button>
              <button className="btn" disabled={copying} onClick={skipOther}>Not now</button>
            </span>
          </div>
        )}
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
          <button className="icon-btn big" onClick={() => { setSettingsTab('general'); nav(view === 'settings' ? 'page' : 'settings'); }} aria-label="Settings"><Icon name="settings" size={19} /></button>
        </div>
        {view === 'graph' ? (
          <GraphView pages={pages} notebooks={notebooks} currentId={currentId} onOpen={open} />
        ) : page ? (
          <PageView key={page.id} page={page} notebook={notebook} crumbs={crumbs} children={kids}
            onOpen={open} onWikiLink={onWikiLink} mode={mode} setMode={setMode} allPages={pages} notebooks={notebooks}
            sync={sync} nav={{ canBack: tabs.canBack, canFwd: tabs.canFwd, back: () => goHistory(-1), fwd: () => goHistory(1) }}
            onTag={showTag} fav={favIds.has(page.id)} onToggleFav={() => toggleFavourite(page.id)}
            focus={focus} onToggleFocus={() => setFocus((f) => !f)} outlineOpen={outlineOpen} onToggleOutline={toggleOutline} />
        ) : openNb ? (
          <div className="page nb-view">
            <div className="page-bar">
              <div className="hist">
                <button className="icon-btn hd" title="Back" disabled={!tabs.canBack} onClick={() => goHistory(-1)}><Icon name="back" /></button>
                <button className="icon-btn hd" title="Forward" disabled={!tabs.canFwd} onClick={() => goHistory(1)}><Icon name="forward" /></button>
              </div>
              <div className="crumbs"><span className="crumb here">{openNb.icon} {openNb.title}</span></div>
            </div>
            <div className="nb-view-body">
              <div className="nb-view-head"><span className="nb-view-icon">{openNb.icon || '📓'}</span><h1>{openNb.title}</h1></div>
              <TreeIndex notebookId={openNb.id} pages={pages} onOpen={open} title="Index"
                onAdd={async () => open((await createPage(openNb.id, null)).id)} addLabel="＋ New page" />
            </div>
          </div>
        ) : (
          <div className="nothing">
            <div className="empty-title">No file is open</div>
            <div className="empty-actions">
              <button className="empty-link" onClick={() => newNote()}>Create new note <kbd>Ctrl + N</kbd></button>
              <button className="empty-link" onClick={() => setShowSwitcher(true)}>Go to file <kbd>Ctrl + O</kbd></button>
              <button className="empty-link mobile-only" onClick={() => setNavOpen(true)}>Open file list</button>
              {tabs.tabs.length > 1 && <button className="empty-link" onClick={closeCurrentTab}>Close</button>}
            </div>
          </div>
        )}
      </main>
      {view === 'settings' && (
        <Settings onFindOther={async () => { await setMeta('otherNotesDismissed', []); const f = await findOtherNotes(userKey); setOtherNotes(f); return f.reduce((a, x) => a + x.pages, 0); }} theme={theme} setTheme={setTheme} look={look} setLook={setLook} prefs={prefs} setPref={setPref}
          mode={mode} setMode={setMode} sync={sync} email={email} initial={settingsTab}
          onSignOut={signOut} onImport={() => { setView('page'); setShowImport(true); }} onClose={() => setView('page')} notebooks={notebooks} pages={pages}
          vaultName={vaultName} onRenameVault={(n) => renameVault(activeVault, n, prefs.vaultName)} onManageVaults={() => { setView('page'); setShowVaults(true); }} onDeleteVault={() => { setView('page'); setShowVaults({ deleteId: activeVault }); }} />
      )}
      {showSwitcher && <QuickSwitcher pages={pages} notebooks={notebooks} onOpen={open} onClose={() => setShowSwitcher(false)} onCreate={(t) => newNote(t)} />}
      {showImport && <ImportDialog onClose={() => setShowImport(false)} onOpen={open} />}
      {showVaults && (
        <VaultManager reg={reg} notebooks={notebooksAll} pages={pagesAll} active={activeVault} sync={sync}
          onClose={() => setShowVaults(false)}
          onPick={switchVault}
          onRename={(id, n) => renameVault(id, n, prefs.vaultName)}
          initialDelete={showVaults?.deleteId}
          onDelete={async (v) => {
            const next = reg.vaults.find((x) => x.id !== v.id);
            if (!next) return;
            if (v.id === activeVault) { localStorage.setItem(vaultKey, next.id); setVault(next.id); setView('page'); }
            await deleteVault(v.id, prefs.vaultName);
          }}
          onCreate={async (n) => { const id = await createVault(n, prefs.vaultName); if (id) switchVault(id); }}
          onImportAsVault={async (n) => { const id = await createVault(n, prefs.vaultName); if (id) { switchVault(id); setImportAfter(true); } }} />
      )}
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
  const when = sync.lastSynced ? new Date(sync.lastSynced).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  const canSync = sync.state !== 'local';
  return (
    <button type="button" className="sync sync-btn" disabled={!canSync} onClick={() => syncNow()}
      title={sync.error ? `Sync problem: ${sync.error} — tap to retry` : canSync ? 'Tap to sync now' : ''}>
      <span>{dot}</span>
      <span className="small">{label}{when && sync.state === 'synced' ? ` · ${when}` : ''}{canSync && sync.state !== 'syncing' ? ' · tap to sync' : ''}</span>
      {sync.state === 'error' && sync.error && <span className="small sync-err">{sync.error}</span>}
    </button>
  );
}
