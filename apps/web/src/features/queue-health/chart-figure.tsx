import { useId, type ReactNode } from 'react';
import { VisuallyHidden } from '@/components/ui/visually-hidden';

/** One point of a chart, which is also one row of its data table. */
export type ChartPoint = {
  key: string;
  /** The name of the point in the table and the tooltip. */
  label: string;
  /** `null` when there is nothing to measure: the chart draws no mark. */
  value: number | null;
  /** The value in the table and the tooltip. */
  valueText: string;
};

type ChartFigureProps = {
  title: string;
  /** One sentence that says what the chart shows. */
  summary: string;
  labelHeader: string;
  valueHeader: string;
  points: readonly ChartPoint[];
  /** The chart, at a height of 260 px. */
  children: ReactNode;
};

/** A chart with its title, its summary and, as the text alternative, its data in a table. */
export function ChartFigure({
  title,
  summary,
  labelHeader,
  valueHeader,
  points,
  children,
}: ChartFigureProps) {
  const titleId = useId();
  return (
    <figure
      aria-labelledby={titleId}
      // Relative: the hidden texts are positioned in it, not in the page, which would scroll too.
      className="relative min-w-0 rounded-lg border border-line bg-surface p-4"
    >
      <figcaption>
        <h2 id={titleId} className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-sm text-fg-muted">{summary}</p>
      </figcaption>
      <div className="mt-4 h-65 text-fg-muted">{children}</div>
      <details className="mt-4 text-sm">
        <summary className="w-fit cursor-pointer rounded-sm py-1 text-accent">
          Show data table<VisuallyHidden>: {title}</VisuallyHidden>
        </summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-line text-fg-muted">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {labelHeader}
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                {valueHeader}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row" className="py-1.5 pr-3 font-normal">
                  {point.label}
                </th>
                <td className="py-1.5 text-right">{point.valueText}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
