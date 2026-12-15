import { supabase } from './supabase.js';
import { db, getMeta, setMeta } from './db.js';
import { REG_TITLE, toRaw, mergeRaw, rawToContent } from './regmerge.js';

// ---- status broadcasting (for the little sync indicator) ----
const listeners = new Set();
let status = { state: supabase ? 'idle' : 'local', lastSynced: null, error: null };
export function getSyncStatus() { return status; }
export function onSyncStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setStatus(patch) {
  status = { ...status, ...patch };
  listeners.forEach((fn) => fn(status));
}

let userId = null;
export function setSyncUser(id) { userId = id; }

const NB_COLS = ['id', 'notebook_id', 'parent_id', 'title', 'icon', 'color', 'content', 'position', 'deleted', 'created_at', 'updated_at'];
function clean(row, table) {
  const out = { user_id: userId };
  for (const c of NB_COLS) if (c in row) out[c] = row[c];
  if (table === 'notebooks') { delete out.notebook_id; delete out.parent_id; delete out.content; }
  if (table === 'pages') { delete out.color; }
  out.deleted = !!row.deleted;
  return out;
}

let running = null;
let needPush = false;
let again = false;
let timer = null;

/** Ask for a sync soon (debounced). Called after every local change. */
export function scheduleSync(delay = 1500) {
  if (!supabase) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), delay);
}

export async function syncNow() {
  if (!supabase || !userId) return;
  if (!navigator.onLine) { setStatus({ state: 'offline' }); return; }
  if (running) { again = true; return running; }
  running = (async () => {
    setStatus({ state: 'syncing', error: null });
    try {
      await pushTable('notebooks');
      await pushTable('pages');
      await uploadPendingFiles();
      await pullTable('notebooks');
      await pullTable('pages');
      setStatus({ state: 'synced', lastSynced: new Date().toISOString() });
      if (needPush) { needPush = false; again = true; }
    } catch (e) {
      console.error('Sync failed', e);
      setStatus({ state: 'error', error: e.message || String(e) });
    }
  })();
  await running;
  running = null;
  if (again) { again = false; return syncNow(); }
}

async function pushTable(table) {
  const dirty = await db()[table].where('dirty').equals(1).toArray();
  for (let i = 0; i < dirty.length; i += 200) {
    const batch = dirty.slice(i, i + 200);
    // Parents before children so the database's links stay valid.
    if (table === 'pages') batch.sort((a, b) => depthOf(a, dirty) - depthOf(b, dirty));
    // The vault registry is merged with the server's copy, never overwritten.
    if (table === 'pages') {
      for (const r of batch) {
        if (r.title !== REG_TITLE || r.deleted) continue;
        const { data, error } = await supabase.from('pages').select('content').eq('id', r.id).maybeSingle();
        if (error) throw error;
        if (data) {
          const merged = rawToContent(mergeRaw(toRaw(data.content), toRaw(r.content)));
          if (merged !== r.content) { r.content = merged; await db().pages.update(r.id, { content: merged }); }
        }
      }
    }
    const { error } = await supabase.from(table).upsert(batch.map((r) => clean(r, table)));
    if (error) throw error;
    // Only clear the flag if nothing changed while we were uploading.
    await db().transaction('rw', db()[table], async () => {
      for (const r of batch) {
        const now = await db()[table].get(r.id);
        if (now && now.updated_at === r.updated_at) await db()[table].update(r.id, { dirty: 0 });
      }
    });
  }
}

function depthOf(page, all) {
  let d = 0; let p = page;
  const byId = new Map(all.map((x) => [x.id, x]));
  while (p && p.parent_id && d < 50) { p = byId.get(p.parent_id); d++; }
  return d;
}

function sameRow(a, b) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'dirty') continue;
    const x = a[k] ?? null, y = b[k] ?? null;
    if (x !== y && JSON.stringify(x) !== JSON.stringify(y)) return false;
  }
  return true;
}

async function pullTable(table) {
  const key = `lastPulled:${table}`;
  const last = await getMeta(key, '1970-01-01T00:00:00Z');
  // Overlap by a minute so slow transactions on the server are never missed.
  const since = new Date(new Date(last).getTime() - 60_000).toISOString();
  let maxSeen = last;
  let from = 0;
  const pageSize = 1000;
  for (;;) {
    const { data, error } = await supabase
      .from(table).select('*')
      .gte('synced_at', since)
      .order('synced_at', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data.length) break;
    await db().transaction('rw', db()[table], async () => {
      for (const remote of data) {
        const local = await db()[table].get(remote.id);
        const { user_id, synced_at, ...rest } = remote;
        // Vault registry: combine both copies key by key so no device's change is lost.
        if (table === 'pages' && remote.title === REG_TITLE && local && !remote.deleted) {
          const merged = rawToContent(mergeRaw(toRaw(remote.content), toRaw(local.content)));
          const same = merged === rawToContent(toRaw(remote.content));
          if (!same) needPush = true;
          if (same && !local.dirty && local.content === merged && local.updated_at === rest.updated_at) continue;
          await db().pages.put({ ...rest, content: merged, deleted: 0, dirty: same ? 0 : 1,
            updated_at: same ? rest.updated_at : new Date().toISOString() });
          continue;
        }
        // Last edit wins: keep a newer unsynced local edit.
        if (local && local.dirty && local.updated_at >= remote.updated_at) continue;
        const row = { ...rest, deleted: rest.deleted ? 1 : 0, dirty: 0 };
        // Already have exactly this version? Skip the write so open notes don't redraw.
        if (local && !local.dirty && local.updated_at === row.updated_at && local.deleted === row.deleted && sameRow(local, row)) continue;
        await db()[table].put(row);
      }
    });
    for (const r of data) if (r.synced_at > maxSeen) maxSeen = r.synced_at;
    if (data.length < pageSize) break;
    from += pageSize;
  }
  await setMeta(key, maxSeen);
}

async function uploadPendingFiles() {
  const pending = await db().files.where('pending').equals(1).toArray();
  for (const f of pending) {
    const { error } = await supabase.storage.from('attachments')
      .upload(f.path, f.blob, { upsert: true, contentType: f.blob.type || undefined });
    if (error && !String(error.message).includes('exists')) throw error;
    await db().files.update(f.path, { pending: 0 });
  }
}

// Sync when the app comes back online or into focus, and every 30s.
export function startAutoSync() {
  if (!supabase) return () => {};
  const go = () => syncNow();
  const offline = () => setStatus({ state: 'offline' });
  window.addEventListener('online', go);
  window.addEventListener('offline', offline);
  window.addEventListener('focus', go);
  // Phones rarely send "focus" when you switch back to the app; these fire reliably.
  const vis = () => { if (document.visibilityState === 'visible') go(); };
  document.addEventListener('visibilitychange', vis);
  window.addEventListener('pageshow', go);
  const iv = setInterval(() => { if (document.visibilityState === 'visible') go(); }, 15_000);
  go();
  return () => {
    window.removeEventListener('online', go);
    window.removeEventListener('offline', offline);
    window.removeEventListener('focus', go);
    document.removeEventListener('visibilitychange', vis);
    window.removeEventListener('pageshow', go);
    clearInterval(iv);
  };
}
