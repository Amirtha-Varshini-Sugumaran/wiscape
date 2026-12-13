import JSZip from 'jszip';
import { assignToCurrentVault } from './vaults.js';
import { db } from './db.js';
import { uid } from './actions.js';
import { saveAttachment } from './attachments.js';
import { scheduleSync } from './sync.js';

// Imports an Obsidian vault, a Notion "Markdown & CSV" export, or plain
// .md/.txt files. Folders become notebooks, subfolders become subpages.

const NOTE_EXT = /\.(md|markdown|txt)$/i;
const FILE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|pdf)$/i;
const SKIP = /(^|\/)(\.obsidian|\.trash|\.git|__MACOSX|node_modules)(\/|$)|(^|\/)\.[^/]+$/;
const NOTION_ID = /\s+[0-9a-f]{32}$/i;

const cleanName = (name) => name.replace(NOTE_EXT, '').replace(NOTION_ID, '').trim() || 'Untitled';
const base = (p) => p.split('/').pop();
const COLORS = ['#4e8c74', '#d4a24c', '#5b8fb0', '#a47fb8', '#c7728a', '#84b36a', '#6fb3b0', '#8a96a3'];

/** Turn a picked file list (zip, folder or single files) into {path, blob} entries. */
export async function collectEntries(fileList) {
  const entries = [];
  for (const f of fileList) {
    if (/\.zip$/i.test(f.name)) {
      const zip = await JSZip.loadAsync(f);
      const files = Object.values(zip.files).filter((z) => !z.dir);
      for (const z of files) {
        // Notion sometimes nests a zip inside the zip.
        if (/\.zip$/i.test(z.name)) {
          const inner = new File([await z.async('blob')], base(z.name));
          entries.push(...(await collectEntries([inner])));
        } else {
          entries.push({ path: z.name, blob: () => z.async('blob'), text: () => z.async('string') });
        }
      }
    } else {
      const path = f.webkitRelativePath || f.name;
      entries.push({ path, blob: async () => f, text: () => f.text() });
    }
  }
  return entries.filter((e) => !SKIP.test(e.path) && (NOTE_EXT.test(e.path) || FILE_EXT.test(e.path)));
}

export async function importEntries(entries, { fallbackName = 'Imported notes', onProgress = () => {} } = {}) {
  if (!entries.length) throw new Error('No notes (.md) or images found in what you picked.');

  // Strip a shared top folder (the vault folder) and use it as a name hint.
  let paths = entries.map((e) => e.path.replace(/\\/g, '/').replace(/^\/+/, ''));
  let rootName = fallbackName;
  const firsts = new Set(paths.map((p) => p.split('/')[0]));
  if (firsts.size === 1 && paths.every((p) => p.includes('/'))) {
    rootName = cleanName([...firsts][0]);
    paths = paths.map((p) => p.split('/').slice(1).join('/'));
  }
  entries = entries.map((e, i) => ({ ...e, rel: paths[i] }));

  // 1) Attachments first, so notes can point at them.
  const byName = new Map();
  const byPath = new Map();
  const files = entries.filter((e) => FILE_EXT.test(e.rel));
  let done = 0;
  for (const f of files) {
    const saved = await saveAttachment(await f.blob(), base(f.rel));
    byName.set(base(f.rel).toLowerCase(), saved.path);
    byPath.set(f.rel.toLowerCase(), saved.path);
    onProgress(`Images ${++done}/${files.length}`);
  }
  const findFile = (ref) => {
    const r = decodeURIComponent(ref.split('#')[0].split('?')[0]).replace(/^\.?\//, '');
    return byPath.get(r.toLowerCase()) || byName.get(base(r).toLowerCase());
  };

  // 2) Build a folder tree of notes.
  const notes = entries.filter((e) => NOTE_EXT.test(e.rel));
  const tree = { dirs: new Map(), notes: [] };
  for (const n of notes) {
    const parts = n.rel.split('/');
    let node = tree;
    for (const d of parts.slice(0, -1)) {
      if (!node.dirs.has(d)) node.dirs.set(d, { dirs: new Map(), notes: [] });
      node = node.dirs.get(d);
    }
    node.notes.push(n);
  }

  const t = new Date().toISOString();
  const outNotebooks = [];
  const outPages = [];
  let pos = Date.now() / 1e10;
  let count = 0;

  const rewrite = (text) => text
    // ![[image.png|300]]
    .replace(/!\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]/g, (m, target, size) => {
      const p = FILE_EXT.test(target) && findFile(target);
      if (p) return `![${base(target)}${size ? '|' + size : ''}](attachment:${p})`;
      return `[[${cleanName(base(target))}]]`;
    })
    // ![alt](relative/path.png)
    .replace(/!\[([^\]]*)\]\(<?([^)\s>]+)>?\)/g, (m, alt, url) => {
      if (/^(https?:|data:|attachment:)/i.test(url)) return m;
      const p = findFile(url);
      return p ? `![${alt || base(decodeURIComponent(url))}](attachment:${p})` : m;
    })
    // [Title](Other%20note%20abc123.md)  →  [[Other note]]
    .replace(/(?<!!)\[([^\]]+)\]\(<?([^)>]+?\.md)>?\)/gi, (m, label, url) => {
      if (/^https?:/i.test(url)) return m;
      const target = cleanName(base(decodeURIComponent(url)));
      return label.trim() === target ? `[[${target}]]` : `[[${target}|${label}]]`;
    })
    // Inside a table row a bare | would split the cell, so escape it there.
    .split('\n')
    .map((line) => (/^\s*\|/.test(line) ? line.replace(/\[\[([^\]\n]*?)(?<!\\)\|([^\]\n]*)\]\]/g, '[[$1\\|$2]]') : line))
    .join('\n');

  const stripFrontTitle = (text, title) => text.replace(new RegExp(`^#\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n`), '');

  async function addDir(node, notebookId, parentId) {
    const used = new Set();
    // Notes in this folder
    for (const n of node.notes.sort((a, b) => a.rel.localeCompare(b.rel))) {
      const title = cleanName(base(n.rel));
      const id = uid();
      let content = rewrite(await n.text());
      content = stripFrontTitle(content, title);
      outPages.push({ id, notebook_id: notebookId, parent_id: parentId, title, icon: '📄', content, position: pos++, deleted: 0, dirty: 1, created_at: t, updated_at: t });
      onProgress(`Notes ${++count}/${notes.length}`);
      // Notion / Obsidian "folder note": X.md next to folder X/ → folder is its subpages
      const dirName = base(n.rel).replace(NOTE_EXT, '');
      if (node.dirs.has(dirName)) {
        used.add(dirName);
        await addDir(node.dirs.get(dirName), notebookId, id);
      }
    }
    // Remaining folders become pages that hold their contents
    for (const [name, child] of [...node.dirs.entries()].sort()) {
      if (used.has(name)) continue;
      const id = uid();
      outPages.push({ id, notebook_id: notebookId, parent_id: parentId, title: cleanName(name), icon: '📁', content: '', position: pos++, deleted: 0, dirty: 1, created_at: t, updated_at: t });
      await addDir(child, notebookId, id);
    }
  }

  const makeNotebook = (title) => {
    const nb = { id: uid(), title, icon: '📓', color: COLORS[outNotebooks.length % COLORS.length], position: pos++, deleted: 0, dirty: 1, created_at: t, updated_at: t };
    outNotebooks.push(nb);
    return nb;
  };

  // Top-level folders → notebooks; loose top-level notes → one notebook.
  if (tree.notes.length) {
    const nb = makeNotebook(rootName);
    await addDir({ dirs: new Map(), notes: tree.notes }, nb.id, null);
  }
  for (const [name, child] of [...tree.dirs.entries()].sort()) {
    // A top folder with only a folder-note sibling at root is already handled.
    const nb = makeNotebook(cleanName(name));
    await addDir(child, nb.id, null);
  }

  // Remove empty folder pages (e.g. folders that held only images).
  const hasKids = new Set(outPages.map((p) => p.parent_id));
  const keep = outPages.filter((p) => p.icon !== '📁' || hasKids.has(p.id));

  await db().transaction('rw', db().notebooks, db().pages, async () => {
    await db().notebooks.bulkPut(outNotebooks);
    await db().pages.bulkPut(keep);
  });
  await assignToCurrentVault(outNotebooks.map((n) => n.id));
  scheduleSync(300);
  return { notebooks: outNotebooks.length, pages: keep.filter((p) => p.icon !== '📁').length, images: files.length, firstPage: keep[0]?.id };
}
