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

const PALETTE = ['#d4a24c', '#4e8c74', '#5b8fb0', '#c7728a', '#84b36a', '#a47fb8', '#6fb3b0', '#8a96a3'];

export function ChartBlock({ source, dark }) {
  const cfg = parseChart(source);
  if (!CHART_TYPES.includes(cfg.type)) {
    return <div className="block-error">Unknown chart type "{cfg.type}". Use bar, line, pie, doughnut, radar or polar.</div>;
  }
  if (!cfg.datasets.length) {
    return <div className="block-error">Chart needs at least one data row, e.g. <code>Hours: 2, 3, 1</code></div>;
  }
  const round = ['pie', 'doughnut', 'polarArea'].includes(cfg.type);
  const text = dark ? '#c9d2cb' : '#33423b';
  const grid = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const data = {
    labels: cfg.labels.length ? cfg.labels : cfg.datasets[0].data.map((_, i) => `${i + 1}`),
    datasets: cfg.datasets.map((d, i) => ({
      ...d,
      backgroundColor: round ? d.data.map((_, j) => PALETTE[j % PALETTE.length]) : PALETTE[i % PALETTE.length] + (cfg.type === 'line' || cfg.type === 'radar' ? '33' : 'cc'),
      borderColor: round ? (dark ? '#0f1613' : '#f7f9f6') : PALETTE[i % PALETTE.length],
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
  const theme = dark ? 'dark' : 'light';
  if (mermaidTheme !== theme) {
    // Alpine dusk colours for every diagram.
    const v = dark
      ? { background: '#0f1613', primaryColor: '#1f3a30', primaryTextColor: '#e8ece5', primaryBorderColor: '#4e8c74', lineColor: '#8db89f',
          secondaryColor: '#3a2f18', tertiaryColor: '#1b2621', textColor: '#e8ece5', mainBkg: '#1f3a30', nodeBorder: '#4e8c74',
          clusterBkg: '#141d19', edgeLabelBackground: '#141d19', git0: '#4e8c74', cScale0: '#1f3a30', cScale1: '#3a2f18', cScale2: '#1d3340' }
      : { background: '#f7f9f6', primaryColor: '#dcebe2', primaryTextColor: '#1d2a25', primaryBorderColor: '#2e5e4e', lineColor: '#4d5d55',
          secondaryColor: '#f3e6c9', tertiaryColor: '#eef2ee', textColor: '#1d2a25', mainBkg: '#dcebe2', nodeBorder: '#2e5e4e',
          clusterBkg: '#eef2ee', edgeLabelBackground: '#f7f9f6', cScale0: '#dcebe2', cScale1: '#f3e6c9', cScale2: '#dbe8f0' };
    // Mind maps and timelines colour each branch from this landscape palette.
    const scale = dark
      ? ['#1f3a30', '#3a2f18', '#1d3340', '#2e2338', '#3a2128', '#26341d', '#1b3433', '#2a2f35']
      : ['#dcebe2', '#f3e6c9', '#dbe8f0', '#ece2f1', '#f3dde3', '#e3eed6', '#d9eeed', '#e4e8ec'];
    for (let i = 0; i < 12; i++) {
      v['cScale' + i] = scale[i % scale.length];
      v['cScaleLabel' + i] = dark ? '#e8ece5' : '#1d2a25';
      v['cScalePeer' + i] = dark ? '#8db89f' : '#2e5e4e';
    }
    v.darkMode = dark;
    mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: { ...v, fontFamily: 'Manrope, system-ui, sans-serif' }, securityLevel: 'strict' });
    mermaidTheme = theme;
  }
  return mermaid;
}

const mermaidCache = new Map(); // "dark|source" -> svg, so a diagram never blanks while redrawing
export function MermaidBlock({ source, dark }) {
  const key = (dark ? 'd|' : 'l|') + source;
  const [svg, setSvg] = useState(() => mermaidCache.get(key) || '');
  const [err, setErr] = useState('');
  const id = 'm' + useId().replace(/[^a-zA-Z0-9]/g, '');
  useEffect(() => {
    let alive = true;
    const cached = mermaidCache.get(key);
    if (cached) { setSvg(cached); setErr(''); return () => { alive = false; }; }
    const t = setTimeout(async () => {
      try {
        const mermaid = await getMermaid(dark);
        const { svg } = await mermaid.render(id + Date.now(), source);
        if (mermaidCache.size > 200) mermaidCache.clear();
        mermaidCache.set(key, svg);
        if (alive) { setSvg(svg); setErr(''); }
      } catch (e) {
        if (alive) setErr(String(e.message || e).split('\n')[0]);
      }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [key, source, dark, id]);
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
