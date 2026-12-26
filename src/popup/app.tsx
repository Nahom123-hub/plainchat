import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { Reply, Request } from '../core/messages';
import { getAuto, onAutoChanged, setAuto } from '../core/storage';
import {
  getPromptChanges,
  getPromptId,
  type ListedPrompt,
  listPrompts,
  setPromptId,
} from '../options/prompts';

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
  const [prompts, setPrompts] = useState<ListedPrompt[] | null>(null);
  const [promptId, setPromptIdState] = useState('');
  const prompt = prompts?.find((item) => item.id === promptId) ?? prompts?.[0];

  useEffect(() => {
    void Promise.all([getPromptChanges(), getPromptId()]).then(
      ([changes, id]) => {
        setPromptIdState(id);
        setPrompts(listPrompts(changes));
      },
      () => setStatus("Couldn't read your prompts."),
    );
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

  async function choose(next: string) {
    setPromptIdState(next);
    try {
      await setPromptId(next);
    } catch {
      setStatus("Couldn't save your choice.");
    }
  }

  async function copy() {
    if (!prompt?.text) return setStatus('That prompt is empty. Add text in Settings.');
    try {
      await navigator.clipboard.writeText(prompt.text);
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
      <div className="flex h-9 items-center justify-between gap-3 px-2.5 text-row">
        <Label htmlFor="prompt" className="shrink-0 font-normal">
          Answer style
        </Label>
        <Select value={prompt?.id ?? ''} onValueChange={choose} disabled={!prompt}>
          <SelectTrigger id="prompt" size="sm" className="min-w-0 flex-1">
            <SelectValue placeholder="No prompts" />
          </SelectTrigger>
          <SelectContent position="popper" align="end" className="max-w-64 bg-background text-foreground">
            {prompts?.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name || 'Untitled'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        id="copy"
        variant="ghost"
        className="justify-start rounded-lg px-2.5 font-normal text-row dark:hover:bg-accent"
        disabled={!prompt}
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
      <Button
        id="settings"
        variant="ghost"
        className="justify-start rounded-lg px-2.5 font-normal text-row dark:hover:bg-accent"
        onClick={() => chrome.runtime.openOptionsPage()}
      >
        Settings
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
