import { Bar, BarChart, LabelList, XAxis, YAxis } from 'recharts';
import { AXIS_PROPS, CHART_STYLE, type ChartProps, TEXT_PROPS } from './chart-parts';

/** The most common report reasons as horizontal bars, with the values at the bars. */
export function TopReasonsChart({ title, points }: ChartProps) {
  return (
    <BarChart
      responsive
      layout="vertical"
      data={points}
      style={CHART_STYLE}
      // Right: space for the value of the longest bar.
      margin={{ top: 0, right: 56, bottom: 0, left: 0 }}
      // Every value shows without a tooltip, so the chart takes no focus. With horizontal bars
      // Recharts also swaps the arrow keys: the left one goes to the next bar.
      accessibilityLayer={false}
      role="img"
      aria-label={title}
    >
      <XAxis type="number" domain={[0, 'dataMax']} hide />
      <YAxis {...AXIS_PROPS} type="category" dataKey="label" width="auto" interval={0} />
      <Bar
        dataKey="value"
        fill="var(--color-chart-1)"
        maxBarSize={24}
        radius={[0, 4, 4, 0]}
        isAnimationActive={false}
      >
        <LabelList {...TEXT_PROPS} dataKey="valueText" position="right" />
      </Bar>
    </BarChart>
  );
}
