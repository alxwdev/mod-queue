import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { formatUtcDate } from '@/lib/format/date';
import { formatNumber } from '@/lib/format/number';
import { AXIS_PROPS, CHART_STYLE, chartLabel, type ChartProps, ChartTooltip } from './chart-parts';

/** The median minutes to an action per UTC day as bars. A day without actions has no bar. */
export function MedianTimeChart({ title, points }: ChartProps) {
  const today = points.at(-1)?.key;
  return (
    <BarChart
      responsive
      data={points}
      style={CHART_STYLE}
      margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
      aria-label={chartLabel(title)}
    >
      <CartesianGrid vertical={false} stroke="var(--color-line)" />
      <XAxis
        {...AXIS_PROPS}
        dataKey="key"
        interval="equidistantPreserveEnd"
        tickFormatter={(day: string) => (day === today ? 'Today' : formatUtcDate(day))}
      />
      <YAxis
        {...AXIS_PROPS}
        width="auto"
        axisLine={false}
        tickFormatter={(minutes: number) => `${formatNumber(minutes)} min`}
      />
      <Tooltip
        content={ChartTooltip}
        // A day without actions has a tooltip too.
        filterNull={false}
        cursor={{ fill: 'var(--color-row-active)' }}
        isAnimationActive={false}
      />
      <Bar
        dataKey="value"
        fill="var(--color-chart-1)"
        maxBarSize={24}
        radius={[4, 4, 0, 0]}
        isAnimationActive={false}
      />
    </BarChart>
  );
}
