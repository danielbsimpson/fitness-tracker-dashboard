import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { TodayView } from '../../views/TodayView';
import { SetRow } from '../SetRow';
import { createDefaultTrainingState } from '../../data/templateData';
import { markBreakDay, removeBreakDay } from '../../engine/schedule';
import { computeWorkbook, sessionKey } from '../../engine/calculations';

function renderToday(extra: Partial<React.ComponentProps<typeof TodayView>> = {}) {
  const computed = computeWorkbook(createDefaultTrainingState());
  const props = {
    computed,
    week: 1,
    day: 'Monday',
    breaksForWeek: () => [],
    exerciseConfigs: {},
    rest: {},
    restControls: { start: () => {}, toggle: () => {}, adjust: () => {}, reset: () => {} },
    ...extra,
  };
  return renderToStaticMarkup(<TodayView {...(props as React.ComponentProps<typeof TodayView>)} />);
}

it('distinguishes a planned set from actual input and discloses planned defaults', () => {
  const plan = computeWorkbook(createDefaultTrainingState()).exercisePlans.find(
    (ep) => ep.week === 0 && ep.day === 'Wednesday' && ep.exerciseName === 'Conventional deadlift'
  )!;
  const render = (actualLb: number | null, actualReps: number | null, rpe: number | null = null) =>
    renderToStaticMarkup(
      <SetRow
        exerciseName={plan.exerciseName}
        set={{ ...plan.sets[0], actualLb, actualReps, rpe }}
        onUpdate={() => {}}
        onLogSet={() => {}}
        onTypedSetLogged={() => {}}
        onConfirmRpe={() => {}}
      />
    );
  const blank = render(null, null);
  expect(blank).toContain('Target · 155 lb × 8');
  expect(blank).toContain('Log planned set');
  expect(blank).not.toContain('placeholder="155"');
  expect(render(135, null)).toContain('Uses planned reps · 8');
  const entered = render(135, 7);
  expect(entered).toContain('Your entry · 135 lb × 7');
  expect(entered).toContain('Log entered set');
  expect(render(null, null, 7)).toContain('Your entry · RPE 7');
});

it('opens on cardio with workout navigation separate from session information', () => {
  const html = renderToday({ week: 0, day: 'Tuesday', onMarkBreakDay: () => {} });
  expect(html.indexOf('Change workout')).toBeGreaterThan(-1);
  expect(html.indexOf('</dialog>')).toBeLessThan(html.indexOf('Session details'));
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).toContain('Tuesday - Easy Muay Thai - Push');
  for (const label of [
    'Session details',
    'Week 0',
    'Training phase',
    'Break Day',
    'Actual min',
    'Barbell bench press',
  ])
    expect(html.includes(label)).toBe(true);
  for (const label of [
    'Start Workout',
    'Resume Workout',
    'Cardio first',
    '>Finish<',
    'Current set',
  ])
    expect(html.includes(label)).toBe(false);
});

it('opens just the first remaining lift after cardio and leaves completed sessions folded', () => {
  const state = createDefaultTrainingState();
  const key = sessionKey(1, 'Monday');
  const log = {
    actualMin: 30,
    actualMode: '',
    avgHr: null,
    hardMin: null,
    notes: '',
    status: 'In progress' as const,
  };
  state.sessionLogs[key] = log;
  const html = renderToday({ computed: computeWorkbook(state) });
  expect(html.match(/Current set/g)).toHaveLength(1);
  for (const label of ['Exercise options', 'Weight', 'Reps', 'RPE'])
    expect(html.includes(label)).toBe(true);
  state.sessionLogs[key] = { ...log, status: 'Done' };
  expect(renderToday({ computed: computeWorkbook(state) }).includes('Current set')).toBe(false);
});

it('shows the moved weekday and allows undo from the week plan', () => {
  const shifted = markBreakDay(createDefaultTrainingState(), 0, 'Tuesday');
  const html = renderToday({
    week: 0,
    day: 'Tuesday',
    breaksForWeek: () => [1],
    computed: computeWorkbook(shifted),
  });
  expect(html.includes('Wednesday - Easy Muay Thai - Push')).toBe(true);
  expect(html.includes('Undo Tuesday break')).toBe(true);
  const restored = removeBreakDay(shifted, 0, 'Tuesday');
  expect(
    renderToday({ week: 0, day: 'Tuesday', computed: computeWorkbook(restored) }).includes(
      'Tuesday - Easy Muay Thai - Push'
    )
  ).toBe(true);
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

it('places the gym location swap pill in the main headline row outside Details', () => {
  const html = renderToday({
    week: 1,
    day: 'Tuesday',
    onMarkBreakDay: () => {},
    onToggleSessionGym: () => {},
  });
  const detailsIdx = html.indexOf('data-workout-details');
  const gymBtnIdx = html.indexOf('Switch gym from Office to Apartment');
  const breakBtnIdx = html.indexOf('Break Day');
  expect(detailsIdx).toBeGreaterThan(-1);
  expect(gymBtnIdx).toBeGreaterThan(-1);
  expect(breakBtnIdx).toBeGreaterThan(-1);
  expect(gymBtnIdx).toBeLessThan(detailsIdx);
  expect(breakBtnIdx).toBeLessThan(detailsIdx);
  // Not duplicated inside Details
  expect(html.match(/Switch gym from Office to Apartment/g)).toHaveLength(1);
});
