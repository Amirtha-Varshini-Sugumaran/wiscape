import { useEffect, useRef, useState } from 'react';
import { SNIPPETS } from '../lib/snippets.js';

export default function InsertMenu({ onPick, openSignal }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  const [q, setQ] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const groups = SNIPPETS.map((g) => ({
    ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())),
  })).filter((g) => g.items.length);

  return (
    <div className="insert" ref={ref}>
      <button className="btn primary" onClick={() => setOpen((o) => !o)}>＋ <span className="seg-label">Insert</span></button>
      {open && (
        <div className="insert-pop">
          <input autoFocus className="insert-search" placeholder="Search: table, chart, box…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="insert-list">
            {groups.map((g) => (
              <div key={g.group}>
                <div className="insert-group">{g.group}</div>
                <div className="insert-grid">
                  {g.items.map((i) => (
                    <button key={i.label} className="insert-item" onClick={() => { onPick(i); setOpen(false); setQ(''); }}>
                      <span className="ii-icon">{i.icon}</span><span>{i.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
