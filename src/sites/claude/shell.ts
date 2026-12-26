import { isFilled, isNeutral, lookAt, paintNow } from './look';
import { boxOf, chain, CONTROLS, isTextLeaf, near, sameBox, type Scene } from './scene';

const kinds = new WeakMap<Element, 'row' | 'section'>();
const logos = new WeakSet<Element>();
const slim = new WeakSet<Element>();
const PICTURES = 'svg, img, picture, canvas, video, iframe, pre, code, input, textarea';

export function findSide({ doc, width, height }: Scene): Element | null {
  const stack: Element[] = [...doc.body.children].reverse();
  for (let visits = 0; stack.length > 0 && visits < 400; visits++) {
    const el = stack.pop();
    if (!el || el.matches('script, style, template, svg, iframe, [role="dialog"], dialog')) continue;
    const box = boxOf(el);
    const isFlat = box.width === 0 || box.height === 0;
    if (!isFlat && (box.left > 2 || box.right < 40 || box.height < height * 0.85 || box.top > 60)) continue;
    const isSide = !isFlat && box.width >= 44 && box.width <= Math.min(440, width * 0.5);
    if (isSide && el.querySelectorAll(CONTROLS).length >= 3) return el;
    stack.push(...[...el.children].reverse());
  }
  return null;
}

function layersOf(side: Element): Element[] {
  const outer = boxOf(side);
  const out: Element[] = [];
  const stack = [side];
  for (let visits = 0; stack.length > 0 && visits < 60; visits++) {
    const el = stack.pop();
    if (!el || el.matches(CONTROLS)) continue;
    const box = boxOf(el);
    if (box.width < outer.width - 20) continue;
    out.push(el);
    stack.push(...el.children);
  }
  return out;
}

function readLabels({ found }: Scene, root: Element, visit: (leaf: Element, size: number) => void): void {
  const stack = [root];
  for (let visits = 0; stack.length > 0 && visits < 60; visits++) {
    const el = stack.pop();
    if (!el || el.matches(PICTURES) || el.matches('[aria-hidden="true"]') || found.has('glyph', el)) continue;
    if (isTextLeaf(el)) visit(el, lookAt(el)?.fontSize ?? 14);
    else stack.push(...el.children);
  }
}

export function markSide(scene: Scene, side: Element): void {
  const { doc, found } = scene;
  const view = doc.defaultView ?? window;
  const outer = boxOf(side);
  const isRtl = view.getComputedStyle(side).direction === 'rtl';
  let hasLine = false;
  found.part('side', side);
  for (const el of layersOf(side)) {
    const style = view.getComputedStyle(el);
    const width = parseFloat(isRtl ? style.borderLeftWidth : style.borderRightWidth) || 0;
    if (width > 0 && boxOf(el).height >= outer.height * 0.85) {
      hasLine = true;
      found.part('side-line', el);
    }
    const look = lookAt(el);
    if (el !== side && (isNeutral(look) || look?.fade) && (look?.radius ?? 0) < 6) found.part('side-layer', el);
    if (look?.before?.fade) found.part('side-before', el);
    if (look?.after?.fade) found.part('side-after', el);
    if (parseFloat(style.borderTopWidth) > 0 && boxOf(el).top > outer.bottom - 90) found.part('side-foot', el);
  }
  markSlim(scene, side);
  if (!hasLine) found.part('side-edge', side);

  const rows: Element[] = [];
  const path = doc.location.pathname;
  let current = false;
  const isRail = outer.width <= 100;
  for (const control of side.querySelectorAll(CONTROLS)) {
    if (control.parentElement?.closest(CONTROLS)) continue;
    const box = boxOf(control);
    if (box.height < 20 || box.height > 46) continue;
    if (box.width < outer.width * 0.7 || isRail) {
      if (near(box.width, box.height, 14) && control.querySelector('svg')) found.part('side-icon', control);
      continue;
    }
    let kind = kinds.get(control);
    const labels: Element[] = [];
    let largest = 0;
    readLabels(scene, control, (leaf, size) => {
      labels.push(leaf);
      largest = Math.max(largest, size);
    });
    if (labels.length === 0) continue;
    kind ??= largest <= 13 ? 'section' : 'row';
    kinds.set(control, kind);
    if (kind === 'section') {
      for (const leaf of labels) found.part('side-label', leaf);
      continue;
    }
    rows.push(control);
    for (const leaf of labels) {
      const size = lookAt(leaf)?.fontSize ?? 14;
      if (leaf !== control && size >= 13.5 && size <= 18) found.part('row-label', leaf);
    }
  }

  const marked: Element[] = [];
  for (const row of rows) {
    found.part('row', row);
    const isHere = row.matches('[aria-current]:not([aria-current="false"]), [aria-selected="true"]') ||
      (row instanceof HTMLAnchorElement && row.origin === doc.location.origin && row.pathname === path);
    if (isHere) {
      marked.push(row);
      current = true;
    }
  }
  for (const row of rows) {
    for (const list of chain(row).slice(0, 2)) {
      const look = lookAt(list);
      if (look && look.rowGap > 0 && look.rowGap <= 6 && /flex|grid/.test(look.display) && list.childElementCount > 1 && boxOf(list).height > 40) found.part('rows', list);
    }
    if (marked.includes(row)) continue;
    const box = boxOf(row);
    const parent = row.parentElement;
    const skins = [row, ...(parent && sameBox(boxOf(parent), box, 6) ? [parent] : [])];
    const skin = skins.find((el) => paintNow(el).alpha >= 0.03 && !el.matches(':hover'));
    if (!skin) continue;
    if (!current) marked.push(row);
    else if (skin !== row) found.part('row-quiet', skin);
  }
  if (marked.length <= 2) for (const row of marked) found.part('row-on', row);

  const inRow = (el: Element): boolean => rows.some((row) => row.contains(el));
  const stack = [...side.children];
  for (let visits = 0; stack.length > 0 && visits < 700; visits++) {
    const el = stack.pop();
    if (!el || el.matches(PICTURES) || el.matches(CONTROLS) && (inRow(el) || kinds.get(el) === 'section')) continue;
    if (!isTextLeaf(el)) {
      stack.push(...el.children);
      continue;
    }
    const size = lookAt(el)?.fontSize ?? 14;
    const box = boxOf(el);
    if (size >= 18) logos.add(el);
    if (logos.has(el)) found.part('logo', el);
    else if (kinds.get(el) === 'section' || (size <= 13 && box.height <= 40 && box.bottom < outer.bottom - 70 && !el.closest(CONTROLS)?.querySelector('img'))) {
      kinds.set(el, 'section');
      found.part('side-label', el);
    }
  }
}

function markSlim({ doc, found }: Scene, side: Element): void {
  const view = doc.defaultView ?? window;
  const { width } = boxOf(side);
  if (!(width > 262 && width <= 312) && !(slim.has(side) && near(width, 260, 1))) return;
  const same = [side, ...chain(side).filter((el) => near(boxOf(el).width, width, 2))];
  const branch = same.at(-1);
  const parent = branch?.parentElement;
  if (!branch || !parent || /absolute|fixed/.test(view.getComputedStyle(branch).position)) return;
  if (!view.getComputedStyle(parent).display.includes('flex') || parseFloat(view.getComputedStyle(parent).paddingLeft) > 0) return;
  const next = [...parent.children].some((el) => el !== branch && boxOf(el).width > 300 && near(boxOf(el).left, boxOf(branch).right, 2) && !/absolute|fixed/.test(view.getComputedStyle(el).position));
  if (!next) return;
  slim.add(side);
  for (const el of [...same, ...layersOf(side)]) if (near(boxOf(el).width, width, 2)) found.part('slim', el);
}

function markLayer({ found }: Scene, el: Element, isRoot: boolean): void {
  const look = lookAt(el);
  if (!look) {
    for (const name of ['plain', 'fade', 'plain-before', 'plain-after', 'fade-before', 'fade-after']) {
      if (el.getAttribute('data-pc-part')?.split(' ').includes(name)) found.part(name, el);
    }
    return;
  }
  if (isNeutral(look)) found.part('plain', el);
  else if (look.fade) found.part('fade', el);
  else if (isRoot && !isFilled(look)) return;
  for (const slot of ['before', 'after'] as const) {
    const paint = look[slot];
    if (paint?.fade) found.part(`fade-${slot}`, el);
    else if (paint && isNeutral(paint)) found.part(`plain-${slot}`, el);
  }
}

export function paintBehind(scene: Scene, anchor: Element, dock: DOMRect | null, skip: ReadonlySet<Element>): void {
  const { doc, found, width, height } = scene;
  for (const el of [...chain(anchor), doc.body]) {
    if (el !== doc.body) {
      if (found.has('bare', el) || skip.has(el)) continue;
      markLayer(scene, el, el.parentElement === doc.body);
    }
    for (const child of [...el.children].slice(0, 60)) {
      if (child.contains(anchor) || skip.has(child) || child.matches(CONTROLS) || child.matches('[role="dialog"], dialog, [role="menu"]')) continue;
      const box = boxOf(child);
      const isBackdrop = child.childElementCount === 0 && box.width >= width * 0.6 && box.height >= height * 0.85;
      const isHeader = box.top <= 8 && box.height >= 8 && box.height <= 100 && box.width >= 260;
      const isStrip = dock !== null && child.childElementCount === 0 && box.width >= 200 && box.height >= 8 && box.bottom >= dock.top - 160 && box.top < height;
      if (!isBackdrop && !isHeader && !isStrip) continue;
      markLayer(scene, child, false);
      if (isHeader) for (const inner of child.children) if (!inner.matches(CONTROLS) && boxOf(inner).width >= box.width * 0.8) markLayer(scene, inner, false);
    }
  }
}

export function findPanels({ found, height }: Scene, composer: Element): Element[] {
  const dock = boxOf(composer);
  const panels: Element[] = [];
  let inside: Element = composer;
  for (const el of chain(composer)) {
    for (const child of el.children) {
      if (child === inside) continue;
      const box = boxOf(child);
      if (box.width >= 260 && box.height >= height * 0.6 && box.left >= dock.right - 4) {
        panels.push(child);
        found.part('panel', child);
      }
    }
    inside = el;
  }
  return panels;
}
