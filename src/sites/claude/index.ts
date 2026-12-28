import type { SiteAdapter } from '../../core/types';
import { claudeSteps, detectClaude } from './detect';
import { learn, loadBubbles, quick, settleQuick } from './quick';
import { decide, plans, show } from './row';

export const claudeAdapter: SiteAdapter = {
  id: 'claude',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'claude.ai',
  regions: {},
  detect: detectClaude,
  steps: claudeSteps,
  quick,
  load: loadBubbles,
  learn,
  resync(found) {
    if (!found) return;
    settleQuick(found);
    for (const box of found.regions.composer ?? []) if (plans.has(box)) show(box, decide(box));
  },
};
