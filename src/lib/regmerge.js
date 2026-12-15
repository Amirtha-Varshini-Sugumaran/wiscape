// Merging the hidden vault registry note (see vaults.js). Kept separate so sync.js can use it too.
export const REG_TITLE = '.vaults';

/** Turn stored JSON (old or new format) into the timestamped raw form. */
export function toRaw(content) {
  let d = {};
  try { d = typeof content === 'string' ? JSON.parse(content || '{}') : (content || {}); } catch { d = {}; }
  if (d.v === 2) return { vaults: d.vaults || {}, nb: d.nb || {}, fav: d.fav || {}, removedMain: d.removedMain || null };
  // Old format: plain lists with no timestamps — treat as oldest possible.
  const raw = { vaults: {}, nb: {}, fav: {}, removedMain: d.removedMain ? { on: true, t: '' } : null };
  for (const v of Array.isArray(d.vaults) ? d.vaults : []) if (v && v.id) raw.vaults[v.id] = { name: v.name, created_at: v.created_at || '', t: '' };
  for (const [k, v] of Object.entries(d.nb && typeof d.nb === 'object' ? d.nb : {})) raw.nb[k] = { v, t: '' };
  for (const id of Array.isArray(d.fav) ? d.fav : []) raw.fav[id] = { on: true, t: '' };
  return raw;
}

const newer = (a, b) => (!a ? b : !b ? a : ((b.t || '') > (a.t || '') ? b : a));
export function mergeRaw(a, b) {
  const out = { vaults: {}, nb: {}, fav: {}, removedMain: newer(a.removedMain, b.removedMain) };
  for (const k of ['vaults', 'nb', 'fav']) {
    for (const key of new Set([...Object.keys(a[k] || {}), ...Object.keys(b[k] || {})])) out[k][key] = newer(a[k]?.[key], b[k]?.[key]);
  }
  return out;
}
// Stable JSON (sorted keys) so the same registry always produces the same text.
const sortDeep = (x) => (Array.isArray(x) ? x.map(sortDeep)
  : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortDeep(x[k])])) : x);
export const rawToContent = (raw) => JSON.stringify(sortDeep({ v: 2, vaults: raw.vaults || {}, nb: raw.nb || {}, fav: raw.fav || {}, removedMain: raw.removedMain || null }));

