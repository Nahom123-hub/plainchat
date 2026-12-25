import type { SiteAdapter } from '../../core/types';
import { CLAUDE_SELECTORS } from './selectors';

export const claudeAdapter: SiteAdapter = {
  id: 'claude',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'claude.ai',
  regions: CLAUDE_SELECTORS,
};
