import { useMemo, useState } from 'react';
import { isCloud } from '../lib/supabase.js';
import { exportAll } from '../lib/exporter.js';
import { buildLinkIndex } from '../lib/links.js';

const THEMES = [
  { id: 'dark', label: 'Dark', icon: '🌙' },
  { id: 'light', label: 'Light', icon: '☀️' },
  { id: 'system', label: 'Match device', icon: '📱' },
];
const LOOKS = [
  { id: 'studio', label: 'Classic', icon: '🗒' },
  { id: 'alpine', label: 'Alpine dusk', icon: '🏔' },
];
const MODES = [
  { id: 'edit', label: 'Write', icon: '✏️' },
  { id: 'split', label: 'Split', icon: '◫' },
  { id: 'read', label: 'Read', icon: '👁' },
];

function Choice({ options, value, onChange }) {
  return (
    <div className="choice">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          <span>{o.icon}</span>{o.label}
        </button>
      ))}
    </div>
  );
}

export default function Settings({ theme, setTheme, look, setLook, mode, setMode, sync, email, onSignOut, onImport, notebooks, pages }) {
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  const stats = useMemo(() => {
    const nbs = notebooks.filter((n) => !n.deleted).length;
    const live = pages.filter((p) => !p.deleted);
    const trash = pages.filter((p) => p.deleted).length;
    return { nbs, pages: live.length, trash, links: buildLinkIndex(pages).edges.length };
  }, [notebooks, pages]);

  const doExport = async () => {
    setBusy('Preparing…'); setDone('');
    try { const r = await exportAll(setBusy); setDone(`Downloaded ${r.pages} pages and ${r.images} images.`); }
    catch (e) { setDone('Export failed: ' + e.message); }
    setBusy('');
  };

  return (
    <div className="settings">
      <div className="settings-inner">
        <h1 className="settings-title">⚙️ Settings</h1>

        <section className="set-card">
          <h2>Appearance</h2>
          <div className="set-row">
            <div><b>Look</b><p className="muted small">Classic is the clean notebook layout with tabs. Alpine dusk is the green-and-gold style.</p></div>
            <Choice options={LOOKS} value={look} onChange={setLook} />
          </div>
          <div className="set-row">
            <div><b>Theme</b><p className="muted small">How Wiscape looks on this device.</p></div>
            <Choice options={THEMES} value={theme} onChange={setTheme} />
          </div>
          <div className="set-row">
            <div><b>Open pages in</b><p className="muted small">The view a page starts in. You can still switch any time.</p></div>
            <Choice options={MODES} value={mode} onChange={setMode} />
          </div>
        </section>

        <section className="set-card">
          <h2>Account &amp; sync</h2>
          {isCloud ? (
            <>
              <div className="set-row">
                <div><b>Signed in as</b><p className="muted small">{email}</p></div>
                <button className="btn" onClick={onSignOut}>Sign out</button>
              </div>
              <div className="set-row">
                <div><b>Sync</b><p className="muted small">{sync.state === 'synced' ? 'All changes are saved to the cloud.' : sync.state === 'offline' ? 'Offline. Your changes will sync when you reconnect.' : sync.state === 'error' ? `Problem syncing, will retry: ${sync.error}` : 'Syncing…'}</p></div>
              </div>
            </>
          ) : (
            <div className="set-row">
              <div>
                <b>🟡 Local mode</b>
                <p className="muted small">Notes are saved in this browser on this device. Cloud sync and login switch on once the Supabase keys are added (see the README on GitHub). Until then, export a backup now and then.</p>
              </div>
            </div>
          )}
        </section>

        <section className="set-card">
          <h2>Your notes</h2>
          <div className="stat-row">
            <div className="stat"><b>{stats.nbs}</b><span>notebooks</span></div>
            <div className="stat"><b>{stats.pages}</b><span>pages</span></div>
            <div className="stat"><b>{stats.links}</b><span>links</span></div>
            <div className="stat"><b>{stats.trash}</b><span>in trash</span></div>
          </div>
          <div className="set-row">
            <div><b>Export everything</b><p className="muted small">A ZIP of Markdown files and images that opens in Obsidian or any editor, plus a full backup file.</p></div>
            <button className="btn primary" onClick={doExport} disabled={!!busy}>{busy || '⬇ Export'}</button>
          </div>
          {done && <p className="muted small">{done}</p>}
          <div className="set-row">
            <div><b>Import notes</b><p className="muted small">From Obsidian, Notion or any .md files.</p></div>
            <button className="btn" onClick={onImport}>⬆ Import</button>
          </div>
        </section>

        <section className="set-card">
          <h2>Writing shortcuts</h2>
          <div className="cheats">
            <div><code>[[Page name]]</code><span>Link to another page</span></div>
            <div><code>/</code><span>Insert menu while writing: /table, /chart, /important…</span></div>
            <div><code>&gt; [!important] Title</code><span>A coloured box</span></div>
            <div><code>- [ ] Task</code><span>A checklist item you can tick</span></div>
            <div><code>```chart</code><span>A chart from a few lines of numbers</span></div>
            <div><code>```mermaid</code><span>Flowcharts, mind maps, timelines</span></div>
          </div>
        </section>

        <section className="set-card">
          <h2>About</h2>
          <p className="muted small">Wiscape, your landscape of wisdom. <a href="https://github.com/Amirtha-Varshini-Sugumaran/wiscape" target="_blank" rel="noreferrer">Source code on GitHub</a></p>
        </section>
      </div>
    </div>
  );
}
