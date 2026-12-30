import { expect, it } from 'vitest';
import { computeWorkbook } from '../../engine/calculations';
import { createDefaultTrainingState } from '../../data/templateData';
import { markBreakDay } from '../../engine/schedule';

it('separates 25 of 25 due from 25 of 65 total and respects local midnight', () => {
  const state = createDefaultTrainingState();
  const at = (day: number) =>
    computeWorkbook(state, { asOf: new Date(2027, 0, day, 23, 59) }).progress;
  expect(at(-4).adherence).toBeNull();
  for (const s of computeWorkbook(state).sessions.slice(0, 25)) {
    state.sessionLogs[s.key] = {
      actualMin: null,
      avgHr: null,
      actualMode: '',
      hardMin: null,
      notes: '',
      status: 'Done',
    };
  }
  expect(at(29)).toMatchObject({ due: 25, adherence: 100, completion: 38, streak: 25 });
  expect(at(32).streak).toBe(25);
  expect(at(33).streak).toBe(0);
  const last = Object.values(state.sessionLogs)
    .filter((s) => s.status === 'Done')
    .at(-1)!;
  last.status = 'Skipped';
  expect(at(29).streak).toBe(0);
  last.status = 'Done';
  expect(at(29).streak).toBe(25);
});
it('defers shifted days and counts dropped work after Sunday', () => {
  let state = createDefaultTrainingState();
  for (let i = 0; i < 3; i++) state = markBreakDay(state, 1, 'Monday');
  const due = (day: number) =>
    computeWorkbook(state, { asOf: new Date(2027, 0, day) }).progress.due;
  expect(due(6)).toBe(5);
  expect(due(10)).toBe(9);
  expect(due(11)).toBe(11);
});
