import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { serializeWorkbookPayload } from '../../firebase/sync';
import { computeWorkbook, setLogKey } from '../calculations';
import { parseImportedJson, validateAndNormalizeState } from '../storage';
import type { SetLogInput, TrainingState } from '../types';
import { plan } from './helpers';

function setEntry(
  state: TrainingState,
  week: number,
  exerciseId: string,
  setNumber: number,
  entry: SetLogInput
): TrainingState {
  return {
    ...state,
    setLogs: {
      ...state.setLogs,
      [setLogKey(week, exerciseId, setNumber)]: entry,
    },
  };
}

function logBenchWeek1(
  finalReps: number,
  finalRpe: number,
  finalRpeSource?: 'confirmed' | 'estimated'
): TrainingState {
  let state = createDefaultTrainingState();
  state = setEntry(state, 1, 'bench-press', 1, { actualLb: 145, actualReps: 8, rpe: 6.5, notes: '', rpeSource: 'confirmed' });
  state = setEntry(state, 1, 'bench-press', 2, { actualLb: 155, actualReps: 8, rpe: 7, notes: '', rpeSource: 'confirmed' });
  state = setEntry(state, 1, 'bench-press', 3, { actualLb: 170, actualReps: 6, rpe: 7.5, notes: '', rpeSource: 'confirmed' });
  const finalEntry: SetLogInput = { actualLb: 185, actualReps: finalReps, rpe: finalRpe, notes: '' };
  if (finalRpeSource) finalEntry.rpeSource = finalRpeSource;
  return setEntry(state, 1, 'bench-press', 4, finalEntry);
}

describe('inline set validation (#19)', () => {
  it('flags non-positive loads on weighted exercises as Invalid and excludes them from totals', () => {
    for (const badLb of [0, -10]) {
      const state = setEntry(createDefaultTrainingState(), 1, 'bench-press', 1, {
        actualLb: badLb,
        actualReps: 8,
        rpe: 7,
        notes: '',
        rpeSource: 'confirmed',
      });
      const ep = plan(state, 1, 'bench-press');
      const s1 = ep.sets[0];
      expect(s1.hasValidationError).toBe(true);
      expect(s1.validationErrors.actualLb).toBeTruthy();
      expect(s1.status).toBe('Invalid');
      expect(s1.isLogged).toBe(false);
      expect(s1.volumeLbReps).toBeNull();
      expect(s1.e1rmLb).toBeNull();
      expect(ep.completedSets).toBe(0);
    }
  });

  it('flags negative or fractional reps as Invalid and excludes them from completion', () => {
    for (const badReps of [-1, 5.5]) {
      const state = setEntry(createDefaultTrainingState(), 1, 'bench-press', 1, {
        actualLb: 145,
        actualReps: badReps,
        rpe: 7,
        notes: '',
        rpeSource: 'confirmed',
      });
      const s1 = plan(state, 1, 'bench-press').sets[0];
      expect(s1.hasValidationError).toBe(true);
      expect(s1.validationErrors.actualReps).toBeTruthy();
      expect(s1.status).toBe('Invalid');
      expect(s1.isLogged).toBe(false);
    }
  });

  it('flags RPE outside 1–10 as Invalid and clears rpeSource', () => {
    for (const badRpe of [0, 0.5, 10.5, 11]) {
      const state = setEntry(createDefaultTrainingState(), 1, 'bench-press', 1, {
        actualLb: 145,
        actualReps: 8,
        rpe: badRpe,
        notes: '',
        rpeSource: 'confirmed',
      });
      const s1 = plan(state, 1, 'bench-press').sets[0];
      expect(s1.hasValidationError).toBe(true);
      expect(s1.validationErrors.rpe).toBeTruthy();
      expect(s1.status).toBe('Invalid');
      expect(s1.isLogged).toBe(false);
      expect(s1.rpeSource).toBeNull();
      expect(s1.isRpeEstimated).toBe(false);
    }
  });

  it('allows bodyweight exercises without a load and rejects invalid reps or RPE', () => {
    const valid = setEntry(createDefaultTrainingState(), 1, 'reverse-crunch', 1, {
      actualLb: null,
      actualReps: 12,
      rpe: 7,
      notes: '',
      rpeSource: 'confirmed',
    });
    const s1Valid = plan(valid, 1, 'reverse-crunch').sets[0];
    expect(s1Valid.hasValidationError).toBe(false);
    expect(s1Valid.isLogged).toBe(true);
    expect(s1Valid.status).toBe('Logged');

    const invalid = setEntry(createDefaultTrainingState(), 1, 'reverse-crunch', 1, {
      actualLb: null,
      actualReps: 12.5,
      rpe: 7,
      notes: '',
      rpeSource: 'confirmed',
    });
    const s1Invalid = plan(invalid, 1, 'reverse-crunch').sets[0];
    expect(s1Invalid.hasValidationError).toBe(true);
    expect(s1Invalid.status).toBe('Invalid');
    expect(s1Invalid.isLogged).toBe(false);
  });

  it('treats 0 reps as a valid failed attempt that triggers Reduce and never earns e1RM or records', () => {
    const state = logBenchWeek1(0, 10, 'confirmed');
    const wb = computeWorkbook(state);
    const ep = wb.exercisePlans.find((e) => e.key === 'w1-bench-press')!;
    const finalSet = ep.sets[3];

    expect(finalSet.hasValidationError).toBe(false);
    expect(finalSet.isLogged).toBe(true);
    expect(finalSet.status).toBe('Logged');
    expect(finalSet.e1rmLb).toBeNull();
    expect(ep.finalReps).toBe(0);
    expect(ep.finalE1rmLb).toBeNull();
    expect(ep.action).toBe('Reduce');

    // A 0-rep attempt at a huge weight must never become best working set or best e1RM
    const heavyFail = setEntry(state, 1, 'bench-press', 4, {
      actualLb: 300,
      actualReps: 0,
      rpe: 10,
      notes: '',
      rpeSource: 'confirmed',
    });
    const benchMilestone = computeWorkbook(heavyFail).dashboard.strengthMilestones.find(
      (m) => m.id === 'bench'
    )!;
    expect(benchMilestone.bestWorkingSetOverall?.weightLb).toBe(170);
    expect(benchMilestone.bestWorkingSetAtGoal).toBeNull();
  });
});

describe('confirmed vs. estimated vs. legacy effort (#19)', () => {
  it('holds weight when final-set RPE is estimated and invites confirmation, then increases once confirmed', () => {
    const estimatedState = logBenchWeek1(6, 8, 'estimated');
    const epEst = plan(estimatedState, 1, 'bench-press');
    expect(epEst.completedSets).toBe(4);
    expect(epEst.volumeLbReps).toBe(145 * 8 + 155 * 8 + 170 * 6 + 185 * 6);
    expect(epEst.sets[3].rpeSource).toBe('estimated');
    expect(epEst.sets[3].isRpeEstimated).toBe(true);
    expect(epEst.finalRpeSource).toBe('estimated');
    expect(epEst.action).toBe('Repeat');
    expect(epEst.nextBaseLb).toBe(185);
    expect(epEst.needsRpeConfirmation).toBe(true);

    const confirmedState = setEntry(estimatedState, 1, 'bench-press', 4, {
      ...estimatedState.setLogs[setLogKey(1, 'bench-press', 4)],
      rpeSource: 'confirmed',
    });
    const epConf = plan(confirmedState, 1, 'bench-press');
    expect(epConf.action).toBe('Increase');
    expect(epConf.nextBaseLb).toBe(190);
    expect(epConf.needsRpeConfirmation).toBe(false);
    expect(epConf.sets[3].isRpeEstimated).toBe(false);
  });

  it('holds Build reps on bodyweight exercises when final-set RPE is estimated', () => {
    let state = createDefaultTrainingState();
    state = setEntry(state, 1, 'reverse-crunch', 1, { actualLb: null, actualReps: 12, rpe: 7, notes: '', rpeSource: 'estimated' });
    state = setEntry(state, 1, 'reverse-crunch', 2, { actualLb: null, actualReps: 13, rpe: 7, notes: '', rpeSource: 'estimated' });

    const epEst = plan(state, 1, 'reverse-crunch');
    expect(epEst.action).toBe('Repeat');
    expect(epEst.needsRpeConfirmation).toBe(true);

    state = setEntry(state, 1, 'reverse-crunch', 2, { actualLb: null, actualReps: 13, rpe: 7, notes: '', rpeSource: 'confirmed' });
    const epConf = plan(state, 1, 'reverse-crunch');
    expect(epConf.action).toBe('Build reps');
    expect(epConf.needsRpeConfirmation).toBe(false);
  });

  it('still triggers Reduce on a rep miss even when final-set RPE is estimated', () => {
    const state = logBenchWeek1(4, 8, 'estimated');
    const ep = plan(state, 1, 'bench-press');
    expect(ep.action).toBe('Reduce');
    expect(ep.nextBaseLb).toBe(175);
    expect(ep.needsRpeConfirmation).toBe(false);
  });

  it('prompts confirmation for estimated RPE 10 when reps meet target without triggering Reduce', () => {
    const state = logBenchWeek1(5, 10, 'estimated');
    const ep = plan(state, 1, 'bench-press');
    expect(ep.action).toBe('Repeat');
    expect(ep.nextBaseLb).toBe(185);
    expect(ep.needsRpeConfirmation).toBe(true);
  });

  it('preserves legacy behavior when rpeSource is absent on saved ratings', () => {
    const legacyIncrease = logBenchWeek1(6, 8);
    const epInc = plan(legacyIncrease, 1, 'bench-press');
    expect(epInc.finalRpeSource).toBe('legacy');
    expect(epInc.sets[3].rpeSource).toBe('legacy');
    expect(epInc.sets[3].isRpeEstimated).toBe(false);
    expect(epInc.action).toBe('Increase');
    expect(epInc.nextBaseLb).toBe(190);
    expect(epInc.needsRpeConfirmation).toBe(false);

    const legacyReduce = logBenchWeek1(5, 10);
    const epRed = plan(legacyReduce, 1, 'bench-press');
    expect(epRed.action).toBe('Reduce');
    expect(epRed.nextBaseLb).toBe(175);
  });

  it('preserves effort provenance across JSON backups and cloud sync serialization', () => {
    const state = logBenchWeek1(6, 8, 'estimated');
    const fromJson = parseImportedJson(JSON.stringify(state));
    expect(fromJson.setLogs[setLogKey(1, 'bench-press', 4)].rpeSource).toBe('estimated');
    expect(fromJson.setLogs[setLogKey(1, 'bench-press', 1)].rpeSource).toBe('confirmed');

    const payload = serializeWorkbookPayload(state);
    expect(Object.keys(payload.state).sort()).toEqual([
      'assumptions',
      'exerciseConfigs',
      'exerciseNotes',
      'garminDaily',
      'sessionLogs',
      'setLogs',
      'treadmillTests',
      'version',
    ]);
    const fromCloud = validateAndNormalizeState(JSON.parse(JSON.stringify(payload.state)))!;
    expect(fromCloud.setLogs[setLogKey(1, 'bench-press', 4)].rpeSource).toBe('estimated');
    expect(plan(fromCloud, 1, 'bench-press').needsRpeConfirmation).toBe(true);

    // Clearing RPE drops rpeSource on normalize; unknown values fall back to legacy
    const corrupted = JSON.parse(JSON.stringify(state));
    corrupted.setLogs[setLogKey(1, 'bench-press', 1)].rpeSource = 'bogus';
    corrupted.setLogs[setLogKey(1, 'bench-press', 2)].rpe = null;
    const normalized = validateAndNormalizeState(corrupted)!;
    expect(normalized.setLogs[setLogKey(1, 'bench-press', 1)].rpeSource).toBeUndefined();
    expect(normalized.setLogs[setLogKey(1, 'bench-press', 2)].rpeSource).toBeUndefined();
    expect(plan(normalized, 1, 'bench-press').sets[0].rpeSource).toBe('legacy');
  });
});
