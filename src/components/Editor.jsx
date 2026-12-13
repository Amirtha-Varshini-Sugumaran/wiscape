import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView } from '@codemirror/view';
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

const Editor = forwardRef(function Editor({ value, onChange }, ref) {
  const viewRef = useRef(null);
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
    autocompletion({ override: [slashSource], icons: false, maxRenderedOptions: 40 }),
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
      placeholder="Start writing… use the Insert button for tables, boxes, charts and diagrams"
    />
  );
});

export default Editor;
