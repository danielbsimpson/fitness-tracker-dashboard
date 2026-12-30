import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { TodayView } from '../../views/TodayView';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook } from '../../engine/calculations';

function renderToday(extra: Partial<React.ComponentProps<typeof TodayView>> = {}) {
  const computed = computeWorkbook(createDefaultTrainingState());
  const props = {
    computed,
    week: 1,
    day: 'Monday',
    breakSlots: [],
    exerciseConfigs: {},
    rest: {},
    restControls: {start:()=>{},toggle:()=>{},adjust:()=>{},reset:()=>{}},
    ...extra,
  };
  return renderToStaticMarkup(<TodayView {...(props as React.ComponentProps<typeof TodayView>)} />);
}

it('offers Start and workout options on a scheduled day', () => {
  const html = renderToday();
  expect(html.includes('Start Workout')).toBe(true);
  expect(html).toContain('Workout options');
});
it('labels the current prescription and separates exercise options from set entry', () => {
  const html = renderToday();
  for (const label of ['Exercise options', 'Weight', 'Reps', 'RPE', 'Current set'])
    expect(html.includes(label)).toBe(true);
});

it('offers day selection instead of Start on a rest day', () => {
  const html = renderToday({ restDate: 'Sat 1/9' });
  expect(html).toContain('Rest day');
  expect(html).not.toContain('Start Workout');
});
it('shows only one countdown when returning to a different exercise', () => {
  const computed = computeWorkbook(createDefaultTrainingState());
  const ownerKey = computed.exercisePlans.find((ep) => ep.week === 1 && ep.day === 'Tuesday')!.key;
  const html = renderToday({
    computed,
    rest: {
      ownerKey,
      remainingSec: 47,
      totalSec: 90,
      baseSec: 90,
      running: true,
      label: 'Rest',
      endAtMs: Date.now() + 47000,
    },
  });
  expect(html.match(/00:47/g)).toHaveLength(1);
  expect(html.match(/Add 15 seconds/g)).toHaveLength(1);
});
