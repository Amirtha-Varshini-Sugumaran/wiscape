import Dexie from 'dexie';
import { db, getMeta, setMeta } from './db.js';
import { scheduleSync } from './sync.js';

// Notes written on this browser while signed out (older builds), or while
// signed in to a different account, live in their own local database and
// never reach your account. This finds them and copies them in.

const SYS_TITLE = '.wiscape-system';
const STORES = {
  notebooks: 'id, updated_at, dirty, deleted',
  pages: 'id, notebook_id, parent_id, updated_at, dirty, deleted',
  files: 'path, pending',
  meta: 'key',
};

async function otherDbNames(userKey) {
  const mine = `wiscape-${userKey}`;
  let names = [];
  try {
    if (indexedDB.databases) names = (await indexedDB.databases()).map((d) => d.name).filter(Boolean);
  } catch { /* not supported */ }
  if (!names.length) names = ['wiscape-local'];
  return names.filter((n) => n.startsWith('wiscape-') && n !== mine);
}

async function openOther(name) {
  if (!(await Dexie.exists(name))) return null;
  const d = new Dexie(name);
  d.version(1).stores(STORES);
  await d.open();
  return d;
}

/** Notes on this browser that are not in the signed-in account. */
export async function findOtherNotes(userKey) {
  const dismissed = (await getMeta('otherNotesDismissed')) || [];
  const found = [];
  for (const name of await otherDbNames(userKey)) {
    if (dismissed.includes(name)) continue;
    let other;
    try { other = await openOther(name); } catch { continue; }
    if (!other) continue;
    try {
      const nbs = (await other.notebooks.toArray()).filter((n) => !n.deleted && n.title !== SYS_TITLE);
      const ids = new Set(nbs.map((n) => n.id));
      const pages = (await other.pages.toArray()).filter((p) => !p.deleted && ids.has(p.notebook_id));
      // Already copied?
      const have = new Set((await db().pages.bulkGet(pages.map((p) => p.id))).filter(Boolean).map((p) => p.id));
      const missing = pages.filter((p) => !have.has(p.id));
      if (missing.length) found.push({ name, notebooks: nbs.length, pages: missing.length });
    } finally { other.close(); }
  }
  return found;
}

export async function dismissOtherNotes(names) {
  const prev = (await getMeta('otherNotesDismissed')) || [];
  await setMeta('otherNotesDismissed', [...new Set([...prev, ...names])]);
}

/** Copy every note (and its images) from the other databases into this account. */
export async function copyOtherNotes(userKey, names) {
  let pagesCopied = 0;
  const t = new Date().toISOString();
  const existingTitles = new Set((await db().notebooks.toArray()).filter((n) => !n.deleted).map((n) => n.title));
  for (const name of names) {
    const other = await openOther(name);
    if (!other) continue;
    try {
      const nbs = (await other.notebooks.toArray()).filter((n) => !n.deleted && n.title !== SYS_TITLE);
      const pages = (await other.pages.toArray()).filter((p) => !p.deleted && nbs.some((n) => n.id === p.notebook_id));
      const files = await other.files.toArray();
      // Images are stored under the owner's folder; move them under this account.
      const remap = new Map();
      for (const f of files) {
        const rest = f.path.includes('/') ? f.path.slice(f.path.indexOf('/') + 1) : f.path;
        const np = `${userKey}/${rest}`;
        remap.set(f.path, np);
        if (!(await db().files.get(np))) await db().files.put({ ...f, path: np, pending: 1 });
      }
      const fix = (s) => {
        if (!s || !remap.size) return s;
        let out = s;
        for (const [a, b] of remap) out = out.split(`attachment:${a}`).join(`attachment:${b}`);
        return out;
      };
      await db().transaction('rw', db().notebooks, db().pages, async () => {
        for (const nb of nbs) {
          if (await db().notebooks.get(nb.id)) continue;
          const title = existingTitles.has(nb.title) ? `${nb.title} (other device)` : nb.title;
          await db().notebooks.put({ ...nb, title, dirty: 1, updated_at: t });
        }
        for (const p of pages) {
          if (await db().pages.get(p.id)) continue;
          await db().pages.put({ ...p, content: fix(p.content), dirty: 1, updated_at: t });
          pagesCopied++;
        }
      });
    } finally { other.close(); }
  }
  await dismissOtherNotes(names);
  scheduleSync(200);
  return pagesCopied;
}
