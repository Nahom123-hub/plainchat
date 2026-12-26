import { pageStyle } from './theme';
import type { Tagger } from './tagger';
import type { SiteAdapter } from './types';

export const VIEW_ATTR = 'data-plainchat-view';

const MIN_GAP_MS = 120;
const MAX_SHARE = 10;
const BLOCK = 'p, ul, ol, li, table, pre, blockquote, h1, h2, h3, h4, h5, h6, [role="heading"], section, article';
const BIG_BLOCK = 8;
const URGENT_SHARE = 4;
const WATCHED = ['class', 'style', 'hidden', 'open', 'contenteditable', 'aria-current', 'aria-selected'];

export interface Rescanner {
  run(): void;
  request(): void;
  stop(): void;
}

export function createRescanner(adapter: SiteAdapter, doc: Document, tagger: Tagger): Rescanner | null {
  if (!adapter.detect) return null;
  const view = doc.defaultView ?? window;
  const root = doc.documentElement;
  let timer: number | undefined;
  let frame = 0;
  let nextAt = 0;
  let urgentAt = 0;

  function run(): void {
    view.clearTimeout(timer);
    view.cancelAnimationFrame(frame);
    timer = undefined;
    frame = 0;
    const began = view.performance.now();
    try {
      const found = adapter.detect?.(doc) ?? null;
      tagger.tagDetected(found);
      if (!found) root.removeAttribute(VIEW_ATTR);
      else if (root.getAttribute(VIEW_ATTR) !== found.view) root.setAttribute(VIEW_ATTR, found.view);
    } catch {
    }
    const ended = view.performance.now();
    urgentAt = ended + Math.max(MIN_GAP_MS / 8, (ended - began) * URGENT_SHARE);
    nextAt = ended + Math.max(MIN_GAP_MS, (ended - began) * MAX_SHARE);
  }

  function request(): void {
    if (timer !== undefined || frame !== 0) return;
    const queue = (): void => {
      timer = undefined;
      frame = view.requestAnimationFrame(run);
    };
    const wait = nextAt - view.performance.now();
    if (wait <= 0) queue();
    else timer = view.setTimeout(queue, wait);
  }

  const isBlock = (node: Node): boolean =>
    node instanceof Element && (node.matches(BLOCK) || node.getElementsByTagName('*').length >= BIG_BLOCK);

  let rootStyle = pageStyle(root);
  const observer = new MutationObserver((records) => {
    const nextStyle = pageStyle(root);
    const isOurs = nextStyle === rootStyle;
    rootStyle = nextStyle;
    if (records.every((r) => isOurs && r.target === root && r.attributeName === 'style')) return;
    const isUrgent = root.hasAttribute(VIEW_ATTR) && view.performance.now() >= urgentAt &&
      records.some((r) => [...r.addedNodes].some(isBlock));
    if (isUrgent) run();
    else request();
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED });
  view.addEventListener('resize', request);
  view.addEventListener('load', request);
  doc.addEventListener('load', request, true);

  return {
    run,
    request,
    stop() {
      observer.disconnect();
      view.removeEventListener('resize', request);
      view.removeEventListener('load', request);
      doc.removeEventListener('load', request, true);
      view.clearTimeout(timer);
      view.cancelAnimationFrame(frame);
      root.removeAttribute(VIEW_ATTR);
    },
  };
}
