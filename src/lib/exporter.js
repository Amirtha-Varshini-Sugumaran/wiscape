import JSZip from 'jszip';
import { db } from './db.js';
import { getAttachmentBlob } from './attachments.js';

// Exports everything as plain Markdown files + images, in a folder layout
// Obsidian can open directly as a vault. Also includes a full JSON backup.

const safe = (s) => (s || 'Untitled').replace(/[\\/:*?"<>|#^[\]]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Untitled';

export async function exportAll(onProgress = () => {}) {
  const notebooks = (await db().notebooks.toArray()).filter((n) => !n.deleted && n.title !== '.wiscape-system').sort((a, b) => a.position - b.position);
  const allPages = await db().pages.toArray();
  const pages = allPages.filter((p) => !p.deleted);
  const zip = new JSZip();
  const root = zip.folder('Wiscape');
  const attachments = new Map(); // storage path → file name in export
  const usedAttachmentNames = new Set();

  const children = new Map();
  for (const p of pages) {
    const key = p.parent_id ? `p:${p.parent_id}` : `n:${p.notebook_id}`;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(p);
  }

  const attName = (path) => {
    if (attachments.has(path)) return attachments.get(path);
    let name = path.split('/').pop().replace(/^[0-9a-f]{8}-/, '');
    let n = name; let i = 1;
    while (usedAttachmentNames.has(n)) n = name.replace(/(\.\w+)?$/, `-${i++}$1`);
    usedAttachmentNames.add(n);
    attachments.set(path, n);
    return n;
  };

  const rewrite = (text, depth) => text.replace(/\]\(attachment:([^)\s]+)\)/g, (m, path) =>
    `](${'../'.repeat(depth)}attachments/${encodeURI(attName(path))})`);

  let count = 0;
  const writeLevel = (key, dirParts) => {
    const used = new Set();
    for (const p of (children.get(key) || []).sort((a, b) => a.position - b.position)) {
      let name = safe(p.title); let i = 2;
      while (used.has(name.toLowerCase())) name = `${safe(p.title)} ${i++}`;
      used.add(name.toLowerCase());
      const depth = dirParts.length; // levels up to the Wiscape folder
      root.file([...dirParts, `${name}.md`].join('/'), rewrite(p.content || '', depth));
      onProgress(`Notes ${++count}/${pages.length}`);
      if (children.has(`p:${p.id}`)) writeLevel(`p:${p.id}`, [...dirParts, name]);
    }
  };

  const usedNb = new Set();
  for (const nb of notebooks) {
    let name = safe(nb.title); let i = 2;
    while (usedNb.has(name.toLowerCase())) name = `${safe(nb.title)} ${i++}`;
    usedNb.add(name.toLowerCase());
    root.folder(name);
    writeLevel(`n:${nb.id}`, [name]);
  }

  let done = 0;
  for (const [path, name] of attachments) {
    const blob = await getAttachmentBlob(path);
    if (blob) root.file(`attachments/${name}`, blob);
    onProgress(`Images ${++done}/${attachments.size}`);
  }

  root.file('wiscape-backup.json', JSON.stringify({
    app: 'Wiscape', version: 1, exported_at: new Date().toISOString(),
    notebooks: await db().notebooks.toArray(), pages: allPages,
  }, null, 2));
  root.file('README.txt',
    'Your Wiscape notes.\n\n' +
    '- Each notebook is a folder; subpages are inside a folder named after their page.\n' +
    '- Open the "Wiscape" folder in Obsidian (Open folder as vault) or any text editor.\n' +
    '- Images are in the "attachments" folder.\n' +
    '- wiscape-backup.json is a complete copy of everything, including the trash.\n');

  onProgress('Zipping…');
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Wiscape-export-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return { notebooks: notebooks.length, pages: pages.length, images: attachments.size };
}
