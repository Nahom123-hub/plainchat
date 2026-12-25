import type { RegionSelectors } from '../../core/types';

export const SHELL_SELECTORS: RegionSelectors = {
  decoration: [
    '#gemini-full-app-root [data-gemini-shell-backdrop-slot]',
    '#gemini-full-app-root [data-masked-glow-tint]',
    '#gemini-full-app-root [data-zero-state-takeover-background-stage]',
    '#gemini-full-app-root [data-zero-state-surface="zero-turn-intent-chip"]',
    '#gemini-full-app-root [data-test-id="zero-state-takeover-greeting-cta-button"]',
    '#gemini-full-app-root [data-test-id="zero-state-takeover-greeting-icon"]',
    '#gemini-full-app-root [data-test-id="zero-state-takeover-sparkle-icon"]',
    '#gemini-full-app-root [data-orientation]:has(> [role="tablist"] > [role="tab"][aria-keyshortcuts="Control+."])',
  ],
  sidebar: ['#gemini-full-app-root aside[data-test-id="side-nav"]'],
  sidebarItem: [
    '#gemini-full-app-root aside[data-test-id="side-nav"] nav a[data-base-ui-tooltip-trigger]',
    '#gemini-full-app-root aside[data-test-id="side-nav"] nav button[data-base-ui-tooltip-trigger]',
    '#gemini-full-app-root aside[data-test-id="side-nav"] [data-conversation-id]',
  ],
  heading: ['#gemini-full-app-root [data-test-id="chat-container"][data-zero-state="true"] h1'],
  chatColumn: ['#gemini-full-app-root [data-chat-composer-dock] > div'],
  userMessage: [],
  assistantMessage: [],
  composer: ['#gemini-full-app-root [data-chat-composer-dock] form > div:has([data-test-id="prompt-input"])'],
  composerInput: ['#gemini-full-app-root [data-test-id="prompt-input"]'],
  primaryButton: [
    '#gemini-full-app-root [data-test-id="send-button"]',
    '#gemini-full-app-root [data-test-id="stop-button"]',
    '#gemini-full-app-root [data-test-id="sign-in-button"]',
    '#gemini-full-app-root [data-test-id="mavatar-sign-in-button"]',
  ],
  iconButton: [
    '#gemini-full-app-root [data-chat-composer-dock] form button:not([data-test-id="send-button"], [data-test-id="stop-button"], [data-test-id="bard-mode-menu-button"])',
    '#gemini-full-app-root [data-test-id="side-nav-close-button"]',
    '#gemini-full-app-root [data-test-id="side-nav-open-button"]',
    '#gemini-full-app-root [data-test-id="mavatar-sign-in-icon-button"]',
    '#gemini-full-app-root [data-test-id="mavatar-get-app-icon-button"]',
    '#gemini-full-app-root [data-test-id="side-nav-menu-button"]',
    '#gemini-full-app-root [data-test-id="temp-chat-button"]',
  ],
  button: [
    '#gemini-full-app-root [data-test-id="bard-mode-menu-button"]',
    '#gemini-full-app-root [data-test-id="top-bar-get-app-button"]',
    '#gemini-full-app-root [data-test-id="desktop-get-app-button"]',
    '#gemini-full-app-root [data-test-id="mavatar-get-app-button"]',
  ],
  codeBlock: [],
  link: [
    '#gemini-full-app-root p[data-nosnippet] a[href]',
    '#gemini-full-app-root aside[data-test-id="side-nav"] nav a[href*="/signin"]',
  ],
  page: [
    '#gemini-full-app-root',
    '#gemini-full-app-root [data-root-style]',
    '#gemini-full-app-root div:has(> main)',
  ],
};
