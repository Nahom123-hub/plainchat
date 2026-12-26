import { type Layout, readMathLines, readSpacing, type Spacing } from './settings';

const KEY = 'auto';
const SPACING_KEY = 'spacing';
const MATH_KEY = 'mathLines';

export async function getAuto(): Promise<boolean> {
  const stored = await chrome.storage.local.get({ [KEY]: false });
  return stored[KEY] === true;
}

export async function setAuto(auto: boolean): Promise<void> {
  await chrome.storage.local.set({ [KEY]: auto });
}

export function onAutoChanged(listener: (auto: boolean) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === 'local' && change) listener(change.newValue === true);
  });
}

export async function getLayout(): Promise<Layout> {
  const stored: Record<string, unknown> = await chrome.storage.local.get([SPACING_KEY, MATH_KEY]);
  return {
    spacing: readSpacing(stored[SPACING_KEY]),
    mathLines: readMathLines(stored[MATH_KEY]),
  };
}

export async function setSpacing(spacing: Spacing): Promise<void> {
  if (Object.keys(spacing).length === 0) await chrome.storage.local.remove(SPACING_KEY);
  else await chrome.storage.local.set({ [SPACING_KEY]: spacing });
}

export async function setMathLines(mathLines: boolean): Promise<void> {
  if (mathLines) await chrome.storage.local.remove(MATH_KEY);
  else await chrome.storage.local.set({ [MATH_KEY]: false });
}

export function onLayoutChanged(listener: () => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[SPACING_KEY] || changes[MATH_KEY])) listener();
  });
}
