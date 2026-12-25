import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { Reply, Request } from '../core/messages';
import { getAuto, onAutoChanged, setAuto } from '../core/storage';
import { ANSWER_STYLE_PRESET } from '../preset';

async function ask(request: Request): Promise<Reply | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return null;
    return ((await chrome.tabs.sendMessage(tab.id, request)) as Reply | undefined) ?? null;
  } catch {
    return null;
  }
}

export function App() {
  const [auto, setAutoState] = useState<boolean | null>(null);
  const [page, setPage] = useState<Reply | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    onAutoChanged(setAutoState);
    getAuto().then(setAutoState, () => setStatus("Couldn't read the setting."));
    void ask('status').then((reply) => {
      setPage(reply);
      if (!reply) setStatus('Open Claude, Gemini or Google, then reload the page.');
    });
  }, []);

  async function changeAuto(next: boolean) {
    setAutoState(next);
    try {
      await setAuto(next);
      setPage((current) => current && { ...current, active: next });
    } catch {
      setAutoState(!next);
      setStatus("Couldn't save the setting.");
    }
  }

  async function toggle() {
    setPage(await ask('toggle'));
  }

  async function capture() {
    const reply = await ask('capture');
    setStatus(reply?.file ? `Saved ${reply.file}` : "Couldn't save the layout. Reload the page.");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(ANSWER_STYLE_PRESET);
      setStatus('Copied. Paste it into your custom instructions.');
    } catch {
      setStatus("Couldn't copy. Try again.");
    }
  }

  return (
    <main className="grid gap-0.5 p-1.5">
      <h1 className="flex h-11 items-center px-2.5 text-lg font-semibold tracking-tight">Plainchat</h1>
      <Button
        id="toggle"
        className="mx-2.5 mb-2 h-10 rounded-full font-semibold"
        disabled={!page}
        onClick={toggle}
      >
        {page?.active ? 'Restore this page' : 'Restyle this page'}
      </Button>
      <div className="flex h-9 items-center justify-between rounded-lg px-2.5 text-row hover:bg-accent hover:text-accent-foreground">
        <Label htmlFor="auto" className="h-full flex-1 font-normal">
          Auto mode
        </Label>
        <Switch
          id="auto"
          className="data-[state=checked]:bg-brand [&>span]:bg-white!"
          checked={auto ?? false}
          disabled={auto === null}
          onCheckedChange={changeAuto}
        />
      </div>
      <Button
        id="copy"
        variant="ghost"
        className="justify-start rounded-lg px-2.5 font-normal text-row dark:hover:bg-accent"
        onClick={copy}
      >
        Copy answer style
      </Button>
      <Button
        id="capture"
        variant="ghost"
        className="justify-start rounded-lg px-2.5 font-normal text-row dark:hover:bg-accent"
        disabled={!page}
        onClick={capture}
      >
        Save page layout
      </Button>
      <p
        role="status"
        aria-live="polite"
        className="mt-1 border-t px-2.5 pt-2.5 pb-1.5 text-xs text-muted-foreground empty:hidden"
      >
        {status}
      </p>
    </main>
  );
}
