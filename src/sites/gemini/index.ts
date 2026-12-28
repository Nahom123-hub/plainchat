import { REGIONS, type RegionSelectors, type SiteAdapter } from '../../core/types';
import { MENU_SELECTORS } from './menu-selectors';
import { GEMINI_SELECTORS } from './selectors';
import { SHELL_SELECTORS } from './shell-selectors';

const SOURCES: readonly RegionSelectors[] = [GEMINI_SELECTORS, SHELL_SELECTORS, MENU_SELECTORS];

const regions: RegionSelectors = Object.fromEntries(
  REGIONS.map((region) => [region, SOURCES.flatMap((source) => source[region] ?? [])]),
);

export const geminiAdapter: SiteAdapter = {
  id: 'gemini',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'gemini.google.com',
  regions,
  rest: { turn: 'conversation-container', text: 'markdown' },
};
