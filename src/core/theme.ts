export type Theme = 'light' | 'dark';

/** Relative luminance below this counts as a dark background. */
const DARK_LUMINANCE = 0.18;
/** Delay for a second reading, after page colour transitions finish. */
const SETTLE_MS = 400;

type Rgba = readonly [number, number, number, number];

/**
 * Resolve any CSS colour (rgb, hsl, oklch, ...) to sRGB bytes using a detached
 * canvas, which never enters the page DOM.
 */
function createColorReader(): (color: string) => Rgba | null {
  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  return (color) => {
    if (!ctx) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'transparent';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a];
  };
}

function luminance([r, g, b]: Rgba): number {
  const linear = (byte: number): number => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * The page's own theme, from the computed background of body, then html.
 * Plainchat never styles either element, so these readings are the page's.
 */
export function detectTheme(doc: Document, read = createColorReader()): Theme {
  const view = doc.defaultView ?? window;
  for (const el of [doc.body, doc.documentElement]) {
    if (!el) continue;
    const rgba = read(view.getComputedStyle(el).backgroundColor);
    if (rgba && rgba[3] >= 128) {
      return luminance(rgba) < DARK_LUMINANCE ? 'dark' : 'light';
    }
  }
  return view.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export interface ThemeWatcher {
  /** Call when body or stylesheets may have been added. */
  refresh(): void;
  stop(): void;
}

function isPageThemeAttribute(name: string): boolean {
  if (name === 'class' || name === 'style') return true;
  return (
    name.startsWith('data-') && !name.startsWith('data-plainchat') && !name.startsWith('data-pc-')
  );
}

/** Report the page theme now and whenever it may have changed. */
export function watchTheme(doc: Document, onTheme: (theme: Theme) => void): ThemeWatcher {
  const view = doc.defaultView ?? window;
  const read = createColorReader();
  const media = view.matchMedia('(prefers-color-scheme: dark)');
  let settleTimer: number | undefined;
  let observedBody: HTMLElement | null = null;

  const detect = (): void => onTheme(detectTheme(doc, read));

  const observer = new MutationObserver((records) => {
    if (records.some((r) => isPageThemeAttribute(r.attributeName ?? ''))) refresh();
  });

  function refresh(): void {
    if (doc.body && doc.body !== observedBody) {
      observedBody = doc.body;
      observer.observe(observedBody, { attributes: true });
    }
    detect();
    view.clearTimeout(settleTimer);
    settleTimer = view.setTimeout(detect, SETTLE_MS);
  }

  const onLoad = (event: Event): void => {
    const target = event.target;
    if (target === doc || target instanceof HTMLLinkElement) refresh();
  };

  observer.observe(doc.documentElement, { attributes: true });
  media.addEventListener('change', refresh);
  doc.addEventListener('DOMContentLoaded', refresh);
  doc.addEventListener('load', onLoad, true);
  view.addEventListener('load', refresh);
  refresh();

  return {
    refresh,
    stop() {
      observer.disconnect();
      view.clearTimeout(settleTimer);
      media.removeEventListener('change', refresh);
      doc.removeEventListener('DOMContentLoaded', refresh);
      doc.removeEventListener('load', onLoad, true);
      view.removeEventListener('load', refresh);
    },
  };
}
