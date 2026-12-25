const KEY = 'auto';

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
