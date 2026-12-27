import { pageStyle } from './theme';
import type { Tagger } from './tagger';
import type { SiteAdapter } from './types';

export const VIEW_ATTR = 'data-plainchat-view';

const MIN_GAP_MS = 120;
const MAX_SHARE = 10;
const BLOCK = 'p, ul, ol, li, table, pre, blockquote, h1, h2, h3, h4, h5, h6, [role="heading"], section, article';
const BIG_BLOCK = 8;
const URGENT_SHARE = 4;
const DONE = '[data-pc-region="assistantMessage"], [data-pc-region="composer"], head';
const MAX_PASSES = 5;
const BURST_MS = 250;
const BURST_RUNS = 16;
const BOX = '[data-pc-region="composer"]';
const TYPED = '[data-pc-region="composerInput"]';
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
  let bursts: number[] = [];

  function run(): void {
    view.clearTimeout(timer);
    view.cancelAnimationFrame(frame);
    timer = undefined;
    frame = 0;
    const began = view.performance.now();
    try {
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        const found = adapter.detect?.(doc) ?? null;
        tagger.tagDetected(found);
        if (!found) root.removeAttribute(VIEW_ATTR);
        else if (root.getAttribute(VIEW_ATTR) !== found.view) root.setAttribute(VIEW_ATTR, found.view);
        if (!found || !adapter.settle || adapter.settle(doc)) break;
      }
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

  function hasBurst(): boolean {
    const now = view.performance.now();
    bursts = bursts.filter((at) => now - at < BURST_MS);
    if (bursts.length >= BURST_RUNS) return false;
    bursts.push(now);
    return true;
  }

  function hurry(): void {
    if (frame !== 0) return;
    view.clearTimeout(timer);
    timer = view.setTimeout(run, Math.max(0, urgentAt - view.performance.now()));
  }

  const isBlock = (node: Node): boolean =>
    node instanceof Element && (node.matches(BLOCK) || node.getElementsByTagName('*').length >= BIG_BLOCK);

  const isBoxChange = ({ target, type }: MutationRecord): boolean =>
    target instanceof Element && target.closest(BOX) !== null && (target.closest(TYPED) === null || (type === 'attributes' && target.matches(TYPED)));

  const guard = adapter.guard?.(doc, run);
  const isThreadChange = ({ target, addedNodes }: MutationRecord): boolean =>
    target instanceof Element && target.closest(DONE) === null && [...addedNodes].some((node) => node instanceof HTMLElement && node.offsetHeight > 0);

  let rootStyle = pageStyle(root);
  const observer = new MutationObserver((records) => {
    guard?.check(records);
    const nextStyle = pageStyle(root);
    const isOurs = nextStyle === rootStyle;
    rootStyle = nextStyle;
    if (records.every((r) => isOurs && r.target === root && r.attributeName === 'style')) return;
    const isLive = root.hasAttribute(VIEW_ATTR);
    if (!isLive || !records.some((r) => [...r.addedNodes].some(isBlock) || (adapter.guard && isThreadChange(r)) || (adapter.settle && isBoxChange(r)))) request();
    else if (hasBurst()) run();
    else if (view.performance.now() >= urgentAt) run();
    else hurry();
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED });
  view.addEventListener('resize', request);
  view.addEventListener('load', request);
  doc.addEventListener('load', request, true);
  doc.addEventListener('transitionend', request, true);
  doc.addEventListener('animationend', request, true);

  return {
    run,
    request,
    stop() {
      observer.disconnect();
      guard?.stop();
      view.removeEventListener('resize', request);
      view.removeEventListener('load', request);
      doc.removeEventListener('load', request, true);
      doc.removeEventListener('transitionend', request, true);
      doc.removeEventListener('animationend', request, true);
      view.clearTimeout(timer);
      view.cancelAnimationFrame(frame);
      root.removeAttribute(VIEW_ATTR);
    },
  };
}
