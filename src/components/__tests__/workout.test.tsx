import { expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook } from '../../engine/calculations';
import { parseImportedJson } from '../../engine/storage';
import { renderToStaticMarkup } from 'react-dom/server';
import { SessionRecapModal } from '../SessionRecapModal';
import { nextSession, updateSession, elapsedSeconds } from '../../engine/workout';

it('keeps elapsed time through backup, resume and independent rest changes', () => {
  const state = createDefaultTrainingState();
  const key = computeWorkbook(state).sessions[0].key;
  state.sessionLogs[key] = updateSession(undefined, { status: 'In progress' }, 10000);
  const restored = computeWorkbook(parseImportedJson(JSON.stringify(state))).sessions[0];
  expect(elapsedSeconds(restored, 80000)).toBe(70);
  expect(updateSession(state.sessionLogs[key], { status: 'In progress' }, 80000).startedAt).toBe(
    10000
  );
});

it('finishes once without filling missing sets and omits legacy duration', () => {
  const state = createDefaultTrainingState();
  const sessions = computeWorkbook(state).sessions;
  const log = updateSession(undefined, { status: 'In progress' }, 1000);
  state.sessionLogs[sessions[0].key] = updateSession(log, { status: 'Done' }, 9000);
  const completed = computeWorkbook(state).sessions[0];
  expect(completed.recap.completedSets).toBe(0);
  expect(completed.actualMin).toBeNull();
  expect(elapsedSeconds(completed, 99000)).toBe(8);
  expect(
    updateSession(state.sessionLogs[completed.key], { status: 'Done' }, 99000).finishedAt
  ).toBe(9000);
  expect(elapsedSeconds(sessions[1], 99000)).toBeNull();
  expect(nextSession(sessions, completed)).toBe(sessions[1]);
  expect(nextSession(sessions, sessions.at(-1)!)).toBeUndefined();
});

it('reviews omissions and renders the same confirmed recap on reopen', () => {
  const state = createDefaultTrainingState();
  const session = computeWorkbook(state).sessions[0];
  const ignore = () => {};
  const render = (entry: typeof session) =>
    renderToStaticMarkup(
      <SessionRecapModal
        open
        session={entry}
        onResumeIncomplete={ignore}
        onClose={ignore}
        onReview={ignore}
        onConfirm={ignore}
      />
    );
  const review = render(session);
  expect(review).toContain('Unlogged sets');
  expect(review).toContain('Confirm Finish');
  expect(review).toContain('Cardio · Unlogged');
  state.sessionLogs[session.key] = updateSession(undefined, { status: 'Done' }, 2000);
  const saved = computeWorkbook(state).sessions[0];
  expect(render(saved)).toContain('End of block');
  expect(render(saved)).not.toContain('Duration');
  expect(render(saved)).not.toContain('Confirm Finish');
  expect(render(saved)).toContain('Session Recap');
});
