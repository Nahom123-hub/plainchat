type Inherited = { color?: string; fontFamily?: string; fontSize?: string };

interface CaptureNode {
  tag: string;
  attrs: Record<string, string>;
  style: Record<string, unknown>;
  children: (CaptureNode | string)[];
  skippedSimilar?: number;
}

export function capturePage(): string {
  const MAX_STYLED = 4000, KEEP_SIBLINGS = 5, MASK = 'xxxxxxxx', GONE = '[removed]';
  const KEEP = new Set(('class role type dir contenteditable disabled aria-expanded aria-hidden aria-current ' +
    'aria-checked aria-selected aria-haspopup data-state data-theme data-mode data-testid data-side data-orientation').split(' '));
  const SKIP = new Set(['head', 'script', 'style', 'noscript', 'template']);
  const OPAQUE = 'iframe,img,svg,math,textarea,canvas,video,audio,object,.katex';
  const PERSONAL = /@|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{6}/i;
  const safe = (v: string): string => (PERSONAL.test(v) || v.length > 80 ? GONE : v);
  const safeClass = (v: string): string => v.split(/\s+/).filter(Boolean)
    .map((c) => (PERSONAL.test(c.replace(/(^|:)@/g, '$1')) ? GONE : c)).join(' ');
  const label = (el: Element, v: string): string =>
    el.matches('button,textarea,input,nav,[contenteditable]:not([contenteditable="false"])') &&
    !el.closest('a,li,[role=link],[role=listitem],[role=option],[role=menuitem],[aria-haspopup]') &&
    !/ for |["'`‘’“”«»:]/i.test(v) ? safe(v) : GONE;
  const link = (v: string): string => {
    try {
      const url = new URL(v, location.href);
      return url.origin === location.origin ? safe('/' + (url.pathname.split('/')[1] ?? '')) : GONE;
    } catch { return GONE; }
  };

  const attributes = (el: Element): Record<string, string> => Object.fromEntries([...el.attributes].map(({ name, value }) => [
    safe(name),
    name === 'class' ? safeClass(value)
      : KEEP.has(name) ? safe(value)
      : name === 'aria-label' ? label(el, value)
      : name === 'id' ? (/\d/.test(value) ? GONE : safe(value))
      : name === 'href' ? link(value)
      : GONE,
  ]));

  let styled = 0;
  const styles = (el: Element, inherited: Inherited): Record<string, unknown> => {
    if (styled >= MAX_STYLED) return {};
    styled++;
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    const out: Record<string, unknown> = { box: [r.x, r.y, r.width, r.height].map(Math.round), display: s.display };
    const add = (key: string, value: string, boring: string | undefined): void => { if (value !== boring) out[key] = value; };
    add('bg', s.backgroundColor, 'rgba(0, 0, 0, 0)');
    add('color', s.color, inherited.color);
    add('font', s.fontFamily, inherited.fontFamily);
    add('size', s.fontSize, inherited.fontSize);
    add('radius', s.borderRadius, '0px');
    add('maxWidth', s.maxWidth, 'none');
    add('padding', s.padding, '0px');
    add('position', s.position, 'static');
    if (s.backgroundImage.includes('gradient') && !s.backgroundImage.includes('url(')) out.gradient = s.backgroundImage;
    return out;
  };
  const brief = (el: Element): string => [el.localName, el.getAttribute('class'), el.getAttribute('role'), el.getAttribute('data-testid')].join('|');
  const shape = (el: Element): string => brief(el) + '>' + [...new Set([...el.children].map(brief))].join(',');

  const walk = (el: Element, inherited: Inherited): CaptureNode => {
    const node: CaptureNode = { tag: safe(el.localName), attrs: attributes(el), style: styles(el, inherited), children: [] };
    if (el.matches(OPAQUE)) return node;
    if (el.localName === 'code') { node.children.push(MASK); return node; }
    const computed = getComputedStyle(el), seen = new Map<string, number>();
    let skipped = 0;
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent?.trim() && node.children.at(-1) !== MASK) node.children.push(MASK);
      } else if (child instanceof Element && !SKIP.has(child.localName)) {
        const key = shape(child), count = (seen.get(key) || 0) + 1;
        seen.set(key, count);
        if (count > KEEP_SIBLINGS) skipped++;
        else node.children.push(walk(child, computed));
      }
    }
    if (skipped) node.skippedSimilar = skipped;
    return node;
  };

  const root = document.documentElement;
  const tree = walk(root, {});
  const declared = [root, document.body].map((el) =>
    `${el.getAttribute('data-mode')} ${el.getAttribute('data-theme')} ${el.getAttribute('class')}`).join(' ');
  const rgb = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || []).map(Number);
  const [r = 0, g = 0, b = 0] = rgb;
  const mode = /(^|\s)dark(\s|$)/.test(declared) ? 'dark'
    : /(^|\s)light(\s|$)/.test(declared) ? 'light'
    : rgb.length >= 3 && rgb[3] !== 0 ? (r + g + b < 384 ? 'dark' : 'light')
    : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const kind = /^\/(chat|app|search)\/?./.test(location.pathname) ? 'chat' : /^\/(new|app)?\/?$/.test(location.pathname) ? 'new' : 'other';
  const capture = {
    version: 2, mode, kind,
    udm: new URLSearchParams(location.search).get('udm')?.replace(/\D/g, '').slice(0, 3) ?? null,
    viewport: { width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio },
    prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
    colorScheme: getComputedStyle(root).colorScheme,
    styledElements: styled,
    tree,
  };

  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(capture)], { type: 'application/json' }));
  a.download = `plainchat-${location.hostname.split('.').slice(0, -1).join('-')}-${mode}-${kind}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return a.download;
}
