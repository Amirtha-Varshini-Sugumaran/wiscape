import { useMemo, useState } from 'react';
import Menu, { Modal } from './Menu.jsx';
import {
  createNotebook, updateNotebook, deleteNotebook, createPage, updatePage,
  deletePage, movePage, between, restorePage, restoreNotebook,
} from '../lib/actions.js';

const ICON = import.meta.env.BASE_URL + 'icon.svg';

const COLORS = ['#4e8c74', '#d4a24c', '#5b8fb0', '#a47fb8', '#c7728a', '#84b36a', '#6fb3b0', '#8a96a3'];

function useCollapsed() {
  const [set, setSet] = useState(() => new Set(JSON.parse(localStorage.getItem('wiscape:collapsed') || '[]')));
  const toggle = (id) => setSet((s) => {
    const n = new Set(s);
    n.has(id) ? n.delete(id) : n.add(id);
    localStorage.setItem('wiscape:collapsed', JSON.stringify([...n]));
    return n;
  });
  return [set, toggle];
}

export default function Sidebar({ notebooks, pages, currentId, onOpen, footer, view, onNav, onImport }) {
  const graphOpen = view !== 'page';
  const [collapsed, toggle] = useCollapsed();
  const [editing, setEditing] = useState(null); // id being renamed
  const [moving, setMoving] = useState(null); // page being moved
  const [query, setQuery] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const [drag, setDrag] = useState(null); // { id, over, zone }

  const liveNbs = useMemo(() => notebooks.filter((n) => !n.deleted).sort((a, b) => a.position - b.position), [notebooks]);
  const live = useMemo(() => {
    const ok = new Set(liveNbs.map((n) => n.id));
    return pages.filter((p) => !p.deleted && ok.has(p.notebook_id));
  }, [pages, liveNbs]);

  const childrenOf = useMemo(() => {
    const m = new Map();
    for (const p of live) {
      const key = p.parent_id ? `p:${p.parent_id}` : `n:${p.notebook_id}`;
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(p);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.position - b.position);
    return m;
  }, [live]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return live.filter((p) => p.title.toLowerCase().includes(q) || (p.content || '').toLowerCase().includes(q)).slice(0, 50);
  }, [query, live]);

  const addPage = async (nbId, parentId = null) => {
    const p = await createPage(nbId, parentId);
    if (parentId && collapsed.has(parentId)) toggle(parentId);
    if (!parentId && collapsed.has(nbId)) toggle(nbId);
    onOpen(p.id);
    setEditing(p.id);
  };

  const addNotebook = async () => {
    const nb = await createNotebook('New notebook', { color: COLORS[liveNbs.length % COLORS.length] });
    setEditing(nb.id);
  };

  // ---- drag & drop ----
  const zoneFor = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside';
  };
  const onDrop = async (target) => {
    if (!drag || drag.id === target.id) { setDrag(null); return; }
    const zone = drag.zone;
    if (zone === 'inside') {
      await movePage(drag.id, { notebookId: target.notebook_id, parentId: target.id });
      if (collapsed.has(target.id)) toggle(target.id);
    } else {
      const sibs = (childrenOf.get(target.parent_id ? `p:${target.parent_id}` : `n:${target.notebook_id}`) || []).filter((s) => s.id !== drag.id);
      const i = sibs.findIndex((s) => s.id === target.id);
      const pos = zone === 'before' ? between(sibs[i - 1]?.position, target.position) : between(target.position, sibs[i + 1]?.position);
      await movePage(drag.id, { notebookId: target.notebook_id, parentId: target.parent_id || null, position: pos });
    }
    setDrag(null);
  };

  const renderPages = (key, depth) => (childrenOf.get(key) || []).map((p) => {
    const kids = childrenOf.get(`p:${p.id}`) || [];
    const isOpen = !collapsed.has(p.id);
    const dz = drag && drag.over === p.id ? `drop-${drag.zone}` : '';
    return (
      <div key={p.id}>
        <div
          className={`tree-row ${currentId === p.id && !graphOpen ? 'active' : ''} ${dz}`}
          style={{ paddingLeft: 8 + depth * 16 }}
          draggable={editing !== p.id}
          onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDrag({ id: p.id }); }}
          onDragOver={(e) => { if (!drag) return; e.preventDefault(); const zone = zoneFor(e); if (drag.over !== p.id || drag.zone !== zone) setDrag({ ...drag, over: p.id, zone }); }}
          onDragLeave={() => drag && drag.over === p.id && setDrag({ ...drag, over: null })}
          onDrop={(e) => { e.preventDefault(); onDrop(p); }}
          onDragEnd={() => setDrag(null)}
          onClick={() => editing !== p.id && onOpen(p.id)}
        >
          <button className={`caret ${kids.length ? '' : 'invisible'}`} onClick={(e) => { e.stopPropagation(); toggle(p.id); }}>
            {isOpen ? '▾' : '▸'}
          </button>
          <span className="row-icon">{p.icon || '📄'}</span>
          {editing === p.id
            ? <RenameInput value={p.title} onDone={(t) => { setEditing(null); if (t) updatePage(p.id, { title: t }); }} />
            : <span className="row-title">{p.title}</span>}
          <span className="row-actions">
            <button className="icon-btn" title="Add subpage" onClick={(e) => { e.stopPropagation(); addPage(p.notebook_id, p.id); }}>＋</button>
            <Menu items={[
              { icon: '✏️', label: 'Rename', onClick: () => setEditing(p.id) },
              { icon: '📄', label: 'Add subpage', onClick: () => addPage(p.notebook_id, p.id) },
              { icon: '📂', label: 'Move to…', onClick: () => setMoving(p) },
              { icon: '🗑', label: 'Move to trash', danger: true, onClick: () => deletePage(p.id) },
            ]} />
          </span>
        </div>
        {isOpen && kids.length > 0 && renderPages(`p:${p.id}`, depth + 1)}
      </div>
    );
  });

  return (
    <aside className="sidebar">
      <div className="brand">
        <img src={ICON} alt="" className="brand-logo" />
        <span className="brand-name">Wiscape</span>
      </div>

      <div className="search">
        <input placeholder="🔍 Search notes…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {!results && (
        <div className="section-head">
          <span>Notebooks</span>
          <button className="icon-btn" title="New notebook" onClick={addNotebook}>＋</button>
        </div>
      )}
      <div className="tree">
        {results ? (
          <div className="results">
            {results.length === 0 && <div className="muted pad">No matches</div>}
            {results.map((p) => (
              <div key={p.id} className={`tree-row ${currentId === p.id ? 'active' : ''}`} onClick={() => onOpen(p.id)} style={{ paddingLeft: 10 }}>
                <span className="row-icon">{p.icon || '📄'}</span><span className="row-title">{p.title}</span>
              </div>
            ))}
          </div>
        ) : (
          <>
            {liveNbs.map((nb) => {
              const isOpen = !collapsed.has(nb.id);
              const dropTop = drag && drag.over === `nb:${nb.id}`;
              return (
                <div key={nb.id} className="notebook">
                  <div
                    className={`nb-row ${dropTop ? 'drop-inside' : ''}`}
                    style={{ '--nb': nb.color }}
                    onClick={() => toggle(nb.id)}
                    onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (drag.over !== `nb:${nb.id}`) setDrag({ ...drag, over: `nb:${nb.id}`, zone: 'inside' }); }}
                    onDrop={async (e) => { e.preventDefault(); if (drag) { await movePage(drag.id, { notebookId: nb.id, parentId: null }); setDrag(null); } }}
                  >
                    <span className="caret">{isOpen ? '▾' : '▸'}</span>
                    <span className="row-icon">{nb.icon || '📓'}</span>
                    {editing === nb.id
                      ? <RenameInput value={nb.title} onDone={(t) => { setEditing(null); if (t) updateNotebook(nb.id, { title: t }); }} />
                      : <span className="row-title nb-title">{nb.title}</span>}
                    <span className="row-actions">
                      <button className="icon-btn" title="Add page" onClick={(e) => { e.stopPropagation(); addPage(nb.id); }}>＋</button>
                      <Menu items={[
                        { icon: '📄', label: 'Add page', onClick: () => addPage(nb.id) },
                        { icon: '✏️', label: 'Rename', onClick: () => setEditing(nb.id) },
                        { icon: '😀', label: 'Change icon', onClick: () => { const i = prompt('Emoji for this notebook', nb.icon); if (i) updateNotebook(nb.id, { icon: i.trim().slice(0, 4) }); } },
                        { icon: '🎨', label: 'Change colour', onClick: () => updateNotebook(nb.id, { color: COLORS[(COLORS.indexOf(nb.color) + 1) % COLORS.length] }) },
                        { icon: '🗑', label: 'Move to trash', danger: true, onClick: () => { if (confirm(`Move "${nb.title}" and all its pages to the trash? You can restore it later.`)) deleteNotebook(nb.id); } },
                      ]} />
                    </span>
                  </div>
                  {isOpen && (
                    <div className="nb-pages">
                      {renderPages(`n:${nb.id}`, 1)}
                      {!(childrenOf.get(`n:${nb.id}`) || []).length && (
                        <button className="ghost-add" onClick={() => addPage(nb.id)}>＋ Add a page</button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <button className="ghost-add strong" onClick={addNotebook}>＋ New notebook</button>
          </>
        )}
      </div>

      <nav className="side-nav">
        <button className={view === 'graph' ? 'on' : ''} onClick={() => onNav('graph')}><span>🕸</span>Graph view</button>
        <button onClick={onImport}><span>⬆</span>Import notes</button>
        <button onClick={() => setShowTrash(true)}><span>🗑</span>Trash</button>
        <button className={view === 'settings' ? 'on' : ''} onClick={() => onNav('settings')}><span>⚙️</span>Settings</button>
        <div className="side-status">{footer}</div>
      </nav>

      {moving && (
        <MoveDialog page={moving} notebooks={liveNbs} childrenOf={childrenOf}
          onClose={() => setMoving(null)}
          onPick={async (notebookId, parentId) => { await movePage(moving.id, { notebookId, parentId }); setMoving(null); }} />
      )}
      {showTrash && (
        <TrashDialog notebooks={notebooks} pages={pages} onClose={() => setShowTrash(false)} />
      )}
    </aside>
  );
}

function RenameInput({ value, onDone }) {
  const [v, setV] = useState(value);
  return (
    <input
      className="rename" autoFocus value={v}
      onFocus={(e) => e.target.select()}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onDone(v.trim())}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') onDone(null); }}
    />
  );
}

function MoveDialog({ page, notebooks, childrenOf, onClose, onPick }) {
  const blocked = new Set([page.id]);
  const collect = (id) => (childrenOf.get(`p:${id}`) || []).forEach((c) => { blocked.add(c.id); collect(c.id); });
  collect(page.id);
  const rows = [];
  const walk = (key, depth, nbId) => (childrenOf.get(key) || []).forEach((p) => {
    if (blocked.has(p.id)) return;
    rows.push(
      <button key={p.id} className="move-row" style={{ paddingLeft: 12 + depth * 18 }} onClick={() => onPick(nbId, p.id)}>
        {p.icon || '📄'} {p.title}
      </button>,
    );
    walk(`p:${p.id}`, depth + 1, nbId);
  });
  notebooks.forEach((nb) => {
    rows.push(
      <button key={nb.id} className="move-row nb" onClick={() => onPick(nb.id, null)}>
        {nb.icon} {nb.title} <span className="muted">(top level)</span>
      </button>,
    );
    walk(`n:${nb.id}`, 1, nb.id);
  });
  return (
    <Modal title={`Move "${page.title}" to…`} onClose={onClose}>
      <div className="move-list">{rows}</div>
    </Modal>
  );
}

function TrashDialog({ notebooks, pages, onClose }) {
  const nbs = notebooks.filter((n) => n.deleted);
  const deletedIds = new Set(pages.filter((p) => p.deleted).map((p) => p.id));
  // Only show the top of each deleted branch.
  const ps = pages.filter((p) => p.deleted && !(p.parent_id && deletedIds.has(p.parent_id)));
  return (
    <Modal title="Trash" onClose={onClose}>
      {!nbs.length && !ps.length && <div className="muted">Trash is empty.</div>}
      {nbs.map((n) => (
        <div key={n.id} className="trash-row">
          <span>{n.icon} {n.title} <span className="muted">notebook</span></span>
          <button className="btn" onClick={() => restoreNotebook(n.id)}>Restore</button>
        </div>
      ))}
      {ps.map((p) => (
        <div key={p.id} className="trash-row">
          <span>{p.icon || '📄'} {p.title}</span>
          <button className="btn" onClick={() => restorePage(p.id)}>Restore</button>
        </div>
      ))}
      <p className="muted small">Nothing in the trash is ever permanently deleted, so you can always bring it back.</p>
    </Modal>
  );
}
