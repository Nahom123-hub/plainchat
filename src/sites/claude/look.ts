import { PART_ATTR, REGION_ATTR } from '../../core/tagger';

export interface Paint {
  readonly alpha: number;
  readonly chroma: number;
  readonly light: number;
  readonly fade: boolean;
}

export interface Look extends Paint {
  readonly radius: number;
  readonly edge: boolean;
  readonly fontSize: number;
  readonly display: string;
  readonly padInline: number;
  readonly rowGap: number;
  readonly before: Paint | null;
  readonly after: Paint | null;
}

const COLOUR = /(rgba?|color|oklab|oklch|lab|lch|hsla?)\(([^)]*)\)/g;
const NEUTRAL = 48;
export const known = new WeakMap<Element, { key: string; look: Look }>();

function readColour(kind: string, body: string): { alpha: number; chroma: number; light: number } {
  const [a = 0, b = 0, c = 0, alpha = 1] = (body.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  if (kind.startsWith('rgb') || kind === 'color') {
    const scale = kind === 'color' ? 255 : 1;
    return { alpha, chroma: (Math.max(a, b, c) - Math.min(a, b, c)) * scale, light: ((a + b + c) * scale) / 765 };
  }
  if (kind.startsWith('ok')) return { alpha, chroma: (kind === 'oklch' ? b : Math.hypot(b, c)) * 900, light: a };
  if (kind.startsWith('hsl')) return { alpha, chroma: b * 2, light: c / 100 };
  return { alpha, chroma: (kind === 'lch' ? b : Math.hypot(b, c)) * 2.5, light: a / 100 };
}

function readPaint(style: CSSStyleDeclaration): Paint {
  const [solid] = [...style.backgroundColor.matchAll(COLOUR)];
  const colour = solid ? readColour(solid[1] ?? '', solid[2] ?? '') : { alpha: 0, chroma: 0, light: 0 };
  const stops = /^(repeating-)?linear-gradient/.test(style.backgroundImage)
    ? [...style.backgroundImage.matchAll(COLOUR)].map((m) => readColour(m[1] ?? '', m[2] ?? ''))
    : [];
  return { ...colour, fade: stops.length > 0 && stops.every((stop) => stop.chroma <= NEUTRAL) };
}

function readLayer(view: Window, el: Element, pseudo: string): Paint | null {
  const style = view.getComputedStyle(el, pseudo);
  if (style.content === 'none' || style.content === 'normal' || style.display === 'none') return null;
  const paint = readPaint(style);
  return paint.fade || paint.alpha >= 0.5 ? paint : null;
}

export function paintNow(el: Element): Paint {
  return readPaint((el.ownerDocument.defaultView ?? window).getComputedStyle(el));
}

export function lookAt(el: Element): Look | null {
  const entry = known.get(el);
  if (el.hasAttribute(REGION_ATTR) || el.hasAttribute(PART_ATTR)) return entry?.look ?? null;
  const root = el.ownerDocument.documentElement;
  const key = `${el.ownerDocument.styleSheets.length}|${root.className}|${el.getAttribute('class')}|${el.getAttribute('style')}`;
  if (entry?.key === key) return entry.look;
  const view = el.ownerDocument.defaultView ?? window;
  const style = view.getComputedStyle(el);
  const px = (value: string): number => parseFloat(value) || 0;
  const look: Look = {
    ...readPaint(style),
    radius: style.borderTopLeftRadius.includes('%') ? 999 : Math.max(px(style.borderTopLeftRadius), px(style.borderBottomRightRadius)),
    edge: px(style.borderTopWidth) > 0 && px(style.borderBottomWidth) > 0 && style.borderTopStyle !== 'none',
    fontSize: px(style.fontSize),
    display: style.display,
    padInline: Math.min(px(style.paddingLeft), px(style.paddingRight)),
    rowGap: px(style.rowGap),
    before: readLayer(view, el, '::before'),
    after: readLayer(view, el, '::after'),
  };
  known.set(el, { key, look });
  return look;
}

export function lookAgain(el: Element): Look | null {
  if (!el.hasAttribute(REGION_ATTR) && !el.hasAttribute(PART_ATTR)) {
    known.delete(el);
    return lookAt(el);
  }
  const look = known.get(el)?.look;
  const paint = paintNow(el);
  if (look && paint.alpha > look.alpha) Object.assign(look, paint);
  return look ?? null;
}

export const isFilled = (paint: Paint | null): boolean => paint !== null && paint.alpha >= 0.5;
export const isNeutral = (paint: Paint | null): boolean => isFilled(paint) && (paint?.chroma ?? 0) <= NEUTRAL;
