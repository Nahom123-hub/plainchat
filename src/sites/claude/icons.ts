import { lookAt } from './look';
import { boxOf, CONTROLS, INPUTS, near, OVERLAYS, type Scene } from './scene';

export type Icon =
  | 'new' | 'search' | 'folder' | 'library' | 'code' | 'side' | 'plus' | 'mic' | 'voice' | 'send' | 'stop' | 'copy' | 'up' | 'down'
  | 'retry' | 'edit' | 'share' | 'more' | 'chevron' | 'close' | 'jump' | 'speak' | 'temp' | 'explore' | 'plugins' | 'download';

const WORDS: Partial<Record<Icon, readonly string[]>> = {
  search: ['search', 'search chats'],
  side: ['open sidebar', 'close sidebar', 'toggle sidebar', 'collapse sidebar', 'expand sidebar', 'pin sidebar', 'unpin sidebar', 'pin-sidebar-toggle', 'sidebar-toggle'],
  mic: ['dictate', 'dictation', 'start dictation', 'microphone', 'voice input', 'use microphone', 'record voice', 'press and hold to record'],
  voice: ['voice mode', 'use voice mode', 'start voice mode', 'open voice mode'],
  send: ['send', 'send message', 'send-button'],
  stop: ['stop', 'stop response', 'stop generating', 'stop-button'],
  copy: ['copy', 'copy message', 'copy response', 'copy code', 'copy to clipboard', 'copy-button', 'action-bar-copy'],
  up: ['good response', 'thumbs up', 'like', 'give positive feedback'],
  down: ['bad response', 'thumbs down', 'dislike', 'give negative feedback'],
  retry: ['retry', 'regenerate', 'try again', 'retry-button', 'action-bar-retry'],
  edit: ['edit', 'edit message', 'edit-button'],
  share: ['share', 'share chat', 'share conversation', 'share-button'],
  more: ['more', 'more options', 'more actions'],
  close: ['close', 'dismiss'],
  jump: ['scroll to bottom', 'jump to bottom', 'scroll to latest'],
  speak: ['read aloud', 'listen', 'play response'],
  temp: ['incognito', 'incognito chat', 'use incognito', 'start incognito chat', 'new incognito chat'],
  download: ['download'],
};
const NAMES = new Map(Object.entries(WORDS).flatMap(([icon, words]) => words.map((word) => [word, icon as Icon] as const)));
const PATHS: Readonly<Record<string, Icon>> = {
  '/new': 'new',
  '/search': 'search',
  '/projects': 'folder',
  '/library': 'library',
  '/artifacts': 'library',
  '/code': 'code',
  '/explore': 'explore',
  '/discover': 'explore',
  '/plugins': 'plugins',
  '/customize/plugins': 'plugins',
};
const DRAWN: ReadonlySet<Icon> = new Set(['copy', 'up', 'down', 'retry', 'edit', 'share', 'speak', 'download']);
const hidden = new WeakMap<Element, Element>();
const drawings = new WeakMap<Element, string>();

export function iconsOf({ found }: Scene, control: Element): Element[] {
  const spans = [...control.querySelectorAll('span, i')].filter((el) => found.has('glyph', el));
  return [...control.querySelectorAll('svg'), ...spans].filter((el) => {
    if (el.parentElement?.closest('svg')) return false;
    const box = boxOf(el);
    return box.width >= 8 && box.width <= 32 && near(box.width, box.height, 8);
  });
}

export function nameOf(control: Element): Icon | null {
  for (const attribute of ['aria-label', 'data-testid']) {
    const icon = NAMES.get(control.getAttribute(attribute)?.trim().toLowerCase() ?? '');
    if (icon) return icon;
  }
  return null;
}

function drawingOf(icon: Element): string {
  return [...icon.querySelectorAll('path, rect, circle, line, polyline')].map((el) => `${el.localName}${el.getAttribute('d')?.slice(0, 40) ?? ''}${el.getAttribute('fill') ?? ''}`).join('|');
}

function put(scene: Scene, control: Element, icon: Icon): boolean {
  const { found } = scene;
  const drawn = iconsOf(scene, control);
  const [only] = drawn;
  if (!only || drawn.length > 1) return false;
  if (DRAWN.has(icon)) {
    const drawing = drawingOf(only);
    const first = drawings.get(control);
    if (first === undefined) drawings.set(control, drawing);
    else if (first !== drawing) return false;
  }
  found.part('ic', only);
  found.part(`ic-${icon}`, only);
  return true;
}

function putFirst({ found }: Scene, icons: readonly Element[], icon: Icon): void {
  const [first] = icons;
  if (!first) return;
  found.part('ic', first);
  found.part(`ic-${icon}`, first);
}

const pathOf = (el: Element): string | null =>
  el instanceof HTMLAnchorElement && el.origin === el.ownerDocument.location.origin ? el.pathname.replace(/\/$/, '') : null;

export function markSideIcons(scene: Scene, side: Element): void {
  const { found } = scene;
  const outer = boxOf(side);
  const rows = [...(found.parts['row'] ?? [])];
  const labels = [...(found.parts['side-label'] ?? [])];
  const limit = Math.min(...labels.map((el) => boxOf(el).top), outer.bottom - 60);
  const top = rows.filter((row) => boxOf(row).bottom <= limit + 2 && !pathOf(row)?.startsWith('/chat/'));
  const lead = (row: Element): Element[] => iconsOf(scene, row).filter((icon) => boxOf(icon).left < boxOf(row).left + 40);
  const known = new Map<Element, Icon>();
  for (const row of rows) {
    const path = pathOf(row);
    const icon = path === null ? null : PATHS[path];
    if (icon) known.set(row, icon);
  }
  const at = (icon: Icon): number => top.findIndex((row) => known.get(row) === icon);
  const isShown = top.length === 7 && top.every((row) => lead(row).length === 1) && at('new') <= 0 && (at('folder') === -1 || at('folder') === 2);
  if (isShown) {
    (['new', 'search', 'folder', 'library', null, 'explore', 'plugins'] as const).forEach((icon, index) => {
      const row = top[index];
      if (row && icon && !known.has(row)) known.set(row, icon);
    });
  } else {
    const between = top[at('new') + 1];
    if (at('new') === 0 && at('folder') === 2 && between && !known.has(between)) known.set(between, 'search');
  }
  for (const [row, icon] of known) putFirst(scene, lead(row), icon);

  for (const row of rows) {
    if (!pathOf(row)?.startsWith('/chat/')) continue;
    const before = hidden.get(row);
    if (before?.isConnected && row.contains(before)) {
      found.part('gone', before);
      continue;
    }
    for (const icon of lead(row)) {
      let el = icon;
      for (let up = icon.parentElement; up && up !== row && up.childElementCount === 1 && boxOf(up).width <= 40; up = up.parentElement) el = up;
      found.part('gone', el);
      hidden.set(row, el);
    }
  }

  const small = [...side.querySelectorAll(CONTROLS)].map((el) => ({ el, box: boxOf(el) }))
    .filter(({ el, box }) => box.width >= 16 && box.width <= 48 && box.height >= 16 && box.height <= 48 && !rows.includes(el));
  const header = small.filter(({ box }) => box.top < outer.top + 56).sort((a, b) => a.box.left - b.box.left);
  const [first] = header;
  if (first && first.box.left < outer.left + 32) put(scene, first.el, nameOf(first.el) ?? 'side');
  const pair = header.slice(-2);
  const [left, right] = pair;
  for (const { el } of header) {
    if (el === first?.el) continue;
    const icon = pathOf(el) === '/code' ? 'code' : nameOf(el);
    if (icon) put(scene, el, icon);
    else if (header.length === 3 && el === right?.el && left && near(left.box.right, right.box.left, 6) && near(left.box.width, right.box.width, 4)) put(scene, el, 'code');
  }
  for (const { el, box } of small) {
    if (box.top < outer.top + 56 || box.top > outer.bottom - 60) continue;
    if (el.getAttribute('aria-haspopup') === 'menu') put(scene, el, 'more');
    else {
      const path = pathOf(el);
      const icon = path === null ? null : PATHS[path];
      if (icon) put(scene, el, icon);
    }
  }
}

export interface DockItems {
  readonly start: readonly Element[];
  readonly end: readonly Element[];
  readonly hasText: boolean;
}

export function markDockIcons(scene: Scene, { start, end, hasText }: DockItems): void {
  const { found } = scene;
  const round = end.filter((el) => found.has('dock-icon', el));
  const last = round.at(-1);
  for (const el of round) {
    const name = nameOf(el);
    if (found.has('send', el)) {
      const [icon] = iconsOf(scene, el);
      const isSquare = icon?.querySelector('rect') && icon.querySelectorAll('path, rect, circle, line').length === 1;
      if (name === 'stop' || (name !== 'send' && isSquare)) put(scene, el, 'stop');
      else if (name === 'send' || hasText) put(scene, el, 'send');
      continue;
    }
    if (el === last && round.length >= 2 && (name === 'voice' || (name === null && round.length === 2))) found.part('voice', el);
    if (name) put(scene, el, name);
    else if (round.length === 2) put(scene, el, el === last ? 'voice' : 'mic');
  }
  const mic = round.at(-2);
  if (round.length === 2 && mic && last && found.has('send', last) && !nameOf(mic)) put(scene, mic, 'mic');
  const [first] = start;
  if (first && found.has('dock-icon', first)) put(scene, first, nameOf(first) ?? 'plus');
}

export function* markOtherIcons(scene: Scene, side: Element | null, composer: Element, isNew: boolean, panels: ReadonlySet<Element>): Generator<void, void> {
  const { doc, found, width } = scene;
  for (const el of found.parts['float'] ?? []) put(scene, el, 'jump');
  const corner: { el: Element; right: number }[] = [];
  let count = 0;
  for (const el of doc.querySelectorAll('button, [role="button"], a[href]')) {
    if (count++ % 40 === 39) yield;
    if (side?.contains(el) || composer.contains(el) || el.closest(`${INPUTS}, ${OVERLAYS}`) || [...panels].some((panel) => panel !== composer && panel.contains(el))) continue;
    const box = boxOf(el);
    if (box.width < 16 || box.width > 56 || box.height < 16 || box.height > 48 || found.has('float', el)) continue;
    const name = nameOf(el);
    if (name) put(scene, el, name);
    else if (el.getAttribute('aria-haspopup') === 'menu' && found.has('icon', el) && el.closest('[data-pc-part~="answer"]')) put(scene, el, 'more');
    if (isNew && !name && box.top < 64 && box.right > width - 60) corner.push({ el, right: box.right });
  }
  const [last] = corner.sort((a, b) => b.right - a.right);
  if (last && iconsOf(scene, last.el).length === 1) put(scene, last.el, 'temp');
  for (const el of found.parts['quiet'] ?? []) {
    if (!el.hasAttribute('aria-haspopup')) continue;
    const icons = iconsOf(scene, el);
    const tail = icons.at(-1);
    if (tail && boxOf(tail).width <= 16 && boxOf(tail).right > boxOf(el).right - 14 && (lookAt(el)?.display ?? '') !== 'none') {
      found.part('ic', tail);
      found.part('ic-chevron', tail);
    }
  }
}
