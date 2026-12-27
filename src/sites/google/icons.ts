import { boxOf, CONTROLS, near, type Scene } from './scene';

type Icon = 'new' | 'settings' | 'plus' | 'mic' | 'send' | 'stop' | 'copy' | 'share' | 'up' | 'down' | 'more' | 'chevron' | 'chevron-up' | 'jump' | 'temp';

const WORDS: Partial<Record<Icon, readonly string[]>> = {
  new: ['new', 'new chat', 'new thread', 'new search', 'new conversation', 'start new chat', 'start a new chat', 'start new search', 'start a new search'],
  settings: ['settings', 'search settings', 'quick settings'],
  plus: ['add', 'add files', 'add files and more', 'more input options', 'open upload menu'],
  mic: ['microphone', 'use microphone', 'voice input', 'voice search', 'search by voice', 'dictate', 'start dictation'],
  send: ['send', 'send message', 'submit'],
  stop: ['stop', 'stop response', 'stop generating'],
  copy: ['copy', 'copy text', 'copy response', 'copy to clipboard'],
  share: ['share', 'share response', 'share link', 'share this'],
  up: ['good response', 'thumbs up', 'like', 'helpful', 'this is helpful'],
  down: ['bad response', 'thumbs down', 'dislike', 'not helpful', "this isn't helpful", 'this is not helpful'],
  more: ['more', 'more options', 'more actions'],
  temp: ['temporary chat', 'start temporary chat', 'start a temporary chat', 'new temporary chat', 'turn on temporary chat', 'incognito', 'incognito chat'],
  jump: ['scroll to bottom', 'jump to bottom', 'scroll down'],
};
const NAMES = new Map(Object.entries(WORDS).flatMap(([icon, words]) => words.map((word) => [word, icon as Icon] as const)));
const ORDER = ['copy', 'share', 'up', 'down', 'more'] as const;
const SHAPES = 'path, circle, rect, ellipse, polygon, polyline, line';
const drawings = new WeakMap<Element, string>();
const chosen = new WeakMap<Element, Icon>();

interface Sketch {
  readonly width: number;
  readonly height: number;
  ink(x: number, y: number): boolean;
}

function sketch(icon: Element): Sketch | null {
  const view = icon.ownerDocument.defaultView;
  if (!view) return null;
  const shapes: { el: SVGGeometryElement; fill: boolean; stroke: boolean }[] = [];
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const el of icon.querySelectorAll<SVGGeometryElement>(SHAPES)) {
    if (el.closest('defs, clipPath, mask') || el.closest('[transform]')) return null;
    const style = view.getComputedStyle(el);
    const isFilled = style.fill !== 'none' && !/, 0\)$/.test(style.fill);
    const isStroked = style.stroke !== 'none' && style.stroke !== '';
    if (!isFilled && !isStroked) continue;
    const box = el.getBBox();
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
    shapes.push({ el, fill: isFilled, stroke: isStroked });
  }
  const svg = icon instanceof SVGSVGElement ? icon : null;
  if (!svg || shapes.length === 0) return null;
  const width = right - left;
  const height = bottom - top;
  return {
    width,
    height,
    ink(x, y) {
      const point = svg.createSVGPoint();
      point.x = left + width * x;
      point.y = top + height * y;
      return shapes.some(({ el, fill, stroke }) => (fill && el.isPointInFill(point)) || (stroke && el.isPointInStroke(point)));
    },
  };
}

function isPlus(shape: Sketch): boolean {
  return near(shape.width / shape.height, 1, 0.1) && shape.ink(0.5, 0.5) && shape.ink(0.5, 0.2) && shape.ink(0.2, 0.5) && shape.ink(0.8, 0.5) &&
    shape.ink(0.5, 0.8) && !shape.ink(0.25, 0.25) && !shape.ink(0.75, 0.25) && !shape.ink(0.25, 0.75);
}

const isDots = (shape: Sketch): boolean =>
  shape.width < shape.height * 0.4 && shape.ink(0.5, 0.5) && shape.ink(0.5, 0.05) && shape.ink(0.5, 0.95) && !shape.ink(0.5, 0.3) && !shape.ink(0.5, 0.7);

const GRID = Array.from({ length: 12 }, (_, index) => (index + 0.5) / 12);

function isMirrored(a: Sketch, b: Sketch): boolean {
  const match = (turn: boolean): number => {
    let same = 0;
    let total = 0;
    for (const y of GRID) {
      for (const x of GRID) {
        const one = a.ink(x, y);
        const other = b.ink(turn ? 1 - x : x, 1 - y);
        if (one || other) total++;
        if (one && other) same++;
      }
    }
    return total === 0 ? 0 : same / total;
  };
  return Math.max(match(false), match(true)) >= 0.6;
}

const isTurned = (shape: Sketch): boolean => GRID.filter((x) => shape.ink(x, 0.04)).length < GRID.filter((x) => shape.ink(x, 0.96)).length;

const isShare = (shape: Sketch): boolean =>
  (shape.ink(0.08, 0.5) || shape.ink(0.03, 0.5)) && !shape.ink(0.08, 0.1) && !shape.ink(0.08, 0.9) && !shape.ink(0.9, 0.5);

function isKnownRow(controls: readonly Element[]): boolean {
  const [copy, share, up, down, more] = controls.map((control) => {
    const drawn = iconOf(control);
    return drawn && sketch(drawn);
  });
  if (!copy || !share || !up || !down || !more) return false;
  return isDots(more) && isShare(share) && isMirrored(up, down) && isTurned(up) && !isTurned(down) && near(copy.width / copy.height, 0.85, 0.2);
}

function chevronOf(shape: Sketch): Icon | null {
  const isFlat = shape.width > shape.height * 1.4 && shape.width < shape.height * 2.6;
  if (!isFlat) return null;
  const low = shape.ink(0.5, 0.9) && !shape.ink(0.5, 0.08) && shape.ink(0.12, 0.18) && shape.ink(0.88, 0.18);
  const high = shape.ink(0.5, 0.1) && !shape.ink(0.5, 0.92) && shape.ink(0.12, 0.82) && shape.ink(0.88, 0.82);
  return low ? 'chevron' : high ? 'chevron-up' : null;
}

function iconOf(control: Element): Element | null {
  const drawn = [...control.querySelectorAll('svg')].filter((el) => {
    const box = boxOf(el);
    return box.width >= 8 && box.width <= 32 && near(box.width, box.height, 8);
  });
  return drawn.length === 1 ? drawn[0] ?? null : null;
}

function drawingOf(icon: Element): string {
  return [...icon.querySelectorAll(SHAPES)].map((el) => `${el.localName}${el.getAttribute('d')?.slice(0, 40) ?? ''}${el.getAttribute('fill') ?? ''}`).join('|');
}

function nameOf(control: Element): Icon | null {
  return NAMES.get(control.getAttribute('aria-label')?.trim().toLowerCase() ?? '') ?? null;
}

function put({ found }: Scene, control: Element, icon: Icon): void {
  const drawn = iconOf(control);
  if (!drawn) return;
  const drawing = drawingOf(drawn);
  const first = drawings.get(control);
  if (first === undefined || chosen.get(control) !== icon) {
    drawings.set(control, drawing);
    chosen.set(control, icon);
  } else if (first !== drawing) return;
  found.part('ic', drawn);
  found.part(`ic-${icon}`, drawn);
}

export function shapeName(control: Element): Icon | null {
  const drawn = iconOf(control);
  const shape = drawn && sketch(drawn);
  if (!shape) return null;
  return isPlus(shape) ? 'plus' : isDots(shape) ? 'more' : chevronOf(shape);
}

const turns = new WeakMap<Element, { drawing: string; icon: Icon | null }>();
const ordered = new WeakSet<Element>();
const kept = new WeakMap<Element, Icon | null>();

function known(control: Element, allowed: readonly Icon[]): Icon | null {
  const saved = kept.get(control);
  if (saved !== undefined && saved !== null) return allowed.includes(saved) ? saved : null;
  const named = nameOf(control);
  const icon = named && allowed.includes(named) ? named : shapeName(control);
  const result = icon && allowed.includes(icon) ? icon : null;
  if (result) kept.set(control, result);
  return result;
}

function isPicture(control: Element): boolean {
  const drawn = iconOf(control);
  const shape = drawn && sketch(drawn);
  return !!shape && near(shape.width / shape.height, 1, 0.2) && shapeName(control) === null;
}

function isRing(control: Element): boolean {
  const drawn = iconOf(control);
  const shape = drawn && sketch(drawn);
  return !!shape && near(shape.width / shape.height, 1, 0.15) && !shape.ink(0.5, 0.5);
}

export function markBoxIcons(scene: Scene, composer: Element): void {
  for (const control of composer.querySelectorAll(CONTROLS)) {
    const box = boxOf(control);
    if (box.width === 0 || box.width > 60) continue;
    const named = nameOf(control);
    const icon = named && ['mic', 'send', 'stop'].includes(named) ? named : known(control, ['plus']);
    if (icon) put(scene, control, icon);
  }
}

export function markRailIcons(scene: Scene, rail: Element): void {
  const outer = boxOf(rail);
  const controls = [...rail.querySelectorAll(CONTROLS)].map((el) => ({ el, box: boxOf(el) })).filter(({ box }) => box.width >= 16 && box.height >= 16);
  if (outer.width > 100) return;
  const [logo, first, last] = controls;
  const isShown = controls.length === 3 && logo && first && last && logo.box.top < outer.top + 90 && first.box.top < outer.top + 180 &&
    last.box.bottom > outer.bottom - 120 && logo.el.matches('a[href]');
  for (const { el } of controls) {
    const named = nameOf(el);
    if (named === 'new' || named === 'settings') put(scene, el, named);
    else if (!named && isShown && el === first?.el && isPicture(el)) put(scene, el, 'new');
    else if (!named && isShown && el === last?.el && isRing(el)) put(scene, el, 'settings');
  }
}

export function markHeaderIcons(scene: Scene, header: Element): void {
  for (const control of header.querySelectorAll(CONTROLS)) if (nameOf(control) === 'temp') put(scene, control, 'temp');
}

export function markBubbleIcons(scene: Scene, bubble: Element): void {
  const { found } = scene;
  for (const drawn of bubble.querySelectorAll('svg')) {
    const box = boxOf(drawn);
    if (box.width < 8 || box.width > 32 || !near(box.width, box.height, 8)) continue;
    const drawing = drawingOf(drawn);
    let entry = turns.get(drawn);
    if (entry?.drawing !== drawing) {
      const shape = sketch(drawn);
      entry = { drawing, icon: shape && chevronOf(shape) };
      turns.set(drawn, entry);
    }
    const { icon } = entry;
    if (icon) {
      found.part('ic', drawn);
      found.part(`ic-${icon}`, drawn);
    }
  }
}

export function markActions(scene: Scene, answers: readonly Element[]): void {
  const { found, look } = scene;
  const rows = new Map<Element, { el: Element; box: DOMRect }[]>();
  for (const answer of answers) {
    for (const el of answer.querySelectorAll(CONTROLS)) {
      const box = boxOf(el);
      if (box.width < 20 || box.width > 48 || !near(box.width, box.height, 8) || !iconOf(el) || el.closest('pre, table, li, p')) continue;
      let row = el.parentElement;
      while (row && row !== answer && [...row.querySelectorAll(CONTROLS)].filter((other) => boxOf(other).width > 0).length < 3) row = row.parentElement;
      if (!row) continue;
      rows.set(row, [...(rows.get(row) ?? []), { el, box }]);
    }
  }
  for (const [row, items] of rows) {
    const [first] = items;
    if (!first || items.length < 3 || items.length > 8 || items.some(({ box }) => !near(box.top, first.box.top, 6))) continue;
    const names = items.map(({ el }) => nameOf(el));
    const dots = items.map(({ el }) => known(el, ['more']));
    const isOrdered = items.length === ORDER.length && names.every((name, index) => name === null || name === ORDER[index]) &&
      (ordered.has(row) || isKnownRow(items.map(({ el }) => el)));
    if (isOrdered) ordered.add(row);
    items.forEach(({ el }, index) => {
      const icon = names[index] ?? (isOrdered ? ORDER[index] : dots[index]);
      if (icon && (ORDER as readonly Icon[]).includes(icon)) put(scene, el, icon);
    });
    const slots = [...row.children].filter((child) => boxOf(child).width > 0);
    const isPlain = slots.length === items.length && slots.every((slot, index) => {
      const item = items[index];
      return item !== undefined && slot.contains(item.el) && boxOf(slot).width <= item.box.width + 16;
    });
    if (!isPlain || !/flex|block/.test(look(row)?.display ?? '')) continue;
    found.part('act-row', row);
    slots.forEach((slot, index) => {
      found.part('act-slot', slot);
      const control = items[index]?.el;
      if (!control) return;
      for (let el: Element | null = control; el && el !== slot; el = el.parentElement) found.part('act', el);
      if (control === slot) found.part('act', slot);
    });
    const shell = row.parentElement;
    const edge = answers.find((answer) => answer.contains(row));
    if (shell && edge && near(boxOf(shell).left, boxOf(edge).left, 1.5)) found.part('act-flush', row);
  }
}
