import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView, showTooltip } from '@codemirror/view';
import { StateField } from '@codemirror/state';
import { autocompletion } from '@codemirror/autocomplete';
import { SNIPPETS } from '../lib/snippets.js';
import { saveAttachment } from '../lib/attachments.js';
import { useIsDark } from './Blocks.jsx';

const baseTheme = EditorView.theme({
  '&': { fontSize: '15px', height: '100%', backgroundColor: 'transparent' },
  '.cm-content': { fontFamily: 'var(--mono)', padding: '16px 0', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 18px', lineHeight: '1.65' },
  '.cm-gutters': { display: 'none' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto' },
});

// Type "/" at the start of a line or after a space to get the Insert menu
// right where you are writing: /table, /chart, /important, /flowchart…
const SLASH_ITEMS = SNIPPETS.flatMap((g) => g.items.filter((i) => i.text).map((i) => ({
  label: '/' + i.label.toLowerCase().replace(/ box$/, '').replace(/\s+/g, '-'),
  displayLabel: `${i.icon}  ${i.label}`,
  detail: g.group,
  type: 'slash',
  apply: (view, completion, from, to) => {
    const text = i.text.replace(/^\n/, '');
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
  },
})));

function slashSource(context) {
  const m = context.matchBefore(/\/[\w-]*$/);
  if (!m) return null;
  const before = m.from > 0 ? context.state.sliceDoc(m.from - 1, m.from) : '';
  if (before && !/\s/.test(before)) return null; // not inside URLs like a/b
  return { from: m.from, options: SLASH_ITEMS, validFor: /^\/[\w-]*$/ };
}

// Type [[ and pick a note: suggestions from every note in this vault.
function linkSource(titlesRef) {
  return (context) => {
    const m = context.matchBefore(/\[\[[^\]\n|#]*$/);
    if (!m) return null;
    const typed = m.text.slice(2).toLowerCase();
    const titles = titlesRef.current || [];
    const hits = titles
      .filter((t) => !typed || t.toLowerCase().includes(typed))
      .sort((a, b) => (a.toLowerCase().startsWith(typed) ? 0 : 1) - (b.toLowerCase().startsWith(typed) ? 0 : 1) || a.localeCompare(b))
      .slice(0, 60);
    const options = hits.map((t) => ({
      label: t,
      displayLabel: `📄  ${t}`,
      detail: 'note',
      type: 'link',
      apply: (view, _c, from, to) => {
        const after = view.state.sliceDoc(to, to + 2);
        const close = after === ']]' ? '' : ']]';
        const insert = t + close;
        view.dispatch({ changes: { from: m.from + 2, to, insert }, selection: { anchor: m.from + 2 + t.length + 2 } });
      },
    }));
    if (typed && !titles.some((t) => t.toLowerCase() === typed)) {
      const t = m.text.slice(2);
      options.push({ label: t, displayLabel: `＋  New note “${t}”`, detail: 'create', type: 'link',
        apply: (view, _c, from, to) => view.dispatch({ changes: { from: m.from + 2, to, insert: t + ']]' }, selection: { anchor: m.from + 4 + t.length } }) });
    }
    return { from: m.from + 2, options, filter: false };
  };
}

// Select text and a small bar appears: highlight it in a colour, or make it bold / italic.
const HL_COLORS = [['yellow', '#ffe066'], ['green', '#8ce99a'], ['blue', '#74c0fc'], ['pink', '#faa2c1'], ['purple', '#d0bfff'], ['orange', '#ffc078']];
function wrapSelection(view, before, after) {
  const { from, to } = view.state.selection.main;
  const text = view.state.sliceDoc(from, to);
  view.dispatch({ changes: { from, to, insert: before + text + after }, selection: { anchor: from + before.length, head: from + before.length + text.length } });
  view.focus();
}
function selectionBar(view) {
  const dom = document.createElement('div');
  dom.className = 'sel-bar';
  dom.onmousedown = (e) => e.preventDefault();
  const add = (html, title, fn, cls = '') => {
    const b = document.createElement('button');
    b.type = 'button'; b.title = title; b.className = 'sel-btn ' + cls; b.innerHTML = html;
    b.onclick = () => fn();
    dom.appendChild(b);
  };
  for (const [name, color] of HL_COLORS) {
    add(`<span class="sel-dot" style="background:${color}"></span>`, `Highlight ${name}`,
      () => wrapSelection(view, name === 'yellow' ? '==' : `=={${name}}`, '=='));
  }
  add('<b>B</b>', 'Bold', () => wrapSelection(view, '**', '**'), 'txt');
  add('<i>I</i>', 'Italic', () => wrapSelection(view, '*', '*'), 'txt');
  add('<s>S</s>', 'Strikethrough', () => wrapSelection(view, '~~', '~~'), 'txt');
  add('[[ ]]', 'Make a link to a note', () => wrapSelection(view, '[[', ']]'), 'txt small');
  return { dom };
}
const selectionTooltip = StateField.define({
  create: () => null,
  update(_, tr) {
    const sel = tr.state.selection.main;
    if (sel.empty || tr.state.sliceDoc(sel.from, sel.to).includes('\n\n')) return null;
    return { pos: sel.from, end: sel.to, above: true, strictSide: false, arrow: false, create: selectionBar };
  },
  provide: (f) => showTooltip.from(f),
});

const Editor = forwardRef(function Editor({ value, onChange, titles }, ref) {
  const viewRef = useRef(null);
  const titlesRef = useRef(titles);
  titlesRef.current = titles;
  const dark = useIsDark();

  const insert = (text) => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
    view.focus();
  };

  useImperativeHandle(ref, () => ({ insert, focus: () => viewRef.current?.focus() }));

  const extensions = useMemo(() => [
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    EditorView.lineWrapping,
    baseTheme,
    autocompletion({ override: [slashSource, linkSource(titlesRef)], icons: false, maxRenderedOptions: 60, activateOnTyping: true }),
    selectionTooltip,
    EditorView.domEventHandlers({
      paste(event) {
        const files = [...(event.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault();
        files.forEach(async (f) => insert((await saveAttachment(f, f.name)).markdown + '\n'));
        return true;
      },
      drop(event) {
        const files = [...(event.dataTransfer?.files || [])];
        if (!files.length) return false;
        event.preventDefault();
        files.forEach(async (f) => insert((await saveAttachment(f, f.name)).markdown + '\n'));
        return true;
      },
    }),
  ], []);

  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      theme={dark ? 'dark' : 'light'}
      extensions={extensions}
      basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: false, autocompletion: false }}
      onCreateEditor={(view) => { viewRef.current = view; }}
      height="100%"
      className="cm-host"
      placeholder="Start writing…  Type / for tables, boxes, charts and diagrams · [[ to link a note · #tag to tag it"
    />
  );
});

export default Editor;
