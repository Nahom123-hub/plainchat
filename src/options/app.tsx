import { useEffect, useRef, useState } from 'react';
import type { Layout } from '../core/settings';
import { setAuto, setMathLines, setSpacing } from '../core/storage';
import { loadSettings, saveSettings, type Settings } from './data';
import { General } from './general';
import { type PromptChanges, setPromptChanges, setPromptId } from './prompts';
import { Prompts } from './prompts-section';
import { Spacing } from './spacing';

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const writes = useRef(0);

  useEffect(() => {
    const load = () => {
      const seen = writes.current;
      loadSettings().then(
        (next) => {
          if (seen === writes.current) setSettings(next);
        },
        () => setError("Couldn't read your settings. Reload this page."),
      );
    };
    const onStored = (changes: Record<string, unknown>, area: string) => {
      if (area !== 'local') return;
      if (!document.hasFocus() || 'auto' in changes || 'promptId' in changes) load();
    };
    load();
    chrome.storage.onChanged.addListener(onStored);
    window.addEventListener('focus', load);
    return () => {
      chrome.storage.onChanged.removeListener(onStored);
      window.removeEventListener('focus', load);
    };
  }, []);

  function save(next: Partial<Settings>, write: () => Promise<void>) {
    writes.current++;
    setSettings((current) => current && { ...current, ...next });
    setError('');
    write().catch(() => setError("Couldn't save. Try again."));
  }

  function changeLayout(layout: Layout) {
    save({ layout }, async () => {
      await Promise.all([setSpacing(layout.spacing), setMathLines(layout.mathLines)]);
    });
  }

  function changePrompts(prompts: PromptChanges) {
    save({ prompts }, () => setPromptChanges(prompts));
  }

  return (
    <main className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-5 px-4 py-6 sm:px-6">
      <header className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Plainchat settings</h1>
        <p className="text-sm text-muted-foreground">
          Changes save by themselves and show at once on pages where Plainchat is on.
        </p>
      </header>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {error}
      </p>
      {settings && (
        <>
          <Spacing layout={settings.layout} onChange={changeLayout} />
          <Prompts
            changes={settings.prompts}
            selected={settings.promptId}
            onChange={changePrompts}
            onSelect={(promptId) => save({ promptId }, () => setPromptId(promptId))}
          />
          <General
            settings={settings}
            onAuto={(auto) => save({ auto }, () => setAuto(auto))}
            onImport={(next) => save(next, () => saveSettings(next))}
          />
        </>
      )}
    </main>
  );
}
