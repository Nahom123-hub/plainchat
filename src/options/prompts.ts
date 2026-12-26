import { isRecord } from '../core/settings';
import { DEFAULT_PROMPTS } from '../preset';

export const MAX_TEXT = 20_000;
export const MAX_NAME = 80;
export const MAX_PROMPTS = 100;

const CHANGES_KEY = 'prompts';
const CHOICE_KEY = 'promptId';
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/i;

export interface Prompt {
  id: string;
  name: string;
  text: string;
}

export interface PromptEdit {
  id: string;
  name?: string;
  text?: string;
}

export interface PromptChanges {
  edited: PromptEdit[];
  removed: string[];
  added: Prompt[];
}

export interface ListedPrompt extends Prompt {
  builtIn: boolean;
  changed: boolean;
}

export const NO_CHANGES: PromptChanges = { edited: [], removed: [], added: [] };

const original = (id: string) => DEFAULT_PROMPTS.find((prompt) => prompt.id === id);

export function readPromptId(value: unknown): string {
  return typeof value === 'string' && ID.test(value) ? value : '';
}

function records(value: unknown): { id: string; name: unknown; text: unknown }[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const found: { id: string; name: unknown; text: unknown }[] = [];
  for (const item of value as unknown[]) {
    if (found.length >= MAX_PROMPTS) break;
    if (!isRecord(item)) continue;
    const id = readPromptId(item['id']);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    found.push({ id, name: item['name'], text: item['text'] });
  }
  return found;
}

function difference(id: string, name: unknown, text: unknown): PromptEdit | null {
  const base = original(id);
  const edit: PromptEdit = { id };
  if (typeof name === 'string' && name.slice(0, MAX_NAME) !== base?.name) {
    edit.name = name.slice(0, MAX_NAME);
  }
  if (typeof text === 'string' && text.slice(0, MAX_TEXT) !== base?.text) {
    edit.text = text.slice(0, MAX_TEXT);
  }
  return edit.name === undefined && edit.text === undefined ? null : edit;
}

export function readPromptChanges(value: unknown): PromptChanges {
  const source = isRecord(value) ? value : {};
  const removed: unknown = source['removed'];
  return {
    edited: records(source['edited']).flatMap(({ id, name, text }) => difference(id, name, text) ?? []),
    removed: Array.isArray(removed)
      ? [...new Set((removed as unknown[]).map(readPromptId).filter(Boolean))].slice(0, MAX_PROMPTS)
      : [],
    added: records(source['added'])
      .filter(({ id }) => !original(id))
      .map(({ id, name, text }) => ({
        id,
        name: typeof name === 'string' ? name.slice(0, MAX_NAME) : '',
        text: typeof text === 'string' ? text.slice(0, MAX_TEXT) : '',
      })),
  };
}

export function listPrompts({ edited, removed, added }: PromptChanges): ListedPrompt[] {
  const builtIn = DEFAULT_PROMPTS.filter(({ id }) => !removed.includes(id)).map((prompt) => {
    const edit = edited.find(({ id }) => id === prompt.id);
    return { ...prompt, ...edit, builtIn: true, changed: edit !== undefined };
  });
  return [...builtIn, ...added.map((prompt) => ({ ...prompt, builtIn: false, changed: false }))];
}

export function updatePrompt(
  changes: PromptChanges,
  id: string,
  patch: { name?: string; text?: string },
): PromptChanges {
  const base = original(id);
  if (!base) {
    return {
      ...changes,
      added: changes.added.map((prompt) => (prompt.id === id ? { ...prompt, ...patch } : prompt)),
    };
  }
  const next = { ...base, ...changes.edited.find((edit) => edit.id === id), ...patch };
  const edit = difference(id, next.name, next.text);
  const others = changes.edited.filter((item) => item.id !== id);
  return { ...changes, edited: edit ? [...others, edit] : others };
}

export function addPrompt(changes: PromptChanges, id: string): PromptChanges {
  return { ...changes, added: [...changes.added, { id, name: 'New prompt', text: '' }] };
}

export function removePrompt(changes: PromptChanges, id: string): PromptChanges {
  return {
    edited: changes.edited.filter((edit) => edit.id !== id),
    removed: original(id) ? [...changes.removed, id] : changes.removed,
    added: changes.added.filter((prompt) => prompt.id !== id),
  };
}

export function resetPrompt(changes: PromptChanges, id: string): PromptChanges {
  return { ...changes, edited: changes.edited.filter((edit) => edit.id !== id) };
}

export function restorePrompts(changes: PromptChanges): PromptChanges {
  return { edited: [], removed: [], added: changes.added };
}

export async function getPromptChanges(): Promise<PromptChanges> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(CHANGES_KEY);
  return readPromptChanges(stored[CHANGES_KEY]);
}

export async function setPromptChanges(changes: PromptChanges): Promise<void> {
  const { edited, removed, added } = changes;
  if (edited.length + removed.length + added.length === 0) {
    await chrome.storage.local.remove(CHANGES_KEY);
  } else {
    await chrome.storage.local.set({ [CHANGES_KEY]: changes });
  }
}

export async function getPromptId(): Promise<string> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(CHOICE_KEY);
  return readPromptId(stored[CHOICE_KEY]);
}

export async function setPromptId(id: string): Promise<void> {
  if (id) await chrome.storage.local.set({ [CHOICE_KEY]: id });
  else await chrome.storage.local.remove(CHOICE_KEY);
}
