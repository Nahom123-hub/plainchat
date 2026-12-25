import type { RegionSelectors } from '../../core/types';

const HOME =
  'html[itemtype$="schema.org/WebPage"]:has(> body > div > [role="navigation"]):not(:has(#searchform, #appbar, #rcnt, #search))';

const home = (...selectors: string[]): string[] => selectors.map((selector) => `${HOME} ${selector}`);

export const GOOGLE_SELECTORS: RegionSelectors = {
  decoration: [],
  sidebar: [],
  sidebarItem: [],
  heading: [],
  chatColumn: [],
  userMessage: [],
  assistantMessage: [],
  composer: home(
    'form[role="search"] div:has(> div > div > textarea[name="q"])',
    'form[role="search"] .RNNXgb',
  ),
  composerInput: home('form[role="search"] textarea[name="q"]', 'form[role="search"] textarea.gLFyf'),
  primaryButton: home('#gb a[href*="accounts.google.com/ServiceLogin"]'),
  iconButton: home(
    'form[role="search"] [role="button"][aria-label="Search by voice"]',
    'form[role="search"] [role="button"][aria-label="Search by image"]',
    'form[role="search"] .fzj3ad[role="button"]',
    'form[role="search"] .etxtjc[role="button"]',
    '#gbwa a[role="button"]',
  ),
  button: home('form[role="search"] input[type="submit"]'),
  codeBlock: [],
  link: home(
    'div[role="navigation"] > a[href]',
    '#gb a[href^="https://mail.google.com/"]',
    '#gb a[href*="/imghp"]',
    '#gb a.gb_da',
    'div[role="contentinfo"] a[href]',
    'div[role="contentinfo"] [role="button"]',
  ),
  page: home(
    'div.plsC5e:has(form[role="search"])',
    'body > div:has(form[role="search"] textarea[name="q"])',
    'div[role="contentinfo"]',
  ),
};
