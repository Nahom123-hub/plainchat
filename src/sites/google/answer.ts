import type { Look } from '../../core/look';
import type { Findings, Scene } from './detect';

const CONTENT = 'p, ul, ol, table, pre, blockquote, h1, h2, h3, h4, h5, h6, [role="heading"]';
const INLINE = 'span, strong, b, em, i, u, s, a, code, mark, sup, sub, br, wbr, button, svg, math, small, q, cite, [role="button"]';
const CLOSED = `${CONTENT}, button, a, svg, img, iframe, script, style, template, textarea, input, dialog, [role="button"], [role="dialog"], [role="menu"]`;
const MAX_TEXT_VISITS = 400;
const MAX_ANSWER_VISITS = 4000;

interface Span {
  readonly left: number;
  readonly right: number;
}

function isParagraph({ look }: Scene, el: Element, column: Span): boolean {
  if (!el.matches('div, section, span') || !el.hasChildNodes()) return false;
  let hasText = false;
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) hasText = true;
    else if (node instanceof Element) {
      if (!node.matches(INLINE)) return false;
      if (node.matches('span, strong, b, em, i, mark')) hasText = true;
    }
  }
  if (!hasText) return false;
  const own = look(el);
  if (!own || own.display === 'inline' || own.display.includes('flex') || own.fontSize < 15 || own.fontSize > 19) return false;
  const box = el.getBoundingClientRect();
  return box.height >= 18 && box.width >= (column.right - column.left) * 0.6;
}

const contents = new WeakMap<Element, Element>();

function firstContent(scene: Scene, root: Element, column: Span): Element | null {
  const known = contents.get(root);
  if (known && root.contains(known) && known.getBoundingClientRect().height >= 14) return known;
  const content = searchContent(scene, root, column);
  if (content) contents.set(root, content);
  return content;
}

function searchContent(scene: Scene, root: Element, column: Span): Element | null {
  if (root.matches(CONTENT)) return root;
  const block = [...root.querySelectorAll(CONTENT)].find((el) => el.getBoundingClientRect().height >= 14);
  if (block) return block;
  const stack = [root];
  for (let visits = 0; stack.length > 0 && visits < MAX_TEXT_VISITS; visits++) {
    const el = stack.pop();
    if (!el || el.matches(CLOSED)) continue;
    if (isParagraph(scene, el, column)) return el;
    for (let i = el.children.length - 1; i >= 0; i--) {
      const child = el.children[i];
      if (child) stack.push(child);
    }
  }
  return null;
}

function precedes(a: Element, b: Element): boolean {
  return !a.contains(b) && (b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
}

export function findAnswers(
  scene: Scene,
  candidates: readonly Element[],
  composer: Element | null,
  column: Span,
  skip: ReadonlySet<Element>,
): { bubbles: Element[]; answers: Element[] } {
  const bubbles: Element[] = [];
  const answers: Element[] = [];
  const { body } = scene.doc;
  const width = column.right - column.left;

  for (const bubble of candidates) {
    if (answers.some((answer) => answer.contains(bubble))) continue;
    bubbles.push(bubble);
    const mine: Element[] = [];
    climb: for (let el: Element | null = bubble; el && el !== body && mine.length === 0; el = el.parentElement) {
      if (composer && el.contains(composer)) break;
      for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
        if (skip.has(next) || (composer && next.contains(composer))) continue;
        const box = next.getBoundingClientRect();
        if (box.height < 14 || box.width < width * 0.6 || box.left > column.left + width * 0.2) continue;
        const inner = candidates.find((other) => next?.contains(other));
        const content = firstContent(scene, next, column);
        if (inner && !(content && precedes(content, inner))) {
          if (mine.length === 0) break climb;
          break;
        }
        if (content) mine.push(next);
      }
    }
    if (mine[0]) scene.found.part('lead', mine[0]);
    answers.push(...mine);
  }

  if (bubbles.length === 0) {
    const blocks = [...body.querySelectorAll(CONTENT)].filter((el) => {
      if ([...skip].some((zone) => zone.contains(el)) || el.closest('header, footer, nav, dialog, [role="dialog"], [role="navigation"], [role="contentinfo"], [role="menu"]')) return false;
      const box = el.getBoundingClientRect();
      return box.height >= 14 && box.width >= width * 0.6 && box.left >= column.left - 8 && box.right <= column.right + 8;
    });
    if (blocks.length >= 2) {
      for (const block of blocks) {
        if (answers.at(-1)?.contains(block)) continue;
        let top = block;
        for (let up = top.parentElement; up && up !== body; up = up.parentElement) {
          if (up.getBoundingClientRect().width > width + 16 || [...skip].some((zone) => up?.contains(zone))) break;
          top = up;
        }
        answers.push(top);
      }
    }
  }
  return { bubbles, answers };
}

interface Reading {
  readonly size: number;
  readonly key: string;
  readonly marks: readonly (readonly ['part' | 'code', string, Element])[];
}

const readings = new WeakMap<Element, Reading>();

export function readAnswer(scene: Scene, answer: Element, column: Span): void {
  const { doc, look, found } = scene;
  const size = answer.getElementsByTagName('*').length;
  const key = `${doc.styleSheets.length}|${doc.documentElement.className}|${doc.defaultView?.innerWidth}`;
  const known = readings.get(answer);
  if (known && known.size === size && known.key === key && known.marks.every(([, , el]) => el.isConnected)) {
    replay(found, known);
    return;
  }

  const marks: ['part' | 'code', string, Element][] = [];
  const stack: Element[] = [answer];
  for (let visits = 0; stack.length > 0 && visits < MAX_ANSWER_VISITS; visits++) {
    const el = stack.pop();
    if (!el) break;
    if (el.localName === 'pre') {
      marks.push(['code', '', codeBox(scene, el, answer)]);
      continue;
    }
    if (el !== answer && el.matches(CLOSED)) continue;
    if (isParagraph(scene, el, column)) {
      marks.push(['part', 'para', el]);
      continue;
    }
    if (el !== answer) {
      const own = look(el);
      const box = own && isCard(own) ? el.getBoundingClientRect() : null;
      if (box && box.width >= 120 && box.height >= 40) marks.push(['part', 'card', el]);
      else if (own?.spaced && isWrapper(own, el)) marks.push(['part', 'wrap', el]);
    }
    for (let i = el.children.length - 1; i >= 0; i--) {
      const child = el.children[i];
      if (child) stack.push(child);
    }
  }
  const reading: Reading = { size, key, marks };
  readings.set(answer, reading);
  replay(found, reading);
}

function replay(found: Findings, { marks }: Reading): void {
  for (const [kind, name, el] of marks) {
    if (kind === 'code') found.region('codeBlock', el);
    else found.part(name, el);
  }
}

function isCard(own: Look): boolean {
  return own.alpha >= 0.5 && own.chroma <= 48 && own.radius >= 8;
}

function isWrapper(own: Look, el: Element): boolean {
  const child = el.firstElementChild;
  return el.childElementCount === 1 && child !== null && own.display === 'block' && own.alpha < 0.05 && !own.edge && own.radius === 0 &&
    (child.matches(`${CONTENT}, div, section`)) && ![...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE);
}

function codeBox({ look }: Scene, pre: Element, answer: Element): Element {
  const box = pre.getBoundingClientRect();
  let el = pre.parentElement;
  for (let depth = 0; el && el !== answer && depth < 3; depth++, el = el.parentElement) {
    const own = look(el);
    if (own && isCard(own) && el.getBoundingClientRect().width <= box.width + 48) return el;
  }
  return pre;
}
