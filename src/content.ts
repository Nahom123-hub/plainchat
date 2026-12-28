import { capturePage } from './core/capture';
import { createEngine } from './core/engine';
import { insertPrompt } from './core/insert';
import type { Reply, Request } from './core/messages';
import { type Layout, SPACING } from './core/settings';
import { getAuto, getLayout, onAutoChanged, onLayoutChanged } from './core/storage';
import { findAdapter } from './sites';

const MATH_ATTR = 'data-pc-math';

function createOverrides(root: HTMLElement) {
  let before: string | null = null;
  let after: string | null = null;
  let painted: string[] = [];

  function clear(): void {
    root.removeAttribute(MATH_ATTR);
    if (painted.length === 0) return;
    if (root.getAttribute('style') === after) {
      if (before === null) root.removeAttribute('style');
      else root.setAttribute('style', before);
    } else {
      for (const variable of painted) root.style.removeProperty(variable);
      if (before === null && !root.getAttribute('style')) root.removeAttribute('style');
    }
    painted = [];
  }

  function paint({ spacing, mathLines }: Layout): void {
    clear();
    before = root.getAttribute('style');
    for (const { key, variable, standard } of SPACING) {
      const value = spacing[key];
      if (value === undefined || value === standard) continue;
      root.style.setProperty(variable, `${value}px`);
      painted.push(variable);
    }
    after = root.getAttribute('style');
    if (mathLines) root.setAttribute(MATH_ATTR, 'lines');
  }

  return { clear, paint };
}

const adapter = findAdapter(new URL(location.href));

if (adapter) {
  const engine = createEngine(adapter);
  const overrides = createOverrides(document.documentElement);
  let layout: Layout | null = null;
  let active = false;
  let touched = false;

  const refresh = (): void => {
    if (active && layout) overrides.paint(layout);
    else overrides.clear();
  };

  const apply = (next: boolean): void => {
    active = next;
    if (next) engine.enable();
    else engine.disable();
    refresh();
  };

  const loadLayout = (): void => {
    void getLayout().then((next) => {
      layout = next;
      refresh();
    });
  };

  onLayoutChanged(loadLayout);
  loadLayout();

  onAutoChanged((auto) => {
    touched = true;
    apply(auto);
  });

  void Promise.all([getAuto(), adapter.load?.()]).then(([auto]) => {
    if (!touched) apply(auto);
  });

  chrome.runtime.onMessage.addListener(
    (request: Request, _sender, reply: (value: Reply) => void) => {
      if (typeof request === 'object') {
        if (request.type !== 'insert' || typeof request.text !== 'string') return;
        void insertPrompt(document, request.text).then(
          (inserted) => reply({ active, inserted }),
          () => reply({ active, inserted: 'failed' }),
        );
        return true;
      }
      if (request === 'toggle') {
        touched = true;
        apply(!active);
      }
      if (request === 'capture') {
        const wasActive = active;
        if (wasActive) apply(false);
        const file = capturePage();
        if (wasActive) apply(true);
        reply({ active, file });
        return;
      }
      reply({ active });
    },
  );
}
