import type { SiteAdapter } from '../../core/types';
import { detectClaude } from './detect';

export const claudeAdapter: SiteAdapter = {
  id: 'claude',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'claude.ai',
  regions: {},
  detect: detectClaude,
};
