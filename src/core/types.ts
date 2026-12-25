export const REGIONS = [
  'decoration',
  'sidebar',
  'sidebarItem',
  'heading',
  'chatColumn',
  'userMessage',
  'assistantMessage',
  'composer',
  'composerInput',
  'primaryButton',
  'iconButton',
  'button',
  'codeBlock',
  'link',
  'page',
] as const;

export type Region = (typeof REGIONS)[number];

export type RegionSelectors = Record<Region, readonly string[]>;

export interface Detection {
  readonly view: string;
  readonly regions: Partial<Record<Region, Iterable<Element>>>;
  readonly parts: Readonly<Record<string, Iterable<Element>>>;
}

export interface SiteAdapter {
  readonly id: string;
  matches(url: URL): boolean;
  readonly regions: RegionSelectors;
  detect?(doc: Document): Detection | null;
}
