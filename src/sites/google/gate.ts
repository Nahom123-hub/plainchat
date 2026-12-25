export type GoogleView = 'google-answer' | 'google-home';

const RESULTS = '#search, #rcnt, #searchform, #appbar';
const ANSWER_PROOF = [
  'input[type="hidden"][name="udm"][value="50"]',
  'a[href*="udm=50"]:is([aria-current="page"], [aria-selected="true"])',
  ':is([aria-current="page"], [aria-selected="true"]) > a[href*="udm=50"]',
].join(', ');

export function currentView(doc: Document): GoogleView | null {
  const { pathname, searchParams } = new URL(doc.URL);
  if (pathname === '/' || pathname === '/webhp') {
    return doc.querySelector(RESULTS) ? null : 'google-home';
  }
  if (pathname !== '/search') return null;
  const mode = searchParams.get('udm');
  if (mode === '50') return 'google-answer';
  if (mode !== null || searchParams.has('tbm')) return null;
  return doc.querySelector(ANSWER_PROOF) ? 'google-answer' : null;
}
