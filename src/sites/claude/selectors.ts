import type { RegionSelectors } from '../../core/types';

/**
 * The ONLY file that holds claude.ai selectors.
 *
 * Every list is intentionally empty: they are to be filled from saved claude.ai
 * HTML, not guessed. A region with no (or no matching) selector stays unstyled.
 * Each entry is tried on its own, so several fallbacks per region are fine.
 */
export const CLAUDE_SELECTORS: RegionSelectors = {
  sidebar: [], // awaiting saved HTML
  sidebarItem: [], // awaiting saved HTML
  chatColumn: [], // awaiting saved HTML
  userMessage: [], // awaiting saved HTML
  assistantMessage: [], // awaiting saved HTML
  composer: [], // awaiting saved HTML
  composerInput: [], // awaiting saved HTML
  button: [], // awaiting saved HTML
  primaryButton: [], // awaiting saved HTML
  codeBlock: [], // awaiting saved HTML
  page: [], // awaiting saved HTML
};
