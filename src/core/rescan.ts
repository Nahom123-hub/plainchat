import { pageStyle } from './theme';
import type { Tagger } from './tagger';
import type { Detection, SiteAdapter } from './types';

export const VIEW_ATTR = 'data-plainchat-view';

const MIN_GAP_MS = 120;
const MAX_SHARE = 10;
const BLOCK = 'p, ul, ol, li, table, pre, blockquote, h1, h2, h3, h4, h5, h6, [role="heading"], section, article';
const BIG_BLOCK = 8;
const URGENT_SHARE = 4;
const DONE = '[data-pc-region="assistantMessage"], [data-pc-region="composer"], head';
const MAX_PASSES = 5;
const SLICE_MS = 4;
const IDLE_WAIT_MS = 1000;
const FRESH_MS = 1500;
const FRESH_COST_MS = 120;
const TYPING_MS = 500;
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
  let dockFrame = 0;
  let typedAt = -Infinity;
  let slicing = false;
  let idle = 0;
  let isStale = false;
  let freshUntil = 0;
  let freshCost = 0;
  let toLearn: Detection | null = null;
  let learning = 0;

  function learnSoon(found: Detection | null): void {
    if (!found || !adapter.learn) return;
    toLearn = found;
    learning ||= view.requestIdleCallback(() => {
      learning = 0;
      if (toLearn) adapter.learn?.(doc, toLearn);
      toLearn = null;
    }, { timeout: IDLE_WAIT_MS });
  }

  function runDock(): boolean {
    if (!adapter.detectDock) return false;
    try {
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        const found = adapter.detectDock(doc);
        if (!found) return false;
        tagger.tagDetected(found);
        if (!adapter.settle || adapter.settle(doc)) break;
      }
      return true;
    } catch {
      return false;
    }
  }

  function runDockSoon(): void {
    if (dockFrame !== 0) return;
    dockFrame = view.requestAnimationFrame(() => {
      dockFrame = 0;
      if (!runDock()) request();
    });
  }

  function run(): void {
    view.clearTimeout(timer);
    view.cancelAnimationFrame(frame);
    timer = undefined;
    frame = 0;
    slicing = false;
    view.cancelIdleCallback(idle);
    const began = view.performance.now();
    try {
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        const found = adapter.detect?.(doc) ?? null;
        tagger.tagDetected(found);
        adapter.resync?.(found);
        learnSoon(found);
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

  function runSliced(): void {
    const steps = adapter.steps?.(doc);
    if (!steps) return;
    frame = 0;
    slicing = true;
    isStale = false;
    let spent = 0;
    const later = (): void => {
      idle = view.requestIdleCallback(slice, { timeout: IDLE_WAIT_MS });
    };
    const slice = (deadline: IdleDeadline): void => {
      const from = view.performance.now();
      let isLost = false;
      try {
        let step = steps.next();
        while (!step.done && view.performance.now() - from < SLICE_MS && (deadline.didTimeout || deadline.timeRemaining() > 2)) step = steps.next();
        if (!step.done) {
          spent += view.performance.now() - from;
          later();
          return;
        }
        const found = step.value;
        isLost = [...(found?.regions.composer ?? [])].some((el) => !el.isConnected);
        if (!isLost) {
          tagger.tagDetected(found);
          adapter.resync?.(found);
          learnSoon(found);
          if (!found) root.removeAttribute(VIEW_ATTR);
          else if (root.getAttribute(VIEW_ATTR) !== found.view) root.setAttribute(VIEW_ATTR, found.view);
        }
      } catch {
      }
      const now = view.performance.now();
      spent += now - from;
      slicing = false;
      urgentAt = now + Math.max(MIN_GAP_MS / 8, spent * URGENT_SHARE);
      nextAt = now + Math.max(MIN_GAP_MS, spent * MAX_SHARE);
      if (isStale || isLost) request();
    };
    later();
  }

  const scan = adapter.steps ? runSliced : run;

  function request(): void {
    if (slicing) {
      isStale = true;
      return;
    }
    if (timer !== undefined || frame !== 0) return;
    queue();
  }

  function queue(): void {
    timer = undefined;
    const pause = typedAt + TYPING_MS;
    const wait = Math.max(nextAt, pause) - view.performance.now();
    if (wait <= 0) frame = view.requestAnimationFrame(scan);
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

  function runSoon(): void {
    if (slicing) {
      isStale = true;
      return;
    }
    if (frame !== 0) return;
    view.clearTimeout(timer);
    const next = (): void => {
      timer = undefined;
      frame = view.requestAnimationFrame(scan);
    };
    const wait = urgentAt - view.performance.now();
    if (wait <= 0) next();
    else timer = view.setTimeout(next, wait);
  }

  const isBlock = (node: Node): boolean =>
    node instanceof Element && (node.matches(BLOCK) || node.getElementsByTagName('*').length >= BIG_BLOCK);

  const isBoxChange = ({ target, type }: MutationRecord): boolean =>
    target instanceof Element && target.closest(BOX) !== null && (target.closest(TYPED) === null || (type === 'attributes' && target.matches(TYPED)));

  const isTyped = ({ target }: MutationRecord): boolean => target instanceof Element && target.closest(TYPED) !== null;

  const isInAnswer = ({ target }: MutationRecord): boolean =>
    !adapter.guard && target instanceof Element && target.closest('[data-pc-region="assistantMessage"]') !== null;

  const isInDock = (node: EventTarget | null): boolean =>
    adapter.dock !== undefined && node instanceof Element && node.closest(adapter.dock) !== null;

  const guard = adapter.guard?.(doc, () => {
    if (!runDock()) run();
  });
  const isThreadChange = ({ target, addedNodes }: MutationRecord): boolean =>
    target instanceof Element && target.closest(DONE) === null && [...addedNodes].some((node) => node instanceof HTMLElement && node.offsetHeight > 0);

  let rootStyle = pageStyle(root);
  const observer = new MutationObserver((records) => {
    if (!adapter.guard) records = records.filter((r) => !isTyped(r));
    if (records.length === 0) return;
    guard?.check(records);
    const nextStyle = pageStyle(root);
    const isOurs = nextStyle === rootStyle;
    rootStyle = nextStyle;
    if (records.every((r) => isOurs && r.target === root && r.attributeName === 'style')) return;
    if (records.every((r) => (r.target === root && isOurs && r.attributeName === 'style') || isInDock(r.target))) {
      if (hasBurst() && runDock()) return;
      if (adapter.detectDock) return runDockSoon();
    }
    const isLive = root.hasAttribute(VIEW_ATTR);
    if (adapter.quick) {
      const now = view.performance.now();
      if (adapter.quick(doc, records) || !isLive) {
        freshUntil = now + FRESH_MS;
        freshCost = 0;
      }
      const isPart = (r: MutationRecord): boolean => !isInAnswer(r) && [...r.addedNodes].some((node) => node instanceof Element);
      if (now < freshUntil && freshCost < FRESH_COST_MS && records.some(isPart) && hasBurst()) {
        run();
        freshCost += view.performance.now() - now;
        return;
      }
    }
    if (!isLive || !records.some((r) => (!isTyped(r) && !isInAnswer(r) && [...r.addedNodes].some(isBlock)) || (adapter.guard && isThreadChange(r)) || (adapter.settle && isBoxChange(r)))) request();
    else if (!adapter.guard) runSoon();
    else if (hasBurst()) run();
    else if (view.performance.now() >= urgentAt) run();
    else hurry();
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED });
  const onSettled = ({ target }: Event): void => {
    if (isInDock(target)) runDockSoon();
    else request();
  };
  const onInput = (): void => {
    typedAt = view.performance.now();
    if (adapter.needsReshape?.(doc) && !runDock()) run();
  };
  view.addEventListener('resize', request);
  view.addEventListener('load', request);
  doc.addEventListener('load', request, true);
  doc.addEventListener('transitionend', onSettled, true);
  doc.addEventListener('animationend', onSettled, true);
  doc.addEventListener('input', onInput, true);

  return {
    run,
    request,
    stop() {
      observer.disconnect();
      guard?.stop();
      view.removeEventListener('resize', request);
      view.removeEventListener('load', request);
      doc.removeEventListener('load', request, true);
      doc.removeEventListener('transitionend', onSettled, true);
      doc.removeEventListener('animationend', onSettled, true);
      doc.removeEventListener('input', onInput, true);
      view.cancelAnimationFrame(dockFrame);
      view.cancelIdleCallback(idle);
      view.cancelIdleCallback(learning);
      slicing = false;
      view.clearTimeout(timer);
      view.cancelAnimationFrame(frame);
      root.removeAttribute(VIEW_ATTR);
    },
  };
}
