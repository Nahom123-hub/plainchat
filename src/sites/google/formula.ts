import type { Look } from '../../core/look';
import type { Scene } from './detect';

export const FORMULA = 'math, mjx-container, .katex';
export type FormulaMark = readonly [part: string, el: Element];

const RAW_ATTR = 'data-plainchat-raw';
const TEXT_TAGS = 'span, i, em, var, b, strong';
const NOT_PROSE = 'button, [role="button"], a, pre, code, svg, [data-pc-part~="cite"], [data-pc-part~="card"]';
const MATH_FAMILY = /katex|mjx|math|stix|latin modern|computer modern|cmr|cmmi/i;
const SERIF_FAMILY = /^\W*(times|cambria|georgia|serif|cochin|palatino)/i;
const RELATION = /[=<>\u2190-\u21ff\u2208-\u220b\u2234\u223c-\u2288\u226a\u226b\u27f5-\u27fc]/;
const BINARY = /[+\-\u2212\u00d7\u00b7\u22c5\u00f7\u00b1*/]/;
const MATH_CHAR = /[\u{1d400}-\u{1d7ff}]/u;
const STYLED_WORD = /[\u{1d400}-\u{1d433}\u{1d5a0}-\u{1d66f}]{4}/u;
const PLAIN_WORDS = /[a-z]{2,}\s+[a-z]{2,}/i;
const MARKED = '[data-xpm-math-type], [data-xpm-copy-root]:has(> img[data-xpm-latex])';
const UNTYPED = 'button, [role="button"], a, pre, code';
const FONT_SIZED = /e[mx]$/;
const RELATION_CODES = ['3D', '3C', '3E', '2248', '2260', '2261', '2264', '2265', '223C', '2243', '2245', '221D', '2192', '21D2', '21D4', '2208', '2282', '2286'];
const RELATION_GLYPHS = [
  '.mrel',
  ...RELATION_CODES.flatMap((code) => [`mjx-mo .mjx-c${code}`, `[data-mml-node="mo"] [data-c="${code}"]`]),
].join(', ');

type Kind = 'box' | 'solid' | 'shape' | 'serif' | 'typeset';

interface Formula {
  readonly el: Element;
  readonly kind: Kind;
  readonly source: Element | null;
}

const families = new Map<string, 'math' | 'serif' | 'plain'>();
const shapes = new WeakMap<Element, boolean>();

function signature(el: Element): string {
  return `${el.localName}|${el.getAttribute('class') ?? ''}|${el.getAttribute('style')?.includes('font') ? el.getAttribute('style') : ''}|${el.parentElement?.getAttribute('class') ?? ''}`;
}

function learnFamilies(doc: Document, els: readonly Element[]): void {
  const fresh = els.filter((el) => !families.has(signature(el)));
  const view = doc.defaultView;
  if (fresh.length === 0 || !view) return;
  const root = doc.documentElement;
  root.setAttribute(RAW_ATTR, '');
  try {
    for (const el of fresh) {
      const family = view.getComputedStyle(el).fontFamily;
      const own = MATH_FAMILY.test(family) ? 'math' : SERIF_FAMILY.test(family) ? 'serif' : 'plain';
      families.set(signature(el), own);
    }
  } finally {
    root.removeAttribute(RAW_ATTR);
  }
}

function hasText(el: Element): boolean {
  return [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE);
}

function isShown(node: Node, range: Range): boolean {
  range.selectNodeContents(node);
  return [...range.getClientRects()].some((box) => box.width > 0.5);
}

function isInline(own: Look | null): boolean {
  return own === null || own.display.startsWith('inline') || own.display === 'contents';
}

function isDrawnFormula({ look }: Scene, el: Element): boolean {
  const known = shapes.get(el);
  if (known !== undefined) return known;
  const box = el.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return false;
  const isLong = box.width > box.height * 1.3 || box.height > box.width * 1.3;
  const isSized = box.height >= 8 && box.height <= 160 && box.width >= 8 && !(box.width > 200 && box.height > 110);
  let isDrawing = false;
  if (el instanceof HTMLImageElement) {
    const isVector = /^data:image\/svg|\.svg(\?|$)/.test(el.getAttribute('src')?.slice(0, 200) ?? '');
    isDrawing = isVector || (el.complete && el.naturalWidth >= box.width * 1.2 && box.height <= 60);
  } else {
    const inks = [...el.querySelectorAll('path, use')].slice(0, 6);
    isDrawing = inks.length > 0 && inks.every((ink) => {
      const fill = (el.ownerDocument.defaultView?.getComputedStyle(ink).fill.match(/\d+/g) ?? []).map(Number);
      if (fill.length < 3) return true;
      return Math.max(...fill.slice(0, 3)) - Math.min(...fill.slice(0, 3)) <= 48;
    });
  }
  const own = look(el);
  const isFormula = isLong && isSized && isDrawing && isInline(own) && (own?.radius ?? 0) < 4;
  shapes.set(el, isFormula);
  return isFormula;
}

function isTypeset(svg: Element): boolean {
  if (!svg.querySelector('text')) return false;
  if (!svg.closest(MARKED) && !FONT_SIZED.test(svg.getAttribute('width') ?? '')) return false;
  return [...svg.querySelectorAll('text')].slice(0, 40).some((text) =>
    MATH_FAMILY.test(`${text.getAttribute('style') ?? ''} ${text.getAttribute('font-family') ?? ''}`) || MATH_CHAR.test(text.textContent ?? ''));
}

function holderOf(svg: Element, piece: Element): Element {
  const up = svg.parentElement;
  if (!up || up === piece) return svg;
  const spare = [...up.children].filter((el) => el !== svg);
  const isHolder = up.matches(MARKED) || spare.some((el) => el.localName === 'math' || el.querySelector('math') !== null);
  return isHolder && spare.every((el) => el.localName === 'img' || el.localName === 'math' || el.querySelector('math') !== null) ? up : svg;
}

function isVeiled(math: Element, piece: Element): boolean {
  for (let up = math.parentElement; up && up !== piece; up = up.parentElement) {
    if (up instanceof HTMLElement && up.style.opacity !== '' && Number(up.style.opacity) < 0.1) return true;
  }
  return false;
}

function isStacked({ doc, look }: Scene, el: Element): boolean {
  const view = doc.defaultView;
  const [first, second, third] = el.children;
  if (!view || !first || !second || el.childElementCount > 3 || !look(el)?.display.startsWith('inline')) return false;
  const last = third ?? second;
  const top = first.getBoundingClientRect();
  const bottom = last.getBoundingClientRect();
  if (top.width === 0 || bottom.width === 0 || bottom.top < top.bottom - 3) return false;
  if (Math.abs(top.left + top.right - bottom.left - bottom.right) > 6 || (el.textContent?.length ?? 0) > 80 || el.querySelector('svg, img')) return false;
  if (third) return second.getBoundingClientRect().height <= 2;
  return parseFloat(view.getComputedStyle(first).borderBottomWidth) > 0 || parseFloat(view.getComputedStyle(second).borderTopWidth) > 0;
}

function isSpelled(el: Element): boolean {
  if (el.childElementCount > 8) return false;
  const text = el.textContent ?? '';
  return text.length <= 160 && MATH_CHAR.test(text) && !STYLED_WORD.test(text) && !PLAIN_WORDS.test(text);
}

function wrapperOf(math: Element, piece: Element): Element | null {
  const holder = math.parentElement;
  const wrapper = holder?.parentElement;
  if (!holder || !wrapper || wrapper === piece || !piece.contains(wrapper) || holder.childElementCount !== 1) return null;
  return holder.localName === 'span' && wrapper.localName === 'span' && [...wrapper.children].some((el) => el !== holder && el.matches('[aria-hidden="true"]'))
    ? wrapper
    : null;
}

function collect(scene: Scene, piece: Element): Formula[] {
  const { doc, look } = scene;
  const formulas: Formula[] = [];
  const taken = new Set<Element>();
  const isTaken = (el: Element): boolean => {
    for (let up: Element | null = el; up && up !== piece; up = up.parentElement) if (taken.has(up)) return true;
    return taken.has(piece);
  };
  const add = (el: Element, kind: Kind, source: Element | null): void => {
    taken.add(el);
    formulas.push({ el, kind, source });
  };

  for (const el of piece.querySelectorAll('mjx-container, .katex')) if (!isTaken(el)) add(el, 'box', el);
  for (const svg of piece.querySelectorAll('svg')) {
    if (isTaken(svg) || svg.closest(UNTYPED) || !isTypeset(svg)) continue;
    const el = holderOf(svg, piece);
    add(el, 'typeset', el.querySelector('math') ?? el);
  }
  for (const el of piece.querySelectorAll(MARKED)) {
    if (isTaken(el)) continue;
    const svg = el.querySelector(':scope > svg');
    const image = el.querySelector(':scope > img:not([src^="data:image/gif"])');
    if (svg) add(el, FONT_SIZED.test(svg.getAttribute('width') ?? '') ? 'typeset' : 'shape', el.querySelector('math'));
    else if (image) add(el, 'shape', el.querySelector('math'));
  }
  for (const math of piece.querySelectorAll('math')) {
    if (isTaken(math)) continue;
    const wrapper = wrapperOf(math, piece);
    if (wrapper) add(wrapper, 'box', wrapper);
    else if (math.getBoundingClientRect().width > 3 && !isVeiled(math, piece)) add(math, 'solid', math);
    else {
      taken.add(math);
      const near = [...(math.parentElement?.children ?? []), ...(math.parentElement?.parentElement?.children ?? [])];
      const drawn = near.flatMap((el) => (el.matches('svg, img') ? [el] : [...el.querySelectorAll('svg, img')]))
        .find((el) => !isTaken(el) && el.getBoundingClientRect().width > 3);
      if (drawn) add(drawn, 'shape', math);
    }
  }

  const inline = [...piece.querySelectorAll(TEXT_TAGS)].filter((el) => !isTaken(el) && !el.closest(NOT_PROSE));
  learnFamilies(doc, inline.filter(hasText));
  const verdict = (el: Element): string => families.get(signature(el)) ?? 'plain';
  for (const el of inline) {
    if (isTaken(el)) continue;
    const own = hasText(el) ? verdict(el) : 'plain';
    if (own === 'plain' && !(hasText(el) && isSpelled(el)) && !isStacked(scene, el)) continue;
    let top = el;
    for (let up = el.parentElement; up && up !== piece && up.matches(TEXT_TAGS) && isInline(look(up)); up = up.parentElement) {
      if (hasText(up) && verdict(up) === 'plain') break;
      top = up;
    }
    add(top, own === 'math' ? 'box' : 'serif', top);
  }

  for (const el of piece.querySelectorAll('svg, img')) {
    if (!isTaken(el) && !el.closest(NOT_PROSE.replace(' svg,', '')) && isDrawnFormula(scene, el)) add(el, 'shape', null);
  }
  return formulas;
}

function hasRelation(source: Element | null): boolean {
  if (!source) return false;
  if (source.querySelector(RELATION_GLYPHS)) return true;
  const math = source.localName === 'math' ? source : source.querySelector('math');
  if (!math) {
    if ([...source.querySelectorAll('text')].some((text) => RELATION.test(text.textContent ?? ''))) return true;
    return source.querySelector('.mfrac') !== null && source.querySelector('.mbin') !== null;
  }
  const signs = [...math.querySelectorAll('mo')].map((mo) => mo.textContent ?? '');
  return signs.some((sign) => RELATION.test(sign)) || (math.querySelector('mfrac') !== null && signs.some((sign) => BINARY.test(sign)));
}

function isAlone(block: Element, formula: Element, range: Range): boolean {
  const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (node) =>
    node === formula ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  for (let steps = 0; walker.nextNode(); steps++) {
    const node = walker.currentNode;
    if (steps > 24) return false;
    if (node.nodeType === Node.TEXT_NODE ? isShown(node, range) : (node as Element).matches('svg, img, button, math, mjx-container')) return false;
  }
  return true;
}

export function readFormulas(scene: Scene, piece: Element): FormulaMark[] {
  const marks: FormulaMark[] = [];
  const range = scene.doc.createRange();
  for (const { el, kind, source } of collect(scene, piece)) {
    marks.push(['formula', el], [`formula-${kind}`, el]);
    if (el.closest('table, h1, h2, h3, h4, h5, h6, [role="heading"]')) continue;
    let block: Element = el.parentElement ?? piece;
    while (block !== piece && isInline(scene.look(block))) block = block.parentElement ?? piece;
    const display = el.closest('.katex-display');
    const isNative = (display !== null && piece.contains(display)) || el.getAttribute('display') === 'block' || el.getAttribute('display') === 'true' ||
      el.getAttribute('data-xpm-math-type') === 'block';
    if (block.localName !== 'li' && isAlone(block, el, range)) {
      marks.push(['formula-block', el]);
      if (kind === 'shape') marks.push(['formula-scroll', block]);
      for (let row: Element | null = block; row && piece.contains(row); row = row.parentElement) {
        if (row === piece && !piece.matches('p, div')) break;
        if (row.matches('li, td, th') || (row !== block && !isAlone(row, el, range))) break;
        marks.push(['formula-row', row]);
      }
    } else if (isNative) marks.push(['formula-block', el]);
    else if (hasRelation(source)) marks.push(['formula-line', el]);
  }
  range.detach();
  return marks;
}
