import { boxOf, chain, CONTROLS } from './scene';

type Grant = 'path' | 'hold' | 'tree';

export const ALLOW_ATTR = 'data-pc-allow';
export const DOCK = `[${ALLOW_ATTR}~="dock"]`;

const POPUPS = '[role="menu"], [role="dialog"], [role="listbox"], [role="tooltip"], [popover]';
const FIELDS = 'textarea, select, label, [role="textbox"], [contenteditable]:not([contenteditable="false"]), input:not([type="hidden"])';
const NAMED = '[aria-label]:not([aria-label=""]), [alt]:not([alt=""]), [role="progressbar"], [role="img"], progress';
const NEVER = 'canvas, video, script, style, template, link';
const MAX_ELEMENTS = 700;
const granted = new WeakMap<Document, { dock: Element; box: Element; marks: Set<Element> }>();

const hasText = (el: Element): boolean => [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /\S/.test(node.nodeValue ?? ''));
const isSized = (el: Element, width: number, height: number): boolean => {
  const own = boxOf(el);
  return own.width <= width && own.height <= height;
};

function isPicture(el: Element, limit: number): boolean {
  if (el instanceof HTMLImageElement) return (el.getAttribute('src') ?? '') !== '' && isSized(el, limit, 400);
  if (el instanceof SVGSVGElement) return isSized(el, 40, 40) && el.querySelector('linearGradient, radialGradient, filter, foreignObject') === null;
  if (el.childElementCount > 0) return false;
  const image = (el.ownerDocument.defaultView ?? window).getComputedStyle(el).backgroundImage;
  return image.startsWith('url(') && !image.startsWith('url("data:image/svg') && isSized(el, 240, 240);
}

function dockOf(box: Element, isHome: boolean): Element {
  const rect = boxOf(box);
  let dock = box;
  for (const el of chain(box)) {
    const own = boxOf(el);
    if (own.height > rect.height + (isHome ? 60 : 160) || own.width > rect.width + (isHome ? 60 : 400)) break;
    if (el.querySelector('[data-pc-region="userMessage"], [data-pc-region="assistantMessage"], [data-pc-region="sidebar"], [data-pc-region="heading"]')) break;
    if (el.getElementsByTagName('*').length > MAX_ELEMENTS) break;
    dock = el;
  }
  return dock;
}

function classify(dock: Element, input: Element | null, limit: number): Map<Element, string> {
  const marks = new Map<Element, string>();
  const visit = (el: Element): boolean => {
    if (el.matches(NEVER)) return false;
    if (el === input || el.matches(`${CONTROLS}, ${FIELDS}, ${POPUPS}`) || (el.matches(NAMED) && !el.matches('canvas')) || hasText(el) || isPicture(el, limit)) {
      marks.set(el, 'tree');
      return true;
    }
    if (el instanceof SVGElement) return false;
    let isHolding = false;
    for (const child of el.children) if (visit(child)) isHolding = true;
    if (!isHolding && el !== dock) return false;
    const grant: Grant = input !== null && el.contains(input) ? 'path' : 'hold';
    marks.set(el, grant);
    return true;
  };
  visit(dock);
  const view = dock.ownerDocument.defaultView ?? window;
  for (const [el, grant] of marks) {
    if (grant === 'tree') continue;
    for (const side of ['before', 'after'] as const) {
      const { content } = view.getComputedStyle(el, `::${side}`);
      if (/^(["']).*\S.*\1$/.test(content) && !/^(["'])\s*\1$/.test(content)) marks.set(el, `${marks.get(el)} talk-${side}`);
    }
  }
  marks.set(dock, `${marks.get(dock) ?? 'path'} dock`);
  return marks;
}

export function permit(doc: Document): void {
  const box = doc.querySelector('[data-pc-region="composer"]');
  const known = granted.get(doc);
  if (!box) {
    if (known && !known.box.isConnected) revoke(doc);
    return;
  }
  const isHome = doc.documentElement.getAttribute('data-plainchat-view') === 'google-home';
  const dock = known?.box === box && known.dock.isConnected && known.dock.contains(box) ? known.dock : dockOf(box, isHome);
  if (known && known.dock !== dock) revoke(doc);
  const marks = classify(dock, box.querySelector('[data-pc-region="composerInput"]'), boxOf(box).width * 0.8);
  for (const el of known?.marks ?? []) if (!marks.has(el)) el.removeAttribute(ALLOW_ATTR);
  for (const [el, grant] of marks) if (el.getAttribute(ALLOW_ATTR) !== grant) el.setAttribute(ALLOW_ATTR, grant);
  granted.set(doc, { dock, box, marks: new Set(marks.keys()) });
}

export function isInDock(doc: Document, el: Element): boolean {
  const known = granted.get(doc);
  return known !== undefined && known.dock.contains(el);
}

export function admit(doc: Document, records: readonly MutationRecord[]): void {
  const known = granted.get(doc);
  if (!known) return;
  const isTouched = records.some(({ target, type, addedNodes }) => {
    if (!(target instanceof Element) || !known.dock.contains(target)) return false;
    if (target.closest(`[${ALLOW_ATTR}~="tree"]`)) return false;
    return type !== 'childList' || addedNodes.length > 0;
  });
  if (isTouched || !known.box.isConnected) permit(doc);
}

export function revoke(doc: Document): void {
  for (const el of granted.get(doc)?.marks ?? []) el.removeAttribute(ALLOW_ATTR);
  granted.delete(doc);
}
