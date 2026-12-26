import type { Look } from '../../core/look';
import type { Findings, Scene } from './detect';
import { FORMULA, readFormulas } from './formula';

const CONTENT = 'p, ul, ol, table, pre, blockquote, h1, h2, h3, h4, h5, h6, [role="heading"]';
const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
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
      if (!node.matches(INLINE)) {
        const child = look(node);
        if (!child || !(child.display.startsWith('inline') || child.display === 'none' || child.position === 'absolute')) return false;
        continue;
      }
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
  const block = [...root.querySelectorAll(CONTENT)].find((el) => {
    const box = el.getBoundingClientRect();
    return box.height >= 14 && box.left < column.right;
  });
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
  panels: readonly Element[],
): { bubbles: Element[]; answers: Element[]; leads: Set<Element> } {
  const bubbles: Element[] = [];
  const leads = new Set<Element>();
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
    if (mine[0]) leads.add(mine[0]);
    answers.push(...mine);
  }

  if (bubbles.length === 0) {
    const blocks = [...body.querySelectorAll(CONTENT)].filter((el) => {
      if ([...skip].some((zone) => zone.contains(el)) || el.closest('header, footer, nav, dialog, [role="dialog"], [role="navigation"], [role="contentinfo"], [role="menu"]')) return false;
      const box = el.getBoundingClientRect();
      return box.height >= 14 && box.width >= width * 0.6 && box.left >= column.left - 8 && box.right <= column.right + 8;
    });
    if (blocks.length >= 2) {
      const zones = [...skip, ...panels];
      for (const block of blocks) {
        if (answers.at(-1)?.contains(block)) continue;
        let top = block;
        for (let up = top.parentElement; up && up !== body; up = up.parentElement) {
          if (up.getBoundingClientRect().width > width + 16 || zones.some((zone) => up?.contains(zone))) break;
          top = up;
        }
        answers.push(top);
      }
    }
  }
  return { bubbles, answers, leads };
}

type Mark = readonly [kind: 'part' | 'code' | 'piece', name: string, el: Element];

interface Reading {
  readonly size: number;
  readonly key: string;
  readonly marks: readonly Mark[];
}

const readings = new WeakMap<Element, Reading>();

export function readAnswer(scene: Scene, answer: Element, column: Span, panels: readonly Element[], isFirst: boolean): void {
  const { doc, found } = scene;
  const mine = panels.filter((panel) => answer.contains(panel));
  const size = answer.getElementsByTagName('*').length;
  const key = `${doc.styleSheets.length}|${doc.documentElement.className}|${doc.defaultView?.innerWidth}|${mine.length}|${isFirst}|${answer.textContent?.length}`;
  const known = readings.get(answer);
  if (known && known.size === size && known.key === key && known.marks.every(([, , el]) => el.isConnected)) {
    replay(found, known);
    return;
  }

  const marks: Mark[] = [];
  const foreign = findForeign(scene, answer, mine);
  const pieces = split(answer, foreign).filter((el) => el === answer || firstContent(scene, el, column) !== null);
  pieces.forEach((piece, index) => {
    marks.push(['piece', '', piece]);
    if (isFirst && index === 0) marks.push(['part', 'lead', piece]);
    readPiece(scene, piece, column, marks);
  });
  for (const el of foreign) {
    const own = scene.look(el);
    if (!mine.includes(el) && own && isCard(own)) marks.push(['part', 'card', el]);
  }
  rankHeadings(pieces, marks);
  const reading: Reading = { size, key, marks };
  readings.set(answer, reading);
  replay(found, reading);
}

function findForeign({ look }: Scene, answer: Element, panels: readonly Element[]): Element[] {
  const foreign = new Set<Element>(panels);
  for (const el of answer.querySelectorAll('p, ul, ol, table, h1, h2, h3, h4, h5, h6, [role="heading"]')) {
    if ([...foreign].some((zone) => zone.contains(el)) || el.parentElement?.closest('li, td, th, blockquote')) continue;
    let card: Element | null = null;
    for (let up = el.parentElement; up && up !== answer && answer.contains(up); up = up.parentElement) {
      const own = look(up);
      if (own && own.radius >= 8 && (isCard(own) || own.edge) && el.localName !== 'table') card = up;
    }
    const item = el.matches('ul, ol') ? el.querySelector(':scope > li') : null;
    const isProse = !el.matches('ul, ol') || (item !== null && look(item)?.display === 'list-item' && look(el)?.display === 'block');
    if (card) foreign.add(card);
    else if (!isProse) foreign.add(el);
  }
  return [...foreign];
}

function split(el: Element, foreign: readonly Element[]): Element[] {
  if (foreign.includes(el)) return [];
  if (!foreign.some((zone) => el.contains(zone))) return [el];
  return [...el.children].flatMap((child) => split(child, foreign));
}

function rankHeadings(pieces: readonly Element[], marks: Mark[]): void {
  const heads = pieces.flatMap((piece) => [...(piece.matches(HEADING) ? [piece] : []), ...piece.querySelectorAll(HEADING)]);
  const levelOf = (el: Element): number => Number(el.getAttribute('aria-level') ?? /^h(\d)$/.exec(el.localName)?.[1] ?? 2);
  const levels = [...new Set(heads.map(levelOf))].sort((a, b) => a - b);
  for (const el of heads) marks.push(['part', `head-${Math.min(3, levels.indexOf(levelOf(el)) + 1)}`, el]);
}

function readPiece(scene: Scene, piece: Element, column: Span, marks: Mark[]): void {
  const { look } = scene;
  const formulas = new Set<Element>();
  for (const [name, el] of readFormulas(scene, piece)) {
    marks.push(['part', name, el]);
    if (name === 'formula') formulas.add(el);
  }
  const stack: Element[] = [piece];
  for (let visits = 0; stack.length > 0 && visits < MAX_ANSWER_VISITS; visits++) {
    const el = stack.pop();
    if (!el) break;
    if (el.localName === 'pre') {
      marks.push(['code', '', codeBox(scene, el, piece)]);
      continue;
    }
    if (el.localName === 'table') readTable(scene, el, piece, marks);
    if (el.matches(CLOSED) || el.matches(FORMULA) || formulas.has(el)) continue;
    if (isParagraph(scene, el, column)) {
      marks.push(['part', 'para', el]);
      continue;
    }
    const own = look(el);
    if (own && own.fontSize >= 15 && own.fontSize <= 19 && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE)) {
      marks.push(['part', 'text', el]);
    }
    if (el !== piece && own) {
      const box = isCard(own) ? el.getBoundingClientRect() : null;
      if (box && box.width >= 120 && box.height >= 40 && !el.querySelector('table, pre')) marks.push(['part', 'card', el]);
      else if (own.spaced && isWrapper(own, el)) marks.push(['part', 'wrap', el]);
    }
    for (let i = el.children.length - 1; i >= 0; i--) {
      const child = el.children[i];
      if (child) stack.push(child);
    }
  }
}

function readTable({ look }: Scene, table: Element, piece: Element, marks: Mark[]): void {
  const height = table.getBoundingClientRect().height;
  let frame = table;
  for (let up = table.parentElement; up && up !== piece; up = up.parentElement) {
    if (up.getBoundingClientRect().height > height + 48) break;
    frame = up;
    const own = look(up);
    if (own && (own.lined || own.alpha >= 0.5)) marks.push(['part', 'bare', up]);
    if (own?.before) marks.push(['part', 'bare-before', up]);
    if (own?.after) marks.push(['part', 'bare-after', up]);
  }
  for (const el of [...frame.querySelectorAll('div, span')].slice(0, 400)) {
    if (el.childElementCount > 0) continue;
    const box = el.getBoundingClientRect();
    if (box.width <= 2 && box.height >= 16 && el.childNodes.length === 0) marks.push(['part', 'bare', el]);
  }
}

function replay(found: Findings, { marks }: Reading): void {
  for (const [kind, name, el] of marks) {
    if (kind === 'code') found.region('codeBlock', el);
    else if (kind === 'piece') found.region('assistantMessage', el);
    else found.part(name, el);
  }
}

function isCard(own: Look): boolean {
  return own.alpha >= 0.5 && own.chroma <= 48 && own.radius >= 8;
}

function isWrapper(own: Look, el: Element): boolean {
  if (own.display !== 'block' || own.alpha >= 0.05 || own.edge || own.radius > 0) return false;
  let inner: Element | null = el;
  while (inner && !inner.matches(CONTENT)) {
    if ([...inner.childNodes].some((node) => node.nodeType === Node.TEXT_NODE)) return inner !== el;
    if (inner.childElementCount !== 1) return false;
    inner = inner.firstElementChild;
  }
  return inner !== null;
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
