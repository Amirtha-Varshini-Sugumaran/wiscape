import Dexie from 'dexie';

// One local database per signed-in user, so two people sharing a device
// never see each other's notes. This is what makes Wiscape work offline.
let current = null;

export function openDb(userKey) {
  const name = `wiscape-${userKey}`;
  if (current && current.name === name) return current;
  if (current) current.close();
  const db = new Dexie(name);
  db.version(1).stores({
    notebooks: 'id, updated_at, dirty, deleted',
    pages: 'id, notebook_id, parent_id, updated_at, dirty, deleted',
    // Images: cached for offline viewing; pending=1 means not uploaded yet.
    files: 'path, pending',
    meta: 'key',
  });
  current = db;
  return db;
}

export function db() {
  if (!current) throw new Error('Database not opened');
  return current;
}

export async function getMeta(key, fallback = null) {
  const row = await db().meta.get(key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await db().meta.put({ key, value });
}
