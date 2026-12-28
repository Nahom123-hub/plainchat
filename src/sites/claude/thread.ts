import { isFilled, isNeutral, lookAgain, lookAt } from './look';
import { bubbleAround, isKnownBubble, USER_TEXT } from './quick';
import { boxOf, chain, CONTENT, CONTROLS, INPUTS, isTextLeaf, near, OVERLAYS, type Scene } from './scene';

interface Span {
  readonly left: number;
  readonly right: number;
}

export interface Thread {
  readonly bubbles: readonly Element[];
  readonly answers: readonly Element[];
}

interface Reading {
  readonly key: string;
  readonly marks: readonly (readonly [string, Element])[];
}

const CLOSED = `${CONTENT}, svg, img, iframe, script, style, template, video, canvas, input, ${OVERLAYS}, .katex`;
const stacks = new WeakSet<Element>();
const contents = new WeakMap<Element, Element>();
const readings = new WeakMap<Element, Reading>();

function isPara(el: Element, column: Span): boolean {
  if (!el.matches('div, section, span') || !isTextLeaf(el)) return false;
  const look = lookAt(el);
  if (!look || look.display === 'inline' || look.display.includes('flex') || look.fontSize < 15 || look.fontSize > 19) return false;
  const box = boxOf(el);
  return box.height >= 18 && box.width >= (column.right - column.left) * 0.6;
}

function isBody(el: Element): boolean {
  if (!el.matches(CONTENT) || boxOf(el).height < 10) return false;
  return el.matches('table, pre, h1, h2, h3') || (lookAt(el)?.fontSize ?? 16) >= 15;
}

function firstContent(root: Element, column: Span): Element | null {
  const known = contents.get(root);
  if (known && root.contains(known) && boxOf(known).height >= 10) return known;
  const stack = [root];
  for (let visits = 0; stack.length > 0 && visits < 500; visits++) {
    const el = stack.pop();
    if (!el) break;
    if (isBody(el) || isPara(el, column)) {
      contents.set(root, el);
      return el;
    }
    if (el.matches(CLOSED) || el.matches(CONTROLS)) continue;
    for (let i = el.children.length - 1; i >= 0; i--) stack.push(el.children[i] as Element);
  }
  return null;
}

function* findCandidates({ doc }: Scene, column: Span, skip: ReadonlySet<Element>): Generator<void, { right: Element[]; left: Element[] }> {
  const right: Element[] = [];
  const left: Element[] = [];
  const width = column.right - column.left;
  const stack: Element[] = [doc.body];
  const marked = new Set([...doc.querySelectorAll(USER_TEXT)].map(bubbleAround));
  for (let visits = 0; stack.length > 0 && visits < 8000; visits++) {
    if (visits % 100 === 99) yield;
    const el = stack.pop();
    if (!el || skip.has(el) || el.matches(CLOSED) || el.matches('nav, header, form')) continue;
    const box = boxOf(el);
    if (box.width > 0 && box.height > 0) {
      if (box.left >= column.right || box.right <= column.left) continue;
      if ((marked.has(el) || (isKnownBubble(el) && near(box.right, column.right, 44))) && !el.querySelector(INPUTS)) {
        right.push(el);
        continue;
      }
      if (el.matches(CONTROLS) && !(el.matches('[role="button"]') && el.querySelector('p'))) continue;
      if (box.width >= 32 && box.width <= width + 8 && box.height >= 28) {
        const isAside = near(box.right, column.right, 44) && box.left >= column.left + Math.min(40, width * 0.06);
        let look = lookAt(el);
        if (isAside && look && look.alpha < 0.04 && look.radius >= 8) look = lookAgain(el);
        const isMarked = el.getAttribute('data-pc-region') === 'userMessage';
        if (look && look.alpha >= 0.04 && look.chroma <= 90 && look.radius >= 8 && !el.querySelector(INPUTS) && !el.querySelector('pre, table, h1, h2, h3, iframe, video')) {
          if (isMarked || isAside) {
            if (hasWords(el)) right.push(el);
            continue;
          }
          if (isFilled(look) && near(box.left, column.left, 44) && hasWords(el)) {
            left.push(el);
            continue;
          }
        }
      }
    }
    for (let i = el.children.length - 1; i >= 0; i--) stack.push(el.children[i] as Element);
  }
  return { right, left };
}

function hasWords(root: Element): boolean {
  const stack = [root];
  for (let visits = 0; stack.length > 0 && visits < 80; visits++) {
    const el = stack.pop();
    if (!el || el.matches('svg, img, button, input')) continue;
    if (isTextLeaf(el)) {
      if ((lookAt(el)?.fontSize ?? 16) >= 15 && boxOf(el).height >= 14) return true;
    } else stack.push(...el.children);
  }
  return false;
}

function precedes(a: Element, b: Element): boolean {
  return !a.contains(b) && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

function pickLeft(left: readonly Element[], column: Span, composer: Element): Element[] {
  const [first] = left;
  if (!first) return [];
  const depth = chain(first).length;
  const own = chain(first).find((el) => el.contains(composer));
  const lead = own ? [...own.children].find((el) => el.contains(first)) : null;
  const content = lead ? firstContent(lead, column) : null;
  if (content && !first.contains(content) && precedes(content, first)) return [];
  return left.filter((el) => chain(el).length === depth && el.tagName === first.tagName);
}

export function* findThread(scene: Scene, composer: Element, column: Span, skip: ReadonlySet<Element>): Generator<void, Thread> {
  const { right, left } = yield* findCandidates(scene, column, skip);
  const isLeft = right.length === 0;
  const candidates = isLeft ? pickLeft(left, column, composer) : right;
  const { body } = scene.doc;
  const width = column.right - column.left;
  const answers: Element[] = [];
  const bubbles: Element[] = [];
  const isAnswer = (el: Element): boolean => {
    const box = boxOf(el);
    return box.height >= 10 && box.width >= width * 0.5 && box.left <= column.left + width * 0.3 && firstContent(el, column) !== null;
  };
  const takeBefore = (root: Element, following: Element, mine: Element[]): void => {
    for (const child of root.children) {
      if (child === following) return;
      if (child.contains(following)) return takeBefore(child, following, mine);
      if (!skip.has(child) && !child.contains(composer) && isAnswer(child)) mine.push(child);
    }
  };
  for (const [index, bubble] of candidates.entries()) {
    if (index % 8 === 7) yield;
    if (answers.at(-1)?.contains(bubble)) continue;
    bubbles.push(bubble);
    const following = candidates[index + 1];
    const mine: Element[] = [];
    climb: for (let el: Element | null = bubble; el && el !== body && mine.length === 0; el = el.parentElement) {
      if (el.contains(composer)) break;
      for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
        if (skip.has(next) || next.contains(composer)) continue;
        const holds = following !== undefined && next.contains(following);
        if (!holds && isAnswer(next)) mine.push(next);
        if (holds) {
          takeBefore(next, following, mine);
          if (mine.length === 0) break climb;
          break;
        }
      }
    }
    answers.push(...mine);
  }

  if (bubbles.length === 0) {
    const lists = chain(composer);
    for (const el of lists) {
      for (const child of el.children) {
        if (child.contains(composer) || skip.has(child) || child.matches(`${OVERLAYS}, nav, header, footer`)) continue;
        const box = boxOf(child);
        if (box.height >= 40 && box.left < column.right && box.right > column.left && child.querySelectorAll(CONTENT).length >= 2 && firstContent(child, column)) answers.push(child);
      }
      if (answers.length > 0) break;
    }
  }
  for (const [index, bubble] of bubbles.entries()) {
    if (index % 8 === 0) yield;
    markBubble(scene, bubble, column);
  }
  for (const [index, answer] of answers.entries()) {
    if (index % 8 === 0) yield;
    readAnswer(scene, answer, column);
  }
  return { bubbles, answers };
}

function markBubble({ found }: Scene, bubble: Element, column: Span): void {
  found.region('userMessage', bubble);
  if ((lookAt(bubble)?.padInline ?? 16) < 6) found.part('tight', bubble);
  for (const el of chain(bubble).slice(0, 5)) {
    const box = boxOf(el);
    if (box.width >= column.right - column.left - 16) break;
    found.part('end', el);
  }
  for (const el of [...bubble.querySelectorAll('*')].slice(0, 80)) {
    if (el instanceof SVGElement || el.closest(CONTROLS) || el.matches('code, img')) continue;
    const look = lookAt(el);
    if (!look) continue;
    if (isNeutral(look) || look.fade) found.part('bare', el);
    if (look.before?.fade) found.part('bare-before', el);
    if (look.after?.fade) found.part('bare-after', el);
  }
}

function readAnswer(scene: Scene, answer: Element, column: Span): void {
  const { doc, found } = scene;
  const key = `${answer.getElementsByTagName('*').length}|${doc.styleSheets.length}|${doc.documentElement.className}|${doc.defaultView?.innerWidth}`;
  let reading = readings.get(answer);
  if (!reading || reading.key !== key || !reading.marks.every(([, el]) => el.isConnected)) {
    reading = { key, marks: collect(answer, column) };
    readings.set(answer, reading);
  }
  for (const [name, el] of reading.marks) {
    if (name === 'text') found.region('assistantMessage', el);
    else if (name === 'code') found.region('codeBlock', el);
    else if (name === 'link') found.region('link', el);
    else found.part(name, el);
  }
}

function collect(answer: Element, column: Span): [string, Element][] {
  const marks: [string, Element][] = [['answer', answer]];
  const stack: { el: Element; inText: boolean }[] = [{ el: answer, inText: false }];
  for (let visits = 0; stack.length > 0 && visits < 6000; visits++) {
    const entry = stack.pop();
    if (!entry) break;
    const { el } = entry;
    let { inText } = entry;
    if (el.matches('svg, img, iframe, script, style, template, video, canvas, input, textarea, .katex')) continue;
    if (el.localName === 'pre') {
      const box = codeBox(el, answer);
      marks.push(['code', box]);
      if (box !== el) marks.push(['code-inner', el]);
      continue;
    }
    if (el.localName === 'table') {
      for (const wrap of chain(el).slice(0, 3)) {
        if (wrap === answer || wrap.childElementCount > 2) break;
        const look = lookAt(wrap);
        if (look?.edge || isNeutral(look)) marks.push(['bare', wrap]);
      }
      continue;
    }
    if (el.matches(CONTROLS)) {
      const box = boxOf(el);
      if (near(box.width, box.height, 10) && box.width >= 20 && box.width <= 44 && el.querySelector('svg')) marks.push(['icon', el]);
      else if (inText && el.localName === 'a' && lookAt(el)?.display === 'inline') marks.push(['link', el]);
      else if (box.height >= 44 && box.width >= 160) markCard(marks, el);
      continue;
    }
    if (isPara(el, column) && !el.matches(CONTENT)) marks.push(['para', el]);
    const children = [...el.children];
    if (!inText && (children.some((child) => isBody(child) || isPara(child, column)) || (el === answer && isBody(el)))) {
      inText = true;
      marks.push(['text', el]);
    }
    const look = lookAt(el);
    if (stacks.has(el) || (inText && look && look.rowGap > 0 && /grid|flex/.test(look.display) && children.some((child) => child.matches(CONTENT) || child.localName === 'li' || isPara(child, column)))) {
      stacks.add(el);
      marks.push(['stack', el]);
    } else if (inText && !el.matches(CONTENT) && el !== answer) markCard(marks, el);
    for (let i = children.length - 1; i >= 0; i--) stack.push({ el: children[i] as Element, inText });
  }
  return marks;
}

function markCard(marks: [string, Element][], el: Element): void {
  const look = lookAt(el);
  if (!look || look.radius < 8 || look.chroma > 48 || !(look.edge || isFilled(look))) return;
  const box = boxOf(el);
  if (box.width >= 160 && box.height >= 40 && !el.querySelector('pre, table')) marks.push(['card', el]);
}

function codeBox(pre: Element, answer: Element): Element {
  const box = boxOf(pre);
  let best = pre;
  for (const el of chain(pre).slice(0, 3)) {
    if (el === answer || boxOf(el).width > box.width + 48 || el.querySelectorAll('pre').length > 1) break;
    const look = lookAt(el);
    if (look && look.radius >= 6 && (isNeutral(look) || look.edge)) best = el;
  }
  return best;
}
