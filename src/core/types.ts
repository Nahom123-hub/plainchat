/**
 * Parts of a chat page that can be restyled.
 *
 * Order is priority: an element matched by selectors of several regions is
 * tagged with the one listed first, so specific regions precede generic ones
 * (e.g. `primaryButton` before `button`).
 */
export const REGIONS = [
  'sidebar',
  'sidebarItem',
  'chatColumn',
  'userMessage',
  'assistantMessage',
  'composer',
  'composerInput',
  'primaryButton',
  'button',
  'codeBlock',
  /** Full-page wrapper inside body; carries the page background. */
  'page',
] as const;

export type Region = (typeof REGIONS)[number];

export type RegionSelectors = Record<Region, readonly string[]>;

/** Everything site-specific the engine needs. */
export interface SiteAdapter {
  readonly id: string;
  matches(url: URL): boolean;
  readonly regions: RegionSelectors;
}
