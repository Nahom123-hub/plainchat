import { createRescanner } from './rescan';
import { restTurns } from './rest';
import { createTagger } from './tagger';
import { watchTheme } from './theme';
import type { SiteAdapter } from './types';

export const ROOT_ATTR = 'data-plainchat';
export const THEME_ATTR = 'data-plainchat-theme';

export interface Engine {
  enable(): void;
  disable(): void;
}

const AFFECTS_THEME = new Set(['BODY', 'STYLE', 'LINK']);

function start(adapter: SiteAdapter, doc: Document): () => void {
  const view = doc.defaultView ?? window;
  const root = doc.documentElement;
  root.setAttribute(ROOT_ATTR, 'on');

  const theme = watchTheme(doc, (next) => {
    if (root.getAttribute(THEME_ATTR) !== next) root.setAttribute(THEME_ATTR, next);
  });
  const tagger = createTagger(doc, adapter.regions);

  const removed = new Set<Element>();
  let isThemeStale = false;
  let frame = 0;

  function settle(): void {
    frame = 0;
    tagger.release(removed);
    removed.clear();
    if (isThemeStale) theme.refresh();
    isThemeStale = false;
  }

  const observer = new MutationObserver((records) => {
    const added = new Set<Element>();
    const changed = new Set<Element>();
    const seen = new Map<Element, Set<string>>();
    for (const { type, target, attributeName, oldValue, addedNodes, removedNodes } of records) {
      if (type === 'attributes') {
        if (!(target instanceof Element) || attributeName === null) continue;
        const checked = seen.get(target) ?? new Set<string>();
        if (checked.has(attributeName)) continue;
        seen.set(target, checked.add(attributeName));
        if (tagger.dependsOn(attributeName, oldValue, target.getAttribute(attributeName))) changed.add(target);
        continue;
      }
      for (const node of addedNodes) if (node instanceof Element) added.add(node);
      for (const node of removedNodes) if (node instanceof Element) removed.add(node);
    }
    if (added.size > 0) tagger.tagAdded(added);
    if (added.size > 0 || removed.size > 0) rest?.check();
    if (changed.size > 0) tagger.tagChanged(changed);
    isThemeStale ||= [...added].some((el) => AFFECTS_THEME.has(el.tagName));
    if (frame === 0 && (removed.size > 0 || isThemeStale)) frame = view.requestAnimationFrame(settle);
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    ...(tagger.attributes.length > 0 && {
      attributes: true,
      attributeOldValue: true,
      attributeFilter: [...tagger.attributes],
    }),
  });
  tagger.tagTree(root);
  const rescanner = createRescanner(adapter, doc, tagger);
  rescanner?.run();
  const rest = adapter.turnClass === undefined ? null : restTurns(doc, adapter.turnClass);

  return () => {
    observer.disconnect();
    view.cancelAnimationFrame(frame);
    removed.clear();
    rescanner?.stop();
    rest?.stop();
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
