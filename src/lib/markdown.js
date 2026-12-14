import { visit, SKIP } from 'unist-util-visit';

// ---------------------------------------------------------------------------
// Callout boxes, Obsidian syntax:
//   > [!important] Optional title
//   > Body text
// Collapsible:  [!tip]-  (closed)  or  [!tip]+  (open)
// Custom:       [!exam|#e91e63 🎓] My exam box
// ---------------------------------------------------------------------------
const ALIASES = {
  note: 'note', info: 'info', todo: 'todo',
  abstract: 'abstract', summary: 'abstract', tldr: 'abstract',
  tip: 'tip', hint: 'tip', important: 'important',
  success: 'success', check: 'success', done: 'success',
  question: 'question', help: 'question', faq: 'question',
  warning: 'warning', caution: 'warning', attention: 'warning',
  failure: 'failure', fail: 'failure', missing: 'failure',
  danger: 'danger', error: 'danger', bug: 'bug',
  example: 'example', quote: 'quote', cite: 'quote',
};

const HEAD = /^\[!([\w-]+)(?:\|([^\]]*))?\]([+-])?[ \t]*/;

export function remarkCallouts() {
  return (tree) => {
    visit(tree, 'blockquote', (node) => {
      const p = node.children[0];
      if (!p || p.type !== 'paragraph') return;
      const first = p.children[0];
      if (!first || first.type !== 'text') return;
      const m = first.value.match(HEAD);
      if (!m) return;

      const rawType = m[1].toLowerCase();
      const type = ALIASES[rawType] || 'custom';
      const fold = m[3] || '';
      const meta = (m[2] || '').trim();

      // Split the first paragraph into the title line and the body.
      const titleNodes = [];
      const bodyInline = [];
      let inTitle = true;
      const rest = [{ ...first, value: first.value.slice(m[0].length) }, ...p.children.slice(1)];
      for (const child of rest) {
        if (!inTitle) { bodyInline.push(child); continue; }
        if (child.type === 'text' && child.value.includes('\n')) {
          const i = child.value.indexOf('\n');
          if (i > 0) titleNodes.push({ type: 'text', value: child.value.slice(0, i) });
          const after = child.value.slice(i + 1);
          if (after) bodyInline.push({ type: 'text', value: after });
          inTitle = false;
        } else if (child.type === 'break') {
          inTitle = false;
        } else {
          titleNodes.push(child);
        }
      }
      const hasTitle = titleNodes.some((n) => n.type !== 'text' || n.value.trim());
      const defaultTitle = rawType.charAt(0).toUpperCase() + rawType.slice(1);

      const body = [];
      if (bodyInline.length) body.push({ type: 'paragraph', children: bodyInline });
      body.push(...node.children.slice(1));

      const props = { className: ['callout', `callout-${type}`], 'data-callout': rawType };
      let style = '';
      for (const tok of meta.split(/\s+/).filter(Boolean)) {
        if (/^#[0-9a-f]{3,8}$/i.test(tok) || /^(rgb|hsl)/i.test(tok)) style += `--callout:${tok};`;
        else props['data-icon'] = tok;
      }
      if (style) props.style = style;
      if (fold === '+') props.open = true;

      node.data = { hName: fold ? 'details' : 'div', hProperties: props };
      node.children = [
        {
          type: 'calloutTitle',
          data: { hName: fold ? 'summary' : 'div', hProperties: { className: ['callout-title'] } },
          children: hasTitle ? titleNodes : [{ type: 'text', value: defaultTitle }],
        },
        ...(body.length
          ? [{ type: 'calloutBody', data: { hName: 'div', hProperties: { className: ['callout-content'] } }, children: body }]
          : []),
      ];
    });
  };
}

// ---------------------------------------------------------------------------
// [[Wiki links]]  →  clickable links to other pages
// [[Page title|shown text]] and [[Page#Heading]] also work.
// ---------------------------------------------------------------------------
const WIKI = /\[\[([^\]|#\n]*)(#[^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/g;

/** "Lecture 1 — Business System Analyst" → "lecture-1-business-system-analyst" */
export function slugify(text) {
  return String(text || '').toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim().replace(/[\s-]+/g, '-');
}

/** Build the link target for a page and/or heading. */
export const wikiHref = (page, heading) =>
  `wiki:${encodeURIComponent(page || '')}${heading ? '#' + encodeURIComponent(heading) : ''}`;

export function remarkWikiLinks() {
  return (tree) => {
    visit(tree, 'text', (node, index, parent) => {
      if (!parent || index == null) return;
      if (parent.type === 'link' || parent.type === 'linkReference') return;
      const value = node.value;
      if (!value.includes('[[')) return;
      const out = [];
      let last = 0;
      for (const m of value.matchAll(WIKI)) {
        const target = m[1].trim();
        const heading = (m[2] || '').slice(1).trim();
        if (!target && !heading) continue;
        if (m.index > last) out.push({ type: 'text', value: value.slice(last, m.index) });
        const shown = m[3] || (target ? target + (heading ? ' › ' + heading : '') : heading);
        out.push({
          type: 'link',
          url: wikiHref(target, heading),
          data: { hProperties: { className: ['wikilink'] } },
          children: [{ type: 'text', value: shown.trim() }],
        });
        last = m.index + m[0].length;
      }
      if (!out.length) return;
      if (last < value.length) out.push({ type: 'text', value: value.slice(last) });
      parent.children.splice(index, 1, ...out);
      return [SKIP, index + out.length];
    });
  };
}

/** Find all [[links]] to other pages in a note (backlinks and graph). */
export function extractWikiLinks(text) {
  const out = [];
  for (const m of (text || '').matchAll(WIKI)) {
    const t = m[1].replace(/\\$/, '').trim();
    if (t) out.push(t);
  }
  return out;
}

const mdText = (n) => n.type === 'text' || n.type === 'inlineCode' ? n.value : (n.children || []).map(mdText).join('');

/**
 * A list item that is only bold text matching a heading on the same page
 * (a hand-written table of contents) becomes a link that jumps there.
 */
export function remarkTocLinks() {
  return (tree) => {
    const heads = new Map(); // slug → heading text
    visit(tree, 'heading', (h) => { const t = mdText(h); const k = slugify(t); if (k && !heads.has(k)) heads.set(k, t); });
    if (!heads.size) return;
    const find = (slug) => {
      if (heads.has(slug)) return heads.get(slug);
      // "Roles in IT Team" → heading "Roles in IT Team (BA works with)"
      const hits = [...heads.keys()].filter((k) => k.startsWith(slug + '-'));
      return hits.length === 1 ? heads.get(hits[0]) : null;
    };
    visit(tree, 'listItem', (li) => {
      const p = li.children[0];
      if (!p || p.type !== 'paragraph' || p.children.length !== 1) return;
      const strong = p.children[0];
      if (strong.type !== 'strong') return;
      const slug = slugify(mdText(strong));
      const target = slug && find(slug);
      if (!target) return;
      p.children = [{ type: 'link', url: wikiHref('', target), data: { hProperties: { className: ['wikilink', 'toc-link'] } }, children: [strong] }];
    });
  };
}

/** Headings outside the editor, for the Contents menu. */
export function outlineOf(text) {
  const out = [];
  let fence = false;
  for (const line of (text || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, '').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2') });
  }
  return out;
}

const hText = (n) => n.type === 'text' ? n.value : (n.children || []).map(hText).join('');

/**
 * Give headings ids ("h-" + slug) so links can jump to them, and wrap each
 * heading with the content under it in a <section>, so it can be folded.
 */
export function rehypeHeadings() {
  return (tree) => {
    const used = new Map();
    visit(tree, 'element', (n) => {
      if (!/^h[1-6]$/.test(n.tagName)) return;
      const base = slugify(hText(n)) || 'section';
      const k = used.get(base) || 0;
      used.set(base, k + 1);
      n.properties = { ...n.properties, id: 'h-' + (k ? `${base}-${k}` : base) };
    });
    const out = [];
    const stack = [{ level: 0, children: out }];
    for (const node of tree.children) {
      const lv = node.type === 'element' && /^h[1-6]$/.test(node.tagName) ? +node.tagName[1] : 0;
      if (!lv) { stack[stack.length - 1].children.push(node); continue; }
      while (stack[stack.length - 1].level >= lv) stack.pop();
      const sec = { type: 'element', tagName: 'section', properties: { className: ['fold-sec'] }, children: [node] };
      stack[stack.length - 1].children.push(sec);
      stack.push({ level: lv, children: sec.children });
    }
    tree.children = out;
  };
}

// ---------------------------------------------------------------------------
// Chart blocks:
//   ```chart
//   type: bar            (bar, line, pie, doughnut, radar, polar, scatter)
//   title: Study hours
//   labels: Mon, Tue, Wed
//   Hours: 2, 3, 1
//   Goal: 2, 2, 2
//   ```
// ---------------------------------------------------------------------------
export function parseChart(src) {
  const cfg = { type: 'bar', title: '', labels: [], datasets: [], stacked: false, horizontal: false };
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const val = line.slice(i + 1).trim();
    const k = key.toLowerCase();
    if (k === 'type') cfg.type = val.toLowerCase();
    else if (k === 'title') cfg.title = val;
    else if (k === 'labels' || k === 'x') cfg.labels = val.split(',').map((s) => s.trim());
    else if (k === 'stacked') cfg.stacked = /^(true|yes|1)$/i.test(val);
    else if (k === 'horizontal') cfg.horizontal = /^(true|yes|1)$/i.test(val);
    else {
      const nums = val.split(',').map((s) => parseFloat(s.trim()));
      if (nums.some((n) => !Number.isNaN(n))) cfg.datasets.push({ label: key, data: nums });
    }
  }
  if (cfg.type === 'polar') cfg.type = 'polarArea';
  return cfg;
}

// ---------------------------------------------------------------------------
// Highlighter:  ==yellow text==   =={green}green text==   (Obsidian-compatible)
// ---------------------------------------------------------------------------
export const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'];
const HL = /==(?:\{(yellow|green|blue|pink|purple|orange|red)\})?([^=\n](?:[^\n]*?[^=\n])?)==/g;

export function remarkHighlights() {
  return (tree) => {
    visit(tree, 'text', (node, index, parent) => {
      if (!parent || index == null || !node.value.includes('==')) return;
      const value = node.value;
      const out = [];
      let last = 0;
      for (const m of value.matchAll(HL)) {
        if (m.index > last) out.push({ type: 'text', value: value.slice(last, m.index) });
        const color = m[1] === 'red' ? 'pink' : (m[1] || 'yellow');
        out.push({
          type: 'emphasis',
          data: { hName: 'mark', hProperties: { className: ['hl', `hl-${color}`] } },
          children: [{ type: 'text', value: m[2] }],
        });
        last = m.index + m[0].length;
      }
      if (!out.length) return;
      if (last < value.length) out.push({ type: 'text', value: value.slice(last) });
      parent.children.splice(index, 1, ...out);
      return [SKIP, index + out.length];
    });
  };
}

// ---------------------------------------------------------------------------
// Tags:  #java  #interview/arrays   (not inside code, links or headings marks)
// ---------------------------------------------------------------------------
const TAG = /(^|[\s(,;])#([\p{L}][\p{L}\p{N}_\-/]*)/gu;

export function remarkTags() {
  return (tree) => {
    visit(tree, 'text', (node, index, parent) => {
      if (!parent || index == null || !node.value.includes('#')) return;
      if (parent.type === 'link' || parent.type === 'linkReference') return;
      const value = node.value;
      const out = [];
      let last = 0;
      for (const m of value.matchAll(TAG)) {
        const start = m.index + m[1].length;
        if (start > last) out.push({ type: 'text', value: value.slice(last, start) });
        out.push({
          type: 'link',
          url: 'tag:' + m[2].toLowerCase(),
          data: { hProperties: { className: ['tag'] } },
          children: [{ type: 'text', value: '#' + m[2] }],
        });
        last = start + m[2].length + 1;
      }
      if (!out.length) return;
      if (last < value.length) out.push({ type: 'text', value: value.slice(last) });
      parent.children.splice(index, 1, ...out);
      return [SKIP, index + out.length];
    });
  };
}

/** All tags in a note (skips code blocks and inline code). */
export function tagsOf(text) {
  const clean = (text || '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').replace(/\]\([^)]*\)/g, ']');
  const out = new Set();
  for (const line of clean.split('\n')) {
    if (/^\s{0,3}#{1,6}\s/.test(line)) {
      // a heading line: still allow tags after the heading text
      for (const m of line.replace(/^\s{0,3}#{1,6}\s/, ' ').matchAll(TAG)) out.add(m[2].toLowerCase());
      continue;
    }
    for (const m of line.matchAll(TAG)) out.add(m[2].toLowerCase());
  }
  return [...out];
}
