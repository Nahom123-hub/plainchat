import type { Guard } from '../../core/types';
import { admit, isInDock, revoke } from './allow';
import { currentView } from './gate';
import { hasMoved } from './row';
import { boxOf, CONTROLS } from './scene';

type Token = 'self' | 'before' | 'after' | 'calm';

interface Tint {
  readonly alpha: number;
  readonly hue: number;
}

export const GLOW_ATTR = 'data-pc-glow';

const COLOURS = /(rgba?|color|oklch|oklab|lch|lab)\(([^()]*)\)|#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const MEDIA = 'canvas, svg, video, img, picture';
const CONTENT = `${CONTROLS}, input, textarea, select, iframe, [contenteditable]:not([contenteditable="false"]), [aria-label]:not([aria-label=""]), [alt]:not([alt=""]), [role]:not([role="presentation"], [role="none"]), [tabindex]:not([tabindex="-1"])`;
const HOLDERS = `${CONTROLS}, [role="img"], [role="link"], picture`;
const ANSWER = '[data-pc-region="assistantMessage"], [data-pc-region="userMessage"], [data-pc-part~="card"], [data-pc-part~="file"], figure, table, pre, li, p, [role="img"]';
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'BR', 'IFRAME', 'TEXTAREA', 'INPUT']);
const MAX_SCAN = 500;
const MAX_FIRST = 3000;
const WATCH_MS = 3500;
const RECENT_MS = 20000;
const seen = new WeakMap<Document, number>();

function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (span < 60) return -1;
  const turn = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return turn * 60;
}

function readTints(value: string): Tint[] {
  const tints: Tint[] = [];
  for (const [, kind = '', body = '', hex] of value.matchAll(COLOURS)) {
    if (hex) {
      const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
      const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16));
      tints.push({ alpha: 1, hue: hueOf(r, g, b) });
      continue;
    }
    const [x = 0, y = 0, z = 0, alpha = 1] = (body.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    const name = kind.toLowerCase();
    if (name.startsWith('rgb')) tints.push({ alpha, hue: hueOf(x, y, z) });
    else if (name === 'color') tints.push({ alpha, hue: hueOf(x * 255, y * 255, z * 255) });
    else {
      const isPolar = name.endsWith('lch');
      const strength = isPolar ? y : Math.hypot(y, z);
      const angle = isPolar ? z : (Math.atan2(z, y) * 180) / Math.PI;
      tints.push({ alpha, hue: strength >= (name.startsWith('ok') ? 0.08 : 25) ? (angle + 360) % 360 : -1 });
    }
  }
  return tints;
}

const vividHues = (value: string): number[] => readTints(value).filter(({ alpha, hue }) => alpha > 0.02 && hue >= 0).map(({ hue }) => hue);
const isVivid = (value: string): boolean => vividHues(value).length > 0;

function isRainbow(value: string): boolean {
  const hues = vividHues(value);
  return hues.some((a) => hues.some((b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) >= 40));
}

const blurOf = (filter: string): number => Math.max(0, ...[...filter.matchAll(/blur\(([\d.]+)px\)/g)].map(([, size]) => Number(size)));

function hasHalo(shadow: string): boolean {
  if (shadow === 'none' || !isVivid(shadow)) return false;
  return shadow.split(/,(?![^(]*\))/).some((part) => {
    const [, , blur = 0] = (part.replace(COLOURS, '').match(/-?[\d.]+px/g) ?? []).map(parseFloat);
    return blur >= 10 && isVivid(part);
  });
}

function drawingIn(image: string): string {
  if (!image.startsWith('url("data:image/svg')) return image;
  try {
    return decodeURIComponent(image);
  } catch {
    return image;
  }
}

function isPainted(style: CSSStyleDeclaration): boolean {
  const { backgroundImage, filter } = style;
  const isText = style.backgroundClip === 'text' || style.getPropertyValue('-webkit-background-clip') === 'text';
  if (backgroundImage !== 'none' && !isText) {
    const image = drawingIn(backgroundImage);
    if (isRainbow(image)) return true;
    if (/(radial|conic)-gradient/.test(image) && isVivid(image) && readTints(image).some(({ alpha }) => alpha <= 0.02)) return true;
    if (isVivid(image) && (blurOf(filter) >= 6 || style.animationName !== 'none')) return true;
  }
  if (style.borderImageSource !== 'none' && isRainbow(style.borderImageSource)) return true;
  if (hasHalo(style.boxShadow)) return true;
  if (filter.includes('drop-shadow') && isVivid(filter)) return true;
  if (blurOf(filter) >= 6 && isVivid(style.backgroundColor)) return true;
  const edges = [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor];
  return parseFloat(style.borderTopWidth) > 0 && isRainbow(edges.join(' '));
}

const isBare = (el: Element): boolean => !el.matches(CONTENT) && el.querySelector(CONTENT) === null && !/\S/.test(el.textContent ?? '');

function isLayer(el: Element, view: Window): boolean {
  let isFloating = false;
  let isPassive = el.closest('[aria-hidden="true"]') !== null;
  for (let up: Element | null = el, depth = 0; up && depth < 4 && isBare(up); up = up.parentElement, depth++) {
    const style = view.getComputedStyle(up);
    if (style.position === 'absolute' || style.position === 'fixed') isFloating = true;
    if (style.pointerEvents === 'none' || Number(style.zIndex) < 0) isPassive = true;
  }
  return isFloating && isPassive;
}

function reaches(el: Element, dock: DOMRect | null, view: Window): boolean {
  const box = boxOf(el);
  if (box.width < 24 || box.height < 24) return false;
  if (box.width * box.height >= view.innerWidth * view.innerHeight * 0.3) return true;
  return dock !== null && box.width >= dock.width * 0.4 && box.left < dock.right + 60 && box.right > dock.left - 60 &&
    box.top < dock.bottom + 60 && box.bottom > dock.top - 60;
}

export const hasGlowed = (doc: Document): boolean => performance.now() - (seen.get(doc) ?? -Infinity) < RECENT_MS;

export function watchGlow(doc: Document, run: () => void): Guard {
  const view = doc.defaultView ?? window;
  const marked = new Set<Element>();
  let until = 0;
  let timer: number | undefined;
  let frame = 0;

  const dockOf = (): Element | null => doc.querySelector('[data-pc-region="composer"]');
  const rectOf = (el: Element | null): DOMRect | null => (el ? boxOf(el) : null);

  function mark(el: Element, token: Token): void {
    const now = el.getAttribute(GLOW_ATTR)?.split(' ') ?? [];
    if (now.includes(token)) return;
    el.setAttribute(GLOW_ATTR, [...now, token].join(' '));
    marked.add(el);
  }

  function isStaged(el: Element, style: CSSStyleDeclaration): boolean {
    if (style.animationName !== 'none' || blurOf(style.filter) >= 6 || el.getAnimations().length > 0 || el.closest(CONTROLS)) return true;
    const dock = dockOf();
    const parent = el.parentElement;
    return (dock !== null && (dock.contains(el) || (parent !== null && parent !== doc.body && parent.contains(dock)))) || isLayer(el, view);
  }

  function tidy(): void {
    for (const el of marked) {
      if (el.isConnected && !el.closest(ANSWER)) continue;
      el.removeAttribute(GLOW_ATTR);
      marked.delete(el);
    }
  }

  function judge(el: Element, dock: DOMRect | null): void {
    if (SKIPPED.has(el.tagName.toUpperCase()) || el === doc.documentElement || el.closest(ANSWER)) return;
    if (isInDock(doc, el) && !el.parentElement?.closest(CONTROLS)) return;
    const now = el.getAttribute(GLOW_ATTR) ?? '';
    if (now.includes('self')) return;
    if (el.matches(MEDIA) || (el.localName.includes('-') && el.shadowRoot && el.childElementCount === 0)) {
      if (!el.parentElement?.closest(HOLDERS) && isBare(el) && isLayer(el, view) && reaches(el, dock, view)) mark(el, 'self');
      return;
    }
    if (el instanceof SVGElement) return;
    const style = view.getComputedStyle(el);
    const canHide = el !== doc.body;
    if (!now.includes('calm') && isPainted(style)) {
      const isEmpty = canHide && isBare(el);
      if (isEmpty && !isStaged(el, style)) return;
      mark(el, isEmpty ? 'self' : 'calm');
      if (isEmpty) return;
    } else if (canHide && blurOf(style.filter) >= 6 && el.childElementCount > 0 && isBare(el)) {
      const isColoured = [...el.querySelectorAll('*')].slice(0, 20).some((child) => {
        const own = view.getComputedStyle(child);
        return child.matches(MEDIA) || isVivid(`${own.backgroundImage} ${own.backgroundColor}`);
      });
      if (isColoured) {
        mark(el, 'self');
        return;
      }
    }
    for (const side of ['before', 'after'] as const) {
      if (now.includes(side) || (side === 'after' && /(^| )(rest|wait)( |$)/.test(el.getAttribute('data-pc-part') ?? ''))) continue;
      const own = view.getComputedStyle(el, `::${side}`);
      if (/^(["'])\s*\1$/.test(own.content) && isPainted(own)) mark(el, side);
    }
  }

  function scan(root: Element, dock: DOMRect | null, limit = MAX_SCAN): void {
    const queue: Element[] = [root];
    for (let at = 0; at < queue.length && at < limit; at++) {
      const el = queue[at];
      if (!el || SKIPPED.has(el.tagName.toUpperCase()) || el.matches(ANSWER)) continue;
      judge(el, dock);
      if (el.localName !== 'svg' && !el.getAttribute(GLOW_ATTR)?.includes('self')) queue.push(...el.children);
    }
  }

  function sweep(): void {
    tidy();
    const dock = dockOf();
    const rect = rectOf(dock);
    for (let el: Element | null = dock; el && el !== doc.documentElement; el = el.parentElement) {
      judge(el, rect);
      if (el === doc.body) break;
      for (const child of [...(el.parentElement?.children ?? [])].slice(0, 40)) if (child !== el) judge(child, rect);
    }
    if (dock) scan(dock, rect, 80);
    for (const { effect } of doc.getAnimations()) if (effect instanceof KeyframeEffect && effect.target) judge(effect.target, rect);
  }

  function loop(): void {
    frame = 0;
    timer = undefined;
    if (currentView(doc)) {
      sweep();
      if (hasMoved(doc)) run();
    }
    if (performance.now() >= until) return;
    timer = view.setTimeout(() => {
      frame = view.requestAnimationFrame(loop);
    });
  }

  function follow(): void {
    until = performance.now() + WATCH_MS;
    seen.set(doc, performance.now());
    if (timer === undefined && frame === 0) frame = view.requestAnimationFrame(loop);
  }

  function check(records: readonly MutationRecord[]): void {
    if (!currentView(doc)) return;
    admit(doc, records);
    const roots = new Set<Element>();
    const singles = new Set<Element>();
    for (const { type, target, addedNodes, attributeName } of records) {
      if (!(target instanceof Element) || target.closest(ANSWER) || target.closest('svg, head')) continue;
      const { parentElement } = target;
      if (type === 'childList') {
        for (const node of addedNodes) if (node instanceof Element && node.isConnected) roots.add(node);
      } else if (attributeName === 'style') singles.add(target);
      else roots.add(target === doc.body || parentElement === null || parentElement === doc.body ? target : parentElement);
    }
    if (roots.size === 0 && singles.size === 0) return;
    const rect = rectOf(dockOf());
    for (const root of roots) {
      let isInside = false;
      for (let up = root.parentElement; up && !isInside; up = up.parentElement) isInside = roots.has(up);
      if (!isInside) scan(root === doc.documentElement ? doc.body ?? root : root, rect);
    }
    for (const el of singles) judge(el, rect);
    tidy();
  }

  const onStart = ({ target }: Event): void => {
    if (target instanceof Element && currentView(doc)) judge(target, rectOf(dockOf()));
  };
  const onFocus = (): void => {
    if (currentView(doc)) sweep();
  };
  const onScroll = ({ target }: Event): void => {
    if (target instanceof Element && isInDock(doc, target) && hasMoved(doc)) run();
  };
  const onSend = (event: Event): void => {
    if (event instanceof KeyboardEvent && event.key !== 'Enter') return;
    onFocus();
    follow();
  };
  const listeners: readonly (readonly [string, (event: Event) => void])[] = [
    ['animationstart', onStart], ['transitionrun', onStart], ['focusin', onFocus], ['focusout', onFocus],
    ['scroll', onScroll], ['keydown', onSend], ['click', onSend], ['submit', onSend],
  ];
  for (const [name, listener] of listeners) doc.addEventListener(name, listener, true);
  if (doc.body && currentView(doc)) scan(doc.body, null, MAX_FIRST);
  follow();

  return {
    check,
    stop() {
      for (const [name, listener] of listeners) doc.removeEventListener(name, listener, true);
      view.clearTimeout(timer);
      view.cancelAnimationFrame(frame);
      for (const el of marked) el.removeAttribute(GLOW_ATTR);
      marked.clear();
      revoke(doc);
      seen.delete(doc);
    },
  };
}
