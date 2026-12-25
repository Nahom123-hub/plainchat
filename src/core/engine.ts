import { createTagger } from './tagger';
import { watchTheme } from './theme';
import type { SiteAdapter } from './types';

export const ROOT_ATTR = 'data-plainchat';
export const THEME_ATTR = 'data-plainchat-theme';

export interface Engine {
  enable(): void;
  disable(): void;
}

/** Elements whose arrival can change the page's background. */
const AFFECTS_THEME = new Set(['BODY', 'STYLE', 'LINK']);

/** Start restyling; returns the function that undoes it. */
function start(adapter: SiteAdapter, doc: Document): () => void {
  const view = doc.defaultView ?? window;
  const root = doc.documentElement;
  root.setAttribute(ROOT_ATTR, 'on');

  const theme = watchTheme(doc, (next) => {
    if (root.getAttribute(THEME_ATTR) !== next) root.setAttribute(THEME_ATTR, next);
  });
  const tagger = createTagger(doc, adapter.regions);

  const added = new Set<Element>();
  const removed = new Set<Element>();
  let frame = 0;

  function flush(): void {
    frame = 0;
    tagger.release(removed);
    tagger.tagAdded(added);
    if ([...added].some((el) => AFFECTS_THEME.has(el.tagName))) theme.refresh();
    added.clear();
    removed.clear();
  }

  // Watches node insertion/removal only, so our attribute writes cannot retrigger it.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node instanceof Element) added.add(node);
      for (const node of record.removedNodes) if (node instanceof Element) removed.add(node);
    }
    if (frame === 0 && (added.size > 0 || removed.size > 0)) {
      frame = view.requestAnimationFrame(flush);
    }
  });
  observer.observe(root, { childList: true, subtree: true });
  tagger.tagTree(root);

  return () => {
    observer.disconnect();
    view.cancelAnimationFrame(frame);
    added.clear();
    removed.clear();
    theme.stop();
    tagger.clear();
    root.removeAttribute(ROOT_ATTR);
    root.removeAttribute(THEME_ATTR);
  };
}

export function createEngine(adapter: SiteAdapter, doc: Document = document): Engine {
  let stop: (() => void) | null = null;
  return {
    enable() {
      stop ??= start(adapter, doc);
    },
    disable() {
      stop?.();
      stop = null;
    },
  };
}
