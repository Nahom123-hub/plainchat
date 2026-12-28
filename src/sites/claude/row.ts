import { PART_ATTR } from '../../core/tagger';
import type { Dock } from './composer';
import { isFilled, lookAt, paintNow } from './look';
import { nameOf } from './icons';
import { boxOf, chain, CONTROLS, isTextLeaf, near, type Scene } from './scene';

export type Mode = 'one' | 'two';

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
const STEP = 12;
const LIMIT = 420;
const SLACK = 24;
const modes = new WeakMap<Element, Mode>();
export const plans = new WeakMap<Element, Plan>();
const watched = new WeakMap<Element, Element>();

function textBlocks(input: Element): Element[] {
  const blocks = [...input.children].filter((el) => !el.matches('br, span, strong, em, a, code, b, i'));
  return blocks.length > 0 ? blocks : [input];
}

export function measureText(input: Element): { width: number; lines: number } {
  const doc = input.ownerDocument;
  const blocks = textBlocks(input);
  let width = 0;
  for (const block of blocks) {
    const range = doc.createRange();
    range.selectNodeContents(block);
    for (const rect of range.getClientRects()) width = Math.max(width, rect.width);
  }
  const [first] = blocks;
  const last = blocks.at(-1);
  if (!first || !last || first === input) {
    const range = doc.createRange();
    range.selectNodeContents(input);
    return { width, lines: Math.max(1, Math.round(range.getBoundingClientRect().height / 24)) };
  }
  const style = (doc.defaultView ?? window).getComputedStyle(first);
  const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 24;
  if (blocks.length === 1 && width === 0 && first.querySelectorAll('br').length < 2) return { width: 0, lines: 1 };
  return { width, lines: Math.max(blocks.length, Math.round((boxOf(last).bottom - boxOf(first).top) / line)) };
}


export function decide(box: Element): Mode {
  const plan = plans.get(box);
  if (!plan) return 'two';
  const was = modes.get(box);
  const room = boxOf(box).width - 4 - plan.head - plan.tail;
  if (was !== undefined && (plan.locked || room < 160 || (plan.input.textContent?.length ?? 0) * 2 > room)) {
    modes.set(box, 'two');
    return 'two';
  }
  const { width, lines } = measureText(plan.input);
  const isTight = width > room - (was === 'two' ? SLACK : 0);
  const mode: Mode = plan.locked || room < 160 || isTight || (lines > 1 && !(was === undefined && width === 0)) ? 'two' : 'one';
  modes.set(box, mode);
  return mode;
}

export function show(box: Element, mode: Mode): void {
  const parts = box.getAttribute(PART_ATTR)?.split(' ') ?? [];
  const now = parts.find((part) => part === 'one' || part === 'two');
  if (now && now !== mode) box.setAttribute(PART_ATTR, parts.map((part) => (part === now ? mode : part)).join(' '));
}

function swapPart(el: Element, drop: readonly string[], add: readonly string[]): void {
  const parts = (el.getAttribute(PART_ATTR)?.split(' ') ?? []).filter((part) => !drop.includes(part) && !add.includes(part));
  el.setAttribute(PART_ATTR, [...parts, ...add].join(' '));
}

function wake(box: Element): void {
  const isResting = box.getAttribute(PART_ATTR)?.split(' ').includes('rest');
  if (!isResting) return;
  const last = [...box.querySelectorAll(CONTROLS)].filter((el) => {
    const own = boxOf(el);
    return own.width >= 26 && own.height <= 44 && near(own.width, own.height, 6);
  }).at(-1);
  if (!last) return;
  const paint = [last, ...last.children].filter((el) => !(el instanceof SVGElement)).map(paintNow).find((own) => isFilled(own));
  const name = nameOf(last);
  if (name !== 'send' && !(paint && (paint.chroma >= 60 || Math.abs(paint.light - (lookAt(box)?.light ?? paint.light)) >= 0.4) && !last.matches(':hover'))) return;
  if (name === null && !last.getAttribute(PART_ATTR)?.includes('dock-icon') && last.hasAttribute('aria-haspopup')) return;
  swapPart(box, ['rest'], []);
  swapPart(last, ['voice'], ['dock-icon', 'send']);
  const [icon, more] = last.querySelectorAll('svg');
  if (icon && !more && name !== 'stop') swapPart(icon, ['ic-voice'], ['ic', 'ic-send']);
}

function handOver(records: readonly MutationRecord[]): void {
  const gone = records.flatMap(({ target, removedNodes }) =>
    [...removedNodes]
      .filter((el): el is Element => el instanceof Element && !el.isConnected && /(^| )bar-(start|end)( |$)/.test(el.getAttribute(PART_ATTR) ?? ''))
      .map((el) => ({ el, target })));
  for (const { el, target } of gone) {
    const next = records
      .filter((record) => record.target === target)
      .flatMap(({ addedNodes }) => [...addedNodes])
      .find((node): node is Element => node instanceof Element && node.isConnected && !/(^| )bar-/.test(node.getAttribute(PART_ATTR) ?? '') && (node.matches(CONTROLS) || node.querySelector(CONTROLS) !== null));
    if (!next) continue;
    const parts = (el.getAttribute(PART_ATTR) ?? '').split(' ').filter((part) => /^(bar-|off-)/.test(part) || (part === 'dock-icon' && next.matches(CONTROLS)));
    next.setAttribute(PART_ATTR, [...new Set([...(next.getAttribute(PART_ATTR)?.split(' ') ?? []), ...parts])].join(' '));
  }
}

function watch(box: Element, input: Element): void {
  if (watched.get(box) === input) return;
  watched.set(box, input);
  const doc = box.ownerDocument;
  let width = boxOf(box).width;
  const sync = (): void => {
    if (!box.isConnected || watched.get(box) !== input || !doc.documentElement.hasAttribute(ROOT_ATTR)) {
      edits.disconnect();
      swaps.disconnect();
      sizes.disconnect();
      if (watched.get(box) === input) watched.delete(box);
      return;
    }
    if (box.hasAttribute(PART_ATTR)) show(box, decide(box));
  };
  let syncFrame = 0;
  const edits = new MutationObserver(() => {
    if (syncFrame !== 0) return;
    syncFrame = (doc.defaultView ?? window).requestAnimationFrame(() => {
      syncFrame = 0;
      sync();
    });
  });
  const sizes = new ResizeObserver(() => {
    const next = boxOf(box).width;
    if (near(next, width, 0.5)) return;
    width = next;
    sync();
  });
  const swaps = new MutationObserver((records) => {
    handOver(records);
    if (records.some(({ target }) => !input.contains(target))) wake(box);
  });
  swaps.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-label'] });
  edits.observe(input, { childList: true, characterData: true, subtree: true });
  sizes.observe(box);
}

function spanOf(items: readonly Item[]): number {
  let total = 0;
  items.forEach(({ box }, index) => {
    const before = items[index - 1];
    const isRound = near(box.width, box.height, 6);
    total += (isRound ? 36 : box.width) + (before ? Math.max(0, Math.min(16, box.left - before.box.right)) : 0);
  });
  return total;
}

function quantize(value: number): number {
  return Math.min(LIMIT, Math.ceil(value / STEP) * STEP);
}

export const broken = new WeakSet<Element>();
const OFF_STEP = 4;
const MAX_OFF = 240;
const SEATED = '[data-pc-part~="bar-start"], [data-pc-part~="bar-end"]';

export function seatNew(box: Element, controls: readonly { readonly el: Element; box: DOMRect }[]): void {
  let before: { box: DOMRect } | null = null;
  for (const item of controls) {
    const seat = item.el.closest(SEATED);
    if (!(seat && box.contains(seat)) && before) {
      const { right, top, height } = before.box;
      item.box = new DOMRect(right + 0.1, top + (height - item.box.height) / 2, item.box.width, item.box.height);
    } else if (!seat) continue;
    before = item;
  }
}

function placeEach({ found }: Pick<Scene, 'found'>, box: Element, input: Element, start: readonly Item[], end: readonly Item[], isRtl: boolean): [number, number] | null {
  const mixed = new Set<Element>();
  const place = (items: readonly Item[], others: readonly Item[], name: 'bar-start' | 'bar-end'): number | null => {
    const isFromLeft = (name === 'bar-start') !== isRtl;
    const pieces = new Map<Element, Item[]>();
    for (const item of [...items].sort((a, b) => (isFromLeft ? a.box.left - b.box.left : b.box.right - a.box.right))) {
      let top = item.el;
      let up = item.el.parentElement;
      for (; up && up !== box && !up.contains(input) && !others.some(({ el }) => up?.contains(el)); up = up.parentElement) top = up;
      for (; up && up !== box && !up.contains(input); up = up.parentElement) mixed.add(up);
      pieces.set(top, [...(pieces.get(top) ?? []), item]);
    }
    const gap = name === 'bar-end' ? 8 : 4;
    let offset = 0;
    for (const [el, own] of pieces) {
      if (boxOf(el).height > 64) return null;
      const step = Math.ceil(offset / OFF_STEP) * OFF_STEP;
      if (step > MAX_OFF) return null;
      found.part(name, el);
      if (step > 0) found.part(`off-${step}`, el);
      offset = step + spanOf([...own].sort((a, b) => a.box.left - b.box.left)) + gap;
    }
    return Math.max(0, offset - gap);
  };
  const first = place(start, end, 'bar-start');
  const last = place(end, start, 'bar-end');
  if (first === null || last === null) return null;
  for (const el of mixed) found.part('flat-bar', el);
  return [first, last];
}

export function shapeDock({ doc, found }: Scene, { box, input }: Dock, row: readonly Item[], voice: Element | null): boolean {
  const view = doc.defaultView ?? window;
  const rect = boxOf(box);
  if (row.length === 0 || box.contains(doc.activeElement) && doc.activeElement !== input && !input.contains(doc.activeElement) && doc.activeElement?.matches('input, textarea')) return false;

  const groups: Element[] = [];
  for (const { el } of row) {
    let top = el;
    for (let up = el.parentElement; up && up !== box && !up.contains(input); up = up.parentElement) top = up;
    if (!groups.includes(top)) groups.push(top);
  }
  let editor: Element = input;
  for (let up = input.parentElement; up && up !== box && !groups.some((group) => up?.contains(group)); up = up.parentElement) editor = up;

  const path = chain(input);
  const outer = path.slice(path.indexOf(editor) + 1, path.indexOf(box));
  const inner = editor === input ? [] : path.slice(0, path.indexOf(editor));
  const extras: Element[] = [];
  for (const el of [...inner, ...(editor === input ? [] : [editor]), ...outer, box]) {
    for (const child of el.children) {
      if (child === input || child.contains(input) || groups.some((group) => child === group || child.contains(group))) continue;
      const own = boxOf(child);
      if (own.height < 4 || own.width < 4) continue;
      const style = view.getComputedStyle(child);
      if (/absolute|fixed/.test(style.position)) {
        if (isTextLeaf(child)) found.part('hint', child);
        continue;
      }
      if (style.visibility === 'hidden') continue;
      extras.push(child);
      if (el === box || outer.includes(el)) found.part('extra', child);
    }
  }

  const middle = (rect.left + rect.right) / 2;
  const items = [...row].sort((a, b) => a.box.left - b.box.left);
  const isRtl = view.getComputedStyle(box).direction === 'rtl';
  const leftItems = items.filter(({ box: own }) => (own.left + own.right) / 2 < middle);
  const rightItems = items.filter(({ box: own }) => (own.left + own.right) / 2 >= middle);
  const [start, end] = isRtl ? [rightItems, leftItems] : [leftItems, rightItems];
  if (end.length === 0) return false;
  const [single, second] = groups;
  const isWide = groups.length === 1 && single !== undefined && boxOf(single).width >= rect.width * 0.7;
  const isPair = groups.length === 2 && [single, second].every((group) => [start, end].some((side) => side.length > 0 && side.every(({ el }) => group?.contains(el))));
  const isSimple = groups.every((el) => boxOf(el).height <= 64) && (isWide || isPair || (groups.length === 1 && start.length === 0)) && !broken.has(box);
  let startSpan = spanOf(start);
  let endSpan = spanOf(end);
  if (!isSimple) {
    const spans = placeEach({ found }, box, input, start, end, isRtl);
    if (!spans) return false;
    broken.add(box);
    [startSpan, endSpan] = spans;
    for (const el of outer) found.part('column', el);
    if (/grid|flex/.test(view.getComputedStyle(box).display)) found.part('column', box);
  } else if (groups.length === 1 && single) {
    found.part(isWide ? 'bar' : 'bar-end', single);
    for (const el of single.querySelectorAll('*')) {
      if (!el.matches(CONTROLS) && !(el instanceof SVGElement) && row.every(({ el: control }) => el.contains(control))) found.part('bar-in', el);
    }
  } else if (single && second) {
    const isFirst = start.every(({ el }) => single.contains(el));
    found.part('bar-start', isFirst ? single : second);
    found.part('bar-end', isFirst ? second : single);
  }

  const head = start.length > 0 ? quantize(7 + startSpan + 4) : 24;
  const tail = quantize(7 + endSpan + 8 + (voice ? 44 : 0));
  plans.set(box, { input, head, tail, locked: extras.length > 0 });
  const mode = decide(box);
  show(box, mode);
  found.part(mode, box);
  if (voice) found.part('rest', box);
  if (view.getComputedStyle(box).position === 'static') anchors.add(box);
  if (anchors.has(box)) found.part('anchor', box);
  found.part('editor', editor);
  found.part(`head-${head}`, editor);
  found.part(`tail-${tail}`, editor);
  for (const el of outer) found.part('flat', el);
  for (const el of [...inner, ...(editor === input ? [] : [input])]) found.part('flat-in', el);
  for (const child of (outer[0] ?? box).children) if (groups.includes(child) && (child.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) found.part('bar-late', child);
  watch(box, input);
  return true;
}

const anchors = new WeakSet<Element>();
