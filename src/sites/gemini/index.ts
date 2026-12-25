import { REGIONS, type RegionSelectors, type SiteAdapter } from '../../core/types';
import { GEMINI_SELECTORS } from './selectors';
import { SHELL_SELECTORS } from './shell-selectors';

const regions = Object.fromEntries(
  REGIONS.map((region) => [region, [...GEMINI_SELECTORS[region], ...SHELL_SELECTORS[region]]]),
) as unknown as RegionSelectors;

export const geminiAdapter: SiteAdapter = {
  id: 'gemini',
  matches: (url) => url.protocol === 'https:' && url.hostname === 'gemini.google.com',
  regions,
};
