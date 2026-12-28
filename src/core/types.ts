import type { RestClasses } from './rest';

export const REGIONS = [
  'decoration',
  'composerMenu',
  'menu',
  'menuItem',
  'menuHint',
  'menuShortcut',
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
  'menuTrigger',
  'codeBlock',
  'link',
  'page',
] as const;

export type Region = (typeof REGIONS)[number];

export type RegionSelectors = Partial<Record<Region, readonly string[]>>;

export interface Detection {
  readonly view: string;
  readonly regions: Partial<Record<Region, Iterable<Element>>>;
  readonly parts: Readonly<Record<string, Iterable<Element>>>;
}

export interface Guard {
  check(records: readonly MutationRecord[]): void;
  stop(): void;
}

export interface SiteAdapter {
  readonly id: string;
  matches(url: URL): boolean;
  readonly regions: RegionSelectors;
  readonly rest?: RestClasses;
  readonly dock?: string;
  detect?(doc: Document): Detection | null;
  detectDock?(doc: Document): Detection | null;
  settle?(doc: Document): boolean;
  guard?(doc: Document, run: () => void): Guard;
  steps?(doc: Document): Generator<void, Detection | null>;
  quick?(doc: Document, records: readonly MutationRecord[]): boolean;
  load?(): Promise<void>;
  learn?(doc: Document, found: Detection): void;
  resync?(found: Detection | null): void;
  needsReshape?(doc: Document): boolean;
}
