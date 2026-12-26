export const SPACING = [
  { key: 'textSize', variable: '--pc-text-size', label: 'Text size', min: 14, max: 20, step: 1, standard: 16 },
  { key: 'textLine', variable: '--pc-text-line', label: 'Line height', min: 20, max: 36, step: 1, standard: 26 },
  { key: 'blockGap', variable: '--pc-block-gap', label: 'Space between paragraphs', min: 8, max: 32, step: 1, standard: 16 },
  { key: 'sectionGap', variable: '--pc-section-gap', label: 'Space above headings', min: 8, max: 48, step: 1, standard: 16 },
  { key: 'itemLine', variable: '--pc-item-line', label: 'Space between list lines', min: 20, max: 40, step: 1, standard: 26.4 },
  { key: 'answerGap', variable: '--pc-answer-gap', label: 'Space between question and answer', min: 16, max: 96, step: 1, standard: 53 },
  { key: 'columnWidth', variable: '--pc-column-width', label: 'Answer width', min: 600, max: 1100, step: 4, standard: 768 },
  { key: 'tableRow', variable: '--pc-table-row', label: 'Table row height', min: 4, max: 24, step: 1, standard: 10 },
  { key: 'tableSize', variable: '--pc-table-size', label: 'Table text size', min: 12, max: 18, step: 1, standard: 14 },
  { key: 'mathGap', variable: '--pc-math-gap', label: 'Math spacing', min: 4, max: 48, step: 1, standard: 16 },
] as const;

export type SpacingItem = (typeof SPACING)[number];
export type SpacingKey = SpacingItem['key'];
export type Spacing = Partial<Record<SpacingKey, number>>;

export interface Layout {
  spacing: Spacing;
  mathLines: boolean;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readSpacing(value: unknown): Spacing {
  const spacing: Spacing = {};
  if (!isRecord(value)) return spacing;
  for (const { key, min, max, standard } of SPACING) {
    const raw = Object.hasOwn(value, key) ? value[key] : undefined;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const next = Math.min(max, Math.max(min, Math.round(raw * 10) / 10));
    if (next !== standard) spacing[key] = next;
  }
  return spacing;
}

export function readMathLines(value: unknown): boolean {
  return value !== false;
}
