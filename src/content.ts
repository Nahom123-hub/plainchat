import { capturePage } from './core/capture';
import { createEngine } from './core/engine';
import type { Reply, Request } from './core/messages';
import { getAuto, onAutoChanged } from './core/storage';
import { findAdapter } from './sites';

const adapter = findAdapter(new URL(location.href));

if (adapter) {
  const engine = createEngine(adapter);
  let active = false;
  let touched = false;

  const apply = (next: boolean): void => {
    active = next;
    if (next) engine.enable();
    else engine.disable();
  };

  onAutoChanged((auto) => {
    touched = true;
    apply(auto);
  });

  void getAuto().then((auto) => {
    if (!touched) apply(auto);
  });

  chrome.runtime.onMessage.addListener(
    (request: Request, _sender, reply: (value: Reply) => void) => {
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
