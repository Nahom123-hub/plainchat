export type { Scene } from './detect';

export const CONTROLS = 'a[href], button, [role="button"], input[type="submit"], input[type="button"]';

export const boxOf = (el: Element): DOMRect => el.getBoundingClientRect();
export const near = (a: number, b: number, slack: number): boolean => Math.abs(a - b) <= slack;

export function chain(el: Element): Element[] {
  const out: Element[] = [];
  const { body } = el.ownerDocument;
  for (let a = el.parentElement; a && a !== body; a = a.parentElement) out.push(a);
  return out;
}
