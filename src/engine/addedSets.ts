import {
  MAX_SETS_PER_EXERCISE,
  computeWorkbook,
  sessionKey,
  setLogKey,
} from './calculations';
import { emptySessionLog } from './swaps';
import type { ComputedExercisePlan, TrainingState } from './types';

function findExercise(
  state: TrainingState,
  week: number,
  slotId: string
): ComputedExercisePlan | undefined {
  return computeWorkbook(state).exercisePlans.find(
    (ep) => ep.week === week && ep.exerciseId === slotId
  );
}

function withAddedSets(
  state: TrainingState,
  ep: ComputedExercisePlan,
  count: number
): TrainingState {
  const sk = sessionKey(ep.week, ep.day);
  const session = { ...(state.sessionLogs[sk] ?? emptySessionLog()) };
  const addedSets = { ...session.addedSets, [ep.exerciseId]: count };
  if (count === 0) delete addedSets[ep.exerciseId];
  if (Object.keys(addedSets).length > 0) session.addedSets = addedSets;
  else delete session.addedSets;
  return { ...state, sessionLogs: { ...state.sessionLogs, [sk]: session } };
}

/** Adds one set to an exercise, in this workout only. */
export function addSet(state: TrainingState, week: number, slotId: string): TrainingState {
  const ep = findExercise(state, week, slotId);
  if (!ep || ep.totalSets >= MAX_SETS_PER_EXERCISE) return state;
  return withAddedSets(state, ep, ep.addedSets + 1);
}

/** Takes an added set away, moving any added sets after it up one. Planned sets stay. */
export function removeAddedSet(
  state: TrainingState,
  week: number,
  slotId: string,
  setNumber: number
): TrainingState {
  const ep = findExercise(state, week, slotId);
  if (!ep?.sets.some((s) => s.isAdded && s.setNumber === setNumber)) return state;

  const setLogs = { ...state.setLogs };
  for (let s = setNumber; s <= ep.totalSets; s++) {
    const following = s < ep.totalSets ? setLogs[setLogKey(week, slotId, s + 1)] : undefined;
    if (following) setLogs[setLogKey(week, slotId, s)] = following;
    else delete setLogs[setLogKey(week, slotId, s)];
  }
  return withAddedSets({ ...state, setLogs }, ep, ep.addedSets - 1);
}
