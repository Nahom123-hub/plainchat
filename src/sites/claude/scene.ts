import type { Region } from '../../core/types';

export const INPUTS = 'textarea, [role="textbox"], [contenteditable]:not([contenteditable="false"])';
export const CONTROLS = 'a[href], button, [role="button"], [role="link"]';
export const MENUS = '[role="menu"], [role="listbox"]';
export const DIALOGS = '[role="dialog"], [role="alertdialog"], dialog, [aria-modal="true"]';
export const OVERLAYS = `${DIALOGS}, ${MENUS}`;
export const CONTENT = 'p, ul, ol, table, pre, blockquote, h1, h2, h3, h4, h5, h6';
const INLINE = 'span, strong, b, em, i, u, s, a, code, mark, sup, sub, br, wbr, small, q, cite, svg, math, button';

export class Findings {
  readonly regions: Partial<Record<Region, Set<Element>>> = {};
  readonly parts: Record<string, Set<Element>> = {};

  region(name: Region, el: Element): void {
    (this.regions[name] ??= new Set()).add(el);
  }

  part(name: string, el: Element): void {
    (this.parts[name] ??= new Set()).add(el);
  }

  has(name: string, el: Element): boolean {
    return this.parts[name]?.has(el) ?? false;
  }
}

export interface Scene {
  readonly doc: Document;
  readonly found: Findings;
  readonly width: number;
  readonly height: number;
}

export const boxOf = (el: Element): DOMRect => el.getBoundingClientRect();
export const near = (a: number, b: number, slack: number): boolean => Math.abs(a - b) <= slack;
export const sameBox = (a: DOMRect, b: DOMRect, slack: number): boolean =>
  near(a.left, b.left, slack) && near(a.right, b.right, slack) && near(a.top, b.top, slack) && near(a.bottom, b.bottom, slack);

export function chain(el: Element): Element[] {
  const out: Element[] = [];
  const { body } = el.ownerDocument;
  for (let up = el.parentElement; up && up !== body; up = up.parentElement) out.push(up);
  return out;
}

export function isTextLeaf(el: Element): boolean {
  let hasText = false;
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) hasText = true;
    else if (node instanceof Element && !node.matches(INLINE)) return false;
  }
  return hasText;
}
