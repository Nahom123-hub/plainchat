import { noteForm } from '../../core/notes';
import { PART_ATTR } from '../../core/tagger';
import { boxOf, chain, CONTROLS, near, type Scene } from './scene';

type Form = 'one' | 'two' | 'plain';

interface Item {
  readonly el: Element;
  readonly box: DOMRect;
}

interface Shift {
  readonly el: Element;
  readonly x: number;
  readonly y: number;
}

interface Text {
  readonly left: number;
  readonly right: number;
  readonly middle: number;
}

interface Plan {
  readonly box: Element;
  readonly input: Element;
  readonly editor: Element;
  readonly form: Form;
  readonly targets: readonly Shift[];
  readonly isFixed: boolean;
  readonly room: number;
  readonly state: string;
}

const LINE = 24;
const CENTRE = 26;
const TOP_LINE = 30;
const START_STEP = 40;
const END_STEP = 44;
const TEXT_LEFT = 51;
const TEXT_LEFT_TWO = 18;
const SPREAD = 10;
const MAX_CELLS = 5;
const MANY_CHARS = 400;
const VIVID = 90;
const POPUPS = '[role="menu"], [role="dialog"], [role="listbox"], [role="tooltip"]';

const forms = new WeakMap<Element, Form>();
const locked = new WeakSet<Element>();
const anchors = new WeakSet<Element>();
const spreads = new WeakMap<Element, { width: number; spread: number }>();
const broken = new WeakSet<Element>();
const heard = new WeakSet<Element>();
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

function shiftOf(el: Element): { x: number; y: number } {
  const { translate } = viewOf(el).getComputedStyle(el);
  const [x = 0, y = 0] = (translate.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);
  return { x, y };
}

function restOf(el: Element): DOMRect {
  const own = boxOf(el);
  const { x, y } = shiftOf(el);
  return new DOMRect(own.left - x, own.top - y, own.width, own.height);
}

function controlBox(el: Element): DOMRect {
  const own = restOf(el);
  if (!(el instanceof HTMLElement) || el.offsetWidth === 0) return own;
  const x = (own.left + own.right) / 2;
  const y = (own.top + own.bottom) / 2;
  return new DOMRect(x - el.offsetWidth / 2, y - el.offsetHeight / 2, el.offsetWidth, el.offsetHeight);
}

function textOf(input: Element, editor: Element): Text {
  const el = (input instanceof HTMLTextAreaElement ? null : input.querySelector(':scope > p, :scope > div')) ?? input;
  const style = viewOf(el).getComputedStyle(el);
  const own = boxOf(el);
  const moved = shiftOf(editor);
  const line = Math.min(parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4 || LINE, 40);
  return {
    left: own.left - moved.x + el.clientLeft + parseFloat(style.paddingLeft) + parseFloat(style.textIndent),
    right: own.right - moved.x - parseFloat(style.paddingRight),
    middle: own.top - moved.y + el.clientTop + parseFloat(style.paddingTop) + line / 2,
  };
}

function isEmpty(input: Element): boolean {
  return input instanceof HTMLTextAreaElement ? input.textLength === 0 : measure(input).width === 0;
}

function isLong(input: Element, was: Form | undefined, room: number): boolean {
  if (!(input instanceof HTMLTextAreaElement)) {
    const { width, lines } = measure(input);
    return lines > 1 || width > room - (was === 'two' ? LINE : 0);
  }
  listen(input);
  if (input.textLength === 0) {
    broken.delete(input);
    return false;
  }
  return broken.has(input) || !fitsLine(input, was, room);
}

let ruler: CanvasRenderingContext2D | null = null;

function fitsLine(input: HTMLTextAreaElement, was: Form | undefined, room: number): boolean {
  if (input.textLength > MANY_CHARS || input.value.includes('\n')) return false;
  ruler ??= input.ownerDocument.createElement('canvas').getContext('2d');
  if (!ruler) return true;
  const style = viewOf(input).getComputedStyle(input);
  ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const width = ruler.measureText(input.value).width + input.textLength * (parseFloat(style.letterSpacing) || 0);
  const inner = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return width <= Math.min(room, inner) - (was === 'two' ? LINE : 2);
}

export function needsReshape(doc: Document): boolean {
  const plan = current.get(doc);
  if (!plan || plan.form === 'plain' || plan.isFixed || !plan.box.isConnected || !(plan.input instanceof HTMLTextAreaElement)) return false;
  return (isLong(plan.input, plan.form, plan.room) ? 'two' : 'one') !== plan.form;
}

function listen(input: HTMLTextAreaElement): void {
  if (heard.has(input)) return;
  heard.add(input);
  input.addEventListener('input', (event) => {
    const kind = event instanceof InputEvent ? event.inputType : '';
    const line = parseFloat(viewOf(input).getComputedStyle(input).lineHeight) || LINE;
    const isPastedTall = /Paste|Drop|Replacement/.test(kind) && input.scrollHeight >= line * 2.7;
    if (/LineBreak|Paragraph/.test(kind) || isPastedTall) broken.add(input);
  }, true);
}

function spreadOf(box: Element, rect: DOMRect): number {
  const known = spreads.get(box);
  if (known && near(known.width, rect.width, 2)) return known.spread;
  const view = viewOf(box);
  const isTight = chain(box).some((el) => {
    const own = boxOf(el);
    return view.getComputedStyle(el).overflowX !== 'visible' && (own.left > rect.left - SPREAD || own.right < rect.right + SPREAD);
  });
  const isRoomy = rect.width >= 740 && rect.width <= 756 && rect.left >= 82 && rect.right <= view.innerWidth - 18;
  const spread = isRoomy && !isTight ? SPREAD : 0;
  spreads.set(box, { width: rect.width, spread });
  return spread;
}

export function digits({ found }: Scene, el: Element, name: string, value: number): void {
  const size = Math.abs(Math.round(value));
  if (size === 0) return;
  if (value < 0) found.part(`${name}-neg`, el);
  const [hundreds, tens, ones] = [Math.floor(size / 100), Math.floor(size / 10) % 10, size % 10];
  if (hundreds) found.part(`${name}-h${hundreds}`, el);
  if (tens) found.part(`${name}-t${tens}`, el);
  if (ones) found.part(`${name}-o${ones}`, el);
}

function hasNotice(box: Element, rect: DOMRect): boolean {
  for (const el of [box, ...chain(box)]) {
    if (boxOf(el).height > 480) return false;
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
      const own = boxOf(next);
      if (own.height >= 8 && own.top >= rect.bottom - 4 && own.left < rect.right && own.right > rect.left && /\S/.test(next.textContent ?? '')) return true;
    }
  }
  return false;
}

function stateOf(box: Element, input: Element, editor: Element): string {
  const rect = boxOf(box);
  const text = textOf(input, editor);
  const controls = [...box.querySelectorAll(CONTROLS)].filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions));
  return [rect.width, rect.height, text.left - rect.left, text.middle - rect.top, controls.length].map(Math.round).join('|') + isEmpty(input);
}

export function hasMoved(doc: Document): boolean {
  const plan = current.get(doc);
  return plan !== undefined && (!plan.box.isConnected || stateOf(plan.box, plan.input, plan.editor) !== plan.state);
}

export function shapeRow(scene: Scene, box: Element, input: Element): void {
  const { doc, found, look } = scene;
  const rect = boxOf(box);
  const ends = endsIn(box);
  const controls = [...box.querySelectorAll(CONTROLS)]
    .filter((el) => !el.parentElement?.closest(CONTROLS) && !el.closest(POPUPS) && isSeen(el, box, ends))
    .map((el) => ({ el, box: controlBox(el) }))
    .filter(({ box: own }) => own.width >= 12 && own.height >= 12);
  clearFades(scene, box, input, controls);

  let editor: Element = input;
  for (let up = input.parentElement; up && up !== box && !controls.some(({ el }) => up?.contains(el)); up = up.parentElement) editor = up;
  if (isEmpty(input)) {
    for (const el of [input, ...chain(input)]) {
      if (el === box) break;
      if (el.scrollTop > 0) el.scrollTop = 0;
    }
  }
  const text = textOf(input, editor);

  const row = controls.filter(({ box: own }) => own.height <= 60 && own.bottom > rect.bottom - 80 && (own.top + own.bottom) / 2 > text.middle + 8);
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
  for (const item of row) if (isRound(item) && item.el.querySelector('svg') && !isAccent(item.el)) clearControl(scene, cellOf(item.el, box, input, row), item.el);

  const isWideLast = (items: readonly Item[]): boolean => items.every((item, index) => isRound(item) || (index === items.length - 1 && item.box.width <= 200));
  const isKnown = row.length > 0 && start.length <= MAX_CELLS && end.length < MAX_CELLS && isWideLast(start) && isWideLast(end) &&
    rect.height >= 84 && viewOf(box).getComputedStyle(box).direction !== 'rtl' && !locked.has(box);
  const isRest = !end.some(({ el }) => isSend(el));
  const spread = isKnown ? spreadOf(box, rect) : 0;
  const edges = { left: rect.left - spread, right: rect.right + spread, line: rect.bottom - CENTRE };
  const wideOf = (items: readonly Item[]): number => {
    const last = items.at(-1);
    return last && !isRound(last) ? last.box.width - 36 : 0;
  };
  const limit = edges.right - 8 - END_STEP * (end.length + (isRest ? 1 : 0)) - wideOf(end);
  const lead = edges.left + (start.length > 0 ? TEXT_LEFT + START_STEP * (start.length - 1) + wideOf(start) : 24);
  const hasAttachment = controls.length > row.length || text.middle - rect.top > 60;
  const was = forms.get(box);
  const isFixed = hasAttachment || limit - lead < 160;
  let form: Form = !isKnown ? 'plain' : isFixed || isLong(input, was, limit - lead) ? 'two' : 'one';

  const targets: Shift[] = [];
  const push = (el: Element, x: number, y: number): void => {
    targets.push({ el, x: Math.round(x), y: Math.round(y) });
  };
  if (form !== 'plain') {
    const place = (items: readonly Item[], side: 1 | -1, from: number): void => items.forEach((item, index) => {
      const own = item.box;
      const slot = index + (side === -1 && isRest ? 1 : 0);
      const centre = from + side * (CENTRE + (side === 1 ? START_STEP : END_STEP) * slot + (isRound(item) ? 0 : (own.width - 36) / 2));
      push(item.el, centre - (own.left + own.right) / 2, edges.line - (own.top + own.bottom) / 2);
    });
    place(start, 1, edges.left);
    place(end, -1, edges.right);
    const isScrolled = [input, ...chain(input)].some((el) => box.contains(el) && el.scrollTop > 0);
    const drop = hasAttachment || isScrolled ? 0 : Math.max(0, rect.top + TOP_LINE - text.middle);
    push(editor, (form === 'one' ? lead : edges.left + TEXT_LEFT_TWO) - text.left, form === 'one' ? edges.line - text.middle : drop);
  }
  const isFar = targets.some(({ x, y }) => Math.abs(x) > 260 || Math.abs(y) > 260);
  if (isFar) form = 'plain';
  forms.set(box, form);
  current.set(doc, { box, input, editor, form, targets: form === 'plain' ? [] : targets, isFixed, room: limit - lead, state: stateOf(box, input, editor) });
  noteForm(box, input, `${form}${isRest ? ' rest' : ''}`, {
    isKnown, isFar, isRest, hasAttachment, spread, controls: controls.length, start: start.length, end: end.length, isLocked: locked.has(box),
    width: rect.width, height: rect.height, textLeft: text.left - rect.left, textMiddle: text.middle - rect.top, room: limit - lead,
    shifts: targets.map(({ x, y }) => `${x},${y}`).join(' '), sizes: row.map(({ box: own }) => `${own.width}x${own.height}`).join(' '),
  });
  for (const item of row) if (isRound(item)) found.part(isAccent(item.el) ? 'disc-on' : 'disc', item.el);
  if (form === 'plain') return;

  found.part('pill', box);
  found.part(form, box);
  if (isRest) found.part('rest', box);
  if (spread > 0) found.part('wide', box);
  if (!hasNotice(box, rect)) found.part('cover', box);
  if (!anchors.has(box) && viewOf(box).getComputedStyle(box).position === 'static') anchors.add(box);
  if (anchors.has(box)) found.part('anchor', box);
  const move = (el: Element, x: number, y: number): void => {
    found.part('moved', el);
    digits(scene, el, 'mx', x);
    digits(scene, el, 'my', y);
  };
  for (const { el, x, y } of targets) move(el, x, y);
  for (const { el } of row) for (const holder of between(box, el)) if (!holder.contains(input) || holder.contains(editor)) found.part('loose', holder);
  const shift = targets.at(-1);
  if (editor === input && shift) {
    for (const child of input.parentElement?.children ?? []) {
      if (child === input || controls.some(({ el }) => child.contains(el) || el.contains(child))) continue;
      if (/absolute|fixed/.test(look(child)?.position ?? (partsOf(child).includes('moved') ? 'absolute' : 'static'))) move(child, shift.x, shift.y);
    }
  }
  if (form === 'one') {
    const own = restOf(editor);
    found.part('trim', editor);
    digits(scene, editor, 'cl', Math.max(0, Math.min(299, text.left - own.left - 2)));
    digits(scene, editor, 'cr', Math.max(0, Math.min(299, own.right + (lead - text.left) - limit)));
  }
}

export function settleRow(doc: Document): boolean {
  const plan = current.get(doc);
  if (!plan || plan.form === 'plain' || !plan.box.isConnected) return true;
  const isPlaced = plan.targets.every(({ el, x, y }) => {
    const own = shiftOf(el);
    return near(own.x, x, 1) && near(own.y, y, 1);
  });
  if (isPlaced) return true;
  locked.add(plan.box);
  return false;
}
