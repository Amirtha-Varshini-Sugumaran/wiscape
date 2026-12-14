import { db } from './db.js';
import { scheduleSync } from './sync.js';
import { toRaw, mergeRaw, rawToContent } from './regmerge.js';
export { toRaw, mergeRaw, rawToContent };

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

/*
 * The registry is merged, never overwritten: every vault, notebook→vault
 * assignment, star and "main removed" flag carries its own timestamp, and two
 * copies are combined key by key (newest wins). So a change made on the phone
 * and a different change made on the computer both survive.
 */
const isRegPage = (p, sysIds) => sysIds.has(p.notebook_id) && p.title === REG_TITLE;

/** Friendly view used by the app: active vaults, notebook → vault map, starred ids. */
function rawToReg(raw, mainName) {
  const removedMain = !!raw.removedMain?.on;
  const vaults = Object.entries(raw.vaults).filter(([, v]) => v && !v.del && v.name)
    .map(([id, v]) => ({ id, name: v.name, created_at: v.created_at || '' }))
    .sort((x, y) => (x.created_at || '').localeCompare(y.created_at || ''));
  const main = vaults.find((v) => v.id === MAIN);
  if (main) { vaults.splice(vaults.indexOf(main), 1); }
  if (!removedMain) vaults.unshift({ id: MAIN, name: main?.name || mainName, created_at: '' });
  const nb = {};
  for (const [k, v] of Object.entries(raw.nb)) if (v && v.v) nb[k] = v.v;
  const fav = Object.entries(raw.fav).filter(([, v]) => v && v.on).map(([k]) => k);
  return { vaults, nb, removedMain, fav };
}

/** Write what a mutator changed back into the raw form, stamping each change. */
function applyDiff(raw, before, after, t) {
  const bV = new Map(before.vaults.map((v) => [v.id, v]));
  const aV = new Map(after.vaults.map((v) => [v.id, v]));
  for (const [id, v] of aV) {
    const o = bV.get(id);
    if (!o || o.name !== v.name) raw.vaults[id] = { name: v.name, created_at: v.created_at || o?.created_at || t, t };
  }
  for (const [id, o] of bV) if (!aV.has(id)) raw.vaults[id] = { name: o.name, created_at: o.created_at, del: true, t };
  for (const k of new Set([...Object.keys(before.nb), ...Object.keys(after.nb)])) {
    if (before.nb[k] !== after.nb[k]) raw.nb[k] = { v: after.nb[k] || null, t };
  }
  const bF = new Set(before.fav); const aF = new Set(after.fav || []);
  for (const id of aF) if (!bF.has(id)) raw.fav[id] = { on: true, t };
  for (const id of bF) if (!aF.has(id)) raw.fav[id] = { on: false, t };
  if (!!after.removedMain !== before.removedMain) raw.removedMain = { on: !!after.removedMain, t };
  return raw;
}

/** Find every registry copy (a second device may have made its own) and merge them. */
export function findRegistry(notebooks, pages) {
  const sys = notebooks.filter((n) => isSystemNotebook(n) && !n.deleted).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  const ids = new Set(sys.map((n) => n.id));
  const regs = pages.filter((p) => isRegPage(p, ids) && !p.deleted)
    .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '') || a.id.localeCompare(b.id));
  let raw = { vaults: {}, nb: {}, fav: {}, removedMain: null };
  for (const p of regs) raw = mergeRaw(raw, toRaw(p.content));
  return { sysIds: ids, page: regs[0] || null, pages: regs, raw };
}

export function parseRegistry(page, mainName = 'Wiscape', raw = null) {
  return rawToReg(raw || toRaw(page?.content), mainName);
}

// A notebook whose vault was deleted belongs to no vault, so it is never shown.
export const vaultOf = (reg, notebookId) => reg.nb[notebookId] || MAIN;

// ---- writing (serialised so quick successive edits never overwrite each other) ----
let queue = Promise.resolve();
function edit(mutator, mainName) {
  queue = queue.then(async () => {
    const notebooks = await db().notebooks.toArray();
    const pages = await db().pages.toArray();
    let { sysIds, page, pages: copies, raw } = findRegistry(notebooks, pages);
    const t = now();
    if (!page) {
      let sysId = [...sysIds][0];
      if (!sysId) {
        sysId = uid();
        await db().notebooks.put({ id: sysId, title: SYS_TITLE, icon: '⚙️', color: '#888888', position: -1, deleted: 0, dirty: 1, created_at: t, updated_at: t });
      }
      page = { id: uid(), notebook_id: sysId, parent_id: null, title: REG_TITLE, icon: '⚙️', content: '{}', position: 0, deleted: 0, dirty: 1, created_at: t, updated_at: t };
    }
    const before = rawToReg(raw, mainName);
    const reg = JSON.parse(JSON.stringify(before));
    const result = mutator(reg);
    applyDiff(raw, before, reg, t);
    await db().pages.put({ ...page, content: rawToContent(raw), updated_at: t, dirty: 1 });
    // Fold any extra copies into the main one so only one is kept.
    for (const extra of copies.slice(1)) await db().pages.update(extra.id, { deleted: 1, updated_at: t, dirty: 1 });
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
  const { page, raw } = findRegistry(notebooks, pages);
  const reg = parseRegistry(page, mainName, raw);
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
