import { useRef, useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { Confirm, type Question } from './confirm';
import {
  addPrompt,
  type ListedPrompt,
  listPrompts,
  MAX_NAME,
  MAX_PROMPTS,
  MAX_TEXT,
  type PromptChanges,
  removePrompt,
  resetPrompt,
  restorePrompts,
  updatePrompt,
} from './prompts';
import { Section } from './section';

const count = (length: number) => `${length.toLocaleString('en-US')} ${length === 1 ? 'character' : 'characters'}`;

interface PromptsProps {
  changes: PromptChanges;
  selected: string;
  onChange(changes: PromptChanges): void;
  onSelect(id: string): void;
}

export function Prompts({ changes, selected, onChange, onSelect }: PromptsProps) {
  const [open, setOpen] = useState('');
  const [fresh, setFresh] = useState('');
  const [copied, setCopied] = useState('');
  const [status, setStatus] = useState('');
  const [question, setQuestion] = useState<Question | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const prompts = listPrompts(changes);
  const chosen = prompts.find(({ id }) => id === selected)?.id ?? prompts[0]?.id ?? '';

  async function copy({ id, name, text }: ListedPrompt) {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setStatus(`Copied ${name || 'Untitled'}.`);
      timer.current = window.setTimeout(() => {
        setCopied('');
        setStatus('');
      }, 2000);
    } catch {
      setStatus("Couldn't copy. Select the text and copy it yourself.");
    }
  }

  function add() {
    const id = crypto.randomUUID();
    onChange(addPrompt(changes, id));
    setFresh(id);
    setOpen(id);
  }

  function remove(prompt: ListedPrompt) {
    const run = () => {
      onChange(removePrompt(changes, prompt.id));
      addButton.current?.focus();
    };
    if (prompt.builtIn ? !prompt.changed : prompt.text === '') return run();
    setQuestion({
      title: `Delete “${prompt.name || 'Untitled'}”?`,
      body: prompt.builtIn
        ? 'Your changes to it will be lost. “Restore original prompts” brings back the original.'
        : "You can't undo this.",
      action: 'Delete',
      run,
    });
  }

  function reset(prompt: ListedPrompt) {
    setQuestion({
      title: `Reset “${prompt.name || 'Untitled'}”?`,
      body: 'Your changes to this prompt will be lost.',
      action: 'Reset',
      run: () => onChange(resetPrompt(changes, prompt.id)),
    });
  }

  function restore() {
    const run = () => onChange(restorePrompts(changes));
    if (changes.edited.length === 0) return run();
    setQuestion({
      title: 'Restore original prompts?',
      body: 'Your changes to the original prompts will be lost. Prompts you added are kept.',
      action: 'Restore',
      run,
    });
  }

  return (
    <Section id="prompts-title" title="Prompts">
      <p className="text-sm text-muted-foreground">
        Plainchat adds a prompt only when you click “Add to this chat”.
      </p>
      {prompts.length > 0 ? (
        <RadioGroup aria-label="Selected prompt" value={chosen} onValueChange={onSelect} className="grid-cols-1">
          <Accordion type="single" collapsible value={open} onValueChange={setOpen} className="border-y">
            {prompts.map((prompt) => {
              const name = prompt.name || 'Untitled';
              const kind = prompt.builtIn ? (prompt.changed ? ' · Edited' : '') : ' · Yours';
              const note = prompt.id === chosen ? `${kind} · Selected` : kind;
              return (
                <AccordionItem key={prompt.id} value={prompt.id} data-prompt={prompt.id}>
                  <div className="flex items-center gap-3 px-1 [&>h3]:min-w-0 [&>h3]:flex-1">
                    <RadioGroupItem
                      value={prompt.id}
                      aria-label={`Use ${name}`}
                      className="bg-background data-[state=checked]:border-2 data-[state=checked]:border-brand [&_svg]:fill-brand [&_svg]:stroke-brand"
                    />
                    <AccordionTrigger className="min-w-0 items-center py-3 hover:no-underline">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{name}</span>
                        <span className="block text-xs font-normal text-muted-foreground">
                          {count(prompt.text.length)}
                          {note}
                        </span>
                      </span>
                    </AccordionTrigger>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-w-18"
                      aria-label={`Copy ${name}`}
                      disabled={!prompt.text}
                      onClick={() => copy(prompt)}
                    >
                      {copied === prompt.id ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <AccordionContent className="grid grid-cols-1 gap-3 px-1 pt-1">
                    <div className="grid gap-1.5">
                      <Label htmlFor={`name-${prompt.id}`}>Name</Label>
                      <Input
                        id={`name-${prompt.id}`}
                        value={prompt.name}
                        maxLength={MAX_NAME}
                        autoFocus={fresh === prompt.id}
                        onFocus={(event) => {
                          if (fresh !== prompt.id) return;
                          event.target.select();
                          setFresh('');
                        }}
                        onChange={(event) =>
                          onChange(updatePrompt(changes, prompt.id, { name: event.target.value }))
                        }
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`text-${prompt.id}`}>Prompt</Label>
                      <Textarea
                        id={`text-${prompt.id}`}
                        className="max-h-96 min-h-40"
                        value={prompt.text}
                        maxLength={MAX_TEXT}
                        aria-describedby={`count-${prompt.id}`}
                        onChange={(event) =>
                          onChange(updatePrompt(changes, prompt.id, { text: event.target.value }))
                        }
                      />
                      <p id={`count-${prompt.id}`} className="text-xs text-muted-foreground">
                        {count(prompt.text.length)} of {MAX_TEXT.toLocaleString('en-US')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {prompt.changed && (
                        <Button variant="outline" size="sm" onClick={() => reset(prompt)}>
                          Reset to original
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        aria-label={`Delete ${name}`}
                        onClick={() => remove(prompt)}
                      >
                        Delete
                      </Button>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        </RadioGroup>
      ) : (
        <p className="border-y py-4 text-sm">No prompts. Add one, or restore the original prompts.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          id="add-prompt"
          ref={addButton}
          disabled={changes.added.length >= MAX_PROMPTS}
          onClick={add}
        >
          Add prompt
        </Button>
        <Button
          id="restore-prompts"
          variant="outline"
          disabled={changes.edited.length === 0 && changes.removed.length === 0}
          onClick={restore}
        >
          Restore original prompts
        </Button>
      </div>
      <p role="status" className="sr-only">
        {status}
      </p>
      <Confirm question={question} fallback={addButton} onClose={() => setQuestion(null)} />
    </Section>
  );
}
