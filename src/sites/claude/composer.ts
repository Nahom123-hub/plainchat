import { isFilled, isNeutral, lookAt, paintNow } from './look';
import { markDockIcons } from './icons';
import { broken, measureText, seatNew, shapeDock } from './row';
import { boxOf, chain, CONTROLS, INPUTS, isTextLeaf, near, OVERLAYS, sameBox, type Scene } from './scene';

export interface Dock {
  readonly box: Element;
  readonly input: Element;
}

const shells = new WeakSet<Element>();
const decor = new WeakSet<Element>();

function isPainted(el: Element): boolean {
  const look = lookAt(el);
  return look !== null && look.radius >= 10 && (look.alpha >= 0.04 || look.edge);
}

export function findDock({ doc, found }: Scene, bounds: DOMRect | null): Dock | null {
  const inputs = [...doc.querySelectorAll(INPUTS)]
    .filter((el) => !el.closest(OVERLAYS) && !el.parentElement?.closest(INPUTS))
    .map((el) => ({ el, box: boxOf(el) }))
    .filter(({ box }) => box.width >= 100 && box.height >= 14 && (!bounds || box.left >= bounds.right - 2))
    .sort((a, b) => b.box.bottom - a.box.bottom);

  for (const { el: input, box: inner } of inputs) {
    if (input.closest('pre, table')) continue;
    let inside: Element = input;
    for (const box of chain(input).slice(0, 14)) {
      const rect = boxOf(box);
      if (rect.height > 560) break;
      if (rect.width < 260 || rect.width < inner.width || rect.height < 40 || box.querySelectorAll('button, [role="button"]').length === 0) {
        inside = box;
        continue;
      }
      const layer = isPainted(box) ? undefined : [...box.children].find((child) => child !== inside && sameBox(boxOf(child), rect, 4) && isPainted(child));
      if (!shells.has(box) && !isPainted(box) && !layer) {
        inside = box;
        continue;
      }
      shells.add(box);
      found.region('composerInput', input);
      found.region('composer', box);
      if (layer) found.part('bare', layer);
      for (const shell of chain(box).slice(0, 3)) {
        if (isPainted(shell) && sameBox(boxOf(shell), rect, 8)) found.part('bare', shell);
      }
      for (const el of chain(input)) {
        if (el === box) break;
        for (const piece of el.children) {
          if (piece !== input && !piece.matches(CONTROLS) && isNeutral(lookAt(piece)) && boxOf(piece).width >= rect.width * 0.7) found.part('bare', piece);
        }
        if (isNeutral(lookAt(el)) && boxOf(el).width >= rect.width * 0.7) found.part('bare', el);
      }
      return { box, input };
    }
  }
  return null;
}

function isBlank(el: Element): boolean {
  return !el.matches(`${CONTROLS}, ${INPUTS}, ${OVERLAYS}`) && !el.querySelector(`${CONTROLS}, ${INPUTS}, ${OVERLAYS}, input, img, p, h1, h2, h3`) && !isTextLeaf(el) && ![...el.querySelectorAll('*')].some(isTextLeaf);
}

export function clearFrame({ doc, found }: Scene, { box, input }: Dock): void {
  const view = doc.defaultView ?? window;
  const rect = boxOf(box);
  const inside = [...box.querySelectorAll('*')].filter((el) => !input.contains(el) && !(el.parentElement?.closest('svg')) && !el.closest(CONTROLS));
  const around = chain(box).slice(0, 5).flatMap((el) => [...el.children]).filter((el) => !el.contains(box));
  for (const el of [...inside, ...around]) {
    if (decor.has(el) && isBlank(el)) {
      found.part('deco', el);
      continue;
    }
    const own = boxOf(el);
    if (own.width < rect.width * 0.5 || own.width > rect.width + 80 || own.height > rect.height + 200) continue;
    if (own.bottom < rect.top - 12 || own.top > rect.bottom + 4 || own.left < rect.left - 40 || own.right > rect.right + 40) continue;
    const style = view.getComputedStyle(el);
    if (!/absolute|fixed/.test(style.position) || !isBlank(el)) continue;
    if (style.pointerEvents !== 'none' && !sameBox(own, rect, 6) && !el.matches('canvas, svg')) continue;
    decor.add(el);
    found.part('deco', el);
  }
}

export function* markDock(scene: Scene, dock: Dock): Generator<void, void> {
  const { doc, found, width } = scene;
  const { box, input } = dock;
  clearFrame(scene, dock);
  const rect = boxOf(box);
  const controls = [...box.querySelectorAll(CONTROLS)]
    .filter((el) => !input.contains(el) && !el.parentElement?.closest(CONTROLS))
    .map((el) => ({ el, box: boxOf(el) }))
    .filter(({ box: own }) => own.width >= 20 && own.height >= 20 && own.height <= 44);
  if (broken.has(box)) seatNew(box, controls);
  const lowest = Math.max(...controls.map(({ box: own }) => (own.top + own.bottom) / 2));
  const row = controls.filter(({ box: own }) => near((own.top + own.bottom) / 2, lowest, 10));
  const isRtl = (doc.defaultView ?? window).getComputedStyle(box).direction === 'rtl';
  const last = [...row].sort((a, b) => (isRtl ? a.box.left - b.box.left : b.box.right - a.box.right))[0];
  const ground = lookAt(box);
  for (const { el, box: own } of row) {
    const isRound = near(own.width, own.height, 6) && own.height >= 26;
    if (!isRound) {
      found.part('quiet', el);
      continue;
    }
    if (el.querySelector('img')) continue;
    found.part('dock-icon', el);
    const skin = [el, ...el.children].map((piece) => ({ piece, paint: paintNow(piece) }))
      .find(({ piece, paint }) => isFilled(paint) && !(piece instanceof SVGElement) && !(piece.matches(':hover') && paint.chroma < 60));
    if (!skin) continue;
    if (skin.paint.chroma >= 60 || (el === last?.el && ground !== null && Math.abs(skin.paint.light - ground.light) >= 0.4)) {
      found.part('send', el);
      if (skin.piece !== el) found.part('send-skin', skin.piece);
    }
  }
  const middle = (rect.left + rect.right) / 2;
  const sorted = [...row].sort((a, b) => (isRtl ? b.box.left - a.box.left : a.box.left - b.box.left)).map(({ el, box: own }) => ({ el, isStart: (own.left + own.right) / 2 < middle !== isRtl }));
  markDockIcons(scene, {
    start: sorted.filter(({ isStart }) => isStart).map(({ el }) => el),
    end: sorted.filter(({ isStart }) => !isStart).map(({ el }) => el),
    hasText: measureText(input).width > 0,
  });
  const [end, before] = [...row].sort((a, b) => (isRtl ? a.box.left - b.box.left : b.box.right - a.box.right));
  const isVoice = end !== undefined && before !== undefined && found.has('voice', end.el);
  const shape = shapeDock(scene, dock, row, isVoice ? end.el : null);
  if (!shape) for (const name of Object.keys(found.parts)) if (/^(bar|bar-in|bar-start|bar-end|extra|flat-bar|column|off-\d+)$/.test(name)) delete found.parts[name];

  let count = 0;
  for (const control of doc.querySelectorAll(CONTROLS)) {
    if (count++ % 60 === 0) yield;
    if (box.contains(control) || control.closest(OVERLAYS) || control.parentElement?.closest(CONTROLS)) continue;
    const own = boxOf(control);
    if (own.height < 20 || own.height > 48 || own.width < 20) continue;
    const isUnder = own.top >= rect.bottom - 2 && own.top <= rect.bottom + 48 && own.left >= rect.left - 24 && own.right <= rect.right + 24;
    if (isUnder) {
      found.part('quiet', control);
      found.part('under', control);
      const list = control.parentElement;
      if (list && list.childElementCount > 1 && [...list.children].every((el) => el.matches(CONTROLS)) && (doc.defaultView ?? window).getComputedStyle(list).display.includes('flex')) found.part('under-list', list);
      continue;
    }
    if (!near(own.width, own.height, 10) || !control.querySelector('svg') || own.width > 44) continue;
    const isAbove = own.bottom <= rect.top + 8 && rect.top - own.bottom < 100 && near((own.left + own.right) / 2, (rect.left + rect.right) / 2, rect.width / 2);
    const paint = lookAt(control);
    if (isAbove && paint && paint.radius >= own.width / 2 - 4 && (isFilled(paint) || paint.edge)) found.part('float', control);
    else if (own.top < 72 && own.left > width / 2 && own.left < rect.right + width) found.part('icon', control);
  }
}

export function findGreeting({ found }: Scene, { box }: Dock): void {
  const dock = boxOf(box);
  const centre = (dock.left + dock.right) / 2;
  let best: { el: Element; size: number } | null = null;
  let inside: Element = box;
  for (const el of chain(box)) {
    const stack = [...el.children].filter((child) => child !== inside);
    inside = el;
    for (let visits = 0; stack.length > 0 && visits < 200; visits++) {
      const next = stack.pop();
      if (!next || next.matches(`svg, img, iframe, ${OVERLAYS}, ${CONTROLS}, nav, aside`)) continue;
      const own = boxOf(next);
      if (own.height > 0 && (own.top > dock.top || dock.top - own.bottom > 260)) continue;
      if (!isTextLeaf(next)) {
        stack.push(...next.children);
        continue;
      }
      const size = lookAt(next)?.fontSize ?? 0;
      if (size >= 22 && own.height >= 20 && own.height <= 180 && near((own.left + own.right) / 2, centre, 90) && size > (best?.size ?? 0)) best = { el: next, size };
    }
    if (best) break;
  }
  if (!best) return;
  found.part('greet', best.el);
  const lift = [best.el, ...chain(best.el)].filter((el) => !el.contains(box)).at(-1);
  if (lift) found.part('lift', lift);
}
