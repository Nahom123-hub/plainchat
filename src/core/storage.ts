const KEY = 'enabled';
const DEFAULT_ENABLED = true;

export async function getEnabled(): Promise<boolean> {
  const stored = await chrome.storage.local.get({ [KEY]: DEFAULT_ENABLED });
  return stored[KEY] !== false;
}

export async function setEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [KEY]: enabled });
}

/** Subscribe to changes made in any tab or in the popup. */
export function onEnabledChanged(listener: (enabled: boolean) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === 'local' && change) listener(change.newValue !== false);
  });
}
