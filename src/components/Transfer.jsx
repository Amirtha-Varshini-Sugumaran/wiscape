import { useRef, useState } from 'react';
import { Modal } from './Menu.jsx';
import { collectEntries, importEntries } from '../lib/importer.js';
import { exportAll } from '../lib/exporter.js';

export function ImportDialog({ onClose, onOpen }) {
  const filesRef = useRef(null);
  const folderRef = useRef(null);
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const run = async (fileList) => {
    if (!fileList?.length) return;
    setError(''); setResult(null); setProgress('Reading files…');
    try {
      const entries = await collectEntries([...fileList]);
      const r = await importEntries(entries, { onProgress: setProgress });
      setResult(r);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setProgress('');
    }
  };

  return (
    <Modal title="Import notes" onClose={onClose}>
      {!result && (
        <>
          <p className="muted">Bring in notes from <b>Obsidian</b>, <b>Notion</b> (Export → Markdown & CSV) or any <b>.md / .txt</b> files. Folders become notebooks and subfolders become subpages; images, tables and boxes come along.</p>
          <div className="import-options">
            <button className="import-opt" onClick={() => filesRef.current.click()} disabled={!!progress}>
              <span className="io-icon">🗜️</span><b>ZIP or files</b><span className="muted small">A zipped vault, a Notion export, or .md files</span>
            </button>
            <button className="import-opt" onClick={() => folderRef.current.click()} disabled={!!progress}>
              <span className="io-icon">📁</span><b>Whole folder</b><span className="muted small">Pick your Obsidian vault folder (computer only)</span>
            </button>
          </div>
          {progress && <div className="progress">⏳ {progress}</div>}
          {error && <div className="auth-msg bad">{error}</div>}
          <input ref={filesRef} type="file" hidden multiple accept=".zip,.md,.markdown,.txt,image/*" onChange={(e) => run(e.target.files)} />
          <input ref={folderRef} type="file" hidden webkitdirectory="" directory="" multiple onChange={(e) => run(e.target.files)} />
        </>
      )}
      {result && (
        <div className="import-done">
          <div className="big-emoji">🎉</div>
          <p>Imported <b>{result.pages}</b> pages into <b>{result.notebooks}</b> notebook{result.notebooks === 1 ? '' : 's'}{result.images ? <>, with <b>{result.images}</b> images</> : ''}.</p>
          <button className="btn primary" onClick={() => { if (result.firstPage) onOpen(result.firstPage); onClose(); }}>Open notes</button>
        </div>
      )}
    </Modal>
  );
}

export function ExportButton() {
  const [busy, setBusy] = useState('');
  const run = async () => {
    setBusy('…');
    try { await exportAll(setBusy); } catch (e) { alert('Export failed: ' + e.message); }
    setBusy('');
  };
  return (
    <button className="btn small" onClick={run} disabled={!!busy} title="Download all notes as Markdown (opens in Obsidian)">
      {busy ? `⏳ ${busy}` : '⬇ Export'}
    </button>
  );
}
