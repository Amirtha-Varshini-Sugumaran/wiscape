import { useEffect, useRef, useState } from 'react';

/** Small "⋯" popup menu. items: [{label, icon, onClick, danger}] */
export default function Menu({ items, trigger = '⋯', className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <span className={`menu ${className}`} ref={ref}>
      <button className="icon-btn" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }} aria-label="More">{trigger}</button>
      {open && (
        <div className="menu-pop" onClick={(e) => e.stopPropagation()}>
          {items.filter(Boolean).map((it) => (
            <button key={it.label} className={`menu-item ${it.danger ? 'danger' : ''}`}
              onClick={() => { setOpen(false); it.onClick(); }}>
              <span className="mi-icon">{it.icon}</span>{it.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}>✕</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
