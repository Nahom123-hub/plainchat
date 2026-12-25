import type { SiteAdapter } from '../../core/types';
import { GEMINI_SELECTORS } from './selectors';

export const geminiAdapter: SiteAdapter = {
  id: 'gemini',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'gemini.google.com',
  regions: GEMINI_SELECTORS,
};
