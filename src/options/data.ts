import { isRecord, type Layout, readMathLines, readSpacing } from '../core/settings';
import { getAuto, getLayout, setAuto, setMathLines, setSpacing } from '../core/storage';
import {
  getPromptChanges,
  getPromptId,
  type PromptChanges,
  readPromptChanges,
  readPromptId,
  setPromptChanges,
  setPromptId,
} from './prompts';

export const MAX_FILE_BYTES = 5_000_000;

export interface Settings {
  auto: boolean;
  layout: Layout;
  prompts: PromptChanges;
  promptId: string;
}

export async function loadSettings(): Promise<Settings> {
  const [auto, layout, prompts, promptId] = await Promise.all([
    getAuto(),
    getLayout(),
    getPromptChanges(),
    getPromptId(),
  ]);
  return { auto, layout, prompts, promptId };
}

export async function saveSettings({ auto, layout, prompts, promptId }: Settings): Promise<void> {
  await Promise.all([
    setSpacing(layout.spacing),
    setMathLines(layout.mathLines),
    setPromptChanges(prompts),
    setPromptId(promptId),
    setAuto(auto),
  ]);
}

export function writeSettingsFile({ auto, layout, prompts, promptId }: Settings): string {
  return JSON.stringify({ app: 'plainchat', auto, ...layout, prompts, promptId }, null, 2);
}

export function readSettingsFile(source: string): Settings | null {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    return null;
  }
  if (!isRecord(data) || data['app'] !== 'plainchat') return null;
  return {
    auto: data['auto'] === true,
    layout: {
      spacing: readSpacing(data['spacing']),
      mathLines: readMathLines(data['mathLines']),
    },
    prompts: readPromptChanges(data['prompts']),
    promptId: readPromptId(data['promptId']),
  };
}
