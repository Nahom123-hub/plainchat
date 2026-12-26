import { PART_ATTR } from '../../core/tagger';
import { boxOf, chain, CONTROLS, near, type Scene } from './scene';

type Mode = 'one' | 'two';

interface Plan {
  readonly input: Element;
  readonly head: number;
  readonly tail: number;
  readonly locked: boolean;
}

interface Item {
  readonly el: Element;
  readonly box: DOMRect;
}

const ROOT_ATTR = 'data-plainchat';
const LINE = 24;
const STEP = 12;
const LIMIT = 300;
const SLACK = 24;
const modes = new WeakMap<Element, Mode>();
const plans = new WeakMap<Element, Plan>();
const watched = new WeakMap<Element, Element>();
const wraps = new WeakMap<Element, number>();
const anchors = new WeakSet<Element>();
const refused = new WeakSet<Element>();
const centres = new WeakMap<Element, number>();

function isEmpty(input: Element): boolean {
  if (input instanceof HTMLTextAreaElement) return input.textLength === 0;
  return measure(input).width === 0;
}

function measure(input: Element): { width: number; lines: number } {
  const range = input.ownerDocument.createRange();
  range.selectNodeContents(input);
  const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
  if (rects.length === 0) return { width: 0, lines: 1 };
  const width = Math.max(...rects.map((rect) => rect.width));
  const top = Math.min(...rects.map((rect) => rect.top));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return { width, lines: Math.max(1, Math.round((bottom - top) / LINE)) };
}

function decideArea(area: HTMLTextAreaElement, was: Mode | undefined): Mode {
  const size = area.textLength;
  if (size === 0) return 'one';
  if (was === 'two') return size < (wraps.get(area) ?? 0) - 2 ? 'one' : 'two';
  const style = (area.ownerDocument.defaultView ?? window).getComputedStyle(area);
  const inner = area.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const line = parseFloat(style.lineHeight) || LINE;
  if (inner < line * 1.6) return 'one';
  wraps.set(area, size);
  return 'two';
}

function decide(box: Element): Mode {
  const plan = plans.get(box);
  if (!plan) return 'two';
  const was = modes.get(box);
  const room = boxOf(box).width - 2 - plan.head - plan.tail;
  let mode: Mode;
  if (plan.locked || room < 160) mode = 'two';
  else if (plan.input instanceof HTMLTextAreaElement) mode = decideArea(plan.input, was);
  else {
    const { width, lines } = measure(plan.input);
    mode = lines > 1 || width > room - (was === 'two' ? SLACK : 0) ? 'two' : 'one';
  }
  modes.set(box, mode);
  return mode;
}

function show(box: Element, mode: Mode): void {
  const parts = box.getAttribute(PART_ATTR)?.split(' ') ?? [];
  const now = parts.find((part) => part === 'one' || part === 'two');
  if (now && now !== mode) box.setAttribute(PART_ATTR, parts.map((part) => (part === now ? mode : part)).join(' '));
}

function watch(box: Element, input: Element): void {
  if (watched.get(box) === input) return;
  watched.set(box, input);
  const doc = box.ownerDocument;
  let width = boxOf(box).width;
  const sync = (): void => {
    if (!box.isConnected || watched.get(box) !== input || !doc.documentElement.hasAttribute(ROOT_ATTR)) {
      edits.disconnect();
      sizes.disconnect();
      input.removeEventListener('input', sync);
      if (watched.get(box) === input) watched.delete(box);
      return;
    }
    if (box.hasAttribute(PART_ATTR)) show(box, decide(box));
  };
  const edits = new MutationObserver(sync);
  const sizes = new ResizeObserver(() => {
    const next = boxOf(box).width;
    if (near(next, width, 0.5)) return;
    width = next;
    sync();
  });
  if (!(input instanceof HTMLTextAreaElement)) edits.observe(input, { childList: true, characterData: true, subtree: true });
  input.addEventListener('input', sync);
  sizes.observe(box);
}

function spanOf(items: readonly Item[]): number {
  let total = 0;
  items.forEach(({ box }, index) => {
    const before = items[index - 1];
    total += (near(box.width, box.height, 16) ? 36 : box.width) + (before ? Math.max(0, Math.min(16, box.left - before.box.right)) : 0);
  });
  return total;
}

const quantize = (value: number): number => Math.min(LIMIT, Math.ceil(value / STEP) * STEP);

function widen({ doc, found }: Scene, box: Element): void {
  const view = doc.defaultView ?? window;
  const rect = boxOf(box);
  const centre = (rect.left + rect.right) / 2;
  const isWide = box.getAttribute(PART_ATTR)?.split(' ').includes('wide') ?? false;
  if (isWide) {
    if (near(centre, centres.get(box) ?? centre, 1.5) && near(rect.width, 768, 1.5)) found.part('wide', box);
    else refused.add(box);
    return;
  }
  if (refused.has(box) || rect.width < 728 || rect.width >= 767) return;
  const extra = (768 - rect.width) / 2;
  const parent = box.parentElement;
  const isTight = chain(box).some((el) => {
    const own = boxOf(el);
    const style = view.getComputedStyle(el);
    return style.overflowX !== 'visible' && (own.left > rect.left - extra || own.right < rect.right + extra);
  });
  if (!parent || isTight || !near(boxOf(parent).width, rect.width, 1) || rect.left - extra < 72 || rect.right + extra > view.innerWidth - 8) return;
  centres.set(box, centre);
  found.part('wide', box);
}

export function shapeRow(scene: Scene, box: Element, input: Element): boolean {
  const { doc, found, look } = scene;
  const view = doc.defaultView ?? window;
  const rect = boxOf(box);
  const inputBox = boxOf(input);
  const active = doc.activeElement;
  if (active && active !== input && box.contains(active) && active.matches('input, textarea')) return false;

  const controls: Item[] = [...box.querySelectorAll(CONTROLS)].map((el) => ({ el, box: boxOf(el) }))
    .filter(({ el, box: own }) => own.width >= 12 && own.height >= 12 && !el.parentElement?.closest(CONTROLS) && !el.closest('[role="menu"], [role="dialog"], [role="listbox"]'));
  const row = controls.filter(({ box: own }) => own.bottom > inputBox.bottom - 8 && own.height <= 56 && own.bottom > rect.bottom - 72);
  if (row.length === 0 || controls.some(({ box: own }) => own.height > 160)) return false;

  const groups: Element[] = [];
  for (const { el } of row) {
    let top = el;
    for (let up = el.parentElement; up && up !== box && !up.contains(input); up = up.parentElement) top = up;
    if (!groups.includes(top)) groups.push(top);
  }
  if (groups.length > 2 || groups.some((el) => boxOf(el).height > 72)) return false;

  let editor: Element = input;
  for (let up = input.parentElement; up && up !== box && !groups.some((group) => up?.contains(group)); up = up.parentElement) editor = up;
  if (controls.some(({ el }) => editor.contains(el))) return false;
  const path = chain(input);
  const outer = path.slice(path.indexOf(editor) + 1, path.indexOf(box));
  if (editor === input) outer.splice(0, outer.length, ...path.slice(0, path.indexOf(box)));
  const inner = editor === input ? [] : path.slice(0, path.indexOf(editor));

  let isLocked = false;
  for (const el of [...outer, box]) {
    for (const child of el.children) {
      if (child.contains(input) || groups.some((group) => child === group || child.contains(group))) continue;
      const own = boxOf(child);
      if (own.height < 4 || own.width < 4 || found.parts['bare']?.has(child)) continue;
      const position = look(child)?.position ?? 'static';
      if (/absolute|fixed/.test(position) || view.getComputedStyle(child).visibility === 'hidden') continue;
      found.part('extra', child);
      isLocked = true;
    }
  }

  const middle = (rect.left + rect.right) / 2;
  const items = [...row].sort((a, b) => a.box.left - b.box.left);
  const start = items.filter(({ box: own }) => (own.left + own.right) / 2 < middle);
  const end = items.filter(({ box: own }) => (own.left + own.right) / 2 >= middle);
  const [single, second] = groups;
  if (view.getComputedStyle(box).direction === 'rtl' || !single) return false;
  if (!second) {
    const isWide = boxOf(single).width >= rect.width * 0.7;
    if (!isWide && start.length > 0 && end.length > 0) return false;
    found.part(isWide ? 'bar' : start.length > 0 ? 'bar-start' : 'bar-end', single);
    for (const el of isWide ? single.querySelectorAll('*') : []) {
      if (!el.matches(CONTROLS) && !(el instanceof SVGElement) && row.every(({ el: control }) => el.contains(control)) && boxOf(el).width >= rect.width * 0.7) found.part('bar-in', el);
    }
  } else {
    const isFirst = start.length > 0 && start.every(({ el }) => single.contains(el)) && end.every(({ el }) => second.contains(el));
    const isLast = start.length > 0 && start.every(({ el }) => second.contains(el)) && end.every(({ el }) => single.contains(el));
    if (end.length === 0 || (!isFirst && !isLast)) return false;
    found.part('bar-start', isFirst ? single : second);
    found.part('bar-end', isFirst ? second : single);
  }

  const last = end.at(-1);
  const hasSend = row.some(({ el }) => ['accent'].some((part) => [el, ...el.querySelectorAll('*')].some((node) => found.parts[part]?.has(node))) ||
    [...el.querySelectorAll('svg')].some((icon) => found.parts['ic-send']?.has(icon) || found.parts['ic-stop']?.has(icon)));
  const isRest = !hasSend && (!last || isEmpty(input));
  if (isRest) found.part('rest', box);

  const head = start.length > 0 ? quantize(7 + spanOf(start) + 4) : 24;
  const tail = quantize(7 + spanOf(end) + (isRest ? 44 : 0) + 8);
  plans.set(box, { input, head, tail, locked: isLocked });
  const mode = decide(box);
  show(box, mode);
  found.part(mode, box);
  if (!anchors.has(box) && view.getComputedStyle(box).position === 'static') anchors.add(box);
  if (anchors.has(box)) found.part('anchor', box);
  found.part('editor', editor);
  found.part(`head-${head}`, editor);
  found.part(`tail-${tail}`, editor);
  for (const el of outer) found.part('flat', el);
  for (const el of [...inner, ...(editor === input ? [] : [input])]) found.part('flat-in', el);
  widen(scene, box);
  watch(box, input);
  return true;
}

export function markRound({ found }: Scene, box: Element): void {
  for (const control of box.querySelectorAll(CONTROLS)) {
    const own = boxOf(control);
    const isRound = own.width >= 24 && own.width <= 56 && own.height >= 24 && own.height <= 56 && near(own.width, own.height, 14);
    if (!isRound || !control.querySelector('svg') || control.parentElement?.closest(CONTROLS)) continue;
    found.part('round', control);
    for (const el of control.querySelectorAll('div, span')) {
      const layer = boxOf(el);
      if (near(layer.width, own.width, 2) && near(layer.height, own.height, 2)) found.part('round', el);
    }
  }
}
