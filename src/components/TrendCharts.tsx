import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { weekLabel } from '../engine/schedule';
import type { ComputedWorkbook } from '../engine/types';
import { CHART_TOOLTIP_STYLE, fmtNum } from './ui';

const ranges = ['Recorded', '4w', '12w', 'All'] as const;
type Range = (typeof ranges)[number];
type Point = { name: string; values: (number | null)[]; target: number | null; deload: boolean };
type Direction = 'up' | 'down';
const colors = ['#a3d1fa', '#c4b5fd', '#b3dca2'];

export function trendWindow(data: Point[], range: Range, direction: Direction) {
  const recorded = (p: Point) => p.values.some((v) => v !== null);
  const first = data.findIndex(recorded);
  const end = data.length - [...data].reverse().findIndex(recorded);
  const start = range === 'Recorded' ? first : Math.max(0, end - parseInt(range));
  const points = range === 'All' ? data : first < 0 ? [] : data.slice(start, end);
  return points.map((p) => {
    const value = p.values[0];
    return {
      ...p,
      achieved:
        value != null &&
        p.target != null &&
        (direction === 'up' ? value >= p.target : value <= p.target),
    };
  });
}

export function TrendCharts({
  computed,
  vo2,
  rhr,
  treadmill,
}: {
  computed: ComputedWorkbook;
  vo2: number;
  rhr: number;
  treadmill: number | null;
}) {
  const [range, setRange] = useState<Range>('Recorded');
  const weeks = computed.weeklyMetrics;
  type Week = (typeof weeks)[number];
  function chart(
    title: string,
    labels: string[],
    values: (w: Week) => (number | null)[],
    target: (w: Week) => number | null,
    direction: Direction = 'up',
    strength = false
  ) {
    const points = trendWindow(
      weeks.map((w) => ({
        name: weekLabel(w.week),
        deload: w.phase === 'Deload' || w.phase === 'Reassess',
        values: values(w),
        target: target(w),
      })),
      range,
      direction
    );
    const count = points.filter((p) => p.values.some((v) => v !== null)).length;
    const deloads = points.filter((p) => p.deload);
    const achieved = points.filter((p) => p.achieved);
    const visible = new Set(points.map((point) => point.name));
    const goals = strength
      ? computed.dashboard.strengthMilestones.map((goal) => ({
          ...goal,
          qualifyingWeeks: goal.qualifyingWeeks.filter((w) => visible.has(weekLabel(w))),
        }))
      : [];
    return (
      <article className="glass-card rounded-[var(--alpine-panel-radius)] min-w-0 p-4 sm:p-5 space-y-2">
        <h4 className="font-bold text-white">{title}</h4>
        {!count ? (
          <p className="text-sm text-[var(--alpine-muted)]">No readings in this range</p>
        ) : (
          <>
            <p className="text-xs text-[var(--alpine-muted)]">
              {points[0].name} – {points.at(-1)?.name} ·{' '}
              {count === 1 ? 'One recorded week' : count + ' recorded weeks'}
            </p>
            <div className="flex flex-wrap gap-3 text-xs">
              {labels.map((label, i) => {
                const series = points.flatMap((p) => p.values[i] ?? []);
                return (
                  <span key={label} style={{ color: colors[i] }}>
                    {label} {series.length > 1 ? fmtNum(series[0], 1) + ' → ' : ''}
                    {series.length ? fmtNum(series.at(-1)!, 1) : '—'}
                  </span>
                );
              })}
              {points.some((p) => p.target !== null) && (
                <span className="text-[var(--alpine-muted)]">┄ Target</span>
              )}
            </div>
            <div className="h-52" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 12, left: -15, right: 20, bottom: 0 }}>
                  <CartesianGrid stroke="#30475e" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#acbfd6"
                    fontSize={11}
                    padding={{ left: 10, right: 10 }}
                  />
                  <YAxis domain={['auto', 'auto']} stroke="#acbfd6" fontSize={11} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} wrapperStyle={{ maxWidth: '90%' }} />
                  {goals.map((goal, i) => (
                    <ReferenceLine
                      key={goal.id}
                      y={goal.goalLb}
                      ifOverflow="extendDomain"
                      stroke={colors[i]}
                      strokeDasharray="4 5"
                    />
                  ))}
                  {goals.flatMap((goal, i) =>
                    goal.qualifyingWeeks.map((w) => (
                      <ReferenceDot
                        key={goal.id + w}
                        x={weekLabel(w)}
                        y={goal.goalLb}
                        r={5}
                        fill={colors[i]}
                      />
                    ))
                  )}
                  {deloads.map((p) => (
                    <ReferenceLine key={p.name} x={p.name} stroke="#eaca9f" strokeWidth={3} />
                  ))}
                  <Line
                    dataKey="target"
                    name="Target"
                    stroke="#acbfd6"
                    strokeDasharray="5 4"
                    dot={{ r: 2 }}
                    isAnimationActive={false}
                  />
                  {labels.map((label, i) => (
                    <Line
                      key={label}
                      dataKey={'values[' + i + ']'}
                      name={label}
                      stroke={colors[i]}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ))}
                  {achieved.map((p) => (
                    <ReferenceDot
                      key={p.name}
                      x={p.name}
                      y={p.values[0]!}
                      r={5}
                      fill="#b3dca2"
                      stroke="#1b2b3e"
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            {goals.map((goal) => (
              <p key={goal.id} className="text-xs text-[var(--alpine-muted)]">
                ┄ {goal.label} working goal {goal.goalLb} lb{' '}
                {goal.qualifyingWeeks.map((w) => ' ● Qualified ' + weekLabel(w))}
              </p>
            ))}
            {!!deloads.length && (
              <p className="text-xs text-[#eaca9f]">
                ┃ Deload · {deloads.map((p) => p.name).join(', ')}
              </p>
            )}
            {!!achieved.length && (
              <p className="text-xs text-[#b3dca2]">
                ● {labels[0]} target reached · {achieved.map((p) => p.name).join(', ')}
              </p>
            )}
            <details>
              <summary className="text-[var(--alpine-accent)]">Weekly values</summary>
              {points.map((p) => (
                <p key={p.name} className="text-xs py-1 text-[var(--alpine-muted)]">
                  {p.name} ·{' '}
                  {labels
                    .map((l, i) => l + ' ' + (p.values[i] == null ? '—' : fmtNum(p.values[i], 1)))
                    .join(' · ')}{' '}
                  {p.target != null ? ' · Target ' + p.target : ''}
                </p>
              ))}
            </details>
          </>
        )}
      </article>
    );
  }
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-bold">Trends</h3>
      <div className="flex flex-wrap gap-2">
        {ranges.map((r) => (
          <button
            key={r}
            className={range === r ? 'primary' : 'secondary'}
            aria-pressed={range === r}
            onClick={() => setRange(r)}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        {chart(
          'Estimated 1RM · lb',
          ['Bench', 'Squat', 'Deadlift'],
          (w) => [w.benchE1rm, w.squatE1rm, w.deadliftE1rm],
          () => null,
          'up',
          true
        )}
        {chart(
          'Cardio minutes',
          ['Actual'],
          (w) => [w.actualMin],
          (w) => w.planMin || null
        )}
        {chart(
          'Resting HR · bpm',
          ['7 day', '28 day'],
          (w) => (w.rhrMean === null ? [null, null] : [w.rhr7dEnd, w.rhr28dEnd]),
          () => rhr,
          'down'
        )}
        {chart(
          'Weekly VO₂ max',
          ['VO₂'],
          (w) => [w.vo2Mean],
          () => vo2
        )}
        {chart(
          'Fixed-workload treadmill HR · bpm',
          ['Final 5 min'],
          (w) => [w.testHr],
          () => treadmill,
          'down'
        )}
      </div>
    </section>
  );
}
