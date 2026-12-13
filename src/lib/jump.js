import { slugify } from './markdown.js';

// A heading to scroll to once the next page has rendered.
let pending = null;
export const setPendingJump = (heading) => { pending = heading || null; };
export const takePendingJump = () => { const h = pending; pending = null; return h; };

/** Scroll to a heading on the open page, unfolding any folded section around it. */
export function jumpTo(heading, root = document) {
  const id = 'h-' + slugify(heading);
  const el = root.querySelector(`[id="${CSS.escape(id)}"]`) || document.querySelector(`[id="${CSS.escape(id)}"]`);
  if (!el) return false;
  let s = el.parentElement?.closest('section.folded');
  while (s) { s.dispatchEvent(new Event('wiscape:unfold')); s = s.parentElement?.closest('section.folded'); }
  setTimeout(() => {
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }, 30);
  return true;
}
