import type { Scene } from './detect';
import { markHeaderIcons } from './icons';
import { boxOf, chain, CONTROLS, near } from './scene';

const TAKEN = '[data-pc-region="userMessage"], [data-pc-region="assistantMessage"], [data-pc-region="sidebar"], [data-pc-allow], [role="dialog"], [role="menu"]';

export function findHeaders(scene: Scene, tabs: Element | null, composer: Element | null): void {
  const { doc, look, found } = scene;
  const { innerWidth: width } = doc.defaultView ?? window;
  const headers = new Set<Element>();
  for (const x of [width * 0.2, width * 0.5, width * 0.85]) {
    for (const y of [6, 48]) {
      for (const el of doc.elementsFromPoint(x, y)) {
        if (el === doc.body || el === doc.documentElement || el.matches(TAKEN) || el.closest(TAKEN) || (composer && el.contains(composer))) continue;
        const box = boxOf(el);
        if (box.top > 8 || box.width < width * 0.5 || box.height < 32 || box.height > 220) continue;
        headers.add(el);
      }
    }
  }
  for (const header of headers) {
    const own = look(header);
    if (own && ((own.alpha >= 0.5 && own.chroma <= 48) || own.fade || own.sheet)) {
      found.region('page', header);
      found.part('head', header);
    }
    if (own?.before && (own.before.fade || own.before.chroma <= 48)) found.part('plain-before', header);
    if (own?.after && (own.after.fade || own.after.chroma <= 48)) found.part('bare-after', header);
    if (header.matches('[data-pc-part~="head"]')) found.part('head', header);
    markHeaderIcons(scene, header);
  }
  const [outer] = [...headers].filter((el) => ![...headers].some((other) => other !== el && other.contains(el)));
  if (outer && !tabs) markCrumbs(scene, outer, width);
}

function markCrumbs({ found }: Scene, header: Element, width: number): void {
  const leaves = [...header.querySelectorAll('*')].slice(0, 300).filter((el) => {
    if (el instanceof SVGElement || ![...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /\S/.test(node.nodeValue ?? ''))) return false;
    const box = boxOf(el);
    return box.width > 0 && box.height > 0 && box.height <= 48 && box.left < width * 0.7;
  });
  const [first] = leaves;
  if (!first) return;
  const line = (boxOf(first).top + boxOf(first).bottom) / 2;
  const row = leaves.filter((el) => near((boxOf(el).top + boxOf(el).bottom) / 2, line, 8));
  const words = row.filter((el) => /[\p{L}\p{N}]/u.test(el.textContent ?? ''));
  if (words.length < 2 || row.length === words.length && !header.querySelector('nav, ol, [aria-label*="readcrumb"]')) return;
  const current = words.find((el) => el.closest('[aria-current]:not([aria-current="false"])')) ?? words.at(-1);
  for (const el of row) {
    found.part(el === current ? 'crumb-on' : 'crumb', el);
    const control = el.closest(CONTROLS) ?? null;
    if (control && chain(control).includes(header)) found.part('crumb-link', control);
  }
}
