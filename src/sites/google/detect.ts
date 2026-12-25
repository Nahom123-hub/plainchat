import { createLooker, type Look, type Looker } from '../../core/look';
import { REGION_ATTR } from '../../core/tagger';
import type { Detection, Region } from '../../core/types';
import { findAnswers, readAnswer } from './answer';
import { currentView } from './gate';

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

function findComposer({ doc, look, found }: Scene): Element | null {
  const inputs = [...doc.querySelectorAll(INPUTS)]
    .filter((el) => !el.closest(OVERLAYS) && !el.parentElement?.closest(INPUTS))
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width >= 100 && box.height >= 14)
    .sort((a, b) => b.box.bottom - a.box.bottom);

  for (const { el: input, box: inputBox } of inputs) {
    let inside: Element = input;
    for (const box of [input, ...chain(input)].slice(0, 14)) {
      const rect = box.getBoundingClientRect();
      if (rect.height > 480) break;
      const wide = rect.width >= 280 && rect.width >= inputBox.width && rect.height >= 40;
      if (wide && box !== input) {
        const own = look(box);
        const isMarked = own === null && box.getAttribute(REGION_ATTR) === 'composer';
        const isPainted = own !== null && own.radius >= 12 && (filled(own) || own.edge);
        const layer = isPainted || isMarked ? undefined : [...box.children].find((child) => {
          if (child === inside || !sameBox(child.getBoundingClientRect(), rect, 4)) return false;
          const skin = look(child);
          return skin !== null && skin.radius >= 12 && (filled(skin) || skin.edge);
        });
        const hasPseudo = own !== null && [own.before, own.after].some((p) => p !== null && p.alpha >= 0.5) && own.radius >= 12;
        if (isMarked || isPainted || layer || hasPseudo) {
          found.region('composerInput', input);
          found.region('composer', box);
          if (layer) found.part('bare', layer);
          if (own?.before) found.part('bare-before', box);
          if (own?.after) found.part('bare-after', box);
          for (const shell of chain(box).slice(0, 3)) {
            const skin = look(shell);
            if (skin && skin.radius >= 12 && (filled(skin) || skin.edge) && sameBox(shell.getBoundingClientRect(), rect, 6)) {
              found.part('bare', shell);
            }
          }
          for (const layerIn of [input, ...chain(input)]) {
            if (layerIn === box) break;
            for (const piece of [layerIn, ...(layerIn.parentElement?.children ?? [])]) {
              if (piece === input || piece.matches(CONTROLS)) continue;
              if (neutral(look(piece)) && piece.getBoundingClientRect().width >= rect.width * 0.6) found.part('bare', piece);
            }
          }
          return box;
        }
      }
      inside = box;
    }
  }

  const [lowest] = inputs;
  if (!lowest) return null;
  return chain(lowest.el).filter((el) => {
    const box = el.getBoundingClientRect();
    return box.height >= 40 && box.height <= 240 && box.width >= 280 && box.width <= 1000;
  }).at(-1) ?? null;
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
    else if (paint && paint.chroma <= NEUTRAL) found.part(`plain-${slot}`, el);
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
  if (anchor !== composer) return;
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

function findBubbles({ doc, look, found }: Scene, column: Span, skip: ReadonlySet<Element>): Element[] {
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
        if (neutral(skin) && (skin?.radius ?? 0) >= 8) found.part('card', el);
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

function markBubble({ look, found }: Scene, bubble: Element): void {
  found.region('userMessage', bubble);
  if ((look(bubble)?.padInline ?? 16) < 6) found.part('tight', bubble);
  for (const el of [...bubble.querySelectorAll('*')].slice(0, 80)) {
    if (el instanceof SVGElement || el.matches(CONTROLS)) continue;
    const skin = look(el);
    if (!skin) continue;
    if (skin.clamped) found.part('clamped', bubble);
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

function markControls(scene: Scene, composer: Element, rail: Element | null, tabs: Element | null, answers: readonly Element[]): void {
  const { doc, look, found } = scene;
  const dock = composer.getBoundingClientRect();
  const isHome = answers.length === 0 && (found.regions.userMessage?.size ?? 0) === 0;
  const { innerWidth: width } = doc.defaultView ?? window;

  for (const control of doc.querySelectorAll(CONTROLS)) {
    if (tabs?.contains(control) || control.closest(OVERLAYS)) continue;
    if (control.hasAttribute(REGION_ATTR) && look(control) === null) continue;
    if (control.closest(`[${REGION_ATTR}="userMessage"]`)) continue;
    const box = control.getBoundingClientRect();
    if (box.width < 12 || box.height < 12) continue;

    const skin = skinOf(scene, control);
    const target = skin?.el ?? control;
    const inComposer = composer.contains(control);
    const inRail = rail?.contains(control) ?? false;
    const inAnswer = answers.some((answer) => answer.contains(control));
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
    if (isPill && (isNear || inAnswer) && skin && skin.look.chroma < VIVID) {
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

export function detectGoogle(doc: Document): Detection | null {
  const view = currentView(doc);
  if (!view || !doc.body) return null;
  if (looker?.doc !== doc) looker = { doc, look: createLooker(doc) };
  const scene: Scene = { doc, look: looker.look, found: new Findings() };
  const { found } = scene;

  const composer = findComposer(scene);
  if (composer) {
    const box = composer.getBoundingClientRect();
    columns.set(doc, { left: box.left, right: box.right });
  }
  const column = columns.get(doc);
  if (!column) return null;

  const { innerHeight: height } = doc.defaultView ?? window;
  const rail = findRail(scene, height);
  const tabs = view === 'google-answer' ? findTabs(scene) : null;
  const answers: Element[] = [];

  if (view === 'google-answer') {
    const skip = new Set([composer, rail, tabs].filter((el) => el !== null));
    const turns = findAnswers(scene, findBubbles(scene, column, skip), composer, column, skip);
    for (const bubble of turns.bubbles) markBubble(scene, bubble);
    for (const answer of turns.answers) {
      found.region('assistantMessage', answer);
      readAnswer(scene, answer, column);
      answers.push(answer);
    }
  }

  const first = found.regions.userMessage?.values().next().value ?? answers[0];
  if (first) paintBehind(scene, first, null);
  if (tabs) paintBehind(scene, tabs, null);
  if (rail) paintBehind(scene, rail, null);
  if (composer) {
    paintBehind(scene, composer, composer);
    markControls(scene, composer, rail, tabs, answers);
    if (!first) findGreeting(scene, composer);
  }
  return { view, regions: found.regions, parts: found.parts };
}
