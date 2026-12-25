/**
 * TEST ONLY. Selectors for the synthetic fixture page in engine.test.mjs; they
 * say nothing about any real site and are never bundled into dist/.
 */
import { createEngine } from '../../src/core/engine';
import type { SiteAdapter } from '../../src/core/types';

const adapter: SiteAdapter = {
  id: 'test',
  matches: () => true,
  regions: {
    sidebar: ['nav.side'],
    sidebarItem: ['nav.side a', 'nav.side button'],
    chatColumn: ['main:has(> .turns)', 'body'],
    userMessage: ['[[[unclosed', '.turns > .user'],
    assistantMessage: ['.no-such-class', '.turns > .bot'],
    composer: ['.box:has(> textarea)'],
    composerInput: ['textarea'],
    primaryButton: ['button.send'],
    button: ['button'],
    codeBlock: [':::nonsense', 'div >> pre'],
    page: ['.shell'],
  },
};

Object.assign(window, { engine: createEngine(adapter) });
