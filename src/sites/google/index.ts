import type { SiteAdapter } from '../../core/types';
import { DOCK, permit } from './allow';
import { detectGoogle, detectGoogleDock } from './detect';
import { watchGlow } from './glow';
import { settleRow } from './row';
import { GOOGLE_SELECTORS } from './selectors';

export const googleAdapter: SiteAdapter = {
  id: 'google',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'www.google.com',
  regions: GOOGLE_SELECTORS,
  dock: DOCK,
  detect: detectGoogle,
  detectDock: detectGoogleDock,
  settle(doc) {
    const isSettled = settleRow(doc);
    permit(doc);
    return isSettled;
  },
  guard: watchGlow,
};
