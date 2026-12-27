import { createLooker, type Look, type Looker, type Paint } from '../../core/look';
import { REGION_ATTR } from '../../core/tagger';
import type { Detection, Region } from '../../core/types';
import { DOCK } from './allow';
import { findAnswers, readAnswer } from './answer';
import { currentView } from './gate';
import { hasGlowed } from './glow';
import { findHeaders } from './header';
import { markActions, markBoxIcons, markBubbleIcons, markRailIcons } from './icons';
import { clearFades, digits, shapeRow } from './row';

const INPUTS = 'textarea, [role="textbox"], [contenteditable]:not([contenteditable="false"])';
const CONTROLS = 'a[href], button, [role="button"], input[type="submit"], input[type="button"]';
const OVERLAYS = '[role="dialog"], dialog, [role="menu"], [role="listbox"], [aria-modal="true"]';
const CLOSED = new Set([
  'A', 'BUTTON', 'SVG', 'IMG', 'IFRAME', 'SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT',
  'P', 'UL', 'OL', 'TABLE', 'PRE', 'BLOCKQUOTE', 'DIALOG', 'VIDEO', 'CANVAS',
]);
const NEUTRAL = 48;
const VIVID = 90;
const MAX_VISITS = 3000;

interface Span {
  readonly left: number;
  readonly right: number;
}

export class Findings {
  readonly regions: Partial<Record<Region, Set<Element>>> = {};
  readonly parts: Record<string, Set<Element>> = {};

  region(name: Region, el: Element): void {
    (this.regions[name] ??= new Set()).add(el);
  }

  part(name: string, el: Element): void {
    (this.parts[name] ??= new Set()).add(el);
  }

  copy(without: Element | null): Findings {
    const next = new Findings();
    const keep = (els: Iterable<Element>): Set<Element> => new Set([...els].filter((el) => !without?.contains(el)));
    for (const name of Object.keys(this.regions) as Region[]) next.regions[name] = keep(this.regions[name] ?? []);
    for (const [name, els] of Object.entries(this.parts)) next.parts[name] = keep(els);
    return next;
  }

  is(name: Region, el: Element): boolean {
    return this.regions[name]?.has(el) ?? false;
  }
}

export interface Scene {
  readonly doc: Document;
  readonly look: Looker;
  readonly found: Findings;
}

let looker: { doc: Document; look: Looker } | null = null;
const rails = new WeakSet<Element>();
const columns = new WeakMap<Document, Span>();

const filled = (look: Look | null): boolean => look !== null && look.alpha >= 0.5;
const neutral = (look: Look | null): boolean => look !== null && filled(look) && look.chroma <= NEUTRAL;
const near = (a: number, b: number, slack: number): boolean => Math.abs(a - b) <= slack;
const sameBox = (a: DOMRect, b: DOMRect, slack: number): boolean =>
  near(a.left, b.left, slack) && near(a.right, b.right, slack) && near(a.top, b.top, slack) && near(a.bottom, b.bottom, slack);

function chain(el: Element): Element[] {
  const out: Element[] = [];
  const { body } = el.ownerDocument;
  for (let a = el.parentElement; a && a !== body; a = a.parentElement) out.push(a);
  return out;
}

const rounded = (paint: Paint | null): boolean =>
  paint !== null && paint.radius >= 12 && (paint.alpha >= 0.5 || paint.edge);

function findLayer(look: Looker, box: Element, inside: Element, rect: DOMRect): Element | null {
  const stack = [...box.children];
  for (let visits = 0; stack.length > 0 && visits < 60; visits++) {
    const el = stack.shift();
    if (!el || el === inside || el instanceof SVGElement || el.matches(CONTROLS)) continue;
    const own = look(el);
    if (own && (rounded(own) || rounded(own.before) || rounded(own.after)) && sameBox(el.getBoundingClientRect(), rect, 6)) return el;
    stack.push(...el.children);
  }
  return null;
}

function strip({ look, found }: Scene, el: Element): void {
  const own = look(el);
  if (!own) return;
  if (neutral(own) || own.edge || own.fade) found.part('bare', el);
  if (own.before) found.part('bare-before', el);
  if (own.after) found.part('bare-after', el);
}

function dressComposer(scene: Scene, input: Element, box: Element, layer: Element | null): void {
  const { look, found } = scene;
  const rect = box.getBoundingClientRect();
  const own = look(box);
  found.region('composerInput', input);
  found.region('composer', box);
  if (own && !own.edge) found.part('flush', box);
  if (own && !own.borderBox) found.part('content-box', box);
  if (own?.before) found.part('bare-before', box);
  if (own?.after) found.part('bare-after', box);
  if (layer) strip(scene, layer);
  for (const shell of chain(box).slice(0, 3)) {
    if (rounded(look(shell)) && sameBox(shell.getBoundingClientRect(), rect, 6)) strip(scene, shell);
  }
  for (const el of [input, ...chain(input)]) {
    if (el === box) break;
    for (const piece of [el, ...(el.parentElement?.children ?? [])]) {
      if (piece === input || piece === layer || piece.matches(CONTROLS) || piece instanceof SVGElement) continue;
      if (piece.getBoundingClientRect().width >= rect.width * 0.6) strip(scene, piece);
    }
  }
}

interface Choice {
  readonly input: Element;
  readonly box: Element;
  readonly layer: Element | null;
}

const choices = new WeakMap<Document, Choice>();

function keepComposer(scene: Scene): Element | null {
  const known = choices.get(scene.doc);
  if (!known || !known.box.isConnected || !known.box.contains(known.input)) return null;
  const box = known.box.getBoundingClientRect();
  const input = known.input.getBoundingClientRect();
  if (box.width < 280 || box.height < 40 || input.width < 100 || input.height < 14 || known.box.closest(OVERLAYS)) return null;
  dressComposer(scene, known.input, known.box, known.layer?.isConnected ? known.layer : null);
  return known.box;
}

function findComposer(scene: Scene): Element | null {
  const { doc, look } = scene;
  const inputs = [...doc.querySelectorAll(INPUTS)]
    .filter((el) => !el.closest(OVERLAYS) && !el.parentElement?.closest(INPUTS))
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width >= 100 && box.height >= 14)
    .sort((a, b) => b.box.bottom - a.box.bottom);

  for (const { el: input, box: inputBox } of inputs) {
    let inside: Element = input;
    let sheet: Element | null = null;
    for (const box of chain(input)) {
      const rect = box.getBoundingClientRect();
      if (rect.height > 480) break;
      if (rect.width >= 280 && rect.width >= inputBox.width && rect.height >= 40) {
        const own = look(box);
        const isMarked = own === null && box.getAttribute(REGION_ATTR) === 'composer';
        const isPainted = own !== null && (rounded(own) || rounded(own.before) || rounded(own.after));
        const layer = isPainted || isMarked ? null : findLayer(look, box, inside, rect);
        const isClip = own !== null && own.radius >= 12 && sheet !== null && sameBox(sheet.getBoundingClientRect(), rect, 6);
        if (isMarked || isPainted || layer || isClip) {
          dressComposer(scene, input, box, layer);
          choices.set(doc, { input, box, layer });
          return box;
        }
        if (neutral(own)) sheet = box;
      }
      inside = box;
    }
  }

  const [lowest] = inputs;
  if (!lowest) return null;
  return chain(lowest.el).filter((el) => {
    const box = el.getBoundingClientRect();
    return box.height >= 40 && box.height <= 240 && box.width >= 280 && box.width <= 1000;
  })[0] ?? null;
}

function paintDock({ look, found }: Scene, composer: Element): void {
  const near = composer.getBoundingClientRect();
  const dock = chain(composer).filter((el) => {
    const box = el.getBoundingClientRect();
    return box.height > 0 && box.height <= 480 && box.width <= near.width + 400;
  }).at(-1);
  if (!dock) return;
  const stack: Element[] = [...dock.children];
  for (let visits = 0; stack.length > 0 && visits < 160; visits++) {
    const el = stack.pop();
    if (!el || el === composer || el instanceof SVGElement || el.matches(CONTROLS) || el.matches(OVERLAYS)) continue;
    if (found.parts['bare']?.has(el)) continue;
    const own = look(el);
    const isWide = el.getBoundingClientRect().width >= near.width * 0.6;
    if (own && isWide) {
      if (own.fade) found.part('fade', el);
      else if (neutral(own) && own.radius < 8) found.region('page', el);
      for (const slot of ['before', 'after'] as const) {
        const paint = own[slot];
        if (paint?.fade) found.part(`fade-${slot}`, el);
        else if (paint && paint.alpha >= 0.5 && paint.chroma <= NEUTRAL && paint.radius < 8) found.part(`plain-${slot}`, el);
      }
    }
    stack.push(...el.children);
  }
}

function findRail({ doc, look, found }: Scene, height: number): Element | null {
  const stack = doc.elementsFromPoint(8, height / 2).filter((el) => {
    if (el === doc.body || el === doc.documentElement) return false;
    const box = el.getBoundingClientRect();
    const widest = rails.has(el) ? 420 : 96;
    return box.left <= 1 && box.width >= 48 && box.width <= widest && box.height >= height * 0.9;
  });
  const rail = stack.filter((el) => el.querySelectorAll(CONTROLS).length >= 2).at(-1);
  if (!rail) return null;
  found.region('sidebar', rail);
  rails.add(rail);
  for (const el of stack) {
    if (el === rail) continue;
    if (neutral(look(el))) found.region('page', el);
    else if (look(el)?.edge) found.part('bare', el);
  }
  return rail;
}

function paintBehind({ doc, look, found }: Scene, anchor: Element, composer: Element | null): void {
  const { innerWidth: width, innerHeight: height } = doc.defaultView ?? window;
  const top = composer?.getBoundingClientRect().top ?? height;
  const layers = (el: Element, slot: 'before' | 'after'): void => {
    const paint = look(el)?.[slot];
    if (paint?.fade) found.part(`fade-${slot}`, el);
    else if (paint && paint.alpha >= 0.5 && paint.chroma <= NEUTRAL) found.part(`plain-${slot}`, el);
  };
  for (const el of chain(anchor)) {
    if (found.parts['bare']?.has(el) || found.is('sidebar', el)) continue;
    const own = look(el);
    if (neutral(own)) found.region('page', el);
    else if (own?.fade) found.part('fade', el);
    else if (el.parentElement === doc.body) {
      found.region('page', el);
      if (own && !filled(own)) found.part('clear', el);
    }
    layers(el, 'before');
    layers(el, 'after');
    for (const child of [...el.children].slice(0, 40)) {
      if (child.contains(anchor) || child.childElementCount > 0 || child.matches(CONTROLS)) continue;
      const box = child.getBoundingClientRect();
      const isBackdrop = box.width >= width * 0.9 && box.height >= height * 0.9;
      const isStrip = composer !== null && box.width >= 200 && box.height >= 8 && box.bottom >= top - 160 && box.top < height;
      if (!isBackdrop && !isStrip) continue;
      const skin = look(child);
      if (skin?.fade) found.part('fade', child);
      else if (neutral(skin)) found.region('page', child);
      layers(child, 'before');
      layers(child, 'after');
    }
  }
  if (!composer) return;
  for (const child of doc.body.children) {
    if (child.childElementCount > 0 || found.is('page', child)) continue;
    const box = child.getBoundingClientRect();
    if (box.width >= width * 0.9 && box.height >= height * 0.9 && neutral(look(child))) found.region('page', child);
  }
}

function findTabs({ doc, found }: Scene): Element | null {
  const links = [...doc.querySelectorAll<HTMLAnchorElement>('a[href*="/search?"]')].filter((link) => {
    const url = new URL(link.href);
    if (url.origin !== doc.location.origin || !(url.searchParams.has('udm') || url.searchParams.has('tbm'))) return false;
    const box = link.getBoundingClientRect();
    return box.width > 0 && box.width <= 200 && box.height <= 80 && box.top < 240 && !link.closest(OVERLAYS);
  });
  const [first] = links;
  if (!first) return null;
  const line = first.getBoundingClientRect();
  const row = links.filter((link) => near(link.getBoundingClientRect().top, line.top, 6));
  const last = row.at(-1);
  if (row.length < 2 || !last) return null;
  const bar = chain(first).find((el) => el.contains(last));
  if (!bar || bar.getBoundingClientRect().height > 120) return null;
  const isCurrent = (el: Element): boolean =>
    el.closest('[aria-current="page"], [aria-selected="true"]') !== null ||
    (el instanceof HTMLAnchorElement && new URL(el.href).searchParams.get('udm') === '50');
  found.part('tabs', bar);
  for (const item of bar.querySelectorAll('a[href], [role="button"], button, [aria-current="page"], [aria-selected="true"]')) {
    if (!item.closest(OVERLAYS)) found.part(isCurrent(item) ? 'tab-on' : 'tab', item);
  }
  return bar;
}

function findBubbles({ doc, look }: Scene, column: Span, skip: ReadonlySet<Element>, panels: Element[]): Element[] {
  const bubbles: Element[] = [];
  const stack: Element[] = [doc.body];
  const width = column.right - column.left;
  for (let visits = 0; stack.length > 0 && visits < MAX_VISITS; visits++) {
    const el = stack.pop();
    if (!el || skip.has(el) || CLOSED.has(el.tagName.toUpperCase()) || el.matches(OVERLAYS)) continue;
    const box = el.getBoundingClientRect();
    if (el.matches(CONTROLS) && box.height < 44) continue;
    if (box.width > 0 && box.height > 0 && (box.left >= column.right || box.right <= column.left)) {
      if (box.left >= column.right && box.width >= 120 && box.height >= 40) {
        const skin = look(el);
        if (skin && skin.radius >= 8 && (neutral(skin) || skin.edge)) panels.push(el);
        else stack.push(...el.children);
      }
      continue;
    }
    const isAligned = box.right <= column.right + 8 && box.right >= column.right - 44 && box.width >= 40 && box.height >= 30;
    const marked = el.getAttribute(REGION_ATTR) === 'userMessage';
    if (isAligned && (marked ? box.left >= column.left - 8 : box.left >= column.left + Math.min(48, width * 0.08))) {
      const skin = look(el);
      if (skin && filled(skin) && skin.radius >= 12 && skin.position !== 'fixed') {
        bubbles.push(el);
        continue;
      }
    }
    if (box.width === 0 && box.height === 0 && look(el)?.display === 'none') continue;
    for (let i = el.children.length - 1; i >= 0; i--) {
      const child = el.children[i];
      if (child) stack.push(child);
    }
  }
  return bubbles;
}

function isAttachment(el: Element): boolean {
  const box = el.getBoundingClientRect();
  if (box.height > 110 || box.width > 340) return false;
  return [...el.querySelectorAll('svg, img')].some((icon) => {
    if (icon.closest(CONTROLS) !== el.closest(CONTROLS)) return false;
    const mark = icon.getBoundingClientRect();
    return mark.width >= 8 && mark.right <= box.left + box.width / 2;
  });
}

function markAttachment({ look, found }: Scene, file: Element): void {
  found.part('file', file);
  for (const el of [...file.querySelectorAll('*')].slice(0, 40)) {
    if (!(el instanceof SVGElement) && neutral(look(el))) found.part('bare', el);
  }
}

function markPanel({ look, found }: Scene, panel: Element): void {
  const rect = panel.getBoundingClientRect();
  found.part('card', panel);
  if (panel.parentElement && sameBox(panel.parentElement.getBoundingClientRect(), rect, 4) && look(panel.parentElement)?.edge) {
    found.part('line', panel.parentElement);
  }
  for (const el of [...panel.querySelectorAll('*')].slice(0, 500)) {
    if (el instanceof SVGElement || el.matches(CONTROLS + ', img')) continue;
    const own = look(el);
    if (!own) continue;
    const box = el.getBoundingClientRect();
    if (own.fade) found.part('fade-card', el);
    else if (neutral(own)) found.part(box.width >= rect.width * 0.8 ? 'bare' : 'thumb', el);
    else if (own.lined) found.part('line', el);
    if (own.before?.fade) found.part('fade-card-before', el);
    if (own.after?.fade) found.part('fade-card-after', el);
  }
}

function markBubble({ look, found }: Scene, bubble: Element): void {
  found.region('userMessage', bubble);
  if ((look(bubble)?.padInline ?? 16) < 6) found.part('tight', bubble);
  for (const el of [...bubble.querySelectorAll('*')].slice(0, 80)) {
    if (el instanceof SVGElement || el.matches(CONTROLS)) continue;
    const skin = look(el);
    if (!skin) continue;
    if (skin.clamped && Math.floor(skin.maxHeight / 26) < Math.round(skin.maxHeight / (skin.line || 24))) found.part('clamped', bubble);
    if ((neutral(skin) || skin.fade) && !el.closest(CONTROLS)) found.part('bare', el);
    if (skin.before?.fade) found.part('bare-before', el);
    if (skin.after?.fade) found.part('bare-after', el);
  }
}

function skinOf({ look }: Scene, control: Element): { el: Element; look: Look } | null {
  const outer = control.getBoundingClientRect();
  let el: Element | undefined = control;
  for (let depth = 0; el && depth < 4; depth++) {
    const own = look(el);
    if (own && (filled(own) || (own.edge && own.radius >= 8))) return { el, look: own };
    el = [...el.children].find((child) => !(child instanceof SVGElement) && sameBox(child.getBoundingClientRect(), outer, 8));
  }
  return null;
}

function markControls(scene: Scene, within: ParentNode, composer: Element, rail: Element | null, tabs: Element | null, answers: readonly Element[], panels: readonly Element[]): void {
  const { doc, look, found } = scene;
  const dock = composer.getBoundingClientRect();
  const isHome = answers.length === 0 && (found.regions.userMessage?.size ?? 0) === 0;
  const { innerWidth: width } = doc.defaultView ?? window;
  const own = [...(found.regions.userMessage ?? []), ...(found.parts['file'] ?? [])];

  for (const control of within.querySelectorAll(CONTROLS)) {
    if (tabs?.contains(control) || control.closest(OVERLAYS)) continue;
    if (control.hasAttribute(REGION_ATTR) && look(control) === null) continue;
    if (own.some((el) => el.contains(control))) continue;
    const box = control.getBoundingClientRect();
    if (box.width < 12 || box.height < 12) continue;

    const skin = skinOf(scene, control);
    const target = skin?.el ?? control;
    const inComposer = composer.contains(control);
    const inRail = rail?.contains(control) ?? false;
    const inPanel = panels.some((panel) => panel.contains(control));
    const inAnswer = !inPanel && answers.some((answer) => answer.contains(control));
    const hasIcon = control.querySelector('svg') !== null;
    const hasPicture = control.querySelector('img, picture') !== null;
    const isRound = box.width <= 60 && box.height <= 60 && box.height >= 24 && near(box.width, box.height, 16);
    const isPill = box.height >= 28 && box.height <= 60 && box.width > 60 && box.width <= 420 &&
      skin !== null && skin.look.radius >= box.height / 2 - 5;

    if (inRail) {
      if (hasPicture || !hasIcon) continue;
      if (box.width <= 96) found.region('iconButton', target);
      else found.region('sidebarItem', target);
      continue;
    }
    if (inComposer && !found.is('composer', composer)) continue;
    if (inComposer) {
      if (skin && filled(skin.look) && skin.look.chroma >= VIVID) found.part('accent', target);
      else if (hasIcon && isRound) found.region('iconButton', target);
      else if (isPill && !hasPicture) found.region('button', target);
      continue;
    }

    const overlaps = box.right >= dock.left - 80 && box.left <= dock.right + 80;
    const isNear = overlaps && box.top < dock.bottom + 200 && box.bottom > dock.top - 200;
    const isTop = box.top < 160 && box.left > width / 2;
    if (isRound && hasIcon && !hasPicture) {
      const isAbove = !inAnswer && isNear && box.bottom <= dock.top + 8 && dock.top - box.bottom < 120;
      if (isAbove && isHome) continue;
      if (isAbove && skin && filled(skin.look)) found.part('float', target);
      else if (inAnswer || isNear || isTop) found.region('iconButton', target);
      continue;
    }
    if (isPill && inAnswer && skin && skin.look.chroma < VIVID) {
      found.part('chip', target);
      continue;
    }
    if (isPill && (isNear || inPanel) && skin && skin.look.chroma < VIVID) {
      found.region('button', target);
      if (skin.look.padInline < 6) found.part('tight', target);
      continue;
    }
    if (inAnswer && skin && neutral(skin.look) && box.height < 28 && skin.look.radius >= 6) {
      found.part('cite', target);
      continue;
    }
    const isPlainLink = control.tagName === 'A' && !skin && box.height < 80;
    if (isPlainLink && inAnswer) found.region('link', control);
    else if (isPlainLink && isHome && !hasIcon && !hasPicture) found.region('link', control);
  }
}

function findGreeting({ look, found }: Scene, composer: Element): void {
  const dock = composer.getBoundingClientRect();
  const centre = (dock.left + dock.right) / 2;
  const stack: Element[] = [];
  let inside: Element = composer;
  for (const el of chain(composer)) {
    for (const child of el.children) if (child !== inside && !child.contains(inside)) stack.push(child);
    inside = el;
  }
  for (let visits = 0; stack.length > 0 && visits < 400; visits++) {
    const el = stack.pop();
    if (!el || el.matches(OVERLAYS) || el.matches(CONTROLS)) continue;
    const box = el.getBoundingClientRect();
    if (box.height > 0 && (box.top > dock.top || dock.top - box.bottom > 260)) continue;
    const isLeaf = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE) &&
      ![...el.children].some((child) => !(child.matches('span, b, strong, em, i, br')));
    if (isLeaf && box.height >= 24 && box.height <= 160 && near((box.left + box.right) / 2, centre, 48)) {
      const own = look(el);
      if (own && own.fontSize >= 22) {
        const title = el.closest('h1, h2, h3, [role="heading"]');
        const isTight = title !== null && !title.contains(composer) && !title.querySelector('svg, img') && title.getBoundingClientRect().height <= 160;
        found.region('heading', isTight ? title : el);
        return;
      }
    }
    if (!(el instanceof SVGElement)) stack.push(...el.children);
  }
}

const hasLetters = (el: Element): boolean => /[\p{L}\p{N}]/u.test(el.textContent ?? '');

function isShown(root: Element, loaders: ReadonlySet<Element>): boolean {
  return [root, ...root.querySelectorAll('*')].slice(0, 80).some((el) => {
    if (el.closest('[data-pc-glow~="self"]') || [...loaders].some((loader) => loader.contains(el))) return false;
    if (el.matches('svg, img, video, canvas, button')) return el.getBoundingClientRect().width >= 4;
    return [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /\S/.test(node.nodeValue ?? ''));
  });
}

function findLoader({ look }: Scene, root: Element, column: Span): Element | null {
  for (const el of [root, ...root.querySelectorAll('div, span, section')].slice(0, 80)) {
    const box = el.getBoundingClientRect();
    if (box.width < 16 || box.height < 12 || box.height > 76 || box.width > 460 || box.left > column.left + 60 || box.left < column.left - 8) continue;
    const own = look(el);
    const isBubble = own !== null && own.radius >= 8 && (neutral(own) || own.edge || own.before !== null || own.after !== null);
    const isDots = !hasLetters(el) && box.width <= 160 && el.querySelector('img, video, a, button, input') === null;
    if (isBubble || (isDots && (el.childElementCount > 0 || (el.textContent ?? '').trim() !== ''))) return el;
  }
  return null;
}

function markWait(scene: Scene, answers: readonly Element[], column: Span): void {
  const { doc, look, found } = scene;
  const bubble = [...(found.regions.userMessage ?? [])].at(-1);
  if (!bubble) return;
  if (answers.some((answer) => (bubble.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)) return;
  const width = column.right - column.left;
  const path = [bubble, ...chain(bubble)];
  const inColumn = path.slice(0, path.findIndex((el) => el.getBoundingClientRect().width > width + 16) >>> 0);
  const host = inColumn.find((el) => {
    const box = el.getBoundingClientRect();
    return el !== bubble && box.width >= width * 0.8 && box.left <= column.left + 48;
  });
  const loaders = new Set<Element>();
  let isBusy = false;
  for (const el of inColumn) {
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
      if (next.querySelector('[data-pc-region="composer"]') || found.is('composer', next) || /absolute|fixed/.test(look(next)?.position ?? 'static')) continue;
      const box = next.getBoundingClientRect();
      if (box.height < 4 || box.width < 4 || !next.checkVisibility()) continue;
      const loader = findLoader(scene, next, column);
      if (loader && hasLetters(loader)) {
        found.part('status', loader);
        isBusy = true;
      } else if (loader) loaders.add(loader);
      if (isShown(next, loaders)) isBusy = true;
    }
  }
  if (isBusy || !host || (loaders.size === 0 && !hasGlowed(doc))) return;
  for (const loader of loaders) found.part('loader', loader);
  const base = host.getBoundingClientRect();
  found.part('wait', host);
  digits(scene, host, 'mx', column.left + 22 - base.left);
  digits(scene, host, 'my', bubble.getBoundingClientRect().bottom + 59 - base.bottom);
}

interface Memory {
  readonly view: string;
  readonly composer: Element;
  readonly dock: Element;
  readonly outside: Findings;
  readonly rail: Element | null;
  readonly tabs: Element | null;
  readonly answers: readonly Element[];
  readonly panels: readonly Element[];
}

const memories = new WeakMap<Document, () => Memory | null>();

function dressBox(scene: Scene, view: string, composer: Element): void {
  if (!scene.found.is('composer', composer)) return;
  markBoxIcons(scene, composer);
  const input = scene.found.regions.composerInput?.values().next().value;
  if (!input) return;
  if (view === 'google-answer') shapeRow(scene, composer, input);
  else clearFades(scene, composer, input, []);
}

function finish(view: string, found: Findings): Detection {
  if (view === 'google-answer') {
    for (const el of found.regions.page ?? []) found.part('page', el);
    delete found.regions.page;
  }
  return { view, regions: found.regions, parts: found.parts };
}

export function detectGoogleDock(doc: Document): Detection | null {
  const memory = memories.get(doc)?.();
  if (!memory || looker?.doc !== doc || currentView(doc) !== memory.view || !memory.dock.isConnected) return null;
  const { view, composer, dock, outside, rail, tabs, answers, panels } = memory;
  if (!dock.matches(DOCK) || !dock.contains(composer)) return null;
  const scene: Scene = { doc, look: looker.look, found: outside.copy(null) };
  if (keepComposer(scene) !== composer) return null;
  paintBehind(scene, composer, composer);
  paintDock(scene, composer);
  markControls(scene, dock, composer, rail, tabs, answers, panels);
  dressBox(scene, view, composer);
  return finish(view, scene.found);
}

export function detectGoogle(doc: Document): Detection | null {
  const view = currentView(doc);
  memories.delete(doc);
  if (!view) return null;
  if (!doc.body) return { view, regions: {}, parts: {} };
  if (looker?.doc !== doc) looker = { doc, look: createLooker(doc) };
  const scene: Scene = { doc, look: looker.look, found: new Findings() };
  const { found } = scene;

  const composer = keepComposer(scene) ?? findComposer(scene);
  if (composer) {
    const box = composer.getBoundingClientRect();
    columns.set(doc, { left: box.left, right: box.right });
  }
  const column = columns.get(doc);
  if (!column) return { view, regions: {}, parts: {} };

  const { innerHeight: height } = doc.defaultView ?? window;
  const rail = findRail(scene, height);
  const tabs = view === 'google-answer' ? findTabs(scene) : null;
  const answers: Element[] = [];
  const panels: Element[] = [];

  if (view === 'google-answer') {
    const skip = new Set([composer, rail, tabs].filter((el) => el !== null));
    const filledBoxes = findBubbles(scene, column, skip, panels);
    const files = filledBoxes.filter(isAttachment);
    for (const file of files) markAttachment(scene, file);
    for (const panel of panels) markPanel(scene, panel);
    const messages = filledBoxes.filter((el) => !files.includes(el));
    const turns = findAnswers(scene, messages.length > 0 ? messages : files, composer, column, skip, panels);
    for (const bubble of turns.bubbles) if (!files.includes(bubble)) markBubble(scene, bubble);
    for (const answer of turns.answers) {
      readAnswer(scene, answer, column, panels, turns.leads.has(answer));
      answers.push(answer);
    }
  }

  for (const lead of found.parts['lead'] ?? []) {
    const bubble = [...(found.regions.userMessage ?? [])].filter((el) => (el.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).at(-1);
    const gap = bubble ? lead.getBoundingClientRect().top - bubble.getBoundingClientRect().bottom : 21;
    digits(scene, lead, 'lp', Math.max(0, Math.min(53, 53 - gap)));
  }
  markWait(scene, answers, column);
  if (view === 'google-answer') findHeaders(scene, tabs, composer);
  if (rail) markRailIcons(scene, rail);
  for (const bubble of found.regions.userMessage ?? []) markBubbleIcons(scene, bubble);
  markActions(scene, answers);

  const first = found.regions.userMessage?.values().next().value ?? answers[0];
  if (first) paintBehind(scene, first, null);
  if (tabs) paintBehind(scene, tabs, null);
  if (rail) paintBehind(scene, rail, null);
  if (composer) {
    paintBehind(scene, found.is('composer', composer) ? composer : (composer.firstElementChild ?? composer), composer);
    paintDock(scene, composer);
    markControls(scene, doc, composer, rail, tabs, answers, panels);
    if (!first) findGreeting(scene, composer);
    dressBox(scene, view, composer);
  }
  const result = finish(view, found);
  if (view === 'google-answer' && composer && found.is('composer', composer)) {
    let memory: Memory | null | undefined;
    memories.set(doc, () => {
      if (memory !== undefined) return memory;
      const dock = composer.closest(DOCK);
      memory = dock && { view, composer, dock, outside: found.copy(dock), rail, tabs, answers, panels };
      return memory;
    });
  }
  return result;
}
