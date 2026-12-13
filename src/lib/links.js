import { extractWikiLinks } from './markdown.js';

/**
 * Work out how pages connect through [[links]].
 * Returns edges (page → page), and for each page who links to it.
 */
export function buildLinkIndex(pages) {
  const live = pages.filter((p) => !p.deleted);
  const byTitle = new Map();
  for (const p of live) {
    const key = p.title.trim().toLowerCase();
    if (!byTitle.has(key)) byTitle.set(key, p.id);
  }
  const edges = [];
  const seen = new Set();
  const backlinks = new Map(); // id → [ids that link to it]
  const outlinks = new Map(); // id → [ids it links to]
  for (const p of live) {
    for (const title of extractWikiLinks(p.content)) {
      const target = byTitle.get(title.toLowerCase());
      if (!target || target === p.id) continue;
      const k = `${p.id}>${target}`;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({ source: p.id, target, kind: 'link' });
      if (!backlinks.has(target)) backlinks.set(target, []);
      backlinks.get(target).push(p.id);
      if (!outlinks.has(p.id)) outlinks.set(p.id, []);
      outlinks.get(p.id).push(target);
    }
  }
  return { edges, backlinks, outlinks };
}
