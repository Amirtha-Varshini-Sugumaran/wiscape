import { useEffect, useMemo, useState } from 'react';
import { isCloud } from '../lib/supabase.js';
import { exportAll } from '../lib/exporter.js';
import { buildLinkIndex } from '../lib/links.js';
import Icon from './Icons.jsx';

export const FONT_CHOICES = {
  ui: [
    ['', 'Default (system)'], ['"Manrope Variable", Manrope', 'Manrope'], ['"Segoe UI"', 'Segoe UI'],
    ['Arial', 'Arial'], ['Verdana', 'Verdana'], ['"Trebuchet MS"', 'Trebuchet MS'],
  ],
  text: [
    ['', 'Default (system)'], ['"Manrope Variable", Manrope', 'Manrope'], ['"Fraunces Variable", Fraunces, Georgia', 'Fraunces (serif)'],
    ['Georgia', 'Georgia'], ['"Times New Roman"', 'Times New Roman'], ['Verdana', 'Verdana'], ['"Segoe UI"', 'Segoe UI'], ['Arial', 'Arial'],
  ],
  mono: [
    ['', 'Default'], ['Consolas', 'Consolas'], ['"Cascadia Code", Consolas', 'Cascadia Code'], ['Menlo', 'Menlo'], ['"Courier New"', 'Courier New'],
  ],
};
const ACCENTS = ['#7b5ce6', '#2f80ed', '#16a085', '#4e8c74', '#e67e22', '#e0457b', '#d4a24c', '#64748b'];

const SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'editor', label: 'Editor' },
  { id: 'files', label: 'Files and links' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'hotkeys', label: 'Hotkeys' },
  { id: 'account', label: 'Account' },
];

function Toggle({ value, onChange, label }) {
  return (
    <button role="switch" aria-checked={!!value} aria-label={label} className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)}>
      <span />
    </button>
  );
}

function Row({ name, desc, children }) {
  return (
    <div className="set-item">
      <div className="set-info">
        <div className="set-name">{name}</div>
        {desc && <div className="set-desc">{desc}</div>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  );
}

function Select({ value, onChange, options }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
    </select>
  );
}

export default function Settings({ onFindOther, theme, setTheme, look, setLook, prefs, setPref, mode, setMode, sync, email, vaultName, onRenameVault, onManageVaults, onDeleteVault,
  onSignOut, onImport, onClose, notebooks, pages, initial = 'general' }) {
  const [tab, setTab] = useState(initial);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  useEffect(() => setTab(initial), [initial]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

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
    <div className="settings-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="settings-win" role="dialog" aria-label="Settings">
        <nav className="settings-nav">
          <div className="settings-nav-title">Options</div>
          {SECTIONS.map((s) => (
            <button key={s.id} className={tab === s.id ? 'on' : ''} onClick={() => setTab(s.id)}>{s.label}</button>
          ))}
        </nav>
        <div className="settings-body">
          <button className="icon-btn settings-close" onClick={onClose} aria-label="Close settings"><Icon name="x" /></button>

          {tab === 'general' && (
            <>
              <h2>General</h2>
              <Row name="Vault name" desc="The name of the open vault, shown at the bottom of the file list and in the browser tab.">
                <input key={vaultName} className="text-in" defaultValue={vaultName} placeholder="Wiscape"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== vaultName) onRenameVault(v); }}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
              </Row>
              <Row name="Vaults" desc="Switch vaults, create a new one, or import notes as a vault.">
                <button className="btn" onClick={onManageVaults}>Manage vaults…</button>
              </Row>
              <Row name="Delete this vault" desc="Permanently delete this vault and every note in it, on all your devices.">
                <button className="btn danger" onClick={onDeleteVault}>Delete vault…</button>
              </Row>
              <Row name="Your vault" desc={`${stats.nbs} notebooks · ${stats.pages} notes · ${stats.links} links · ${stats.trash} in trash`} />
              <Row name="Sync" desc={!isCloud ? 'Notes are saved in this browser only. Export a backup now and then.'
                : sync.state === 'synced' ? 'All changes are saved to your account and appear on every device.'
                  : sync.state === 'offline' ? 'Offline. Changes will sync when you reconnect.'
                    : sync.state === 'error' ? `Problem syncing, will retry: ${sync.error}` : 'Syncing…'} />
              <Row name="About" desc="Wiscape, your landscape of wisdom.">
                <a className="btn" href="https://github.com/Amirtha-Varshini-Sugumaran/wiscape" target="_blank" rel="noreferrer">Source code</a>
              </Row>
            </>
          )}

          {tab === 'editor' && (
            <>
              <h2>Editor</h2>
              <Row name="Default view for new tabs" desc="How a note opens. Press the pencil or Ctrl+E to switch.">
                <Select value={mode} onChange={setMode} options={[['read', 'Reading view'], ['edit', 'Editing view'], ['split', 'Split view']]} />
              </Row>
              <Row name="Readable line length" desc="Keep text in a comfortable column instead of the full window width.">
                <Toggle value={prefs.readable} onChange={(v) => setPref('readable', v)} label="Readable line length" />
              </Row>
              <Row name="Show inline title" desc="Show the note's name as a big title at the top of the note.">
                <Toggle value={prefs.inlineTitle} onChange={(v) => setPref('inlineTitle', v)} label="Show inline title" />
              </Row>
              <h3>Writing codes</h3>
              <div className="cheats">
                <div><code>[[Page name]]</code><span>Link to another note</span></div>
                <div><code>[[#Heading]]</code><span>Link to a heading on the same note</span></div>
                <div><code>/</code><span>Insert menu while writing: /table, /chart, /important…</span></div>
                <div><code>&gt; [!important] Title</code><span>A coloured box</span></div>
                <div><code>- [ ] Task</code><span>A checklist item you can tick</span></div>
                <div><code>```chart</code><span>A chart from a few lines of numbers</span></div>
                <div><code>```mermaid</code><span>Flowcharts, mind maps, timelines</span></div>
              </div>
            </>
          )}

          {tab === 'files' && (
            <>
              <h2>Files and links</h2>
              <Row name="Default location for new notes" desc="Where the New note button puts a note.">
                <Select value={prefs.newNoteIn} onChange={(v) => setPref('newNoteIn', v)}
                  options={[['current', 'Same notebook as current note'], ['first', 'First notebook']]} />
              </Row>
              <Row name="Import notes" desc="From an Obsidian vault, a Notion export or any .md files (a .zip or a folder).">
                <button className="btn" onClick={onImport}>Import</button>
              </Row>
              <Row name="Export everything" desc="A ZIP of Markdown files and images that opens in Obsidian, plus a full backup file.">
                <button className="btn primary" onClick={doExport} disabled={!!busy}>{busy || 'Export'}</button>
              </Row>
              {done && <p className="set-desc">{done}</p>}
              <Row name="Deleted notes" desc="Deleted notes go to the Trash (bin icon at the bottom of the file list) and can always be restored." />
            </>
          )}

          {tab === 'appearance' && (
            <>
              <h2>Appearance</h2>
              <Row name="Base color scheme" desc="Choose Wiscape's default color scheme.">
                <Select value={theme} onChange={setTheme} options={[['system', 'Adapt to system'], ['light', 'Light'], ['dark', 'Dark']]} />
              </Row>
              <Row name="Accent color" desc="Color of links, buttons and highlights.">
                <div className="swatches">
                  {ACCENTS.map((c) => (
                    <button key={c} className={`swatch ${prefs.accent === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setPref('accent', c)} aria-label={`Accent ${c}`} />
                  ))}
                  <input type="color" className="swatch-pick" value={prefs.accent || '#7b5ce6'} onChange={(e) => setPref('accent', e.target.value)} aria-label="Custom accent color" />
                  {prefs.accent && <button className="btn small" onClick={() => setPref('accent', '')}>Reset</button>}
                </div>
              </Row>
              <Row name="Look" desc="Classic is the clean notebook layout with tabs. Alpine dusk is the green-and-gold style.">
                <Select value={look} onChange={setLook} options={[['studio', 'Classic'], ['alpine', 'Alpine dusk']]} />
              </Row>
              <h3>Font</h3>
              <Row name="Interface font" desc="Font for menus, the file list and buttons.">
                <Select value={prefs.uiFont} onChange={(v) => setPref('uiFont', v)} options={FONT_CHOICES.ui} />
              </Row>
              <Row name="Text font" desc="Font for reading and writing notes.">
                <Select value={prefs.textFont} onChange={(v) => setPref('textFont', v)} options={FONT_CHOICES.text} />
              </Row>
              <Row name="Monospace font" desc="Font for code blocks.">
                <Select value={prefs.monoFont} onChange={(v) => setPref('monoFont', v)} options={FONT_CHOICES.mono} />
              </Row>
              <Row name="Font size" desc={`Text size in notes: ${prefs.fontSize}px.`}>
                <input type="range" min="12" max="24" step="1" value={prefs.fontSize} onChange={(e) => setPref('fontSize', +e.target.value)} className="range" aria-label="Font size" />
              </Row>
            </>
          )}

          {tab === 'hotkeys' && (
            <>
              <h2>Hotkeys</h2>
              <div className="cheats">
                <div><code>Ctrl + O</code><span>Go to a note (quick switcher)</span></div>
                <div><code>Ctrl + N</code><span>New note</span></div>
                <div><code>Ctrl + E</code><span>Switch between reading and editing</span></div>
                <div><code>Ctrl + ,</code><span>Open settings</span></div>
                <div><code>Ctrl + click</code><span>Open a note in a new tab</span></div>
                <div><code>Middle-click a tab</code><span>Close the tab</span></div>
                <div><code>Right-click a note</code><span>Rename, move, add subpage, delete</span></div>
              </div>
              <p className="set-desc">On a Mac, use ⌘ instead of Ctrl.</p>
            </>
          )}

          {tab === 'account' && (
            <>
              <h2>Account</h2>
              {isCloud ? (
                <>
                  <Row name="Signed in as" desc={email}>
                    <button className="btn" onClick={onSignOut}>Sign out</button>
                  </Row>
                  <Row name="Notes not in your account" desc="Find notes on this device that were written while signed out or in another account, and copy them in.">
                    <button className="btn" onClick={async () => { const n = await onFindOther?.(); alert(n ? `Found ${n} note${n === 1 ? '' : 's'}. Use “Copy to my account” at the top of the screen.` : 'Everything on this device is already in your account.'); }}>Check this device</button>
                  </Row>
                </>
              ) : (
                <Row name="Local mode" desc="Cloud sync isn't set up on this copy, so notes stay in this browser." />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
