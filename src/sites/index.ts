import type { SiteAdapter } from '../core/types';
import { claudeAdapter } from './claude';

/**
 * Supported sites. To add one (e.g. Gemini): create `sites/<name>/` with its
 * selectors and adapter, list it here, and add its match pattern to the
 * manifest's content script.
 */
const ADAPTERS: readonly SiteAdapter[] = [claudeAdapter];

export function findAdapter(url: URL): SiteAdapter | undefined {
  return ADAPTERS.find((adapter) => adapter.matches(url));
}
