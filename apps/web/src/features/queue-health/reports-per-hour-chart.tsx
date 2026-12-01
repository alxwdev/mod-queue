import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatTime } from '@/lib/format/date';
import { formatNumber } from '@/lib/format/number';
import { AXIS_PROPS, CHART_STYLE, chartLabel, type ChartProps, ChartTooltip } from './chart-parts';

/** The reports per hour as an area. The time axis is in local time. */
export function ReportsPerHourChart({ title, points }: ChartProps) {
  const lastHour = points.at(-1)?.key;
  // Two labels per day fit on a phone too. A label that does not fit next to a later one is hidden.
  const ticks = points
    .map(({ key }) => key)
    .filter((hour) => hour === lastHour || new Date(hour).getHours() % 12 === 0);

  function formatTick(hour: string) {
    if (hour === lastHour) return 'Now';
    return new Date(hour).getHours() === 0 ? formatDate(hour) : formatTime(hour);
  }

  return (
    <AreaChart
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
        ticks={ticks}
        interval="preserveEnd"
        tickFormatter={formatTick}
      />
      <YAxis
        {...AXIS_PROPS}
        width="auto"
        axisLine={false}
        allowDecimals={false}
        tickFormatter={formatNumber}
      />
      <Tooltip
        content={ChartTooltip}
        cursor={{ stroke: 'var(--color-line-strong)' }}
        isAnimationActive={false}
      />
      <Area
        dataKey="value"
        type="linear"
        stroke="var(--color-chart-1)"
        strokeWidth={2}
        fill="var(--color-chart-1)"
        fillOpacity={0.1}
        activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-surface)' }}
        isAnimationActive={false}
      />
    </AreaChart>
  );
}
