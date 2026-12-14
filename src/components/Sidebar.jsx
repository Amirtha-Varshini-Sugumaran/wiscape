import { useEffect, useMemo, useState } from 'react';
import { tagsOf } from '../lib/markdown.js';
import Menu, { Modal } from './Menu.jsx';
import Icon from './Icons.jsx';
import { VaultSwitcher } from './Vaults.jsx';
import {
  createNotebook, updateNotebook, deleteNotebook, createPage, updatePage,
  deletePage, movePage, between, restorePage, restoreNotebook,
} from '../lib/actions.js';

const ICON = import.meta.env.BASE_URL + 'icon.svg';

const COLORS = ['#4e8c74', '#d4a24c', '#5b8fb0', '#a47fb8', '#c7728a', '#84b36a', '#6fb3b0', '#8a96a3'];

// How the file list is ordered, like Obsidian's "Change sort order".
export const SORTS = [
  { id: 'manual', label: 'Manual (drag and drop)' },
  { id: 'az', label: 'File name (A to Z)' },
  { id: 'za', label: 'File name (Z to A)' },
  { id: 'mod-new', label: 'Modified time (new to old)' },
  { id: 'mod-old', label: 'Modified time (old to new)' },
  { id: 'new', label: 'Created time (new to old)' },
  { id: 'old', label: 'Created time (old to new)' },
];
const byName = (a, b) => (a.title || '').localeCompare(b.title || '', undefined, { numeric: true, sensitivity: 'base' });
function sorter(sort, modOf = (x) => x.updated_at || '') {
  switch (sort) {
    case 'az': return byName;
    case 'za': return (a, b) => byName(b, a);
    case 'mod-new': return (a, b) => modOf(b).localeCompare(modOf(a)) || byName(a, b);
    case 'mod-old': return (a, b) => modOf(a).localeCompare(modOf(b)) || byName(a, b);
    case 'new': return (a, b) => (b.created_at || '').localeCompare(a.created_at || '') || byName(a, b);
    case 'old': return (a, b) => (a.created_at || '').localeCompare(b.created_at || '') || byName(a, b);
    default: return (a, b) => (a.position || 0) - (b.position || 0);
  }
}
function useSort() {
  const [sort, setSort] = useState(() => localStorage.getItem('wiscape:sort') || 'manual');
  return [sort, (v) => { localStorage.setItem('wiscape:sort', v); setSort(v); }];
}
function SortMenu({ sort, setSort }) {
  return (
    <Menu className="sort-menu" trigger={<Icon name="sort" />} items={SORTS.map((o) => ({
      icon: o.id === sort ? '✓' : '', label: o.label, onClick: () => setSort(o.id),
    }))} />
  );
}

function useCollapsed() {
  const [set, setSet] = useState(() => new Set(JSON.parse(localStorage.getItem('wiscape:collapsed') || '[]')));
  const toggle = (id) => setSet((s) => {
    const n = new Set(s);
    n.has(id) ? n.delete(id) : n.add(id);
    localStorage.setItem('wiscape:collapsed', JSON.stringify([...n]));
    return n;
  });
  const setAll = (ids) => { localStorage.setItem('wiscape:collapsed', JSON.stringify(ids)); setSet(new Set(ids)); };
  return [set, toggle, setAll];
}

export default function Sidebar({ notebooks, pages, currentId, onOpen, footer, view, onNav, onImport, onNewNote, vaultName, vaults, activeVault, onSwitchVault, onManageVaults, favourites = [], tagQuery }) {
  const [vaultMenu, setVaultMenu] = useState(false);
  const graphOpen = view !== 'page';
  const [collapsed, toggle, setAllCollapsed] = useCollapsed();
  const [editing, setEditing] = useState(null); // id being renamed
  const [moving, setMoving] = useState(null); // page being moved
  const [query, setQuery] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const [drag, setDrag] = useState(null); // { id, over, zone }

  const [sort, setSort] = useSort();
  const live = useMemo(() => {
    const ok = new Set(notebooks.filter((n) => !n.deleted).map((n) => n.id));
    return pages.filter((p) => !p.deleted && ok.has(p.notebook_id));
  }, [pages, notebooks]);
  const liveNbs = useMemo(() => {
    // A notebook counts as modified when anything inside it was.
    const latest = new Map();
    for (const p of live) if ((p.updated_at || '') > (latest.get(p.notebook_id) || '')) latest.set(p.notebook_id, p.updated_at);
    const mod = (n) => [n.updated_at || '', latest.get(n.id) || ''].sort().pop();
    return notebooks.filter((n) => !n.deleted).sort(sorter(sort, mod));
  }, [notebooks, live, sort]);

  const childrenOf = useMemo(() => {
    const m = new Map();
    for (const p of live) {
      const key = p.parent_id ? `p:${p.parent_id}` : `n:${p.notebook_id}`;
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(p);
    }
    const cmp = sorter(sort);
    for (const arr of m.values()) arr.sort(cmp);
    return m;
  }, [live, sort]);

  const [searching, setSearching] = useState(false);
  const [pane, setPane] = useState('files'); // files | tags
  const tagIndex = useMemo(() => {
    const m = new Map();
    for (const p of live) for (const t of tagsOf(p.content)) m.set(t, (m.get(t) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [live]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    if (/^#\S+$/.test(q)) {
      const t = q.slice(1);
      return live.filter((p) => tagsOf(p.content).some((x) => x === t || x.startsWith(t + '/'))).slice(0, 200);
    }
    return live.filter((p) => p.title.toLowerCase().includes(q) || (p.content || '').toLowerCase().includes(q)).slice(0, 50);
  }, [query, live]);
  useEffect(() => {
    if (!tagQuery) return;
    setPane('files'); setSearching(true); setQuery(tagQuery.q);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagQuery]);

  const addPage = async (nbId, parentId = null) => {
    const p = await createPage(nbId, parentId);
    if (parentId && collapsed.has(parentId)) toggle(parentId);
    if (!parentId && collapsed.has(nbId)) toggle(nbId);
    onOpen(p.id);
    setEditing(p.id);
  };

  // Right-click (or long-press) a row to open its menu, like a desktop file list.
  const openRowMenu = (e) => {
    const btn = e.currentTarget.querySelector('.row-actions .menu > .icon-btn');
    if (!btn) return;
    e.preventDefault();
    btn.click();
  };
  const allCollapsed = liveNbs.length > 0 && liveNbs.every((n) => collapsed.has(n.id));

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
      if (sort !== 'manual') setSort('manual');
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
          onClick={(e) => editing !== p.id && onOpen(p.id, { newTab: e.ctrlKey || e.metaKey })}
          onContextMenu={openRowMenu}
          onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onOpen(p.id, { newTab: true }); } }}
        >
          <button className={`caret ${kids.length ? '' : 'invisible'} ${isOpen ? 'open' : ''}`} onClick={(e) => { e.stopPropagation(); toggle(p.id); }}>
            <Icon name="chevron" size={14} />
          </button>
          <span className="row-icon">{p.icon || '📄'}</span>
          {editing === p.id
            ? <RenameInput value={p.title} onDone={(t) => { setEditing(null); if (t) updatePage(p.id, { title: t }); }} />
            : <span className="row-title">{p.title}</span>}
          <span className="row-actions">
            <button className="icon-btn" title="Add subpage" onClick={(e) => { e.stopPropagation(); addPage(p.notebook_id, p.id); }}>＋</button>
            <Menu items={[
              { icon: '🗂', label: 'Open in new tab', onClick: () => onOpen(p.id, { newTab: true }) },
              { icon: '✏️', label: 'Rename', onClick: () => setEditing(p.id) },
              { icon: '📄', label: 'Add subpage', onClick: () => addPage(p.notebook_id, p.id) },
              { icon: '📂', label: 'Move to…', onClick: () => setMoving(p) },
              { icon: '🗑', label: 'Move to trash', danger: true, onClick: () => deletePage(p.id) },
            ]} />
          </span>
        </div>
        {isOpen && kids.length > 0 && <div className="tree-kids" style={{ '--d': depth }}>{renderPages(`p:${p.id}`, depth + 1)}</div>}
      </div>
    );
  });

  return (
    <aside className="sidebar">
      <div className="brand">
        <img src={ICON} alt="" className="brand-logo" />
        <span className="brand-name">Wiscape</span>
      </div>

      <div className="side-tabs">
        <button className={`icon-btn ${!searching && pane === 'files' ? 'on' : ''}`} title="Files" onClick={() => { setPane('files'); setSearching(false); setQuery(''); }}><Icon name="files" /></button>
        <button className={`icon-btn ${searching ? 'on' : ''}`} title="Search" onClick={() => { setPane('files'); setSearching(true); setTimeout(() => document.querySelector('.search input')?.focus(), 30); }}><Icon name="search" /></button>
        <button className={`icon-btn ${pane === 'tags' && !searching ? 'on' : ''}`} title="Tags" onClick={() => { setSearching(false); setQuery(''); setPane('tags'); }}><Icon name="tag" /></button>
        <button className="icon-btn" title="Graph view" onClick={() => onNav('graph')}><Icon name="graph" /></button>
      </div>

      <div className="explorer-bar">
        <button className="icon-btn" title="New note" onClick={onNewNote}><Icon name="edit" /></button>
        <button className="icon-btn" title="New notebook" onClick={addNotebook}><Icon name="folderPlus" /></button>
        <button className="icon-btn" title="Import notes" onClick={onImport}><Icon name="upload" /></button>
        <span title="Change sort order"><SortMenu sort={sort} setSort={setSort} /></span>
        <button className="icon-btn" title={allCollapsed ? 'Expand all' : 'Collapse all'}
          onClick={() => setAllCollapsed(allCollapsed ? [] : [...liveNbs.map((n) => n.id), ...live.map((p) => p.id)])}>
          <Icon name={allCollapsed ? 'expand' : 'collapse'} />
        </button>
      </div>

      <div className={`search ${searching ? 'searching' : ''}`}>
        <input placeholder="Search notes… (or #tag)" value={query} onFocus={() => setSearching(true)} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {!results && (
        <div className="section-head">
          <span>Notebooks</span>
          <span className="section-tools">
            <span title="Change sort order"><SortMenu sort={sort} setSort={setSort} /></span>
            <button className="icon-btn" title="New notebook" onClick={addNotebook}>＋</button>
          </span>
        </div>
      )}
      <div className="tree">
        {pane === 'tags' && !results ? (
          <div className="tag-pane">
            <div className="pane-title">Tags</div>
            {!tagIndex.length && <div className="muted small pad">No tags yet. Write <b>#something</b> in any note to tag it.</div>}
            {tagIndex.map(([t, n]) => (
              <button key={t} className="tag-row" onClick={() => { setPane('files'); setSearching(true); setQuery('#' + t); }}>
                <span className="tag">#{t}</span><span className="tag-n">{n}</span>
              </button>
            ))}
          </div>
        ) : results ? (
          <div className="results">
            {query.trim().startsWith('#') && <div className="pane-title">Notes tagged {query.trim()} <button className="link-btn" onClick={() => setQuery('')}>clear</button></div>}
            {results.length === 0 && <div className="muted pad">No matches</div>}
            {results.map((p) => (
              <div key={p.id} className={`tree-row ${currentId === p.id ? 'active' : ''}`} onClick={(e) => onOpen(p.id, { newTab: e.ctrlKey || e.metaKey })} style={{ paddingLeft: 10 }}>
                <span className="row-icon">{p.icon || '📄'}</span><span className="row-title">{p.title}</span>
              </div>
            ))}
          </div>
        ) : (
          <>
            {favourites.length > 0 && (
              <div className="fav-section">
                <div className="pane-title"><Icon name="star" size={13} /> Starred</div>
                {favourites.map((p) => (
                  <div key={p.id} className={`tree-row fav-row ${currentId === p.id && !graphOpen ? 'active' : ''}`} style={{ paddingLeft: 14 }}
                    onClick={(e) => onOpen(p.id, { newTab: e.ctrlKey || e.metaKey })}>
                    <span className="row-icon">{p.icon || '📄'}</span><span className="row-title">{p.title}</span>
                  </div>
                ))}
              </div>
            )}
            {liveNbs.map((nb) => {
              const isOpen = !collapsed.has(nb.id);
              const dropTop = drag && drag.over === `nb:${nb.id}`;
              return (
                <div key={nb.id} className="notebook">
                  <div
                    className={`nb-row ${dropTop ? 'drop-inside' : ''} ${currentId === 'nb:' + nb.id && !graphOpen ? 'active' : ''}`}
                    style={{ '--nb': nb.color }}
                    onClick={(e) => {
                      if (e.target.closest('.caret')) { toggle(nb.id); return; }
                      onOpen('nb:' + nb.id, { newTab: e.ctrlKey || e.metaKey });
                      if (collapsed.has(nb.id)) toggle(nb.id);
                    }}
                    onContextMenu={openRowMenu}
                    onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (drag.over !== `nb:${nb.id}`) setDrag({ ...drag, over: `nb:${nb.id}`, zone: 'inside' }); }}
                    onDrop={async (e) => { e.preventDefault(); if (drag) { await movePage(drag.id, { notebookId: nb.id, parentId: null }); setDrag(null); } }}
                  >
                    <span className={`caret ${isOpen ? 'open' : ''}`} title={isOpen ? 'Collapse' : 'Expand'}><Icon name="chevron" size={14} /></span>
                    <span className="row-icon">{nb.icon || '📓'}</span>
                    {editing === nb.id
                      ? <RenameInput value={nb.title} onDone={(t) => { setEditing(null); if (t) updateNotebook(nb.id, { title: t }); }} />
                      : <span className="row-title nb-title">{nb.title}</span>}
                    <span className="row-actions">
                      <button className="icon-btn" title="Add page" onClick={(e) => { e.stopPropagation(); addPage(nb.id); }}>＋</button>
                      <Menu items={[
                        { icon: '📑', label: 'Open notebook index', onClick: () => onOpen('nb:' + nb.id) },
                        { icon: '📄', label: 'Add page', onClick: () => addPage(nb.id) },
                        { icon: '✏️', label: 'Rename', onClick: () => setEditing(nb.id) },
                        { icon: '😀', label: 'Change icon', onClick: () => { const i = prompt('Emoji for this notebook', nb.icon); if (i) updateNotebook(nb.id, { icon: i.trim().slice(0, 4) }); } },
                        { icon: '🎨', label: 'Change colour', onClick: () => updateNotebook(nb.id, { color: COLORS[(COLORS.indexOf(nb.color) + 1) % COLORS.length] }) },
                        { icon: '🗑', label: 'Move to trash', danger: true, onClick: () => { if (confirm(`Move "${nb.title}" and all its pages to the trash? You can restore it later.`)) deleteNotebook(nb.id); } },
                      ]} />
                    </span>
                  </div>
                  {isOpen && (
                    <div className="nb-pages tree-kids" style={{ '--d': -0.125 }}>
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
        <button className={`ribbon-dup ${view === 'graph' ? 'on' : ''}`} onClick={() => onNav('graph')}><span>🕸</span>Graph view</button>
        <button className="ribbon-dup" onClick={() => { setSearching(false); setQuery(''); setPane(pane === 'tags' ? 'files' : 'tags'); }}><span>🏷</span>{pane === 'tags' ? 'Files' : 'Tags'}</button>
        <button className="ribbon-dup" onClick={onImport}><span>⬆</span>Import notes</button>
        <button className="trash-btn" onClick={() => setShowTrash(true)}><span>🗑</span>Trash</button>
        <div className="vault-bar">
          <button className="vault-name" title="Switch or create a vault" aria-haspopup="menu" aria-expanded={vaultMenu}
            onClick={() => setVaultMenu((o) => !o)}><Icon name="chevronsUpDown" size={14} /><span className="ellipsis">{vaultName || 'Wiscape'}</span></button>
          {vaultMenu && <VaultSwitcher vaults={vaults} active={activeVault} onPick={onSwitchVault} onManage={onManageVaults} onClose={() => setVaultMenu(false)} />}
          <button className="icon-btn" title="Trash" onClick={() => setShowTrash(true)}><Icon name="trash" size={17} /></button>
          <button className="icon-btn" title="Help and shortcuts" onClick={() => onNav('settings', 'hotkeys')}><Icon name="help" size={17} /></button>
          <button className="icon-btn" title="Settings" onClick={() => onNav('settings')}><Icon name="settings" size={17} /></button>
        </div>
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
