import { db } from './db.js';
import { scheduleSync } from './sync.js';
import { assignToCurrentVault } from './vaults.js';

export const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

async function nextPosition(table, filter) {
  const rows = await db()[table].filter((r) => !r.deleted && r.title !== '.wiscape-system' && filter(r)).toArray();
  return rows.reduce((m, r) => Math.max(m, r.position || 0), 0) + 1;
}

// ---------- notebooks ----------
export async function createNotebook(title = 'New notebook', extra = {}) {
  const t = now();
  const nb = {
    id: uid(), title, icon: '📓', color: '#4e8c74',
    position: await nextPosition('notebooks', () => true),
    deleted: 0, dirty: 1, created_at: t, updated_at: t, ...extra,
  };
  await db().notebooks.put(nb);
  await assignToCurrentVault([nb.id]);
  scheduleSync();
  return nb;
}

export async function updateNotebook(id, patch) {
  await db().notebooks.update(id, { ...patch, updated_at: now(), dirty: 1 });
  scheduleSync();
}

export async function deleteNotebook(id) {
  await updateNotebook(id, { deleted: 1 });
}

export async function restoreNotebook(id) {
  await updateNotebook(id, { deleted: 0 });
}

// ---------- pages ----------
export async function createPage(notebookId, parentId = null, title = 'Untitled', extra = {}) {
  const t = now();
  const page = {
    id: uid(), notebook_id: notebookId, parent_id: parentId, title, icon: '📄', content: '',
    position: await nextPosition('pages', (p) => p.notebook_id === notebookId && (p.parent_id || null) === parentId),
    deleted: 0, dirty: 1, created_at: t, updated_at: t, ...extra,
  };
  await db().pages.put(page);
  scheduleSync();
  return page;
}

export async function updatePage(id, patch) {
  await db().pages.update(id, { ...patch, updated_at: now(), dirty: 1 });
  scheduleSync(patch.content !== undefined ? 2500 : 1000);
}

/** All descendant ids of a page (children, grandchildren, ...). */
export async function descendantIds(id) {
  const all = await db().pages.toArray();
  const out = [];
  const walk = (pid) => {
    for (const p of all) if (p.parent_id === pid) { out.push(p.id); walk(p.id); }
  };
  walk(id);
  return out;
}

export async function deletePage(id) {
  const ids = [id, ...(await descendantIds(id))];
  const t = now();
  await db().pages.where('id').anyOf(ids).modify({ deleted: 1, updated_at: t, dirty: 1 });
  scheduleSync();
}

export async function restorePage(id) {
  const ids = [id, ...(await descendantIds(id))];
  const t = now();
  await db().pages.where('id').anyOf(ids).modify({ deleted: 0, updated_at: t, dirty: 1 });
  // If its parent is in the trash, bring it back at the top level instead.
  const page = await db().pages.get(id);
  const parent = page.parent_id && (await db().pages.get(page.parent_id));
  if (page.parent_id && (!parent || parent.deleted)) await db().pages.update(id, { parent_id: null });
  const nb = await db().notebooks.get(page.notebook_id);
  if (nb && nb.deleted) await restoreNotebook(nb.id);
  scheduleSync();
}

/**
 * Move a page somewhere else: into another page (as a subpage), to the top
 * level of a notebook, and/or to a new position among its siblings.
 */
export async function movePage(id, { notebookId, parentId = null, position }) {
  if (parentId === id) return false;
  const desc = await descendantIds(id);
  if (parentId && desc.includes(parentId)) return false; // can't move into itself
  const t = now();
  const pos = position ?? (await nextPosition('pages', (p) => p.notebook_id === notebookId && (p.parent_id || null) === parentId));
  await db().pages.update(id, { notebook_id: notebookId, parent_id: parentId, position: pos, updated_at: t, dirty: 1 });
  if (desc.length) {
    await db().pages.where('id').anyOf(desc).modify({ notebook_id: notebookId, updated_at: t, dirty: 1 });
  }
  scheduleSync();
  return true;
}

/** Position halfway between two siblings, for drag-and-drop reordering. */
export function between(a, b) {
  if (a == null && b == null) return 1;
  if (a == null) return b - 1;
  if (b == null) return a + 1;
  return (a + b) / 2;
}
