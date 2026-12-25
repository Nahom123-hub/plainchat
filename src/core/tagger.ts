import { REGIONS, type RegionSelectors } from './types';

export const REGION_ATTR = 'data-pc-region';

interface Rule {
  readonly rank: number;
  readonly selector: string;
}

export interface Tagger {
  tagTree(root: Element): void;
  tagAdded(nodes: Iterable<Element>): void;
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
    regions[region]
      .filter((selector) => isValidSelector(doc, selector))
      .map((selector) => ({ rank, selector })),
  );
  const tagged = new Map<Element, number>();

  function tag(el: Element, rank: number): void {
    if (el === doc.documentElement || el === doc.body || el === doc.head) return;
    const current = tagged.get(el);
    if (current !== undefined && current <= rank) return;
    const region = REGIONS[rank];
    if (region === undefined) return;
    tagged.set(el, rank);
    el.setAttribute(REGION_ATTR, region);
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

    release(nodes) {
      for (const node of nodes) {
        if (node.isConnected) continue;
        for (const el of [node, ...node.querySelectorAll(`[${REGION_ATTR}]`)]) {
          if (tagged.delete(el)) el.removeAttribute(REGION_ATTR);
        }
      }
    },

    clear() {
      for (const el of tagged.keys()) el.removeAttribute(REGION_ATTR);
      tagged.clear();
      for (const el of doc.querySelectorAll(`[${REGION_ATTR}]`)) {
        el.removeAttribute(REGION_ATTR);
      }
    },
  };
}
