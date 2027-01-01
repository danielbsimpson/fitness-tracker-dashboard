import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, sessionKey } from '../../engine/calculations';
import { emptySessionLog } from '../../engine/swaps';
import { TelemetryPanel } from '../TelemetryPanel';

function currentWeek(state = createDefaultTrainingState(), asOf = new Date(2026, 11, 30, 12)) {
  const computed = computeWorkbook(state, { asOf });
  const week = computed.weeklyMetrics.find(w => w.week === computed.progress.week)!;
  const render = () => renderToStaticMarkup(
    <TelemetryPanel computed={computed} assumptions={state.assumptions} />
  ).split('Adherence to date')[0];
  return { week, render, prior: computed.weeklyMetrics[computed.weeklyMetrics.indexOf(week) - 1] };
}

it('shows zero progress before logging and avoids percentages for missing targets', () => {
  const { week, render } = currentWeek();
  expect(render().match(/>0%</g)).toHaveLength(3);
  week.sessionsPlanned = week.setTarget = week.planMin = 0;
  expect(render().match(/No target/g)).toHaveLength(3);
  expect(render()).not.toMatch(/NaN|Infinity/);
});

it('keeps the original set goal when adding exercises and sets and shows uncapped percentages', () => {
  const state = createDefaultTrainingState();
  const target = currentWeek(state).week.plannedSets;
  state.sessionLogs[sessionKey(0, 'Wednesday')] = {
    ...emptySessionLog(),
    status: 'Done',
    actualMin: 100,
    addedSets: { deadlift: 1 },
    addedExercises: [{ optionId: 'smith-squat:goblet-squat' }],
  };
  for (const row of computeWorkbook(state).setLogs) {
    if (row.week === 0 && row.planActive) {
      state.setLogs[row.key] = { actualLb: 40, actualReps: 8, rpe: 7, notes: '' };
    }
  }
  const { week, render } = currentWeek(state);
  expect(week.setTarget).toBe(target);
  expect(week.loggedSets).toBe(target + 2);
  const html = render();
  expect(html).toContain('20%');
  expect(html).toContain('103.4%');
  expect(html).toContain('60 of 58');
  expect(html).toContain('125%');
  expect(html).toContain('100 of 80');
  week.sessionsDone = 6;
  expect(render()).toContain('120%');
});

it('compares weekly totals independently of their targets and handles zero baselines', () => {
  const { week, prior, render } = currentWeek(createDefaultTrainingState(), new Date(2027, 0, 6));
  Object.assign(prior, { sessionsDone: 2, loggedSets: 40, actualMin: 30 });
  Object.assign(week, { sessionsDone: 3, loggedSets: 30, actualMin: 30 });
  const html = render();
  expect(html).toContain('>+50%<');
  expect(html).toContain('>-25%<');
  expect(html).toContain('>0%<');
  prior.sessionsDone = 0;
  prior.actualMin = null;
  const updated = render();
  expect(updated).toContain('0 last week');
  expect(updated).not.toMatch(/NaN|Infinity/);
  expect(updated.match(/>vs last week</g)).toHaveLength(1);
});
