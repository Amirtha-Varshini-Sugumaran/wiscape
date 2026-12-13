import { useMemo } from 'react';
import { buildLinkIndex } from '../lib/links.js';
import { GraphCanvas } from './Graph.jsx';

/** Under each page: who links here, what this page links to, and a mini graph. */
export default function Connections({ page, pages, notebooks, onOpen }) {
  const { backlinks, outlinks } = useMemo(() => buildLinkIndex(pages), [pages]);
  const byId = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const inIds = backlinks.get(page.id) || [];
  const outIds = outlinks.get(page.id) || [];
  if (!inIds.length && !outIds.length) {
    return (
      <div className="connections empty">
        <div className="subpages-title">Connections</div>
        <p className="muted small">No links yet. Write <code>[[Page name]]</code> to connect this page to another one.</p>
      </div>
    );
  }
  const list = (ids) => ids.map((id) => byId.get(id)).filter(Boolean).map((p) => (
    <button key={p.id} className="conn-chip" onClick={() => onOpen(p.id)}>{p.icon || '📄'} {p.title}</button>
  ));
  return (
    <div className="connections">
      <div className="subpages-title">Connections</div>
      <div className="conn-grid">
        <div className="conn-lists">
          {inIds.length > 0 && <div><div className="conn-label">← Linked from ({inIds.length})</div><div className="conn-row">{list(inIds)}</div></div>}
          {outIds.length > 0 && <div><div className="conn-label">→ Links to ({outIds.length})</div><div className="conn-row">{list(outIds)}</div></div>}
        </div>
        <div className="conn-graph">
          <GraphCanvas pages={pages} notebooks={notebooks} currentId={page.id} focusId={page.id} onOpen={onOpen} height="220px" compact />
        </div>
      </div>
    </div>
  );
}
