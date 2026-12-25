import { createEngine } from './core/engine';
import { getEnabled, onEnabledChanged } from './core/storage';
import { findAdapter } from './sites';

const adapter = findAdapter(new URL(location.href));

if (adapter) {
  const engine = createEngine(adapter);
  const apply = (enabled: boolean): void => (enabled ? engine.enable() : engine.disable());
  let changed = false;

  onEnabledChanged((enabled) => {
    changed = true;
    apply(enabled);
  });
  void getEnabled().then((enabled) => {
    // A change that arrived while reading is newer than the value read.
    if (!changed) apply(enabled);
  });
}
