import { REGIONS, type RegionSelectors } from './types';

export const REGION_ATTR = 'data-pc-region';

interface Rule {
  /** Index into REGIONS; lower wins. */
  readonly rank: number;
  readonly selector: string;
}

export interface Tagger {
  /** Tag every match inside `root` (inclusive). */
  tagTree(root: Element): void;
  /** Tag newly inserted elements, plus the neighbours their insertion may affect. */
  tagAdded(nodes: Iterable<Element>): void;
  /** Untag elements that left the document, so they are not retained. */
  release(nodes: Iterable<Element>): void;
  /** Remove every attribute this tagger added. */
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
    // The page shell is never tagged: theme detection reads html/body
    // backgrounds, which must stay free of our styling.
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
        // A selector failing at match time only disables itself.
      }
    }
  }

  function tagTree(root: Element): void {
    for (const { rank, selector } of rules) {
      try {
        if (root.matches(selector)) tag(root, rank);
        for (const el of root.querySelectorAll(selector)) tag(el, rank);
      } catch {
        // A selector failing at match time only disables itself.
      }
    }
  }

  return {
    tagTree,

    tagAdded(nodes) {
      if (rules.length === 0) return;
      // Ancestors and their children can start matching because of an insertion
      // (`:has()`, sibling combinators), so they are re-checked once per batch.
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
        if (node.isConnected) continue; // moved, not removed
        for (const el of [node, ...node.querySelectorAll(`[${REGION_ATTR}]`)]) {
          if (tagged.delete(el)) el.removeAttribute(REGION_ATTR);
        }
      }
    },

    clear() {
      for (const el of tagged.keys()) el.removeAttribute(REGION_ATTR);
      tagged.clear();
      // The page may have cloned tagged elements; strip those copies too.
      for (const el of doc.querySelectorAll(`[${REGION_ATTR}]`)) {
        el.removeAttribute(REGION_ATTR);
      }
    },
  };
}
