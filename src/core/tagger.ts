import { REGIONS, type Detection, type Region, type RegionSelectors } from './types';

export const REGION_ATTR = 'data-pc-region';
export const PART_ATTR = 'data-pc-part';

const MARKED: ReadonlySet<string> = new Set<Region>([
  'menu', 'composerMenu', 'menuItem', 'menuHint', 'sidebarItem', 'primaryButton', 'button', 'userMessage', 'heading',
  'codeBlock', 'iconButton', 'menuTrigger',
]);

const markOf = (region: string): string => `data-pc-in-${region.toLowerCase()}`;

export function setRegion(el: Element, region: string | null): void {
  const before = el.getAttribute(REGION_ATTR);
  if (before === region) return;
  if (before !== null && MARKED.has(before)) el.removeAttribute(markOf(before));
  if (region === null) {
    el.removeAttribute(REGION_ATTR);
    return;
  }
  el.setAttribute(REGION_ATTR, region);
  if (MARKED.has(region)) el.setAttribute(markOf(region), '');
}

interface Rule {
  readonly rank: number;
  readonly selector: string;
}

export interface Tagger {
  readonly attributes: readonly string[];
  tagTree(root: Element): void;
  tagAdded(nodes: Iterable<Element>): void;
  tagChanged(nodes: Iterable<Element>): void;
  dependsOn(name: string, before: string | null, after: string | null): boolean;
  tagDetected(found: Detection | null): void;
  release(nodes: Iterable<Element>): void;
  clear(): void;
}

function isValidSelector(doc: Document, selector: string): boolean {
  try {
    doc.createDocumentFragment().querySelector(selector);
    return true;
  } catch {
    return false;
  }
}

const POSITIONAL = /:nth-|:only-|:last-|:first-|[~+]/;
const STRINGS = /"[^"]*"/g;

function namesIn(rules: readonly Rule[], pattern: RegExp): Set<string> {
  return new Set(
    rules.flatMap(({ selector }) =>
      [...selector.replace(STRINGS, '""').matchAll(pattern)].map((match) => match[1] ?? ''),
    ),
  );
}

function splitTop(text: string, separator: RegExp): string[] {
  const pieces = [''];
  let depth = 0;
  let quote = '';
  for (const char of text) {
    if (quote) quote = char === quote ? '' : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    if (depth === 0 && quote === '' && separator.test(char)) pieces.push('');
    else pieces[pieces.length - 1] += char;
  }
  return pieces.map((piece) => piece.trim()).filter(Boolean);
}

function hasTargets(selector: string): string[] {
  return selector.split(':has(').slice(1).flatMap((rest) => {
    let depth = 1;
    let end = 0;
    while (end < rest.length && depth > 0) {
      if (rest[end] === '(') depth++;
      if (rest[end] === ')') depth--;
      end++;
    }
    return splitTop(rest.slice(0, end - 1), /,/).map((part) => splitTop(part, /[\s>+~]/).at(-1) ?? '*');
  });
}

export function createTagger(doc: Document, regions: RegionSelectors): Tagger {
  const rules: Rule[] = REGIONS.flatMap((region, rank) =>
    (regions[region] ?? [])
      .filter((selector) => isValidSelector(doc, selector))
      .map((selector) => ({ rank, selector })),
  );
  const join = (list: readonly Rule[]): string => list.map(({ selector }) => selector).join(',');
  const isHolder = ({ selector }: Rule): boolean => selector.includes(':has(');
  const any = join(rules);
  const holders = join(rules.filter(isHolder));
  const targets = [...new Set(rules.flatMap(({ selector }) => hasTargets(selector)))].join(',');
  const positional = join(
    rules.filter((rule) => !isHolder(rule) && POSITIONAL.test(rule.selector.replace(STRINGS, '""'))),
  );
  const classes = namesIn(rules, /\.([\w-]+)/g);
  const names = namesIn(rules, /\[([\w-]+)/g);
  if (classes.size > 0) names.add('class');
  const tagged = new Map<Element, number>();
  let detected = new Map<Element, number>();
  let parts = new Map<Element, string>();

  const isRoot = (el: Element): boolean =>
    el === doc.documentElement || el === doc.body || el === doc.head;

  function render(el: Element): void {
    const rank = Math.min(tagged.get(el) ?? Infinity, detected.get(el) ?? Infinity);
    setRegion(el, REGIONS[rank] ?? null);
  }

  function rankOf(el: Element): number | undefined {
    if (isRoot(el)) return undefined;
    return rules.find(({ selector }) => el.matches(selector))?.rank;
  }

  function tag(el: Element): void {
    const rank = rankOf(el);
    if (rank === undefined) return;
    const current = tagged.get(el);
    if (current !== undefined && current <= rank) return;
    tagged.set(el, rank);
    render(el);
  }

  function retag(el: Element): void {
    const rank = rankOf(el);
    if (rank === tagged.get(el)) return;
    if (rank === undefined) tagged.delete(el);
    else tagged.set(el, rank);
    render(el);
  }

  function tagTree(root: Element): void {
    if (any === '') return;
    if (root.matches(any)) tag(root);
    if (root.firstElementChild) root.querySelectorAll(any).forEach(tag);
  }

  function tagAround(nodes: readonly Element[]): void {
    const isTarget = (node: Element): boolean =>
      node.matches(targets) || (node.firstElementChild !== null && node.querySelector(targets) !== null);
    const around = [positional, targets !== '' && nodes.some(isTarget) ? holders : '']
      .filter(Boolean)
      .join(',');
    if (around === '') return;
    const ancestors = new Set<Element>();
    for (const node of nodes) {
      for (let a = node.parentElement; a && !ancestors.has(a); a = a.parentElement) ancestors.add(a);
    }
    for (const ancestor of ancestors) {
      if (ancestor.matches(around)) tag(ancestor);
      for (const child of ancestor.children) if (child.matches(around)) tag(child);
    }
  }

  return {
    tagTree,

    attributes: [...names],

    dependsOn(name, before, after) {
      if (before === after) return false;
      if (name !== 'class') return names.has(name);
      const old = new Set(before?.split(/\s+/));
      const now = new Set(after?.split(/\s+/));
      return [...classes].some((token) => old.has(token) !== now.has(token));
    },

    tagAdded(nodes) {
      const live = [...nodes].filter((node) => node.isConnected);
      live.forEach(tagTree);
      tagAround(live);
    },

    tagChanged(nodes) {
      const live = [...nodes].filter((node) => node.isConnected);
      for (const node of live) {
        retag(node);
        node.querySelectorAll(`[${REGION_ATTR}]`).forEach(retag);
        tagTree(node);
      }
      tagAround(live);
    },

    tagDetected(found) {
      const before = detected;
      const partsBefore = parts;
      detected = new Map();
      parts = new Map();
      REGIONS.forEach((region, rank) => {
        for (const el of found?.regions[region] ?? []) {
          if (!isRoot(el) && !detected.has(el)) detected.set(el, rank);
        }
      });
      for (const [part, els] of Object.entries(found?.parts ?? {})) {
        for (const el of els) {
          if (isRoot(el)) continue;
          const current = parts.get(el);
          parts.set(el, current === undefined ? part : `${current} ${part}`);
        }
      }
      for (const el of before.keys()) if (!detected.has(el)) render(el);
      for (const [el, rank] of detected) if (before.get(el) !== rank) render(el);
      for (const el of partsBefore.keys()) if (!parts.has(el)) el.removeAttribute(PART_ATTR);
      for (const [el, part] of parts) {
        if (partsBefore.get(el) !== part) el.setAttribute(PART_ATTR, part);
      }
    },

    release(nodes) {
      for (const node of nodes) {
        if (node.isConnected) continue;
        for (const el of [node, ...node.querySelectorAll(`[${REGION_ATTR}], [${PART_ATTR}]`)]) {
          const known = [tagged.delete(el), detected.delete(el)];
          if (known.includes(true)) setRegion(el, null);
          if (parts.delete(el)) el.removeAttribute(PART_ATTR);
        }
      }
    },

    clear() {
      for (const el of [...tagged.keys(), ...detected.keys()]) setRegion(el, null);
      for (const el of parts.keys()) el.removeAttribute(PART_ATTR);
      tagged.clear();
      detected.clear();
      parts.clear();
      for (const el of doc.querySelectorAll(`[${REGION_ATTR}], [${PART_ATTR}]`)) {
        setRegion(el, null);
        el.removeAttribute(PART_ATTR);
      }
    },
  };
}
