import type { CSSProperties } from 'react';
import { type Layout, SPACING } from '../core/settings';

const HEAD = 'border-b py-[calc(var(--pc-table-row)*0.8)] pr-4 text-left leading-[calc(var(--pc-table-size)+2px)]';
const CELL = 'border-b py-(--pc-table-row) pr-4 text-left';

export function Preview({ layout: { spacing, mathLines } }: { layout: Layout }) {
  const variables = Object.fromEntries(
    SPACING.map(({ key, variable, standard }) => [variable, `${spacing[key] ?? standard}px`]),
  ) as CSSProperties;

  return (
    <div className="grid min-w-0 gap-2 md:sticky md:top-4">
      <div
        id="preview"
        role="region"
        aria-label="Preview"
        tabIndex={0}
        style={variables}
        className="max-h-[calc(100vh-4rem)] overflow-auto rounded-xl border p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <div className="mx-auto max-w-(--pc-column-width) text-(length:--pc-text-size) leading-(--pc-text-line)">
          <p className="mb-(--pc-answer-gap) ml-auto w-fit rounded-3xl bg-accent px-4 py-2">
            How big is a circle?
          </p>
          <p className="mb-(--pc-block-gap)">
            A circle's size is usually given as its area, which is the space inside its edge.
          </p>
          <p className="mt-(--pc-section-gap) mb-1 text-[1.25em] font-semibold">What you need</p>
          <ul className="mb-(--pc-block-gap) list-disc pl-6 leading-(--pc-item-line)">
            <li>The radius, from the middle to the edge</li>
            <li>The number pi, about 3.14</li>
          </ul>
          <table className="mb-(--pc-block-gap) w-full border-collapse text-(length:--pc-table-size)">
            <thead>
              <tr>
                <th className={HEAD}>Radius</th>
                <th className={HEAD}>Area</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={CELL}>2</td>
                <td className={CELL}>12.6</td>
              </tr>
              <tr>
                <td className={CELL}>3</td>
                <td className={CELL}>28.3</td>
              </tr>
            </tbody>
          </table>
          {mathLines ? (
            <>
              <p className="mb-1">Multiply pi by the radius twice.</p>
              <div className="py-(--pc-math-gap) text-center font-serif text-[1.2em] italic">
                A = πr<sup>2</sup>
              </div>
              <p>A radius of 3 gives about 28.3.</p>
            </>
          ) : (
            <p>
              Multiply pi by the radius twice,{' '}
              <span className="font-serif italic">
                A = πr<sup>2</sup>
              </span>
              , so a radius of 3 gives about 28.3.
            </p>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        A sample only. Answer width shows best on the chat page itself.
      </p>
    </div>
  );
}
