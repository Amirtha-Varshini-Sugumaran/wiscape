import { useEffect, useMemo, useRef, useState } from 'react';
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY } from 'd3-force';
import { buildLinkIndex } from '../lib/links.js';
import { useIsDark } from './Blocks.jsx';

/**
 * Obsidian-style graph: every page is a dot, every [[link]] is a line.
 * Drag dots, drag the background to pan, scroll or pinch to zoom,
 * tap a dot to open the page.
 */
export function GraphCanvas({ pages, notebooks, currentId, onOpen, focusId = null, depth = 1,
  showHierarchy = false, showOrphans = true, notebookFilter = 'all', height = '100%', compact = false }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const dark = useIsDark();
  const [hover, setHover] = useState(null);
  const hoverRef = useRef(null);
  hoverRef.current = hover;

  const { nodes, links } = useMemo(() => {
    const nbOk = new Map(notebooks.filter((n) => !n.deleted).map((n) => [n.id, n]));
    let live = pages.filter((p) => !p.deleted && nbOk.has(p.notebook_id));
    if (notebookFilter !== 'all') live = live.filter((p) => p.notebook_id === notebookFilter);
    const ids = new Set(live.map((p) => p.id));
    const { edges } = buildLinkIndex(live);
    let ls = edges.map((e) => ({ ...e }));
    if (showHierarchy) {
      for (const p of live) if (p.parent_id && ids.has(p.parent_id)) ls.push({ source: p.parent_id, target: p.id, kind: 'child' });
    }
    // Local graph: only the focused page and its neighbours.
    if (focusId) {
      const keep = new Set([focusId]);
      for (let d = 0; d < depth; d++) {
        for (const l of ls) {
          if (keep.has(l.source) || keep.has(l.target)) { keep.add(l.source); keep.add(l.target); }
        }
      }
      live = live.filter((p) => keep.has(p.id));
      ls = ls.filter((l) => keep.has(l.source) && keep.has(l.target));
    }
    const degree = new Map();
    for (const l of ls) {
      degree.set(l.source, (degree.get(l.source) || 0) + 1);
      degree.set(l.target, (degree.get(l.target) || 0) + 1);
    }
    if (!showOrphans && !focusId) live = live.filter((p) => degree.get(p.id));
    const ns = live.map((p) => ({
      id: p.id, title: p.title, icon: p.icon,
      color: nbOk.get(p.notebook_id)?.color || '#4e8c74',
      degree: degree.get(p.id) || 0,
    }));
    const nid = new Set(ns.map((n) => n.id));
    return { nodes: ns, links: ls.filter((l) => nid.has(l.source) && nid.has(l.target)) };
  }, [pages, notebooks, focusId, depth, showHierarchy, showOrphans, notebookFilter]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0;
    const view = { x: 0, y: 0, k: compact ? 0.9 : 1 };
    const sim = forceSimulation(nodes)
      .force('link', forceLink(links).id((d) => d.id).distance((l) => (l.kind === 'child' ? 60 : compact ? 70 : 110)).strength(0.6))
      .force('charge', forceManyBody().strength(compact ? -110 : -280))
      .force('center', forceCenter(0, 0))
      .force('x', forceX(0).strength(0.04))
      .force('y', forceY(0).strength(0.04))
      .force('collide', forceCollide((d) => radius(d) + 4));

    function radius(n) { return 4 + Math.min(10, Math.sqrt(n.degree) * 2.6); }

    const neighbours = (id) => {
      const s = new Set([id]);
      for (const l of links) { if (l.source.id === id) s.add(l.target.id); if (l.target.id === id) s.add(l.source.id); }
      return s;
    };

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      W = r.width; H = r.height;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const col = dark
      ? { bg: 'transparent', line: 'rgba(141,184,159,0.22)', lineHi: '#d4a24c', text: '#c9d2cb', dim: 0.18 }
      : { bg: 'transparent', line: 'rgba(29,42,37,0.2)', lineHi: '#2e5e4e', text: '#33423b', dim: 0.2 };

    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2 + view.x, H / 2 + view.y);
      ctx.scale(view.k, view.k);
      const hv = hoverRef.current;
      const hi = hv ? neighbours(hv) : null;
      for (const l of links) {
        const on = hi && (l.source.id === hv || l.target.id === hv);
        ctx.globalAlpha = hi && !on ? col.dim : 1;
        ctx.strokeStyle = on ? col.lineHi : col.line;
        ctx.lineWidth = (on ? 1.8 : 1) / Math.sqrt(view.k);
        if (l.kind === 'child') ctx.setLineDash([3, 3]); else ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const n of nodes) {
        const r = radius(n);
        ctx.globalAlpha = hi && !hi.has(n.id) ? col.dim : 1;
        ctx.fillStyle = n.color;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
        if (n.id === currentId || n.id === focusId) {
          ctx.strokeStyle = dark ? '#fff' : '#111'; ctx.lineWidth = 2 / view.k;
          ctx.beginPath(); ctx.arc(n.x, n.y, r + 3, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // Labels: bigger nodes, hovered ones, or when zoomed in.
      ctx.font = `${12 / Math.max(view.k, 0.6)}px Manrope, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = col.text;
      for (const n of nodes) {
        const show = view.k > 1.1 || n.degree >= 2 || compact || n.id === hv || (hi && hi.has(n.id)) || n.id === currentId;
        if (!show) continue;
        ctx.globalAlpha = hi && !hi.has(n.id) ? col.dim : 0.95;
        const t = n.title.length > 26 ? n.title.slice(0, 24) + '…' : n.title;
        ctx.fillText(t, n.x, n.y + radius(n) + 13 / Math.max(view.k, 0.6));
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    sim.on('tick', draw);

    // ----- interaction -----
    const toWorld = (cx, cy) => {
      const r = canvas.getBoundingClientRect();
      return { x: (cx - r.left - W / 2 - view.x) / view.k, y: (cy - r.top - H / 2 - view.y) / view.k };
    };
    const pick = (cx, cy) => {
      const p = toWorld(cx, cy);
      let best = null; let bd = Infinity;
      for (const n of nodes) {
        const d = Math.hypot(n.x - p.x, n.y - p.y);
        if (d < radius(n) + 8 / view.k && d < bd) { best = n; bd = d; }
      }
      return best;
    };
    const pointers = new Map();
    let dragNode = null; let panStart = null; let moved = 0; let pinch = null;

    const down = (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
        dragNode = null; panStart = null;
        return;
      }
      const n = pick(e.clientX, e.clientY);
      if (n) { dragNode = n; n.fx = n.x; n.fy = n.y; sim.alphaTarget(0.25).restart(); }
      else panStart = { x: e.clientX - view.x, y: e.clientY - view.y };
    };
    const move = (e) => {
      if (!pointers.has(e.pointerId)) {
        const n = pick(e.clientX, e.clientY);
        const id = n ? n.id : null;
        if (id !== hoverRef.current) { setHover(id); hoverRef.current = id; draw(); }
        canvas.style.cursor = n ? 'pointer' : 'grab';
        return;
      }
      const prev = pointers.get(e.pointerId);
      moved += Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        view.k = Math.min(4, Math.max(0.25, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
        draw(); return;
      }
      if (dragNode) { const p = toWorld(e.clientX, e.clientY); dragNode.fx = p.x; dragNode.fy = p.y; }
      else if (panStart) { view.x = e.clientX - panStart.x; view.y = e.clientY - panStart.y; draw(); }
    };
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (dragNode) {
        dragNode.fx = null; dragNode.fy = null; sim.alphaTarget(0);
        if (moved < 6) onOpen?.(dragNode.id);
      }
      dragNode = null; panStart = null;
    };
    const wheel = (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left - W / 2; const my = e.clientY - r.top - H / 2;
      const k2 = Math.min(4, Math.max(0.25, view.k * Math.exp(-e.deltaY * 0.0015)));
      view.x = mx - (mx - view.x) * (k2 / view.k);
      view.y = my - (my - view.y) * (k2 / view.k);
      view.k = k2; draw();
    };
    const leave = () => { if (hoverRef.current) { setHover(null); hoverRef.current = null; draw(); } };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('wheel', wheel, { passive: false });
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    return () => {
      sim.stop(); ro.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', wheel);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, links, dark, currentId, focusId, compact]);

  const hovered = hover && nodes.find((n) => n.id === hover);
  return (
    <div className="graph-wrap" ref={wrapRef} style={{ height }}>
      <canvas ref={canvasRef} className="graph-canvas" style={{ touchAction: 'none' }} />
      {hovered && !compact && <div className="graph-tip">{hovered.icon} {hovered.title} · {hovered.degree} link{hovered.degree === 1 ? '' : 's'}</div>}
      {!nodes.length && <div className="graph-empty">No pages to show yet.</div>}
    </div>
  );
}

/** Full-screen graph view with filters. */
export default function GraphView({ pages, notebooks, currentId, onOpen }) {
  const [hier, setHier] = useState(() => localStorage.getItem('wiscape:graph:hier') === '1');
  const [orph, setOrph] = useState(() => localStorage.getItem('wiscape:graph:orph') !== '0');
  const [nb, setNb] = useState('all');
  const liveNbs = notebooks.filter((n) => !n.deleted).sort((a, b) => a.position - b.position);
  const { edges } = useMemo(() => buildLinkIndex(pages), [pages]);
  const count = pages.filter((p) => !p.deleted).length;
  return (
    <div className="graph-page">
      <div className="graph-bar">
        <div className="graph-title">🕸 Graph view <span className="muted small">{count} pages · {edges.length} links</span></div>
        <div className="graph-controls">
          <select value={nb} onChange={(e) => setNb(e.target.value)} className="select">
            <option value="all">All notebooks</option>
            {liveNbs.map((n) => <option key={n.id} value={n.id}>{n.icon} {n.title}</option>)}
          </select>
          <label className="chk"><input type="checkbox" checked={hier} onChange={(e) => { setHier(e.target.checked); localStorage.setItem('wiscape:graph:hier', e.target.checked ? '1' : '0'); }} /> Subpage lines</label>
          <label className="chk"><input type="checkbox" checked={orph} onChange={(e) => { setOrph(e.target.checked); localStorage.setItem('wiscape:graph:orph', e.target.checked ? '1' : '0'); }} /> Unlinked pages</label>
        </div>
      </div>
      <div className="graph-legend">
        {liveNbs.map((n) => <span key={n.id} className="legend-item"><i style={{ background: n.color }} />{n.title}</span>)}
        <span className="muted small legend-help">Drag dots · pinch or scroll to zoom · tap a dot to open it</span>
      </div>
      <div className="graph-main">
        <GraphCanvas pages={pages} notebooks={notebooks} currentId={currentId} onOpen={onOpen}
          showHierarchy={hier} showOrphans={orph} notebookFilter={nb} />
      </div>
    </div>
  );
}
