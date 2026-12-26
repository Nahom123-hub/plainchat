import { boxOf, chain, near, type Scene } from './scene';

interface Limit {
  readonly key: string;
  readonly gap: number;
  readonly track: Element | null;
}

const WIDEST_GAP = 72;
const limits = new WeakMap<Element, Limit>();
const keyOf = (el: Element): string => `${el.getAttribute('class')}|${el.getAttribute('style')}`;

function targetOf({ doc }: Scene): number {
  const view = doc.defaultView ?? window;
  return parseFloat(view.getComputedStyle(doc.documentElement).getPropertyValue('--pc-column-width')) || 768;
}

function apply({ found }: Scene, el: Element, gap: number): void {
  found.part('column', el);
  if (gap > 0) found.part(`gap-${gap}`, el);
}

function roomOf(view: Window, parent: Element): { width: number; left: number; right: number } {
  const style = view.getComputedStyle(parent);
  const box = boxOf(parent);
  const px = (value: string): number => parseFloat(value) || 0;
  const left = box.left + px(style.paddingLeft) + px(style.borderLeftWidth);
  const right = left + parent.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
  return { width: right - left, left, right };
}

function hasNeighbour(el: Element, box: DOMRect): boolean {
  return [...(el.parentElement?.children ?? [])].some((other) => {
    if (other === el) return false;
    const own = boxOf(other);
    return own.width > 8 && own.height > 8 && own.top < box.bottom - 4 && own.bottom > box.top + 4 && (own.left >= box.right - 4 || own.right <= box.left + 4);
  });
}

function limitOf(scene: Scene, el: Element, inner: number, target: number): boolean {
  const { doc } = scene;
  const view = doc.defaultView ?? window;
  const parent = el.parentElement;
  const known = limits.get(el);
  if (known?.key === keyOf(el)) {
    apply(scene, el, known.gap);
    if (known.track === parent && parent) scene.found.part('track', parent);
    return true;
  }
  if (!parent) return false;
  const box = boxOf(el);
  const style = view.getComputedStyle(el);
  const room = roomOf(view, parent);
  const extra = Math.max(0, box.width - inner);
  const gap = Math.min(WIDEST_GAP, Math.round(extra));
  const cap = /^[\d.]+px$/.test(style.maxWidth) ? parseFloat(style.maxWidth) : Infinity;
  const isNarrow = box.width < room.width - 8;
  const isOver = box.width > room.width + 2;
  if (!isNarrow && !isOver && cap >= target + gap) return true;
  if (/absolute|fixed/.test(style.position) || hasNeighbour(el, box)) return false;
  if (isNarrow && !near((box.left + box.right) / 2, (room.left + room.right) / 2, 14)) return false;
  const frame = view.getComputedStyle(parent);
  const isTrack = frame.display.includes('grid') && frame.gridTemplateColumns.split(' ').length > 1 &&
    ![...parent.children].some((child) => hasNeighbour(child, boxOf(child)));
  limits.set(el, { key: keyOf(el), gap, track: isTrack ? parent : null });
  apply(scene, el, gap);
  if (isTrack) scene.found.part('track', parent);
  return true;
}

export function widen(scene: Scene, inner: Element, floor: number): Element[] {
  const target = targetOf(scene);
  const start = boxOf(inner).width;
  const path: Element[] = [];
  if (start < 280) return path;
  for (const el of [inner, ...chain(inner)].slice(0, 12)) {
    const { width } = boxOf(el);
    if (width > Math.max(target, start) + 72 || !limitOf(scene, el, start, target)) break;
    path.push(el);
  }
  if (floor <= 0) return path;
  for (const el of path) {
    for (const other of el.parentElement?.children ?? []) {
      if (path.includes(other) || other.contains(inner)) continue;
      const box = boxOf(other);
      if (box.top < floor - 4 || box.width < 480 || box.width > target + 24 || box.height < 16 || box.height > 900) continue;
      limitOf(scene, other, Math.min(start, box.width), target);
    }
  }
  return path;
}
