import type { RegionSelectors } from '../../core/types';

export const GOOGLE_SELECTORS: RegionSelectors = {
  home: ['div.plsC5e:has(form[role="search"])'],
  heading: [],
  sidebar: [],
  sidebarItem: [],
  chatColumn: [],
  userMessage: [],
  assistantMessage: [],
  composer: ['form[role="search"] .RNNXgb'],
  composerInput: ['form[role="search"] textarea.gLFyf'],
  button: ['form[role="search"] input[type="submit"]'],
  primaryButton: ['#gb a.gb_A'],
  codeBlock: [],
  page: ['div[role="contentinfo"].Ij8KCd'],
};
