import { PART_ATTR, REGION_ATTR } from './tagger';

export interface Paint {
  readonly alpha: number;
  readonly chroma: number;
  readonly fade: boolean;
  readonly sheet: boolean;
  readonly radius: number;
  readonly edge: boolean;
}

export interface Look extends Paint {
  readonly lined: boolean;
  readonly borderBox: boolean;
  readonly fontSize: number;
  readonly display: string;
  readonly position: string;
  readonly padInline: number;
  readonly padBlock: number;
  readonly spaced: boolean;
  readonly clamped: boolean;
  readonly maxHeight: number;
  readonly line: number;
  readonly before: Paint | null;
  readonly after: Paint | null;
}

const COLOUR = /(rgba?|color)\(([^)]*)\)/g;
const ROUND = 9999;

function readColour(kind: string, body: string): { alpha: number; chroma: number } {
  const scale = kind === 'color' ? 255 : 1;
  const [r = 0, g = 0, b = 0, a = 1] = (body.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  return { alpha: a, chroma: (Math.max(r, g, b) - Math.min(r, g, b)) * scale };
}

const px = (value: string): number => parseFloat(value) || 0;

function hasEdge(style: CSSStyleDeclaration): boolean {
  return px(style.borderTopWidth) > 0 && px(style.borderBottomWidth) > 0 && style.borderTopStyle !== 'none';
}

function readPaint(style: CSSStyleDeclaration): Paint {
  const [solid] = [...style.backgroundColor.matchAll(COLOUR)];
  const colour = solid ? readColour(solid[1] ?? '', solid[2] ?? '') : { alpha: 0, chroma: 0 };
  const stops = /^(repeating-)?linear-gradient/.test(style.backgroundImage)
    ? [...style.backgroundImage.matchAll(COLOUR)].map((m) => readColour(m[1] ?? '', m[2] ?? ''))
    : [];
  const isGrey = stops.length > 0 && stops.every((stop) => stop.chroma <= 48);
  const isSheet = isGrey && stops.every((stop) => stop.alpha >= 0.9);
  return {
    ...(isSheet && colour.alpha < 0.5 ? stops[0] ?? colour : colour),
    fade: isGrey && !isSheet,
    sheet: isSheet,
    radius: radiusOf(style),
    edge: hasEdge(style),
  };
}

function readLayer(view: Window, el: Element, pseudo: string): Paint | null {
  const style = view.getComputedStyle(el, pseudo);
  if (style.content === 'none' || style.content === 'normal' || style.display === 'none') return null;
  const paint = readPaint(style);
  return paint.fade || paint.alpha >= 0.5 || (paint.edge && paint.radius >= 8) ? paint : null;
}

function radiusOf(style: CSSStyleDeclaration): number {
  const corners = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomLeftRadius,
    style.borderBottomRightRadius,
  ].map((corner) => (corner.includes('%') ? (parseFloat(corner) >= 40 ? ROUND : 0) : parseFloat(corner) || 0));
  return Math.max(...corners);
}

export interface Looker {
  (el: Element): Look | null;
}

export function createLooker(doc: Document): Looker {
  const view = doc.defaultView ?? window;
  const known = new WeakMap<Element, { key: string; look: Look }>();

  return (el) => {
    const entry = known.get(el);
    if (el.hasAttribute(REGION_ATTR) || el.hasAttribute(PART_ATTR)) return entry?.look ?? null;
    const key = `${doc.styleSheets.length}|${doc.documentElement.className}|${el.getAttribute('class')}|${el.getAttribute('style')}`;
    if (entry?.key === key) return entry.look;
    const style = view.getComputedStyle(el);
    const look: Look = {
      ...readPaint(style),
      lined: px(style.borderTopWidth) + px(style.borderBottomWidth) + px(style.borderLeftWidth) + px(style.borderRightWidth) > 0,
      borderBox: style.boxSizing === 'border-box',
      fontSize: px(style.fontSize),
      display: style.display,
      position: style.position,
      padInline: Math.min(px(style.paddingLeft), px(style.paddingRight)),
      padBlock: Math.min(px(style.paddingTop), px(style.paddingBottom)),
      spaced: px(style.marginTop) + px(style.marginBottom) + px(style.paddingTop) + px(style.paddingBottom) > 0,
      maxHeight: px(style.maxHeight),
      line: px(style.lineHeight),
      clamped: style.maxHeight !== 'none' && style.overflowY !== 'visible',
      before: readLayer(view, el, '::before'),
      after: readLayer(view, el, '::after'),
    };
    known.set(el, { key, look });
    return look;
  };
}
