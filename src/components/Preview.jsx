import { memo } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import 'katex/dist/katex.min.css';
import { remarkCallouts, remarkWikiLinks } from '../lib/markdown.js';
import { BlockBoundary, ChartBlock, MermaidBlock, AttachmentImage, CopyButton, useIsDark } from './Blocks.jsx';

const remarkPlugins = [remarkGfm, remarkMath, remarkCallouts, remarkWikiLinks];
const rehypePlugins = [rehypeKatex, [rehypeHighlight, { plainText: ['mermaid', 'chart', 'flowchart'] }]];

const urlTransform = (url) =>
  url.startsWith('attachment:') || url.startsWith('wiki:') ? url : defaultUrlTransform(url);

const textOf = (children) =>
  typeof children === 'string' ? children
    : Array.isArray(children) ? children.map(textOf).join('')
    : children?.props ? textOf(children.props.children) : '';

function Preview({ source, onToggleTask, onWikiLink }) {
  const dark = useIsDark();

  const components = {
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
        const target = decodeURIComponent(href.slice(5));
        return <a href="#" className="wikilink" onClick={(e) => { e.preventDefault(); onWikiLink?.(target); }}>{children}</a>;
      }
      return <a href={href} target="_blank" rel="noreferrer noopener" {...rest}>{children}</a>;
    },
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
            if (e.target.type === 'checkbox' && offset != null) { e.preventDefault(); onToggleTask?.(offset); }
          }}>
          {children}
        </li>
      );
    },
  };

  return (
    <div className="markdown">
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
