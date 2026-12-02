import type { TooltipContentProps } from 'recharts';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import type { ChartPoint } from './chart-figure';

// Only the charts import this file, so it stays in their chunks.

export type ChartProps = {
  title: string;
  points: readonly ChartPoint[];
};

/** The size of a chart: its figure is 260 px high, and the width follows the screen. */
export const CHART_STYLE = { width: '100%', height: '100%' };

/**
 * The text of a chart: 12 px, in the text colour of the figure. Forced colors change a text colour,
 * but not the colour of an SVG fill.
 */
export const TEXT_PROPS = { fontSize: '0.75rem', fill: 'currentColor' };

/** The look of an axis: small text, and lines of the colour of the grid. */
export const AXIS_PROPS = {
  fontSize: TEXT_PROPS.fontSize,
  tick: TEXT_PROPS,
  tickLine: false,
  axisLine: { stroke: 'var(--color-line)' },
};

/** The accessible name of a chart, which takes the focus and the left and right arrow keys. */
export function chartLabel(title: string) {
  return `${title}: chart, left and right arrow keys read the values`;
}

/** The tooltip of a chart: the value and the name of a point. Screen readers hear it too. */
export function ChartTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as ChartPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-md border border-line bg-surface-raised px-3 py-2 text-sm shadow-md">
      {/*
       * One text node: when React changed two lines of a status one after the other, NVDA read it
       * twice, the first time with the name of the point before.
       */}
      <VisuallyHidden role="status">{`${point.valueText}, ${point.label}`}</VisuallyHidden>
      <p aria-hidden="true" className="font-semibold text-fg">
        {point.valueText}
      </p>
      <p aria-hidden="true">{point.label}</p>
    </div>
  );
}
