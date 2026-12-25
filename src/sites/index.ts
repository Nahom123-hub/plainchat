import type { SiteAdapter } from '../core/types';
import { claudeAdapter } from './claude';
import { geminiAdapter } from './gemini';
import { googleAdapter } from './google';

const ADAPTERS: readonly SiteAdapter[] = [claudeAdapter, geminiAdapter, googleAdapter];

export function findAdapter(url: URL): SiteAdapter | undefined {
  return ADAPTERS.find((adapter) => adapter.matches(url));
}
