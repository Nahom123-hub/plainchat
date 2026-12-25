import { REGIONS, type Detection, type RegionSelectors } from './types';

export const REGION_ATTR = 'data-pc-region';
export const PART_ATTR = 'data-pc-part';

interface Rule {
  readonly rank: number;
  readonly selector: string;
}

export interface Tagger {
  tagTree(root: Element): void;
  tagAdded(nodes: Iterable<Element>): void;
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

export function createTagger(doc: Document, regions: RegionSelectors): Tagger {
  const rules: Rule[] = REGIONS.flatMap((region, rank) =>
    (regions[region] ?? [])
      .filter((selector) => isValidSelector(doc, selector))
      .map((selector) => ({ rank, selector })),
  );
  const tagged = new Map<Element, number>();
  let detected = new Map<Element, number>();
  let parts = new Map<Element, string>();

  const isRoot = (el: Element): boolean =>
    el === doc.documentElement || el === doc.body || el === doc.head;

  function render(el: Element): void {
    const rank = Math.min(tagged.get(el) ?? Infinity, detected.get(el) ?? Infinity);
    const region = REGIONS[rank];
    if (region === undefined) el.removeAttribute(REGION_ATTR);
    else if (el.getAttribute(REGION_ATTR) !== region) el.setAttribute(REGION_ATTR, region);
  }

  function tag(el: Element, rank: number): void {
    if (isRoot(el)) return;
    const current = tagged.get(el);
    if (current !== undefined && current <= rank) return;
    tagged.set(el, rank);
    render(el);
  }

  function matchElement(el: Element): void {
    for (const { rank, selector } of rules) {
      try {
        if (el.matches(selector)) tag(el, rank);
      } catch {
      }
    }
  }

  function tagTree(root: Element): void {
    for (const { rank, selector } of rules) {
      try {
        if (root.matches(selector)) tag(root, rank);
        for (const el of root.querySelectorAll(selector)) tag(el, rank);
      } catch {
      }
    }
  }

  return {
    tagTree,

    tagAdded(nodes) {
      if (rules.length === 0) return;
      const ancestors = new Set<Element>();
      for (const node of nodes) {
        if (!node.isConnected) continue;
        tagTree(node);
        for (let a = node.parentElement; a && !ancestors.has(a); a = a.parentElement) {
          ancestors.add(a);
        }
      }
      const neighbours = new Set<Element>(ancestors);
      for (const ancestor of ancestors) {
        for (const child of ancestor.children) neighbours.add(child);
      }
      neighbours.forEach(matchElement);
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
          if (known.includes(true)) el.removeAttribute(REGION_ATTR);
          if (parts.delete(el)) el.removeAttribute(PART_ATTR);
        }
      }
    },

    clear() {
      for (const el of [...tagged.keys(), ...detected.keys()]) el.removeAttribute(REGION_ATTR);
      for (const el of parts.keys()) el.removeAttribute(PART_ATTR);
      tagged.clear();
      detected.clear();
      parts.clear();
      for (const el of doc.querySelectorAll(`[${REGION_ATTR}], [${PART_ATTR}]`)) {
        el.removeAttribute(REGION_ATTR);
        el.removeAttribute(PART_ATTR);
      }
    },
  };
}
