export type ClaudePlace = 'chat' | 'home' | 'page';

const ELSEWHERE = /^\/(code|login|logout|signup|oauth|magic-link|share|public|onboarding|verify|sso|api|desktop)(\/|$)/;

export function currentPlace(doc: Document): ClaudePlace | null {
  const { pathname } = new URL(doc.URL);
  if (/^\/(new\/?)?$/.test(pathname)) return 'home';
  if (/^\/chat\/[^/]+/.test(pathname)) return 'chat';
  if (/^\/project\/[^/]+/.test(pathname)) return 'home';
  return ELSEWHERE.test(pathname) ? null : 'page';
}
