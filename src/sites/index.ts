import type { SiteAdapter } from '../core/types';
import { claudeAdapter } from './claude';
import { googleAdapter } from './google';

const ADAPTERS: readonly SiteAdapter[] = [claudeAdapter, googleAdapter];

export function findAdapter(url: URL): SiteAdapter | undefined {
  return ADAPTERS.find((adapter) => adapter.matches(url));
}
