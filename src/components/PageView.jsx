import { useEffect, useRef, useState, useCallback } from 'react';
import Editor from './Editor.jsx';
import Preview, { toggleTaskAt } from './Preview.jsx';
import InsertMenu from './InsertMenu.jsx';
import Connections from './Connections.jsx';
import { updatePage, createPage } from '../lib/actions.js';
import { saveAttachment } from '../lib/attachments.js';

const MODES = [
  { id: 'edit', label: 'Write', icon: '✏️' },
  { id: 'split', label: 'Split', icon: '◫' },
  { id: 'read', label: 'Read', icon: '👁' },
];

export default function PageView({ page, notebook, crumbs, children, onOpen, onWikiLink, mode, setMode, allPages, notebooks }) {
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
        <div className="crumbs">
          <span className="crumb">{notebook?.icon} {notebook?.title}</span>
          {crumbs.map((c) => (
            <span key={c.id}>
              <span className="crumb-sep">›</span>
              <button className="crumb link" onClick={() => onOpen(c.id)}>{c.title}</button>
            </span>
          ))}
        </div>
        <div className="page-tools">
          <InsertMenu onPick={insert} />
          <div className="seg">
            {MODES.map((m) => (
              <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)} title={m.label}>
                <span className="seg-icon">{m.icon}</span><span className="seg-label">{m.label}</span>
              </button>
            ))}
          </div>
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
            <Editor ref={editorRef} value={draft} onChange={onChange} />
          </div>
        )}
        {mode !== 'edit' && (
          <div className="pane pane-read">
            {draft.trim()
              ? <Preview source={draft} onToggleTask={(off) => onChange(toggleTaskAt(draft, off))} onWikiLink={onWikiLink} />
              : <div className="empty-note">This page is empty. Switch to <b>Write</b> or use <b>Insert</b> to add a table, box, chart or diagram.</div>}
            {children.length > 0 && (
              <div className="subpages">
                <div className="subpages-title">Subpages</div>
                <div className="subpage-grid">
                  {children.map((c) => (
                    <button key={c.id} className="subpage-card" onClick={() => onOpen(c.id)}>
                      <span className="sp-icon">{c.icon || '📄'}</span><span>{c.title}</span>
                    </button>
                  ))}
                  <button className="subpage-card add" onClick={async () => onOpen((await createPage(page.notebook_id, page.id)).id)}>
                    <span className="sp-icon">＋</span><span>New subpage</span>
                  </button>
                </div>
              </div>
            )}
            <Connections page={page} pages={allPages} notebooks={notebooks} onOpen={onOpen} />
          </div>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onPickImages} />
    </div>
  );
}
