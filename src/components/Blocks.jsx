import { useEffect, useRef, useState, useId } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import { Component } from 'react';
import { Chart } from 'react-chartjs-2';
import { parseChart } from '../lib/markdown.js';
import { resolveAttachment } from '../lib/attachments.js';

ChartJS.register(...registerables);

const CHART_TYPES = ['bar', 'line', 'pie', 'doughnut', 'radar', 'polarArea', 'scatter', 'bubble'];

/** Keeps one broken chart or diagram from breaking the whole page. */
export class BlockBoundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(prev) { if (prev.source !== this.props.source && this.state.err) this.setState({ err: null }); }
  render() {
    return this.state.err
      ? <div className="block-error">Couldn't draw this block: {String(this.state.err.message || this.state.err)}</div>
      : this.props.children;
  }
}

const PALETTE = ['#7c5cff', '#22c3a6', '#ff8a3d', '#f25f8b', '#4f8cff', '#e5c33b', '#a0a0b8', '#3ed174'];

export function ChartBlock({ source, dark }) {
  const cfg = parseChart(source);
  if (!CHART_TYPES.includes(cfg.type)) {
    return <div className="block-error">Unknown chart type "{cfg.type}". Use bar, line, pie, doughnut, radar or polar.</div>;
  }
  if (!cfg.datasets.length) {
    return <div className="block-error">Chart needs at least one data row, e.g. <code>Hours: 2, 3, 1</code></div>;
  }
  const round = ['pie', 'doughnut', 'polarArea'].includes(cfg.type);
  const text = dark ? '#d8d8e4' : '#33333d';
  const grid = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const data = {
    labels: cfg.labels.length ? cfg.labels : cfg.datasets[0].data.map((_, i) => `${i + 1}`),
    datasets: cfg.datasets.map((d, i) => ({
      ...d,
      backgroundColor: round ? d.data.map((_, j) => PALETTE[j % PALETTE.length]) : PALETTE[i % PALETTE.length] + (cfg.type === 'line' || cfg.type === 'radar' ? '33' : 'cc'),
      borderColor: round ? (dark ? '#1e1e26' : '#fff') : PALETTE[i % PALETTE.length],
      borderWidth: 2, tension: 0.35, fill: cfg.type === 'radar', borderRadius: cfg.type === 'bar' ? 6 : 0,
    })),
  };
  const options = {
    responsive: true, maintainAspectRatio: false,
    indexAxis: cfg.horizontal ? 'y' : 'x',
    plugins: {
      legend: { display: round || cfg.datasets.length > 1, labels: { color: text } },
      title: { display: !!cfg.title, text: cfg.title, color: text, font: { size: 15, weight: '600' } },
    },
    scales: round ? undefined : cfg.type === 'radar'
      ? { r: { grid: { color: grid }, angleLines: { color: grid }, pointLabels: { color: text }, ticks: { display: false } } }
      : {
          x: { stacked: cfg.stacked, ticks: { color: text }, grid: { color: grid } },
          y: { stacked: cfg.stacked, ticks: { color: text }, grid: { color: grid }, beginAtZero: true },
        },
  };
  return (
    <div className="chart-block" style={{ height: round ? 300 : 280 }}>
      <Chart type={cfg.type} data={data} options={options} />
    </div>
  );
}

let mermaidPromise = null;
let mermaidTheme = null;
async function getMermaid(dark) {
  if (!mermaidPromise) mermaidPromise = import('mermaid').then((m) => m.default);
  const mermaid = await mermaidPromise;
  const theme = dark ? 'dark' : 'default';
  if (mermaidTheme !== theme) {
    mermaid.initialize({ startOnLoad: false, theme, securityLevel: 'strict', fontFamily: 'inherit' });
    mermaidTheme = theme;
  }
  return mermaid;
}

export function MermaidBlock({ source, dark }) {
  const [svg, setSvg] = useState('');
  const [err, setErr] = useState('');
  const id = 'm' + useId().replace(/[^a-zA-Z0-9]/g, '');
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const mermaid = await getMermaid(dark);
        const { svg } = await mermaid.render(id + Date.now(), source);
        if (alive) { setSvg(svg); setErr(''); }
      } catch (e) {
        if (alive) setErr(String(e.message || e).split('\n')[0]);
      }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [source, dark, id]);
  if (err) return <div className="block-error">Diagram error: {err}</div>;
  return <div className="mermaid-block" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function AttachmentImage({ src, alt, ...rest }) {
  const [url, setUrl] = useState(src && src.startsWith('attachment:') ? null : src);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!src || !src.startsWith('attachment:')) { setUrl(src); return; }
    let alive = true;
    resolveAttachment(src.slice('attachment:'.length)).then((u) => {
      if (!alive) return;
      if (u) setUrl(u); else setMissing(true);
    });
    return () => { alive = false; };
  }, [src]);
  if (missing) return <span className="img-missing">🖼️ {alt || 'image'} (not available offline yet)</span>;
  if (!url) return <span className="img-loading">Loading image…</span>;
  // Obsidian-style size:  ![name|300](...)
  const m = (alt || '').match(/\|(\d+)(?:x(\d+))?$/);
  const width = m ? Number(m[1]) : undefined;
  return <img src={url} alt={(alt || '').replace(/\|\d+(x\d+)?$/, '')} width={width} loading="lazy" {...rest} />;
}

export function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copy-btn" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200); }}>
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

export function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== 'light');
  const ref = useRef();
  useEffect(() => {
    ref.current = new MutationObserver(() => setDark(document.documentElement.dataset.theme !== 'light'));
    ref.current.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => ref.current.disconnect();
  }, []);
  return dark;
}
