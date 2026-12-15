import { memo, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import 'katex/dist/katex.min.css';
import { remarkCallouts, remarkWikiLinks, remarkTocLinks, rehypeHeadings, remarkHighlights, remarkTags } from '../lib/markdown.js';
import { jumpTo } from '../lib/jump.js';
import { BlockBoundary, ChartBlock, MermaidBlock, AttachmentImage, CopyButton, useIsDark } from './Blocks.jsx';

const remarkPlugins = [remarkGfm, remarkMath, remarkCallouts, remarkWikiLinks, remarkTocLinks, remarkHighlights, remarkTags];
const rehypePlugins = [rehypeKatex, [rehypeHighlight, { plainText: ['mermaid', 'chart', 'flowchart'] }], rehypeHeadings];

const urlTransform = (url) =>
  url.startsWith('attachment:') || url.startsWith('wiki:') || url.startsWith('tag:') ? url : defaultUrlTransform(url);

const textOf = (children) =>
  typeof children === 'string' ? children
    : Array.isArray(children) ? children.map(textOf).join('')
    : children?.props ? textOf(children.props.children) : '';

/** A heading plus everything under it; the arrow beside the heading folds it. */
function FoldSection({ children }) {
  const [folded, setFolded] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const open = () => setFolded(false);
    el.addEventListener('wiscape:unfold', open);
    return () => el.removeEventListener('wiscape:unfold', open);
  }, []);
  return (
    <section ref={ref} className={`fold-sec ${folded ? 'folded' : ''}`}
      onClick={(e) => {
        const b = e.target.closest('.fold-btn');
        if (b && b.closest('section') === ref.current) { e.stopPropagation(); setFolded((f) => !f); }
      }}>
      {children}
    </section>
  );
}

const heading = (Tag) => function Heading({ node, children, ...rest }) {
  return <Tag {...rest}><button type="button" className="fold-btn" aria-label="Fold or unfold this section" tabIndex={-1}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg></button>{children}</Tag>;
};
const HEADINGS = { h1: heading('h1'), h2: heading('h2'), h3: heading('h3'), h4: heading('h4'), h5: heading('h5'), h6: heading('h6') };

function Preview({ source, onToggleTask, onWikiLink, onTag }) {
  const dark = useIsDark();
  const rootRef = useRef(null);
  // Keep the latest callbacks in a ref so the rendering pieces below never need rebuilding
  // (rebuilding them made diagrams and folded sections reset on every update).
  const cb = useRef({});
  cb.current = { onToggleTask, onWikiLink, onTag };

  const components = useMemo(() => ({
    code({ className, children, node, ...rest }) {
      const lang = /language-([\w-]+)/.exec(className || '')?.[1];
      const raw = textOf(children).replace(/\n$/, '');
      if (lang === 'chart') return <BlockBoundary source={raw}><ChartBlock source={raw} dark={dark} /></BlockBoundary>;
      if (lang === 'mermaid' || lang === 'flowchart') return <BlockBoundary source={raw}><MermaidBlock source={raw} dark={dark} /></BlockBoundary>;
      return <code className={className} {...rest}>{children}</code>;
    },
    pre({ children, node }) {
      const child = node?.children?.[0];
      const cls = child?.properties?.className?.join?.(' ') || '';
      if (/language-(chart|mermaid|flowchart)\b/.test(cls)) return <>{children}</>;
      const lang = /language-([\w-]+)/.exec(cls)?.[1];
      return (
        <div className="code-wrap">
          <div className="code-head"><span>{lang || 'code'}</span><CopyButton text={textOf(children)} /></div>
          <pre>{children}</pre>
        </div>
      );
    },
    img: ({ node, ...p }) => <AttachmentImage {...p} />,
    a({ href = '', children, node, ...rest }) {
      if (href.startsWith('wiki:')) {
        const [pg, hd] = href.slice(5).split('#');
        const target = decodeURIComponent(pg || '');
        const head = hd ? decodeURIComponent(hd) : '';
        const cls = (rest.className || 'wikilink') + (target ? '' : ' same-page');
        return <a href={'#' + (head || target)} className={cls} onClick={(e) => {
          e.preventDefault();
          if (!target) jumpTo(head, rootRef.current); else cb.current.onWikiLink?.(target, head);
        }}>{children}</a>;
      }
      if (href.startsWith('tag:')) {
        return <a href={'#' + href.slice(4)} className="tag" onClick={(e) => { e.preventDefault(); cb.current.onTag?.(href.slice(4)); }}>{children}</a>;
      }
      if (href.startsWith('#')) {
        return <a href={href} className="same-page" onClick={(e) => { e.preventDefault(); jumpTo(decodeURIComponent(href.slice(1)), rootRef.current); }}>{children}</a>;
      }
      return <a href={href} target="_blank" rel="noreferrer noopener" {...rest}>{children}</a>;
    },
    ...HEADINGS,
    section: ({ node, children }) => <FoldSection>{children}</FoldSection>,
    table: ({ node, ...p }) => <div className="table-wrap"><table {...p} /></div>,
    input({ node, type, checked, ...rest }) {
      if (type !== 'checkbox') return <input type={type} {...rest} />;
      return <input type="checkbox" checked={!!checked} onChange={() => {}} className="task-box" />;
    },
    li({ node, className, children, ...rest }) {
      const isTask = (className || '').includes('task-list-item');
      if (!isTask) return <li className={className} {...rest}>{children}</li>;
      const offset = node?.position?.start?.offset;
      return (
        <li className={className} {...rest}
          onClickCapture={(e) => {
            if (e.target.type === 'checkbox' && offset != null) { e.preventDefault(); cb.current.onToggleTask?.(offset); }
          }}>
          {children}
        </li>
      );
    },
  }), [dark]);

  return (
    <div className="markdown" ref={rootRef}>
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        urlTransform={urlTransform}
        components={components}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

export default memo(Preview);

/** Flip "- [ ]" ↔ "- [x]" for the task list item starting at `offset`. */
export function toggleTaskAt(source, offset) {
  const slice = source.slice(offset, offset + 40);
  const m = slice.match(/\[( |x|X)\]/);
  if (!m) return source;
  const at = offset + m.index + 1;
  return source.slice(0, at) + (m[1] === ' ' ? 'x' : ' ') + source.slice(at + 1);
}
