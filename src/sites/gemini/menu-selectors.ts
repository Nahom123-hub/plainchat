const PORTAL = 'body > [data-base-ui-portal]';
const PORTAL_ITEM = `${PORTAL} [role="menu"] [role^="menuitem"]`;
const COMPOSER_CARD = '.cdk-overlay-pane > mat-card[data-test-id="card-container"]';

export const MENU_SELECTORS = {
  composerMenu: [
    COMPOSER_CARD,
    `#gemini-full-app-root:has([data-chat-composer-dock] form button[aria-haspopup="menu"][aria-expanded="true"]:not([data-test-id])) ~ [data-base-ui-portal] [role="menu"]:not([data-nested]):has([role="menuitemcheckbox"], [data-test-id="sign-out-banner"])`,
  ],
  menu: [
    '.cdk-overlay-pane .mat-mdc-menu-panel[role="menu"]',
    '.cdk-overlay-pane gem-menu[role="menu"]',
    '.cdk-overlay-pane > [role="menu"]',
    '.cdk-overlay-pane > mat-card:has([role="menuitem"])',
    '.cdk-overlay-pane [role="listbox"]',
    `${PORTAL} [role="menu"]`,
    `${PORTAL} [role="listbox"]`,
  ],
  menuItem: [
    '.cdk-overlay-pane mat-card :is(button, a)[mat-list-item]',
    '.cdk-overlay-pane :is(button, a)[mat-menu-item]',
    '.cdk-overlay-pane gem-menu-item',
    '.cdk-overlay-pane [role="listbox"] [role="option"]',
    PORTAL_ITEM,
    `${PORTAL} [role="listbox"] [role="option"]`,
  ],
  menuHint: [
    '.cdk-overlay-pane [mat-list-item] .gem-menu-item-sublabel',
    '.cdk-overlay-pane gem-menu-item .sublabel',
    '.cdk-overlay-pane .mat-mdc-menu-panel [role="presentation"]',
    `${PORTAL} [role="menu"] [role="group"] > div[id][aria-hidden="true"]`,
    `${PORTAL_ITEM} > div > div > span:not([aria-hidden]) + span:last-child`,
  ],
  menuShortcut: [
    '.cdk-overlay-pane [mat-menu-item] .shortcut-hint > span',
    `${PORTAL_ITEM} > div > div:nth-child(3) > span:only-child:not([aria-hidden])`,
  ],
  menuTrigger: [
    'input-area-v2 button[aria-haspopup="menu"]:not(.cdk-overlay-pane *, .hidden-uploader *)',
    '#gemini-full-app-root button[aria-haspopup="menu"]',
  ],
} as const satisfies Record<string, readonly string[]>;
