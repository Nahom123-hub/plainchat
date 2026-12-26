import type { SiteAdapter } from '../../core/types';
import { detectGoogle } from './detect';
import { watchGlow } from './glow';
import { settleRow } from './row';
import { GOOGLE_SELECTORS } from './selectors';

export const googleAdapter: SiteAdapter = {
  id: 'google',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'www.google.com',
  regions: GOOGLE_SELECTORS,
  detect: detectGoogle,
  settle: settleRow,
  guard: watchGlow,
};
