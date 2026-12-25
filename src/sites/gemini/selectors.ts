import type { RegionSelectors } from '../../core/types';

export const GEMINI_SELECTORS: RegionSelectors = {
  decoration: ['.lm-glow', '.top-gradient', '.bottom-gradient'],
  sidebar: ['bard-sidenav'],
  sidebarItem: ['a.gem-nav-list-item', 'button.gem-nav-list-item'],
  heading: ['h1.greeting-headline'],
  chatColumn: ['.conversation-container', '.input-area-container'],
  userMessage: ['.user-query-bubble-with-background'],
  assistantMessage: ['model-response'],
  composer: ['input-area-v2'],
  composerInput: ['rich-textarea [role="textbox"]', 'rich-textarea .ql-editor'],
  primaryButton: [
    'gem-icon-button.send-button button',
    'gem-button.gem-button-type-accent button', 'gem-button.mavatar-sign-in-button button'],
  iconButton: ['button.mat-mdc-icon-button'],
  button: ['gem-button.gem-button-type-tonal button', 'gem-button.greeting-cta button', 'button.input-area-switch'],
  codeBlock: ['code-block .code-block'],
  link: ['a.footer-privacy-notice-link', 'a.action-link', 'message-content a[href]'],
  page: ['chat-app'],
};
