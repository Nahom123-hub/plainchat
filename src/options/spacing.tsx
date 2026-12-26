import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { type Layout, readSpacing, SPACING, type SpacingItem, type SpacingKey } from '../core/settings';
import { Preview } from './preview';
import { Section } from './section';

const STARTS: readonly { name: string; spacing: Layout['spacing'] }[] = [
  { name: 'Default', spacing: {} },
  {
    name: 'Roomy',
    spacing: {
      textSize: 17,
      textLine: 30,
      blockGap: 22,
      sectionGap: 28,
      itemLine: 32,
      answerGap: 72,
      tableRow: 14,
      tableSize: 15,
      mathGap: 24,
    },
  },
  {
    name: 'Compact',
    spacing: {
      textSize: 15,
      textLine: 23,
      blockGap: 10,
      sectionGap: 12,
      itemLine: 23,
      answerGap: 32,
      tableRow: 6,
      tableSize: 13,
      mathGap: 8,
    },
  },
];

const GROUPS: readonly { name: string; keys: readonly SpacingKey[] }[] = [
  { name: 'Text', keys: ['textSize', 'textLine'] },
  { name: 'Page', keys: ['blockGap', 'sectionGap', 'itemLine', 'answerGap', 'columnWidth'] },
  { name: 'Tables', keys: ['tableRow', 'tableSize'] },
  { name: 'Math', keys: ['mathGap'] },
];

const valueOf = (spacing: Layout['spacing'], { key, standard }: SpacingItem) => spacing[key] ?? standard;

interface RowProps {
  item: SpacingItem;
  value: number;
  onChange(value: number): void;
}

function Row({ item, value, onChange }: RowProps) {
  const labelId = `${item.key}-label`;
  return (
    <div className="grid gap-2.5">
      <div className="flex justify-between gap-3 text-sm">
        <span id={labelId}>{item.label}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">{value} px</span>
      </div>
      <Slider
        id={item.key}
        min={item.min}
        max={item.max}
        step={item.step}
        value={[value]}
        onValueChange={([next]) => next !== undefined && onChange(next)}
        ref={(node) => {
          const thumb = node?.querySelector('[role="slider"]');
          thumb?.setAttribute('aria-labelledby', labelId);
          thumb?.setAttribute('aria-valuetext', `${value} pixels`);
        }}
      />
    </div>
  );
}

export function Spacing({ layout, onChange }: { layout: Layout; onChange(layout: Layout): void }) {
  const { spacing, mathLines } = layout;

  return (
    <Section id="spacing-title" title="Spacing">
      <div role="group" aria-label="Starting points" className="flex flex-wrap items-center gap-2">
        <span className="mr-1 basis-full text-sm text-muted-foreground sm:basis-auto">Start from</span>
        {STARTS.map((start) => {
          const current = SPACING.every((item) => valueOf(spacing, item) === valueOf(start.spacing, item));
          return (
            <Button
              key={start.name}
              variant={current ? 'default' : 'outline'}
              size="sm"
              className="rounded-full"
              aria-pressed={current}
              onClick={() => onChange({ spacing: start.spacing, mathLines })}
            >
              {start.name}
            </Button>
          );
        })}
      </div>
      <div className="grid gap-6 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:items-start md:gap-8">
        <div className="grid gap-6">
          {GROUPS.map((group) => (
            <fieldset key={group.name} className="grid min-w-0 gap-4">
              <legend className="mb-3 text-sm font-semibold">{group.name}</legend>
              {group.name === 'Math' && (
                <div className="flex items-center justify-between gap-3">
                  <div className="grid gap-1">
                    <Label htmlFor="math-lines" className="leading-5 font-normal">
                      Put equations on their own line
                    </Label>
                    <p id="math-lines-help" className="text-xs text-muted-foreground">
                      Moves equations out of sentences. Can look awkward in lists.
                    </p>
                  </div>
                  <Switch
                    id="math-lines"
                    aria-describedby="math-lines-help"
                    className="data-[state=checked]:bg-brand [&>span]:bg-white!"
                    checked={mathLines}
                    onCheckedChange={(next) => onChange({ spacing, mathLines: next })}
                  />
                </div>
              )}
              {SPACING.filter((item) => group.keys.includes(item.key)).map((item) => (
                <Row
                  key={item.key}
                  item={item}
                  value={valueOf(spacing, item)}
                  onChange={(value) =>
                    onChange({ spacing: readSpacing({ ...spacing, [item.key]: value }), mathLines })
                  }
                />
              ))}
            </fieldset>
          ))}
          <Button
            id="reset-spacing"
            variant="outline"
            className="justify-self-start"
            onClick={() => onChange({ spacing: {}, mathLines: false })}
          >
            Reset spacing
          </Button>
        </div>
        <Preview layout={layout} />
      </div>
    </Section>
  );
}
