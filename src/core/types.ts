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
  'page',
] as const;

export type Region = (typeof REGIONS)[number];

export type RegionSelectors = Record<Region, readonly string[]>;

export interface SiteAdapter {
  readonly id: string;
  matches(url: URL): boolean;
  readonly regions: RegionSelectors;
}
