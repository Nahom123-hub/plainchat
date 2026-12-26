import { PART_ATTR } from '../../core/tagger';
import { boxOf, chain, CONTROLS, near, type Scene } from './scene';

type Mode = 'one' | 'two';
type Side = 'start' | 'end';

interface Item {
  readonly el: Element;
  readonly box: DOMRect;
}

interface Cell {
  readonly el: Element;
  readonly control: Element;
  readonly side: Side;
  readonly at: number;
  readonly isRound: boolean;
}

interface Plan {
  readonly box: Element;
  readonly input: Element;
  readonly editor: Element;
  readonly cells: readonly Cell[];
  readonly extras: readonly Element[];
  readonly head: number;
  readonly tail: number;
  readonly isRest: boolean;
  readonly key: string;
}

interface Fault {
  readonly level: number;
  readonly until: number;
}

const ROOT_ATTR = 'data-plainchat';
const FREE_ATTR = 'data-plainchat-free';
const LINE = 24;
const SIZE = 36;
const INSET = 8;
const START_STEP = 40;
const END_STEP = 44;
const PAD_STEP = 12;
const MAX_CELLS = 5;
const SLACK = 24;
const RETRY_MS = 4000;
const VIVID = 90;
const POPUPS = '[role="menu"], [role="dialog"], [role="listbox"], [role="tooltip"]';

const modes = new WeakMap<Element, Mode>();
const plans = new WeakMap<Element, Plan>();
const watched = new WeakMap<Element, Element>();
const wraps = new WeakMap<Element, number>();
const anchors = new WeakSet<Element>();
const capped = new WeakSet<Element>();
const refused = new WeakSet<Element>();
const centres = new WeakMap<Element, number>();
const faults = new WeakMap<Element, Map<string, Fault>>();
const current = new WeakMap<Document, Plan>();

const partsOf = (el: Element): readonly string[] => el.getAttribute(PART_ATTR)?.split(' ') ?? [];
const viewOf = (el: Element): Window => el.ownerDocument.defaultView ?? window;

function measure(input: Element): { width: number; lines: number; first: DOMRect | null } {
  const doc = input.ownerDocument;
  const range = doc.createRange();
  const walker = doc.createTreeWalker(input, NodeFilter.SHOW_TEXT);
  const blocks = Math.max(1, [...input.children].filter((el) => el.matches('p, div, li')).length);
  let first: DOMRect | null = null;
  let width = 0;
  let top = Infinity;
  let bottom = -Infinity;
  for (let steps = 0; steps < 400 && walker.nextNode(); steps++) {
    range.selectNodeContents(walker.currentNode);
    for (const rect of range.getClientRects()) {
      if (rect.width === 0) continue;
      first ??= rect;
      width = Math.max(width, rect.width);
      top = Math.min(top, rect.top);
      bottom = Math.max(bottom, rect.bottom);
    }
  }
  return { width, lines: first ? Math.max(blocks, Math.round((bottom - top) / LINE)) : blocks, first };
}

function isEmpty(input: Element): boolean {
  return input instanceof HTMLTextAreaElement ? input.textLength === 0 : measure(input).width === 0;
}

function overflows(area: HTMLTextAreaElement): boolean {
  const style = viewOf(area).getComputedStyle(area);
  const inner = area.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  return inner >= (parseFloat(style.lineHeight) || LINE) * 1.6;
}

function decideArea(area: HTMLTextAreaElement, was: Mode | undefined): Mode {
  const size = area.textLength;
  if (size === 0) return 'one';
  if (was === 'two') return size < (wraps.get(area) ?? 0) - 2 ? 'one' : 'two';
  if (!overflows(area)) return 'one';
  wraps.set(area, size);
  return 'two';
}

function levelOf({ box, key }: Plan): number {
  const fault = faults.get(box)?.get(key);
  return fault && fault.until > viewOf(box).performance.now() ? fault.level : 0;
}

function decide(plan: Plan): Mode {
  const { box, input, extras, head, tail } = plan;
  const was = modes.get(box);
  const room = boxOf(box).width - 2 - head - tail;
  let mode: Mode;
  if (extras.length > 0 || room < 160 || levelOf(plan) > 0) mode = 'two';
  else if (input instanceof HTMLTextAreaElement) mode = decideArea(input, was);
  else {
    const { width, lines } = measure(input);
    mode = lines > 1 || width > room - (was === 'two' ? SLACK : 0) ? 'two' : 'one';
  }
  modes.set(box, mode);
  return mode;
}

function show(box: Element, mode: Mode): void {
  const parts = partsOf(box);
  const now = parts.find((part) => part === 'one' || part === 'two');
  if (now && now !== mode) box.setAttribute(PART_ATTR, parts.map((part) => (part === now ? mode : part)).join(' '));
}

function sync(plan: Plan): void {
  if (!partsOf(plan.box).some((part) => part === 'one' || part === 'two')) return;
  const mode = decide(plan);
  show(plan.box, mode);
  if (mode === 'one' && plan.input instanceof HTMLTextAreaElement && overflows(plan.input)) {
    wraps.set(plan.input, plan.input.textLength);
    modes.set(plan.box, 'two');
    show(plan.box, 'two');
  }
}

function watch(box: Element, input: Element): void {
  if (watched.get(box) === input) return;
  watched.set(box, input);
  const doc = box.ownerDocument;
  let width = boxOf(box).width;
  const update = (): void => {
    if (!box.isConnected || watched.get(box) !== input || !doc.documentElement.hasAttribute(ROOT_ATTR)) {
      edits.disconnect();
      sizes.disconnect();
      input.removeEventListener('input', update);
      if (watched.get(box) === input) watched.delete(box);
      return;
    }
    const plan = plans.get(box);
    if (plan) sync(plan);
  };
  const edits = new MutationObserver(update);
  const sizes = new ResizeObserver(() => {
    const next = boxOf(box).width;
    if (near(next, width, 0.5)) return;
    width = next;
    update();
  });
  if (!(input instanceof HTMLTextAreaElement)) edits.observe(input, { childList: true, characterData: true, subtree: true });
  input.addEventListener('input', update);
  sizes.observe(box);
}

function widen({ doc, found }: Scene, box: Element): void {
  const view = doc.defaultView ?? window;
  const rect = boxOf(box);
  const centre = (rect.left + rect.right) / 2;
  if (partsOf(box).includes('wide')) {
    if (near(centre, centres.get(box) ?? centre, 1.5) && near(rect.width, 768, 1.5)) found.part('wide', box);
    else refused.add(box);
    return;
  }
  if (refused.has(box) || rect.width < 728 || rect.width >= 767) return;
  const extra = (768 - rect.width) / 2;
  const parent = box.parentElement;
  const isTight = chain(box).some((el) => {
    const own = boxOf(el);
    return view.getComputedStyle(el).overflowX !== 'visible' && (own.left > rect.left - extra || own.right < rect.right + extra);
  });
  if (!parent || isTight || !near(boxOf(parent).width, rect.width, 1) || rect.left - extra < 72 || rect.right + extra > view.innerWidth - 8) return;
  centres.set(box, centre);
  found.part('wide', box);
}

interface End {
  opacity?: number;
  scale?: number;
}

const scaleOf = (transform: string): number | undefined => {
  const first = /^(?:matrix|scale)(?:3d)?\(([-\d.e]+)/.exec(transform)?.[1];
  return first === undefined ? undefined : Math.abs(Number(first));
};

function endsIn(box: Element): Map<Element, End> {
  const ends = new Map<Element, End>();
  for (const animation of box.getAnimations({ subtree: true })) {
    const { effect } = animation;
    if (!(effect instanceof KeyframeEffect) || !effect.target || effect.pseudoElement || effect.getTiming().iterations === Infinity) continue;
    const last = effect.getKeyframes().at(-1);
    const end = ends.get(effect.target) ?? {};
    if (last?.['opacity'] !== undefined) end.opacity = Number(last['opacity']);
    if (typeof last?.['transform'] === 'string') end.scale = scaleOf(last['transform']) ?? 1;
    ends.set(effect.target, end);
  }
  return ends;
}

function isSeen(el: Element, box: Element, ends: ReadonlyMap<Element, End>): boolean {
  if (!el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true } as CheckVisibilityOptions)) return false;
  for (let up: Element | null = el; up && up !== box; up = up.parentElement) {
    const { transform, scale, opacity } = viewOf(el).getComputedStyle(up);
    const end = ends.get(up);
    if ((end?.opacity ?? Number(opacity)) < 0.1) return false;
    if ((end?.scale ?? scaleOf(transform) ?? 1) < 0.3 || (scale !== 'none' && Number(scale.split(' ')[0]) < 0.3)) return false;
  }
  return true;
}

interface Native {
  readonly rect: DOMRect;
  readonly controls: readonly Item[];
  readonly unseen: readonly Element[];
  readonly row: readonly Item[];
  readonly cells: ReadonlyMap<Element, Element>;
  readonly editor: Element;
  readonly holders: ReadonlySet<Element>;
  readonly extras: readonly Element[];
}

function nativeBox(el: Element): DOMRect {
  const own = boxOf(el);
  if (!(el instanceof HTMLElement) || el.offsetWidth === 0) return own;
  const x = (own.left + own.right) / 2;
  const y = (own.top + own.bottom) / 2;
  return new DOMRect(x - el.offsetWidth / 2, y - el.offsetHeight / 2, el.offsetWidth, el.offsetHeight);
}

function readNative({ look, found }: Scene, box: Element, input: Element): Native {
  box.setAttribute(FREE_ATTR, '');
  try {
    const rect = boxOf(box);
    const inputBox = boxOf(input);
    const ends = endsIn(box);
    const all = [...box.querySelectorAll(CONTROLS)].filter((el) => !el.parentElement?.closest(CONTROLS) && !el.closest(POPUPS));
    const unseen = all.filter((el) => !isSeen(el, box, ends));
    const controls = all.filter((el) => !unseen.includes(el)).map((el) => ({ el, box: nativeBox(el) }))
      .filter(({ box: own }) => own.width >= 12 && own.height >= 12);
    const row = controls.filter(({ box: own }) => own.height <= 56 && own.bottom > inputBox.bottom - 12 && own.bottom > rect.bottom - 76);
    const cells = new Map(row.map((item) => [item.el, cellOf(item.el, box, input, row)]));
    const tops = [...cells.values()];

    let editor: Element = input;
    for (let up = input.parentElement; up && up !== box && !tops.some((cell) => up?.contains(cell)); up = up.parentElement) editor = up;
    const path = chain(input);
    const outer = editor === input ? path.slice(0, path.indexOf(box)) : path.slice(path.indexOf(editor) + 1, path.indexOf(box));
    const holders = new Set([...outer, ...tops.flatMap((cell) => between(box, cell))]);

    const extras: Element[] = [];
    for (const el of [box, ...holders]) {
      for (const child of el.children) {
        if (child.contains(input) || holders.has(child) || tops.some((cell) => child === cell || child.contains(cell))) continue;
        const own = boxOf(child);
        if (own.height < 4 || own.width < 4 || child.childNodes.length === 0 || !isSeen(child, box, ends)) continue;
        if (/absolute|fixed/.test(look(child)?.position ?? 'static') || found.parts['bare']?.has(child)) continue;
        extras.push(child);
      }
    }
    return { rect, controls, unseen, row, cells, editor, holders, extras };
  } finally {
    box.removeAttribute(FREE_ATTR);
  }
}

interface Memory {
  readonly input: Element;
  readonly watcher: MutationObserver;
  readonly key: string;
  readonly native: Native;
  isStale: boolean;
}

const memories = new WeakMap<Element, Memory>();
const LOOKS = ['class', 'style', 'hidden', 'disabled', 'aria-label', 'aria-hidden', 'aria-disabled'];

function recall(scene: Scene, box: Element, input: Element): Native {
  const { doc } = scene;
  const key = `${viewOf(box).innerWidth}|${doc.styleSheets.length}|${doc.documentElement.className}`;
  const known = memories.get(box);
  const isMoving = box.getAnimations({ subtree: true }).some(({ playState }) => playState === 'running');
  if (known && known.input === input && known.key === key && !known.isStale && !isMoving && known.watcher.takeRecords().length === 0) return known.native;
  known?.watcher.disconnect();
  const native = readNative(scene, box, input);
  const memory: Memory = {
    input, key, native, isStale: isMoving,
    watcher: new MutationObserver(() => {
      memory.isStale = true;
    }),
  };
  memory.watcher.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: LOOKS });
  memories.set(box, memory);
  return native;
}

function cellOf(control: Element, box: Element, input: Element, row: readonly Item[]): Element {
  let cell = control;
  for (let up = control.parentElement; up && up !== box && !up.contains(input); up = up.parentElement) {
    const own = boxOf(up);
    if (own.width > 120 || own.height > 72 || row.some(({ el }) => el !== control && up?.contains(el))) break;
    cell = up;
  }
  return cell;
}

const between = (outer: Element, inner: Element): Element[] => chain(inner).slice(0, chain(inner).indexOf(outer));

function clearFill({ found, look }: Scene, el: Element): void {
  const own = look(el);
  if (!own) return;
  if (own.alpha > 0.01 || own.edge || own.fade || own.sheet) found.part('bare', el);
  if (own.before) found.part('bare-before', el);
  if (own.after) found.part('bare-after', el);
}

function clearControl(scene: Scene, cell: Element, control: Element): void {
  const { found } = scene;
  found.region('iconButton', control);
  for (const el of [cell, ...(cell === control ? [] : between(cell, control)), ...control.querySelectorAll('div, span')]) {
    if (el === control) continue;
    found.regions.iconButton?.delete(el);
    clearFill(scene, el);
  }
  const own = scene.look(control);
  if (own?.before) found.part('bare-before', control);
  if (own?.after) found.part('bare-after', control);
}

export function clearFades({ found, look }: Scene, box: Element, input: Element, controls: readonly Item[]): void {
  for (const el of [input, ...chain(input)]) {
    found.part('unfade', el);
    if (el === box) break;
    const own = look(el);
    if (own?.before?.fade) found.part('bare-before', el);
    if (own?.after?.fade) found.part('bare-after', el);
  }
  for (const el of [...box.querySelectorAll('div, span')].slice(0, 120)) {
    if (el.contains(input) || controls.some(({ el: control }) => control.contains(el) || el.contains(control)) || el.closest(CONTROLS) || el.closest(POPUPS)) continue;
    const own = look(el);
    if (own?.fade) found.part('bare', el);
    if (own?.before?.fade) found.part('bare-before', el);
    if (own?.after?.fade) found.part('bare-after', el);
  }
}

export function shapeRow(scene: Scene, box: Element, input: Element): void {
  const { doc, found, look } = scene;
  current.delete(doc);
  const { rect, controls, unseen, row, cells: cellsBy, editor, holders, extras } = recall(scene, box, input);
  clearFades(scene, box, input, controls);

  for (const { el } of row) {
    const vivid = [el, ...el.querySelectorAll('div, span')].find((node) => {
      const own = look(node);
      return own !== null && own.alpha >= 0.5 && own.chroma >= VIVID;
    });
    if (vivid) {
      found.part('accent', vivid);
      found.regions.iconButton?.delete(vivid);
    }
  }
  const isAccent = (el: Element): boolean => [el, ...el.querySelectorAll('*')].some((node) => found.parts['accent']?.has(node));
  const isSend = (el: Element): boolean =>
    isAccent(el) || [...el.querySelectorAll('svg')].some((icon) => found.parts['ic-send']?.has(icon) || found.parts['ic-stop']?.has(icon));
    const middle = (rect.left + rect.right) / 2;
  const left = (a: Item, b: Item): number => a.box.left - b.box.left;
  const start = row.filter(({ el, box: own }) => !isSend(el) && (own.left + own.right) / 2 < middle).sort(left);
  const end = row.filter((item) => !start.includes(item)).sort((a, b) => Number(isSend(b.el)) - Number(isSend(a.el)) || -left(a, b));
  const isRound = ({ box: own }: Item): boolean => own.width >= 20 && own.width <= 60 && near(own.width, own.height, 16);

  for (const item of row) {
    const cell = cellsBy.get(item.el);
    if (cell && isRound(item) && item.el.querySelector('svg') && !isAccent(item.el)) clearControl(scene, cell, item.el);
  }

  const active = doc.activeElement;
  const isForeign = active !== null && active !== input && box.contains(active) && active.matches('input, textarea');
  const isWideLast = (items: readonly Item[]): boolean => items.every((item, index) => isRound(item) || (index === items.length - 1 && item.box.width <= 200));
  if (isForeign || row.length === 0 || start.length > MAX_CELLS || end.length >= MAX_CELLS || !isWideLast(start) || !isWideLast(end) ||
    viewOf(box).getComputedStyle(box).direction === 'rtl') return;

  if (controls.some(({ el }) => editor.contains(el))) return;
  const path = chain(input);
  const inner = editor === input ? [] : path.slice(0, path.indexOf(editor));

  const isRest = !end.some(({ el }) => isSend(el)) && (end.length === 0 || isEmpty(input));
  const pill = (items: readonly Item[]): number => {
    const last = items.at(-1);
    return last && !isRound(last) ? Math.ceil((last.box.width - SIZE) / PAD_STEP) : 0;
  };
  const endCount = end.length + (isRest ? 1 : 0);
  const head = start.length > 0 ? 10 + START_STEP * start.length + pill(start) * PAD_STEP : 24;
  const tail = INSET + END_STEP * endCount + pill(end) * PAD_STEP;
  const describe = (items: readonly Item[], side: Side): Cell[] => items.map((item, index) => ({
    el: cellsBy.get(item.el) ?? item.el, control: item.el, side, at: index + (side === 'end' && isRest ? 1 : 0), isRound: isRound(item),
  }));
  const plan: Plan = {
    box, input, editor, extras, head, tail, isRest,
    cells: [...describe(start, 'start'), ...describe(end, 'end')],
    key: [start.length, end.length, extras.length, isRest, Math.round(rect.width / 40), input.localName].join('|'),
  };
  plans.set(box, plan);
  if (levelOf(plan) > 1) return;
  current.set(doc, plan);

  const mode = decide(plan);
  show(box, mode);
  found.part(mode, box);
  if (isRest) found.part('rest', box);
  if (!anchors.has(box) && viewOf(box).getComputedStyle(box).position === 'static') anchors.add(box);
  if (anchors.has(box)) found.part('anchor', box);
  for (const el of unseen) if (partsOf(el).some((part) => part === 'round' || part === 'cell-wide' || part === 'gone')) found.part('gone', el);
  for (const el of holders) found.part('flat', el);
  for (const el of extras) found.part('extra', el);
  for (const { el, control, side, at, isRound: isSmall } of plan.cells) {
    found.part('cell', el);
    found.part(`cell-${side}`, el);
    found.part(`at-${at}`, el);
    if (!isSmall) found.part('cell-wide', el);
    if (!isSmall || el === control) continue;
    for (const layer of between(el, control)) found.part('cell-in', layer);
    found.part('cell-in', control);
  }
  for (const { control, isRound: isSmall } of plan.cells) if (isSmall) found.part('round', control);

  found.part('editor', editor);
  found.part(`heads-${start.length}`, editor);
  found.part(`tails-${endCount}`, editor);
  if (pill(start) > 0) found.part(`head-pad-${pill(start)}`, editor);
  if (pill(end) > 0) found.part(`tail-pad-${pill(end)}`, editor);
  if (capped.has(box)) found.part('cap', editor);
  const isOver = editor !== input && /absolute|fixed/.test(look(input)?.position ?? 'static');
  const stack = input.parentElement;
  if (editor !== input) {
    for (const el of inner) found.part('flat-in', el);
    found.part(isOver ? 'over' : 'flat-in', input);
    if (stack) found.part(stack === editor ? 'stack-editor' : 'stack', stack);
  }
  for (const el of editor === input ? [] : [input, ...inner]) {
    for (const child of el.parentElement?.children ?? []) {
      if (child === el || child.contains(input)) continue;
      const own = look(child);
      const style = viewOf(child).getComputedStyle(child);
      if (style.display === 'none') continue;
      const isOut = /absolute|fixed/.test(own?.position ?? 'static');
      if (isOut) found.part('ghost', child);
      else if (style.visibility === 'hidden' || style.opacity === '0') found.part(isOver ? 'flat-in' : 'mirror', child);
      else if (boxOf(child).height >= 4) found.part('ghost', child);
    }
  }
  widen(scene, box);
  watch(box, input);
}

function isTidy(plan: Plan, mode: Mode): boolean {
  const { box, input, editor, cells, extras, head, isRest } = plan;
  const doc = box.ownerDocument;
  const rect = boxOf(box);
  if (rect.width === 0 || !box.isConnected) return true;
  const line = rect.bottom - INSET - SIZE / 2;
  if (mode === 'one' && (rect.height < 50 || rect.height > 56 || !near((rect.top + rect.bottom) / 2, line, 2))) return false;

  for (const { control, side, at, isRound } of cells) {
    const own = boxOf(control);
    const middle = (own.left + own.right) / 2;
    if (!near((own.top + own.bottom) / 2, line, 2) || own.left < rect.left || own.right > rect.right || own.top < rect.top) return false;
    if (!isRound) continue;
    const wanted = side === 'start' ? rect.left + INSET + SIZE / 2 + START_STEP * at : rect.right - INSET - SIZE / 2 - END_STEP * at;
    if (!near(own.width, SIZE, 2) || !near(own.height, SIZE, 2) || !near(middle, wanted, 2)) return false;
  }
  if (isRest && cells.some(({ side, at }) => side === 'end' && at === 0)) return false;

  const style = viewOf(input).getComputedStyle(input);
  const own = boxOf(input);
  const text = {
    left: own.left + input.clientLeft + parseFloat(style.paddingLeft) + parseFloat(style.textIndent),
    top: own.top + input.clientTop + parseFloat(style.paddingTop),
    bottom: own.bottom - input.clientTop - parseFloat(style.paddingBottom),
  };
  const first = input instanceof HTMLTextAreaElement ? null : measure(input).first;
  const left = first?.left ?? text.left;
  const lead = mode === 'one' ? 1 + head : 18;
  const frame = boxOf(editor);
  const isScrolled = own.height > frame.height + 2 || [input, ...chain(input)].some((el) => box.contains(el) && el.scrollTop > 0);
  if (!near(left - rect.left, lead, 3) || (!isScrolled && text.top < rect.top + 8)) return false;
  if (mode === 'one') {
    const centre = first ? (first.top + first.bottom) / 2 : (text.top + text.bottom) / 2;
    if (!near(centre, (rect.top + rect.bottom) / 2, 2.5) || text.bottom - text.top > LINE + 6) return false;
    if (input instanceof HTMLTextAreaElement && (overflows(input) || input.scrollTop > 2)) {
      input.scrollTop = 0;
      if (overflows(input)) return false;
    }
  } else {
    if (rect.height > viewOf(box).innerHeight * 0.6 && !capped.has(box)) {
      capped.add(box);
      return false;
    }
    if (text.bottom - text.top < LINE - 2) return false;
    if (frame.bottom > rect.bottom - INSET - SIZE + 4 || frame.top < rect.top - 1) return false;
    if (extras.some((el) => boxOf(el).bottom > frame.top + 4 || boxOf(el).top < rect.top - 1)) return false;
  }
  const hit = doc.elementFromPoint(left + 4, Math.min(text.top + LINE / 2, text.bottom - 2));
  return !hit || !box.contains(hit) || hit === input || input.contains(hit) || hit.contains(input) || !hit.closest(CONTROLS);
}

export function settleRow(doc: Document): boolean {
  const plan = current.get(doc);
  if (!plan) return true;
  const { box, input, key } = plan;
  const mode: Mode = partsOf(box).includes('one') ? 'one' : 'two';
  const wasCapped = capped.has(box);
  if (isTidy(plan, mode)) return true;
  if (capped.has(box) !== wasCapped) return false;
  if (mode === 'one' && input instanceof HTMLTextAreaElement && overflows(input)) {
    wraps.set(input, input.textLength);
    modes.set(box, 'two');
    return false;
  }
  const known = faults.get(box) ?? new Map<string, Fault>();
  known.set(key, { level: mode === 'one' ? 1 : 2, until: viewOf(box).performance.now() + RETRY_MS });
  faults.set(box, known);
  return false;
}
