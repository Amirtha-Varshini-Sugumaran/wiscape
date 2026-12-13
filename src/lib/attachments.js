import { supabase } from './supabase.js';
import { db } from './db.js';
import { scheduleSync } from './sync.js';

// Images are written in notes as  ![name](attachment:<path>)
// The file itself is kept in this device's cache (so it works offline)
// and uploaded to your private Supabase storage when online.

let userKey = 'local';
export function setAttachmentUser(key) { userKey = key; }

const safe = (name) => name.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, '_').slice(-80) || 'file';

export async function saveAttachment(fileOrBlob, name) {
  const fname = safe(name || fileOrBlob.name || `image-${Date.now()}.png`);
  const path = `${userKey}/${crypto.randomUUID().slice(0, 8)}-${fname}`;
  await db().files.put({ path, blob: fileOrBlob, pending: supabase ? 1 : 0, name: fname });
  scheduleSync(500);
  return { path, name: fname, markdown: `![${fname}](attachment:${path})` };
}

const urlCache = new Map();

/** Turn attachment:<path> into a URL the browser can show. */
export async function resolveAttachment(path) {
  if (urlCache.has(path)) return urlCache.get(path);
  let row = await db().files.get(path);
  if (!row && supabase && navigator.onLine) {
    const { data, error } = await supabase.storage.from('attachments').download(path);
    if (!error && data) {
      row = { path, blob: data, pending: 0, name: path.split('/').pop() };
      await db().files.put(row);
    }
  }
  if (!row) return null;
  const url = URL.createObjectURL(row.blob);
  urlCache.set(path, url);
  return url;
}

export async function getAttachmentBlob(path) {
  const row = await db().files.get(path);
  if (row) return row.blob;
  if (supabase && navigator.onLine) {
    const { data } = await supabase.storage.from('attachments').download(path);
    return data || null;
  }
  return null;
}
