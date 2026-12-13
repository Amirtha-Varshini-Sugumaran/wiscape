import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icons.jsx';
import Menu from './Menu.jsx';
import { vaultOf, isSystemNotebook } from '../lib/vaults.js';

const ICON = import.meta.env.BASE_URL + 'icon.svg';

/** The little list that pops up above the vault name, like Obsidian's. */
export function VaultSwitcher({ vaults, active, onPick, onManage, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('.vault-name')) onClose(); };
    const esc = (e) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('pointerdown', close), 0);
    window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  return (
    <div className="vault-pop" ref={ref} role="menu">
      {vaults.map((v) => (
        <button key={v.id} role="menuitemradio" aria-checked={v.id === active} className="vault-pop-item" onClick={() => { onClose(); if (v.id !== active) onPick(v.id); }}>
          <span className="ellipsis">{v.name}</span>
          {v.id === active && <span className="vault-check">✓</span>}
        </button>
      ))}
      <div className="vault-pop-sep" />
      <button className="vault-pop-item manage" onClick={() => { onClose(); onManage(); }}>
        <Icon name="book" size={16} /><span>Manage vaults…</span>
      </button>
    </div>
  );
}

/** Full vault manager: list of vaults on the left, create / import on the right. */
export function VaultManager({ reg, notebooks, pages, active, onPick, onCreate, onImportAsVault, onRename, onDelete, onClose, sync, initialDelete }) {
  const [step, setStep] = useState(initialDelete ? 'delete' : null); // null | 'create' | 'import' | 'delete'
  const [doomed, setDoomed] = useState(() => reg.vaults.find((v) => v.id === initialDelete) || null);
  const [typed, setTyped] = useState('');
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState(null);

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') { if (step) setStep(null); else onClose(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [step, onClose]);

  const counts = useMemo(() => {
    const c = {};
    const nbVault = new Map();
    for (const n of notebooks) {
      if (n.deleted || isSystemNotebook(n)) continue;
      const v = vaultOf(reg, n.id);
      nbVault.set(n.id, v);
      c[v] = c[v] || { nbs: 0, notes: 0 };
      c[v].nbs++;
    }
    for (const p of pages) {
      if (p.deleted) continue;
      const v = nbVault.get(p.notebook_id);
      if (v) c[v].notes++;
    }
    return c;
  }, [reg, notebooks, pages]);

  const taken = (n) => reg.vaults.some((v) => v.name.trim().toLowerCase() === n.trim().toLowerCase());
  const valid = name.trim() && !taken(name);
  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    (step === 'import' ? onImportAsVault : onCreate)(name.trim());
  };

  const syncLine = {
    local: 'Saved on this device only (local mode).',
    synced: 'All vaults are saved to your account.',
    syncing: 'Saving to your account…',
    offline: 'Offline. Changes will sync when you reconnect.',
    error: 'Sync problem. Wiscape will retry.',
  }[sync?.state] || 'Every vault is saved to your account.';

  return (
    <div className="vm-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="vm" role="dialog" aria-label="Manage vaults">
        <button className="icon-btn vm-x" title="Close" onClick={onClose}><Icon name="x" size={18} /></button>
        <aside className="vm-list">
          {reg.vaults.map((v) => {
            const c = counts[v.id] || { nbs: 0, notes: 0 };
            return (
              <div key={v.id} className={`vm-item ${v.id === active ? 'on' : ''}`}>
                {renaming === v.id ? (
                  <form className="vm-rename" onSubmit={(e) => { e.preventDefault(); const val = e.currentTarget.elements.n.value; if (val.trim()) onRename(v.id, val); setRenaming(null); }}>
                    <input name="n" className="text-in" defaultValue={v.name} autoFocus onBlur={(e) => { if (e.target.value.trim()) onRename(v.id, e.target.value); setRenaming(null); }} />
                  </form>
                ) : (
                  <button className="vm-open" onClick={() => onPick(v.id)} title={v.id === active ? 'Open now' : `Open ${v.name}`}>
                    <span className="vm-name">{v.name}</span>
                    <span className="vm-meta">{c.nbs} {c.nbs === 1 ? 'notebook' : 'notebooks'} · {c.notes} {c.notes === 1 ? 'note' : 'notes'}{v.id === active ? ' · open' : ''}</span>
                  </button>
                )}
                <Menu trigger={<Icon name="more" size={16} />} items={[
                  v.id !== active && { icon: '↗', label: 'Open vault', onClick: () => onPick(v.id) },
                  { icon: '✏️', label: 'Rename vault', onClick: () => setRenaming(v.id) },
                  { icon: '🗑', label: 'Delete vault', danger: true, onClick: () => { setDoomed(v); setTyped(''); setStep('delete'); } },
                ]} />
              </div>
            );
          })}
        </aside>
        <section className="vm-main">
          <img className="vm-logo" src={ICON} alt="" />
          <div className="vm-brand">Wiscape</div>
          <div className="vm-ver">Your knowledge, in vaults</div>

          {step === 'delete' && doomed ? (
            reg.vaults.length <= 1 ? (
              <div className="vm-card vm-form">
                <div className="vm-row-title">“{doomed.name}” is your only vault</div>
                <div className="vm-row-sub">Create another vault first, then you can delete this one.</div>
                <div className="vm-actions"><button className="btn" onClick={() => setStep(null)}>Back</button>
                  <button className="btn primary" onClick={() => setStep('create')}>Create new vault</button></div>
              </div>
            ) : (
              <form className="vm-card vm-form vm-danger" onSubmit={async (e) => {
                e.preventDefault();
                if (typed.trim() !== doomed.name.trim()) return;
                await onDelete(doomed); setStep(null); setDoomed(null);
              }}>
                <div className="vm-row-title">Delete “{doomed.name}”?</div>
                <div className="vm-row-sub">This deletes the vault and its {(counts[doomed.id]?.notes || 0)} notes on every device. It can't be undone. Export a backup first (Settings → Files and links) if you might need them.</div>
                <label className="vm-label" htmlFor="vault-del">Type <b>{doomed.name}</b> to confirm</label>
                <input id="vault-del" className="text-in" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                <div className="vm-actions">
                  <button type="button" className="btn" onClick={() => { setStep(null); setDoomed(null); }}>Cancel</button>
                  <button type="submit" className="btn danger" disabled={typed.trim() !== doomed.name.trim()}>Delete vault</button>
                </div>
              </form>
            )
          ) : step && step !== 'delete' ? (
            <form className="vm-card vm-form" onSubmit={submit}>
              <div className="vm-row-text">
                <div className="vm-row-title">{step === 'import' ? 'Import notes as a new vault' : 'Create new vault'}</div>
                <div className="vm-row-sub">{step === 'import' ? 'Name the vault, then pick your Obsidian vault (.zip) or Markdown files.' : 'Give your vault a name. You can rename it any time.'}</div>
              </div>
              <label className="vm-label" htmlFor="vault-name">Vault name</label>
              <input id="vault-name" className="text-in" autoFocus value={name} placeholder="e.g. DevNotes" maxLength={60}
                onChange={(e) => setName(e.target.value)} />
              {name.trim() && taken(name) && <div className="vm-warn">A vault with this name already exists.</div>}
              <div className="vm-actions">
                <button type="button" className="btn" onClick={() => { setStep(null); setName(''); }}>Back</button>
                <button type="submit" className="btn primary" disabled={!valid}>{step === 'import' ? 'Create and import' : 'Create'}</button>
              </div>
            </form>
          ) : (
            <div className="vm-card">
              <div className="vm-row">
                <div className="vm-row-text">
                  <div className="vm-row-title">Create new vault</div>
                  <div className="vm-row-sub">Start an empty vault for a new subject or project.</div>
                </div>
                <button className="btn primary vm-btn" onClick={() => setStep('create')}>Create</button>
              </div>
              <div className="vm-row">
                <div className="vm-row-text">
                  <div className="vm-row-title">Open notes as vault</div>
                  <div className="vm-row-sub">Bring in an Obsidian vault (.zip) or Markdown files as a new vault.</div>
                </div>
                <button className="btn vm-btn" onClick={() => setStep('import')}>Open</button>
              </div>
              <div className="vm-row">
                <div className="vm-row-text">
                  <div className="vm-row-title">Sync</div>
                  <div className="vm-row-sub">{syncLine}</div>
                </div>
                <span className={`vm-sync ${sync?.state || ''}`}><Icon name="sync" size={16} /></span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
