import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Editor from './Editor.jsx';
import Preview, { toggleTaskAt } from './Preview.jsx';
import InsertMenu from './InsertMenu.jsx';
import Connections from './Connections.jsx';
import { updatePage, createPage } from '../lib/actions.js';
import { saveAttachment } from '../lib/attachments.js';
import { outlineOf, extractWikiLinks } from '../lib/markdown.js';
import { jumpTo, takePendingJump } from '../lib/jump.js';
import Menu from './Menu.jsx';
import Icon from './Icons.jsx';
import { syncNow } from '../lib/sync.js';

const MODES = [
  { id: 'edit', label: 'Write', icon: '✏️' },
  { id: 'split', label: 'Split', icon: '◫' },
  { id: 'read', label: 'Read', icon: '👁' },
];

/** The page's headings; pick one to jump to it. */
function Contents({ text, onJump, openSignal }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  const ref = useRef(null);
  const items = useMemo(() => (open ? outlineOf(text) : []), [open, text]);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const min = Math.min(...items.map((i) => i.level), 6);
  return (
    <div className="contents" ref={ref}>
      <button className="icon-btn hd" title="Contents" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Icon name="list" /></button>
      {open && (
        <div className="contents-pop">
          <div className="contents-title">Contents</div>
          {!items.length && <div className="muted small pad">No headings on this page yet. Start a line with # to add one.</div>}
          {items.map((h, i) => (
            <button key={i} className="contents-item" style={{ paddingLeft: 10 + (h.level - min) * 14 }}
              onClick={() => { setOpen(false); onJump(h.text); }}>{h.text}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PageView({ page, notebook, crumbs, children, onOpen, onWikiLink, mode, setMode, allPages, notebooks, nav, sync, onTag, fav, onToggleFav, onToggleFocus, focus, outlineOpen, onToggleOutline }) {
  const [contentsSignal, setContentsSignal] = useState(0);
  const [insertSignal, setInsertSignal] = useState(0);
  const [draft, setDraft] = useState(page.content);
  const [title, setTitle] = useState(page.title);
  const editorRef = useRef(null);
  const saveTimer = useRef(null);
  const pendingRef = useRef(false);
  const fileRef = useRef(null);

  // Switching page: load its text. Same page updated from another device:
  // accept the new text only if you have no unsaved typing.
  const lastId = useRef(page.id);
  useEffect(() => {
    if (lastId.current !== page.id) {
      lastId.current = page.id;
      pendingRef.current = false;
      draftRef.current = page.content;
      setDraft(page.content);
      setTitle(page.title);
      return;
    }
    if (!pendingRef.current) { draftRef.current = page.content; setDraft(page.content); }
  }, [page.id, page.content]);
  useEffect(() => { setTitle(page.title); }, [page.title]);

  const save = useCallback((text) => {
    pendingRef.current = true;
    clearTimeout(saveTimer.current);
    const id = page.id;
    saveTimer.current = setTimeout(async () => {
      await updatePage(id, { content: text });
      pendingRef.current = false;
    }, 400);
  }, [page.id]);

  const draftRef = useRef(draft);
  const onChange = (text) => { draftRef.current = text; setDraft(text); save(text); };

  // Save immediately when leaving the page or closing the tab.
  useEffect(() => {
    const id = page.id;
    const flush = () => {
      if (!pendingRef.current) return;
      clearTimeout(saveTimer.current);
      pendingRef.current = false;
      updatePage(id, { content: draftRef.current });
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, [page.id]);

  const insert = async (item) => {
    if (item.action === 'image') { fileRef.current?.click(); return; }
    if (mode === 'read') {
      // In read mode, add to the end of the note.
      const text = draft + (draft.endsWith('\n') || !draft ? '' : '\n') + item.text;
      onChange(text);
      return;
    }
    editorRef.current?.insert(item.text);
  };

  const onPickImages = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) {
      const md = (await saveAttachment(f, f.name)).markdown + '\n';
      if (mode === 'read') onChange(draft + '\n' + md); else editorRef.current?.insert(md);
    }
  };

  // Arriving from a [[Page#Heading]] link: scroll to that heading.
  useEffect(() => {
    const h = takePendingJump();
    if (!h) return;
    if (mode === 'edit') setMode('read');
    setTimeout(() => jumpTo(h), 160);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  const jump = (heading) => {
    if (mode === 'edit') { setMode('read'); setTimeout(() => jumpTo(heading), 160); } else jumpTo(heading);
  };

  const stats = useMemo(() => {
    const words = (draft.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
    const t = page.title.trim().toLowerCase();
    const backlinks = allPages.filter((p) => !p.deleted && p.id !== page.id && extractWikiLinks(p.content).some((x) => x.toLowerCase() === t)).length;
    return { words, chars: draft.length, backlinks };
  }, [draft, allPages, page.id, page.title]);

  const titles = useMemo(() => allPages.filter((p) => !p.deleted).map((p) => p.title), [allPages]);
  const outline = useMemo(() => (outlineOpen ? outlineOf(draft) : []), [outlineOpen, draft]);
  const reading = mode === 'read';
  const toggleEdit = () => setMode(reading ? 'edit' : 'read');

  const commitTitle = () => {
    const t = title.trim() || 'Untitled';
    if (t !== page.title) updatePage(page.id, { title: t });
  };

  const changeIcon = () => {
    const icon = prompt('Pick an emoji for this page', page.icon || '📄');
    if (icon) updatePage(page.id, { icon: icon.trim().slice(0, 4) });
  };

  return (
    <div className="page">
      <div className="page-bar">
        <div className="hist">
          <button className="icon-btn hd" title="Back" disabled={!nav?.canBack} onClick={nav?.back}><Icon name="back" /></button>
          <button className="icon-btn hd" title="Forward" disabled={!nav?.canFwd} onClick={nav?.fwd}><Icon name="forward" /></button>
        </div>
        <div className="crumbs">
          <button className="crumb link" title="Open notebook index" onClick={() => notebook && onOpen('nb:' + notebook.id)}><span className="crumb-ico">{notebook?.icon} </span>{notebook?.title}</button>
          {crumbs.map((c) => (
            <span key={c.id}>
              <span className="crumb-sep">/</span>
              <button className="crumb link" onClick={() => onOpen(c.id)}>{c.title}</button>
            </span>
          ))}
          <span><span className="crumb-sep">/</span><span className="crumb here">{page.title}</span></span>
        </div>
        <div className="page-tools">
          <button className={`icon-btn hd star-btn ${fav ? 'on' : ''}`} title={fav ? 'Remove from favourites' : 'Add to favourites'} onClick={onToggleFav}><Icon name="star" /></button>
          <button className={`icon-btn hd ${outlineOpen ? 'on' : ''}`} title="Outline (headings of this note)" onClick={onToggleOutline}><Icon name="outline" /></button>
          <button className={`icon-btn hd ${focus ? 'on' : ''}`} title={focus ? 'Leave focus mode (Esc)' : 'Focus mode (Ctrl+Shift+F)'} onClick={onToggleFocus}><Icon name="focus" /></button>
          <Contents text={draft} onJump={jump} openSignal={contentsSignal} />
          <span className={`insert-slot ${reading ? 'when-reading' : ''}`}><InsertMenu onPick={insert} openSignal={insertSignal} /></span>
          <div className="seg">
            {MODES.map((m) => (
              <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)} title={m.label}>
                <span className="seg-icon">{m.icon}</span><span className="seg-label">{m.label}</span>
              </button>
            ))}
          </div>
          <button className="icon-btn hd view-toggle" onClick={toggleEdit}
            title={reading ? 'Edit this page' : 'Switch to reading view'}>
            <Icon name={reading ? 'edit' : 'book'} />
          </button>
          <span className="more-menu">
            <Menu trigger={<Icon name="more" />} items={[
              { icon: '☰', label: 'Table of contents', onClick: () => setContentsSignal((n) => n + 1) },
              { icon: '＋', label: 'Insert table, box, chart…', onClick: () => { if (reading) setMode('edit'); setInsertSignal((n) => n + 1); } },
              { icon: '👁', label: 'Reading view', onClick: () => setMode('read') },
              { icon: '✏️', label: 'Editing view', onClick: () => setMode('edit') },
              { icon: '◫', label: 'Split view', onClick: () => setMode('split') },
              { icon: fav ? '☆' : '⭐', label: fav ? 'Remove from favourites' : 'Add to favourites', onClick: onToggleFav },
              { icon: '☰', label: outlineOpen ? 'Hide outline' : 'Show outline', onClick: onToggleOutline },
              { icon: '⛶', label: focus ? 'Leave focus mode' : 'Focus mode', onClick: onToggleFocus },
              { icon: '😀', label: 'Change page icon', onClick: changeIcon },
              { icon: '📄', label: 'Add subpage', onClick: async () => onOpen((await createPage(page.notebook_id, page.id)).id) },
            ]} />
          </span>
        </div>
      </div>

      <div className="page-head">
        <button className="page-icon" onClick={changeIcon} title="Change icon">{page.icon || '📄'}</button>
        <input
          className="page-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.currentTarget.blur(); editorRef.current?.focus(); } }}
          placeholder="Untitled"
        />
      </div>

      <div className={`page-body mode-${mode}`}>
        {mode !== 'read' && (
          <div className="pane pane-edit">
            <Editor ref={editorRef} value={draft} onChange={onChange} titles={titles} />
          </div>
        )}
        {mode !== 'edit' && (
          <div className="pane pane-read">
            {children.length > 0 && (
              <TreeIndex rootId={page.id} pages={allPages} onOpen={onOpen} title="Index"
                onAdd={async () => onOpen((await createPage(page.notebook_id, page.id)).id)} addLabel="＋ New subpage" />
            )}
            {draft.trim()
              ? <Preview source={draft} onToggleTask={(off) => onChange(toggleTaskAt(draft, off))} onWikiLink={onWikiLink} onTag={onTag} />
              : children.length ? null : <div className="empty-note">This page is empty. Type <b>/</b> in the editor for tables, boxes, charts and diagrams.</div>}
            <PageNav page={page} pages={allPages} notebook={notebook} onOpen={onOpen} />
            <Connections page={page} pages={allPages} notebooks={notebooks} onOpen={onOpen} />
          </div>
        )}
      </div>
      {outlineOpen && (
        <aside className="outline-pane" aria-label="Outline">
          <div className="outline-head"><span>Outline</span><button className="icon-btn" title="Close outline" onClick={onToggleOutline}><Icon name="x" size={15} /></button></div>
          {!outline.length && <div className="muted small">No headings yet. Start a line with <code>#</code> to add one.</div>}
          {outline.map((h, i) => {
            const min = Math.min(...outline.map((x) => x.level));
            return <button key={i} className="outline-item" style={{ paddingLeft: 8 + (h.level - min) * 14 }} onClick={() => { jump(h.text); if (window.matchMedia('(max-width: 900px)').matches) onToggleOutline(); }}>{h.text}</button>;
          })}
        </aside>
      )}
      <div className="status-bar">
        <button onClick={() => document.querySelector('.connections')?.scrollIntoView({ behavior: 'smooth' })}>
          {stats.backlinks} backlink{stats.backlinks === 1 ? '' : 's'}
        </button>
        <span className="sb-words"><Icon name="book" size={15} />{stats.words.toLocaleString()} words</span>
        <span className="sb-chars">{stats.chars.toLocaleString()} characters</span>
        <button type="button" className={`sb-sync sb-${sync?.state || 'idle'}`} disabled={sync?.state === 'local'} onClick={() => syncNow()}
          title={sync?.state === 'error' ? `Sync problem: ${sync.error} — tap to retry` : sync?.state === 'local' ? 'Saved on this device only' : 'Tap to sync now'}>
          <Icon name="sync" size={15} />
          <span className="sb-sync-label">{{
            synced: `Synced${sync?.lastSynced ? ' ' + new Date(sync.lastSynced).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}`,
            syncing: 'Syncing…', offline: 'Offline', error: 'Sync error — tap to retry', local: 'This device only',
          }[sync?.state] || 'Sync'}</span>
        </button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onPickImages} />
    </div>
  );
}

/** Index of every page under a page (rootId) or a whole notebook (notebookId), built from the file tree. */
export function TreeIndex({ rootId = null, notebookId = null, pages, onOpen, onAdd, title = 'Index', addLabel }) {
  const kidsOf = useMemo(() => {
    const m = new Map();
    for (const p of pages) {
      if (p.deleted) continue;
      const k = p.parent_id || (p.notebook_id === notebookId ? 'nb' : null);
      if (!k) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    }
    const cmp = (a, b) => (a.position || 0) - (b.position || 0) || a.title.localeCompare(b.title, undefined, { numeric: true });
    for (const a of m.values()) a.sort(cmp);
    return m;
  }, [pages, notebookId]);
  const root = rootId || 'nb';
  const count = useMemo(() => {
    let n = 0; const walk = (id, d) => { if (d > 30) return; for (const c of kidsOf.get(id) || []) { n++; walk(c.id, d + 1); } };
    walk(root, 0); return n;
  }, [kidsOf, root]);
  const list = (id, depth) => {
    const kids = kidsOf.get(id) || [];
    if (!kids.length || depth > 30) return null;
    return (
      <ul className={depth ? 'idx-sub' : 'idx-list'}>
        {kids.map((c) => (
          <li key={c.id}>
            <button className="idx-link" onClick={() => onOpen(c.id)}>
              <span className="idx-icon">{c.icon || '📄'}</span>{c.title}
            </button>
            {list(c.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  };
  return (
    <nav className="page-index" aria-label={title}>
      <div className="idx-head">
        <span className="subpages-title">{title}</span>
        <span className="idx-count">{count} {count === 1 ? 'page' : 'pages'}</span>
        {onAdd && <button className="btn small idx-add" onClick={onAdd}>{addLabel || '＋ New page'}</button>}
      </div>
      {count ? list(root, 0) : <div className="muted small">No pages yet.</div>}
    </nav>
  );
}

/** Under every note: the page above it, and the previous / next page in the notebook. */
function PageNav({ page, pages, notebook, onOpen }) {
  const { parent, prev, next } = useMemo(() => {
    const live = pages.filter((p) => !p.deleted && p.notebook_id === page.notebook_id);
    const kids = new Map();
    for (const p of live) {
      const k = p.parent_id || 'root';
      if (!kids.has(k)) kids.set(k, []);
      kids.get(k).push(p);
    }
    for (const a of kids.values()) a.sort((a, b) => (a.position || 0) - (b.position || 0));
    const order = [];
    const walk = (k, d) => { if (d > 30) return; for (const c of kids.get(k) || []) { order.push(c); walk(c.id, d + 1); } };
    walk('root', 0);
    const i = order.findIndex((p) => p.id === page.id);
    return {
      parent: page.parent_id ? live.find((p) => p.id === page.parent_id) : null,
      prev: i > 0 ? order[i - 1] : null,
      next: i >= 0 && i < order.length - 1 ? order[i + 1] : null,
    };
  }, [pages, page.id, page.notebook_id, page.parent_id]);
  if (!parent && !prev && !next) return null;
  return (
    <nav className="page-nav" aria-label="Nearby pages">
      {prev ? (
        <button className="pn-card prev" onClick={() => onOpen(prev.id)}>
          <span className="pn-label">← Previous</span><span className="pn-title">{prev.icon || '📄'} {prev.title}</span>
        </button>
      ) : <span />}
      {parent ? (
        <button className="pn-card up" onClick={() => onOpen(parent.id)}>
          <span className="pn-label">↑ Up</span><span className="pn-title">{parent.icon || '📁'} {parent.title}</span>
        </button>
      ) : notebook ? (
        <button className="pn-card up" onClick={() => onOpen('nb:' + notebook.id)}>
          <span className="pn-label">↑ Notebook</span><span className="pn-title">{notebook.icon || '📓'} {notebook.title}</span>
        </button>
      ) : <span />}
      {next ? (
        <button className="pn-card next" onClick={() => onOpen(next.id)}>
          <span className="pn-label">Next →</span><span className="pn-title">{next.icon || '📄'} {next.title}</span>
        </button>
      ) : <span />}
    </nav>
  );
}
