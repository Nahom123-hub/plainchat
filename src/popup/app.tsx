import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import type { InsertResult, Reply, Request } from '../core/messages';
import { getAuto, onAutoChanged, setAuto } from '../core/storage';
import {
  getPromptChanges,
  getPromptId,
  type ListedPrompt,
  listPrompts,
  setPromptId,
} from '../options/prompts';

const UNREACHABLE = 'Open Claude, Gemini or Google, then reload the page.';

const PROBLEMS: Record<Exclude<InsertResult, 'added'>, string> = {
  already: "It's already in the message box.",
  'no-box': 'No message box found. Open a chat and try again.',
  'too-long': 'This box is too short for that prompt. Use Copy.',
  failed: "Couldn't add it. Use Copy and paste it yourself.",
};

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
  const [adding, setAdding] = useState(false);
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
      if (!reply) setStatus(UNREACHABLE);
    });
  }, []);

  useEffect(() => {
    document.querySelector('[role="radio"][aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [prompts]);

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

  async function addToChat() {
    if (!prompt?.text.trim()) return setStatus('That prompt is empty. Add text in Settings.');
    setAdding(true);
    setStatus('');
    const inserted = (await ask({ type: 'insert', text: prompt.text }))?.inserted;
    if (inserted === 'added') return window.close();
    setAdding(false);
    setStatus(inserted ? PROBLEMS[inserted] : UNREACHABLE);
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
        variant="outline"
        className="mx-2.5 mb-1 h-9 rounded-full font-semibold"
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
      <h2 id="styles" className="mt-1 border-t px-2.5 pt-2.5 pb-1 text-xs font-semibold text-muted-foreground">
        Answer style
      </h2>
      {prompts?.length === 0 && <p className="px-2.5 py-2 text-row">No prompts. Add one in Settings.</p>}
      <RadioGroup
        aria-labelledby="styles"
        className="max-h-[11.75rem] grid-cols-1 gap-0.5 overflow-y-auto p-0.5"
        value={prompt?.id ?? ''}
        onValueChange={choose}
      >
        {prompts?.map((item) => (
          <Label
            key={item.id}
            htmlFor={`prompt-${item.id}`}
            className="h-9 min-w-0 gap-2.5 rounded-lg px-2 font-normal text-row hover:bg-accent has-data-[state=checked]:bg-accent has-data-[state=checked]:font-semibold has-data-[state=checked]:text-accent-foreground"
          >
            <RadioGroupItem
              id={`prompt-${item.id}`}
              value={item.id}
              className="bg-background data-[state=checked]:border-2 data-[state=checked]:border-brand [&_svg]:fill-brand [&_svg]:stroke-brand"
            />
            <span className="truncate leading-5">{item.name || 'Untitled'}</span>
          </Label>
        ))}
      </RadioGroup>
      <Button
        id="add"
        className="mx-2.5 mt-1.5 h-10 rounded-full font-semibold"
        disabled={!page || !prompt || adding}
        aria-describedby="add-help"
        onClick={addToChat}
      >
        Add to this chat
      </Button>
      <Button
        id="copy"
        variant="outline"
        className="mx-2.5 mt-1 h-9 rounded-full"
        disabled={!prompt}
        onClick={copy}
      >
        Copy
      </Button>
      <p id="add-help" className="px-2.5 pt-1.5 text-center text-xs text-balance text-muted-foreground">
        Adds the text to the message box. You press send.
      </p>
      <p role="status" aria-live="polite" className="px-2.5 pt-1.5 text-center text-xs font-medium empty:hidden">
        {status}
      </p>
      <div className="mt-2 grid gap-0.5 border-t pt-1">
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
      </div>
    </main>
  );
}
