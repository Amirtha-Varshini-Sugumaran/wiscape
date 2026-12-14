import { db } from './db.js';
import { scheduleSync } from './sync.js';

/*
 * Vaults, like Obsidian: separate collections of notebooks.
 *
 * The list of vaults (and which vault each notebook belongs to) is kept in a
 * hidden system notebook + page, so it syncs to every device through the
 * same tables as the notes themselves — no database changes needed.
 * Notebooks that aren't listed belong to the first vault ("main").
 */
export const SYS_TITLE = '.wiscape-system';
export const REG_TITLE = '.vaults';
export const MAIN = 'main';

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export const isSystemNotebook = (nb) => nb && nb.title === SYS_TITLE;

/** Find the registry in a list of notebooks/pages (oldest wins if a second device made one too). */
export function findRegistry(notebooks, pages) {
  const sys = notebooks.filter((n) => isSystemNotebook(n) && !n.deleted).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  const ids = new Set(sys.map((n) => n.id));
  const regs = pages.filter((p) => ids.has(p.notebook_id) && p.title === REG_TITLE && !p.deleted)
    .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  return { sysIds: ids, page: regs[0] || null };
}

export function parseRegistry(page, mainName = 'Wiscape') {
  let data = {};
  try { data = JSON.parse(page?.content || '{}'); } catch { /* ignore */ }
  const vaults = Array.isArray(data.vaults) ? data.vaults.filter((v) => v && v.id && v.name) : [];
  const removedMain = !!data.removedMain;
  if (!removedMain && !vaults.some((v) => v.id === MAIN)) vaults.unshift({ id: MAIN, name: mainName, created_at: '' });
  return { vaults, nb: data.nb && typeof data.nb === 'object' ? data.nb : {}, removedMain, fav: Array.isArray(data.fav) ? data.fav : [] };
}

// A notebook whose vault was deleted belongs to no vault, so it is never shown.
export const vaultOf = (reg, notebookId) => reg.nb[notebookId] || MAIN;

// ---- writing (serialised so quick successive edits never overwrite each other) ----
let queue = Promise.resolve();
function edit(mutator, mainName) {
  queue = queue.then(async () => {
    const notebooks = await db().notebooks.toArray();
    const pages = await db().pages.toArray();
    let { sysIds, page } = findRegistry(notebooks, pages);
    const t = now();
    if (!page) {
      let sysId = [...sysIds][0];
      if (!sysId) {
        sysId = uid();
        await db().notebooks.put({ id: sysId, title: SYS_TITLE, icon: '⚙️', color: '#888888', position: -1, deleted: 0, dirty: 1, created_at: t, updated_at: t });
      }
      page = { id: uid(), notebook_id: sysId, parent_id: null, title: REG_TITLE, icon: '⚙️', content: '{}', position: 0, deleted: 0, dirty: 1, created_at: t, updated_at: t };
    }
    const reg = parseRegistry(page, mainName);
    const result = mutator(reg);
    await db().pages.put({ ...page, content: JSON.stringify({ vaults: reg.vaults, nb: reg.nb, removedMain: reg.removedMain || undefined, fav: reg.fav && reg.fav.length ? reg.fav : undefined }), updated_at: t, dirty: 1 });
    scheduleSync(800);
    return result;
  }).catch((e) => { console.error('Vault update failed', e); });
  return queue;
}

export function createVault(name, mainName) {
  const id = uid();
  return edit((reg) => { reg.vaults.push({ id, name: name.trim() || 'New vault', created_at: now() }); return id; }, mainName);
}

export function renameVault(id, name, mainName) {
  return edit((reg) => { const v = reg.vaults.find((x) => x.id === id); if (v) v.name = name.trim() || v.name; }, mainName);
}

/** Delete a vault and everything in it, on every device. The last vault can't be deleted. */
export async function deleteVault(id, mainName) {
  let ok = false;
  await edit((reg) => {
    if (reg.vaults.length <= 1) return;
    reg.vaults = reg.vaults.filter((v) => v.id !== id);
    if (id === MAIN) reg.removedMain = true;
    ok = true;
  }, mainName);
  if (!ok) return false;
  // Notebooks keep pointing at the deleted vault, so they are hidden everywhere.
  const notebooks = await db().notebooks.toArray();
  const pages = await db().pages.toArray();
  const { page } = findRegistry(notebooks, pages);
  const reg = parseRegistry(page, mainName);
  const gone = notebooks.filter((n) => !isSystemNotebook(n) && vaultOf(reg, n.id) === id).map((n) => n.id);
  const t = now();
  if (gone.length) {
    await db().notebooks.where('id').anyOf(gone).modify({ deleted: 1, updated_at: t, dirty: 1 });
    await db().pages.where('notebook_id').anyOf(gone).modify({ deleted: 1, updated_at: t, dirty: 1 });
  }
  scheduleSync(300);
  return true;
}

// ---- which vault is open on this device ----
let current = MAIN;
let mainNameNow = 'Wiscape';
export function setCurrentVault(id, mainName) { current = id || MAIN; if (mainName) mainNameNow = mainName; }
export function currentVault() { return current; }

/** Called whenever notebooks are created, so they land in the open vault. */
export function assignToCurrentVault(notebookIds) {
  if (current === MAIN || !notebookIds.length) return Promise.resolve();
  const v = current;
  return edit((reg) => { for (const id of notebookIds) reg.nb[id] = v; }, mainNameNow);
}

export function moveNotebookToVault(notebookId, vaultId) {
  return edit((reg) => { if (vaultId === MAIN) delete reg.nb[notebookId]; else reg.nb[notebookId] = vaultId; }, mainNameNow);
}

/** Star / unstar a note. Favourites sync to every device with the vault list. */
export function toggleFavourite(pageId) {
  return edit((reg) => {
    const set = new Set(reg.fav || []);
    if (set.has(pageId)) set.delete(pageId); else set.add(pageId);
    reg.fav = [...set];
  }, mainNameNow);
}
