import type { Detection } from '../../core/types';
import { PART_ATTR, REGION_ATTR, setRegion } from '../../core/tagger';
import { nameOf } from './icons';
import { known, type Look } from './look';
import { CONTROLS, INPUTS } from './scene';

interface Sign {
  readonly tags: string;
  readonly region: string | null;
  readonly part: string | null;
  readonly look: Look | null;
}

type Dressing = readonly [el: Element, region: string | null, part: string | null, look: Look | null];

const BUBBLE_KEY = 'claudeBubbles';
export const USER_TEXT = '[data-testid="user-message"]';
const MAX_SIGNS = 600;
const MAX_QUICK = 4000;
const bubbleSigns = new Set<string>();
const bubbleSeen = new Map<string, WeakSet<Element>>();
const signs = new Map<string, Sign | null>();
const learned = new WeakMap<Element, string>();
const quickTagged = new Set<Element>();
let lastPath: string | null = null;

function bubbleSign(el: Element): string | null {
  const names = el.getAttribute('class')?.trim().split(/\s+/) ?? [];
  return names.length >= 3 ? `${el.localName}|${names.filter((name) => !/^(animate|opacity|fade)/.test(name)).sort().join(' ')}` : null;
}

function signOf(el: Element): string | null {
  const own = el.getAttribute('class');
  const id = el.getAttribute('data-testid');
  const control = el.closest(CONTROLS);
  if (!own && !id && !control) return null;
  const up = el.parentElement;
  const drawn = el.localName === 'svg' ? el.querySelector('path')?.getAttribute('d')?.slice(0, 40) : '';
  return [el.localName, own, id, el.getAttribute('role'), control ? nameOf(control) : '', drawn, up?.localName, up?.getAttribute('class')].join('|');
}

export function bubbleAround(text: Element): Element | null {
  let el: Element | null = text;
  for (let depth = 0; el && depth < 5 && el !== el.ownerDocument.body; depth++, el = el.parentElement) {
    const style: CSSStyleDeclaration = (el.ownerDocument.defaultView ?? window).getComputedStyle(el);
    if (el.getAttribute(REGION_ATTR) === 'userMessage' || parseFloat(style.borderTopLeftRadius) >= 8) return el;
  }
  return null;
}

export function isKnownBubble(el: Element): boolean {
  const sign = bubbleSigns.size > 0 ? bubbleSign(el) : null;
  return sign !== null && bubbleSigns.has(sign);
}

export async function loadBubbles(): Promise<void> {
  try {
    const stored: unknown = (await chrome.storage.local.get({ [BUBBLE_KEY]: [] }))[BUBBLE_KEY];
    if (Array.isArray(stored)) for (const sign of stored) if (typeof sign === 'string') bubbleSigns.add(sign);
  } catch {
  }
}

function learnBubble(el: Element): void {
  const sign = bubbleSign(el);
  if (sign === null || bubbleSigns.has(sign)) return;
  const seen = bubbleSeen.get(sign) ?? new WeakSet<Element>();
  const isSure = el.matches(USER_TEXT) || el.querySelector(USER_TEXT) !== null || (bubbleSeen.has(sign) && !seen.has(el));
  seen.add(el);
  bubbleSeen.set(sign, seen);
  if (!isSure) return;
  bubbleSigns.add(sign);
  try {
    void chrome.storage.local.set({ [BUBBLE_KEY]: [...bubbleSigns].slice(-6) })?.catch?.(() => {
    });
  } catch {
  }
}

export function learn(doc: Document, found: Detection): void {
  for (const el of found.regions.userMessage ?? []) learnBubble(el);
  const [composer] = found.regions.composer ?? [];
  const all = new Set([...Object.values(found.regions), ...Object.values(found.parts)].flatMap((els) => [...els]));
  for (const el of all) {
    if (!el.isConnected || composer?.contains(el) || el.contains(composer ?? null)) continue;
    const tags = `${el.getAttribute(REGION_ATTR) ?? ''}/${el.getAttribute(PART_ATTR) ?? ''}`;
    if (learned.get(el) === tags) continue;
    learned.set(el, tags);
    const sign = signOf(el);
    if (sign === null) continue;
    const before = signs.get(sign);
    if (before === null) continue;
    if (before) {
      if (before.tags !== tags) signs.set(sign, null);
      continue;
    }
    if (signs.size >= MAX_SIGNS) continue;
    const [first] = el.getAttribute('class')?.trim().split(/\s+/) ?? [];
    const twins = first ? [...doc.getElementsByClassName(first)].slice(0, 300) : [];
    const isMixed = twins.some((twin) => !twin.hasAttribute(REGION_ATTR) && !twin.hasAttribute(PART_ATTR) && signOf(twin) === sign);
    signs.set(sign, isMixed ? null : { tags, region: el.getAttribute(REGION_ATTR), part: el.getAttribute(PART_ATTR), look: known.get(el)?.look ?? null });
  }
}

function dress(...[el, region, part, look]: Dressing): void {
  if (!known.has(el) && look) known.set(el, { key: '', look });
  if (region) setRegion(el, region);
  if (part) el.setAttribute(PART_ATTR, part);
  quickTagged.add(el);
}

export function quick(doc: Document, records: readonly MutationRecord[]): boolean {
  const added = new Set<Element>();
  for (const { addedNodes } of records) {
    for (const node of addedNodes) if (node instanceof Element && node.isConnected && !(node instanceof SVGElement && node.localName !== 'svg')) added.add(node);
  }
  let isNew = false;
  const { pathname } = new URL(doc.URL);
  if (pathname !== lastPath) {
    isNew = lastPath !== null;
    lastPath = pathname;
  }
  if (added.size === 0) return isNew;
  let budget = MAX_QUICK;
  const isTagged = (el: Element): boolean => el.hasAttribute(REGION_ATTR) || el.hasAttribute(PART_ATTR);
  const dressings: Dressing[] = [];
  for (const node of added) {
    if (node.closest('[data-pc-region="composer"]')) continue;
    if (node.matches(INPUTS) || node.querySelector(INPUTS)) isNew = true;
    const texts = node.matches(USER_TEXT) ? [node] : [...node.querySelectorAll(USER_TEXT)];
    const sure = new Set(texts.map(bubbleAround).filter((el) => el !== null));
    for (const el of sure) if (!isTagged(el)) dressings.push([el, 'userMessage', null, null]);
    for (const el of [node, ...node.querySelectorAll('*')]) {
      if (budget-- <= 0) break;
      if (sure.has(el) || isTagged(el) || (el instanceof SVGElement && el.localName !== 'svg')) continue;
      if (isKnownBubble(el) && !el.querySelector(INPUTS)) {
        dressings.push([el, 'userMessage', null, null]);
        continue;
      }
      const sign = signs.size > 0 ? signOf(el) : null;
      const plan = sign === null ? null : signs.get(sign);
      if (plan) dressings.push([el, plan.region, plan.part, plan.look]);
    }
  }
  for (const dressing of dressings) dress(...dressing);
  return isNew;
}

export function settleQuick(found: Detection): void {
  const bubbles = new Set(found.regions.userMessage);
  const regions = new Set(Object.values(found.regions).flatMap((els) => [...els]));
  const parts = new Set(Object.values(found.parts).flatMap((els) => [...els]));
  for (const el of quickTagged) {
    const isBubble = bubbles.has(el);
    const isEarly = found.view !== 'claude-chat' && el.getAttribute(REGION_ATTR) === 'userMessage';
    if (el.isConnected && !isBubble && !isEarly) {
      if (!regions.has(el)) setRegion(el, null);
      if (!parts.has(el)) el.removeAttribute(PART_ATTR);
    }
    if (!isEarly || !el.isConnected) quickTagged.delete(el);
  }
}
