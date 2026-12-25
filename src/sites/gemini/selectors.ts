import type { RegionSelectors } from '../../core/types';

export const GEMINI_SELECTORS: RegionSelectors = {
  decoration: [
    '.lm-glow',
    '.top-gradient',
    '.bottom-gradient',
    'user-query-content .luminous-expand-fade',
    'user-query-content .luminous-collapse-spacer',
    '.greeting-cta-wrapper',
    'chat-spark-toggle',
    'zero-turn-intent-chip',
    'zero-turn-sign-in-hint',
  ],
  sidebar: ['bard-sidenav'],
  sidebarItem: ['a.gem-nav-list-item', 'button.gem-nav-list-item'],
  heading: ['h1.greeting-headline', 'assistant-messages-primary h1'],
  chatColumn: ['.conversation-container', '.input-area-container'],
  userMessage: ['.user-query-bubble-with-background'],
  assistantMessage: ['model-response'],
  composer: ['input-area-v2'],
  composerInput: ['rich-textarea [role="textbox"]', 'rich-textarea .ql-editor'],
  primaryButton: [
    'gem-icon-button.send-button button',
    'gem-button.gem-button-type-accent button', 'gem-button.mavatar-sign-in-button button'],
  iconButton: ['button.mat-mdc-icon-button'],
  button: [
    'gem-button.gem-button-type-tonal button',
    'button.input-area-switch',
    'follow-up button.follow-up-button',
  ],
  codeBlock: ['code-block .code-block'],
  link: ['a.footer-privacy-notice-link', 'a.action-link', 'message-content a[href]'],
  page: ['chat-app'],
};
