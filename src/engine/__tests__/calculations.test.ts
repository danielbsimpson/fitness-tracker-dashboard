import { describe, expect, it } from 'vitest';
import {
  buildIntervalProtocolForWeek,
  computeHrZones,
  computeWorkbook,
  roundToIncrement,
  setLogKey,
  sessionKey,
} from '../calculations';
import { getVariationsForSlot } from '../../data/exerciseVariations';
import {
  MACRO_PHASES,
  buildMacroTrajectoryData,
  getPhaseVo2Target,
} from '../../data/longTermRoadmap';
import { createDefaultTrainingState } from '../../data/templateData';
import type { TrainingState } from '../types';

describe('Hybrid Training 12-week workbook Excel parity', () => {
  it('matches default blank workbook totals, HR zones, and reported e1RMs', () => {
    const state = createDefaultTrainingState();
    const wb = computeWorkbook(state);

    // HR zones (Age 37, Baseline RHR 56)
    expect(wb.hrZones.estimatedMaxHr).toBe(182);
    expect(wb.hrZones.activeMaxHr).toBe(182);
    expect(wb.hrZones.recoveryLow).toBe(119);
    expect(wb.hrZones.recoveryHigh).toBe(131);
    expect(wb.hrZones.aerobicLow).toBe(132);
    expect(wb.hrZones.aerobicHigh).toBe(144);
    expect(wb.hrZones.thresholdLow).toBe(149);
    expect(wb.hrZones.thresholdHigh).toBe(160);
    expect(wb.hrZones.intervalLow).toBe(164);
    expect(wb.hrZones.intervalHigh).toBe(173);

    // Total counts (including Week 0 Warm-up week)
    expect(wb.sessions).toHaveLength(65);
    expect(wb.exercisePlans).toHaveLength(29 + 34 * 12); // Original W0 plus twelve expanded weeks
    expect(wb.garminDays).toHaveLength(91); // -7..83
    expect(wb.treadmillTests).toHaveLength(7);
    expect(wb.weeklyMetrics).toHaveLength(13);

    // Adherence planned totals (W0 adds 5 sessions, 80 min cardio, 58 warm-up sets; Build W5-11 add +30m)
    expect(wb.dashboard.adherence.sessionsPlanned).toBe(65);
    expect(wb.dashboard.adherence.cardioMinPlanned).toBe(1615);
    expect(wb.dashboard.adherence.setsPlanned).toBe(1235);
    expect(wb.dashboard.adherence.sessionsDone).toBe(0);

    // Per-week planned working sets include five additional exercises after W0
    const getPlannedSets = (w: number) =>
      wb.weeklyMetrics.find((m) => m.week === w)!.plannedSets;
    expect(getPlannedSets(0)).toBe(58); // W0 Warm-up (29 * 2)
    expect(getPlannedSets(1)).toBe(90); // W1 Intro
    expect(getPlannedSets(2)).toBe(90); // W2 Intro
    expect(getPlannedSets(3)).toBe(112); // W3 Build
    expect(getPlannedSets(4)).toBe(71); // W4 Deload
    expect(getPlannedSets(8)).toBe(71); // W8 Deload
    expect(getPlannedSets(12)).toBe(71); // W12 Reassess

    // Reported e1RMs & plate labels
    const [bench, squat, deadlift] = wb.dashboard.strengthMilestones;
    expect(bench.reportedE1rm).toBe(214.5);
    expect(bench.plateLabel).toBe('2 plates');
    expect(squat.reportedE1rm).toBe(332.5);
    expect(squat.plateLabel).toBe('3 plates');
    expect(deadlift.reportedE1rm).toBe(309.2);
    expect(deadlift.plateLabel).toBe('3 plates');

    // Timezone-safe Week 0, Week 1 Monday & Week 12 Friday dates
    expect(wb.sessions[0].week).toBe(0);
    expect(wb.sessions[0].dateIso).toBe('2026-12-28');
    expect(wb.sessions[4].dateIso).toBe('2027-01-01');
    expect(wb.sessions[5].dateIso).toBe('2027-01-04');
    expect(wb.sessions[64].dateIso).toBe('2027-03-26');
  });

  it('matches exact ascending-pyramid set weights for W1 and W4 Deload', () => {
    const wb = computeWorkbook(createDefaultTrainingState());
    const getSets = (week: number, exerciseId: string) =>
      wb.exercisePlans
        .find((ep) => ep.week === week && ep.exerciseId === exerciseId)!
        .sets.map((s) => (s.planActive ? s.planLb : null));

    // Week 1 main lifts
    expect(getSets(1, 'bench-press')).toEqual([145, 155, 170, 185]);
    expect(getSets(1, 'deadlift')).toEqual([185, 205, 230, 255]);
    expect(getSets(1, 'back-squat')).toEqual([205, 225, 250, 275]);

    // Week 4 deload (85%, 3 active sets, denominator = ratio[2]!)
    expect(getSets(4, 'bench-press')).toEqual([130, 140, 155, null]);
    expect(getSets(4, 'deadlift')).toEqual([175, 190, 215, null]);
    expect(getSets(4, 'back-squat')).toEqual([195, 210, 235, null]);

    // Check Deload planTopLb values directly
    const w4Bench = wb.exercisePlans.find(
      (ep) => ep.week === 4 && ep.exerciseId === 'bench-press'
    )!;
    expect(w4Bench.planTopLb).toBe(155);
    expect(w4Bench.action).toBe('Deload');
    expect(w4Bench.nextBaseLb).toBe(185);
  });

  it('handles partial logging, Increase, Repeat, Reduce, and Bodyweight actions', () => {
    const state = createDefaultTrainingState();

    // 1. Partial bench press sets -> "Log all sets", nextBase stays 185
    state.setLogs[setLogKey(1, 'bench-press', 1)] = {
      actualLb: 145,
      actualReps: 8,
      rpe: 7,
      notes: '',
    };
    let wb = computeWorkbook(state);
    let w1Bench = wb.exercisePlans.find(
      (e) => e.week === 1 && e.exerciseId === 'bench-press'
    )!;
    expect(w1Bench.action).toBe('Log all sets');
    expect(w1Bench.nextBaseLb).toBe(185);

    // 2. Complete all 4 sets, final set 6 reps (target 5 + 1) @ RPE 8 -> Increase (+5 lb)
    state.setLogs[setLogKey(1, 'bench-press', 2)] = { actualLb: 155, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 3)] = { actualLb: 170, actualReps: 6, rpe: 7.5, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 4)] = { actualLb: 185, actualReps: 6, rpe: 8, notes: '' };
    wb = computeWorkbook(state);
    w1Bench = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    expect(w1Bench.action).toBe('Increase');
    expect(w1Bench.nextBaseLb).toBe(190);
    expect(w1Bench.finalE1rmLb).toBeCloseTo(185 * (1 + 6 / 30), 4);
    expect(wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!.baseTopLb).toBe(190);

    // 3. Week 2 RPE 9 with target+1 reps -> Repeat
    state.setLogs[setLogKey(2, 'bench-press', 1)] = { actualLb: 150, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(2, 'bench-press', 2)] = { actualLb: 160, actualReps: 8, rpe: 7.5, notes: '' };
    state.setLogs[setLogKey(2, 'bench-press', 3)] = { actualLb: 175, actualReps: 6, rpe: 8, notes: '' };
    state.setLogs[setLogKey(2, 'bench-press', 4)] = { actualLb: 190, actualReps: 6, rpe: 9, notes: '' };
    wb = computeWorkbook(state);
    const w2Bench = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!;
    expect(w2Bench.action).toBe('Repeat');
    expect(w2Bench.nextBaseLb).toBe(190);

    // 4. Week 3 RPE 10 -> Reduce by 5% rounded to increment
    state.setLogs[setLogKey(3, 'bench-press', 1)] = { actualLb: 150, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(3, 'bench-press', 2)] = { actualLb: 160, actualReps: 8, rpe: 8, notes: '' };
    state.setLogs[setLogKey(3, 'bench-press', 3)] = { actualLb: 175, actualReps: 6, rpe: 9, notes: '' };
    state.setLogs[setLogKey(3, 'bench-press', 4)] = { actualLb: 190, actualReps: 5, rpe: 10, notes: '' };
    wb = computeWorkbook(state);
    const w3Bench = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'bench-press')!;
    expect(w3Bench.action).toBe('Reduce');
    expect(w3Bench.nextBaseLb).toBe(roundToIncrement(190 * 0.95, 5)); // 180

    // 5. Deload week 4 skips into Week 5 (W5 inherits W3's nextBaseLb = 180)
    state.setLogs[setLogKey(4, 'bench-press', 1)] = { actualLb: 130, actualReps: 8, rpe: 5, notes: '' };
    state.setLogs[setLogKey(4, 'bench-press', 2)] = { actualLb: 140, actualReps: 8, rpe: 5, notes: '' };
    state.setLogs[setLogKey(4, 'bench-press', 3)] = { actualLb: 155, actualReps: 10, rpe: 6, notes: '' };
    wb = computeWorkbook(state);
    const w4Bench = wb.exercisePlans.find((e) => e.week === 4 && e.exerciseId === 'bench-press')!;
    const w5Bench = wb.exercisePlans.find((e) => e.week === 5 && e.exerciseId === 'bench-press')!;
    expect(w4Bench.action).toBe('Deload');
    expect(w4Bench.nextBaseLb).toBe(180);
    expect(w5Bench.baseTopLb).toBe(180);

    // 6. Bodyweight Reverse crunch: Build reps / Reduce reps
    state.setLogs[setLogKey(1, 'reverse-crunch', 1)] = { actualLb: null, actualReps: 12, rpe: 7, notes: '' };
    state.setLogs[setLogKey(1, 'reverse-crunch', 2)] = { actualLb: null, actualReps: 13, rpe: 7, notes: '' };
    wb = computeWorkbook(state);
    const w1Crunch = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'reverse-crunch')!;
    expect(w1Crunch.action).toBe('Build reps');
    expect(w1Crunch.volumeLbReps).toBe(0);
    expect(w1Crunch.nextBaseLb).toBeNull();

    // 7. Blank accessory logged in W1 populates W2 baseTopLb
    state.setLogs[setLogKey(1, 'smith-squat', 1)] = { actualLb: 135, actualReps: 8, rpe: 6, notes: '' };
    state.setLogs[setLogKey(1, 'smith-squat', 2)] = { actualLb: 155, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(1, 'smith-squat', 3)] = { actualLb: 175, actualReps: 7, rpe: 8, notes: '' };
    wb = computeWorkbook(state);
    const w1Smith = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'smith-squat')!;
    const w2Smith = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'smith-squat')!;
    expect(w1Smith.action).toBe('Increase');
    expect(w1Smith.nextBaseLb).toBe(180);
    expect(w2Smith.baseTopLb).toBe(180);
  });

  it('computes Garmin trailing 7d/28d rolling averages and Dashboard latest lookup', () => {
    const state = createDefaultTrainingState();
    state.garminDaily[0] = { rhr: 58, hrv: 45, vo2: 44, sleepH: 7.0, bodyWtLb: 185, fatigue: 3, notes: '' };
    state.garminDaily[2] = { rhr: 54, hrv: 50, vo2: null, sleepH: 8.0, bodyWtLb: null, fatigue: null, notes: '' };
    state.garminDaily[8] = { rhr: 50, hrv: 55, vo2: 45.5, sleepH: 7.5, bodyWtLb: null, fatigue: null, notes: '' };

    const wb = computeWorkbook(state);
    // Day 2: window [0..2], non-null RHR = [58, 54] -> 56.0
    const getG = (di: number) => wb.garminDays.find((d) => d.dayIndex === di)!;
    expect(getG(2).rhr7dAvg).toBe(56);
    // Day 8 (W2 Tue): 7d window [2..8], non-null RHR = [54, 50] -> 52.0; 28d window [0..8] = [58, 54, 50] -> 54.0
    expect(getG(8).rhr7dAvg).toBe(52);
    expect(getG(8).rhr28dAvg).toBe(54);
    // Weekly Metrics W1 Sunday end = day 6 (7d avg of [58, 54] = 56)
    expect(wb.weeklyMetrics.find((m) => m.week === 1)!.rhr7dEnd).toBe(56);
    // Dashboard latest RHR 7d uses last row with non-null RHR (day 8)
    const rhrMilestone = wb.dashboard.recoveryMilestones.find((m) => m.id === 'rhr')!;
    expect(rhrMilestone.latest).toBe(52);
    expect(rhrMilestone.change).toBe(-4);
    const vo2Milestone = wb.dashboard.recoveryMilestones.find((m) => m.id === 'vo2')!;
    expect(vo2Milestone.baseline).toBe(44);
    expect(vo2Milestone.latest).toBe(45.5);
    expect(vo2Milestone.change).toBe(1.5);
    expect(vo2Milestone.target).toBe(46.4);
  });

  it('verifies Treadmill Tests matched settings and baseline HR delta', () => {
    const state = createDefaultTrainingState();
    state.treadmillTests[1] = {
      actualDate: '2027-01-07',
      final5mHr: 148,
      rpe: 5,
      actualSpeed: 3.2,
      actualIncline: 5,
      actualMin: 20,
      notes: '',
    };
    state.treadmillTests[2] = {
      actualDate: '2027-01-14',
      final5mHr: 143,
      rpe: 5,
      actualSpeed: 3.2,
      actualIncline: 5,
      actualMin: 20,
      notes: '',
    };
    state.treadmillTests[4] = {
      actualDate: '2027-01-28',
      final5mHr: 139,
      rpe: 4,
      actualSpeed: 3.5, // mismatched!
      actualIncline: 5,
      actualMin: 20,
      notes: '',
    };
    state.sessionLogs[sessionKey(1, 'Monday')] = {
      actualMin: 30,
      actualMode: 'Elliptical',
      avgHr: 158,
      hardMin: 8,
      status: 'Done',
      notes: '',
    };

    const wb = computeWorkbook(state);
    expect(wb.treadmillTests[0].matchedSettings).toBe('Yes');
    expect(wb.treadmillTests[0].hrVsBaseline).toBe(0);
    expect(wb.treadmillTests[1].matchedSettings).toBe('Yes');
    expect(wb.treadmillTests[1].hrVsBaseline).toBe(-5);
    expect(wb.treadmillTests[2].matchedSettings).toBe('No');
    expect(wb.treadmillTests[2].hrVsBaseline).toBeNull();
    // Dashboard uses only matched tests
    const tm = wb.dashboard.recoveryMilestones.find((m) => m.id === 'treadmill')!;
    expect(tm.baseline).toBe(148);
    expect(tm.latest).toBe(143);
    expect(tm.target).toBe(143);
    expect(tm.change).toBe(-5);
    expect(wb.dashboard.adherence.sessionsDone).toBe(1);
    expect(wb.dashboard.adherence.cardioMinDone).toBe(30);
  });

  it('computes Week 0 Warm-up week without altering Week 1 starting loads', () => {
    const state = createDefaultTrainingState();
    // Log Week 0 bench heavily to confirm it never mutates Week 1 baseTopLb
    state.setLogs[setLogKey(0, 'bench-press', 1)] = { actualLb: 110, actualReps: 10, rpe: 5, notes: '' };
    state.setLogs[setLogKey(0, 'bench-press', 2)] = { actualLb: 130, actualReps: 8, rpe: 5.5, notes: '' };

    const wb = computeWorkbook(state);
    const w0Bench = wb.exercisePlans.find((e) => e.week === 0 && e.exerciseId === 'bench-press')!;
    const w1Bench = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;

    expect(w0Bench.phase).toBe('Warm-up');
    expect(w0Bench.planSets).toBe(2);
    expect(w0Bench.planTopLb).toBe(roundToIncrement(185 * 0.7, 5)); // 130
    expect(w0Bench.action).toBe('Warm-up');
    expect(w0Bench.nextBaseLb).toBe(185);
    expect(w1Bench.baseTopLb).toBe(185);

    const w0Protocol = buildIntervalProtocolForWeek(0, computeHrZones(state.assumptions));
    expect(w0Protocol.id).toBe('w0-warmup');
    expect(w0Protocol.totalMinutes).toBe(20);
  });

  it('switches big lifts into Maintain Mode at 225/315 lb for 5–8 reps and caps progressions', () => {
    const state = createDefaultTrainingState();
    // Bench at 220 x 6 @ RPE 8 -> Increase capped at 225 (not 225+ overshoot)
    state.exerciseConfigs['bench-press'].topLoadLb = 220;
    state.setLogs[setLogKey(1, 'bench-press', 1)] = { actualLb: 170, actualReps: 8, rpe: 6.5, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 2)] = { actualLb: 185, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 3)] = { actualLb: 205, actualReps: 6, rpe: 7.5, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 4)] = { actualLb: 220, actualReps: 6, rpe: 8, notes: '' };

    // Week 2: Bench hits 225 x 5 @ RPE 8 -> Maintain at 225
    state.setLogs[setLogKey(2, 'bench-press', 1)] = { actualLb: 175, actualReps: 8, rpe: 6.5, notes: '' };
    state.setLogs[setLogKey(2, 'bench-press', 2)] = { actualLb: 190, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(2, 'bench-press', 3)] = { actualLb: 205, actualReps: 6, rpe: 7.5, notes: '' };
    state.setLogs[setLogKey(2, 'bench-press', 4)] = { actualLb: 225, actualReps: 5, rpe: 8, notes: '' };

    // Week 3: Bench hits 225 x 8 @ RPE 7.5 -> still Maintain at 225
    state.setLogs[setLogKey(3, 'bench-press', 1)] = { actualLb: 175, actualReps: 8, rpe: 6.5, notes: '' };
    state.setLogs[setLogKey(3, 'bench-press', 2)] = { actualLb: 190, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(3, 'bench-press', 3)] = { actualLb: 205, actualReps: 6, rpe: 7.5, notes: '' };
    state.setLogs[setLogKey(3, 'bench-press', 4)] = { actualLb: 225, actualReps: 8, rpe: 7.5, notes: '' };

    // Week 5: Bench hits 225 x 5 @ RPE 10 -> Reduce (safety guard overrides maintenance)
    state.setLogs[setLogKey(5, 'bench-press', 1)] = { actualLb: 175, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(5, 'bench-press', 2)] = { actualLb: 190, actualReps: 8, rpe: 8, notes: '' };
    state.setLogs[setLogKey(5, 'bench-press', 3)] = { actualLb: 205, actualReps: 6, rpe: 9, notes: '' };
    state.setLogs[setLogKey(5, 'bench-press', 4)] = { actualLb: 225, actualReps: 5, rpe: 10, notes: '' };

    // Squat & Deadlift hit 315 x 6 @ RPE 8 -> Maintain at 315
    state.exerciseConfigs['back-squat'].topLoadLb = 315;
    state.exerciseConfigs['deadlift'].topLoadLb = 315;
    for (const s of [1, 2, 3, 4]) {
      state.setLogs[setLogKey(1, 'back-squat', s)] = {
        actualLb: s === 4 ? 315 : 250,
        actualReps: s === 4 ? 6 : 8,
        rpe: s === 4 ? 8 : 7,
        notes: '',
      };
      state.setLogs[setLogKey(1, 'deadlift', s)] = {
        actualLb: s === 4 ? 315 : 255,
        actualReps: s === 4 ? 6 : 6,
        rpe: s === 4 ? 8 : 7,
        notes: '',
      };
    }

    const wb = computeWorkbook(state);
    const w1Bench = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    const w2Bench = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!;
    const w3Bench = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'bench-press')!;
    const w5Bench = wb.exercisePlans.find((e) => e.week === 5 && e.exerciseId === 'bench-press')!;
    const w1Squat = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'back-squat')!;
    const w1Deadlift = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'deadlift')!;

    expect(w1Bench.action).toBe('Increase');
    expect(w1Bench.nextBaseLb).toBe(225);
    expect(w2Bench.action).toBe('Maintain');
    expect(w2Bench.nextBaseLb).toBe(225);
    expect(w2Bench.inMaintenanceMode).toBe(true);
    expect(w3Bench.action).toBe('Maintain');
    expect(w3Bench.nextBaseLb).toBe(225);
    expect(w5Bench.action).toBe('Reduce');
    expect(w5Bench.nextBaseLb).toBe(roundToIncrement(225 * 0.95, 5));

    expect(w1Squat.action).toBe('Maintain');
    expect(w1Deadlift.action).toBe('Maintain');

    const [benchM, squatM, deadliftM] = wb.dashboard.strengthMilestones;
    expect(benchM.isMaintaining).toBe(true);
    expect(benchM.bestWorkingSetAtGoal).toEqual({ weightLb: 225, reps: 8, rpe: 7.5 });
    expect(squatM.isMaintaining).toBe(true);
    expect(deadliftM.isMaintaining).toBe(true);
  });

  it('resolves exercise variations and custom names across plans and set logs', () => {
    const state = createDefaultTrainingState();
    expect(getVariationsForSlot('incline-db-press').length).toBeGreaterThanOrEqual(4);

    state.exerciseConfigs['incline-db-press'] = {
      ...state.exerciseConfigs['incline-db-press'],
      selectedVariationId: 'incline-machine-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 130,
    };
    state.exerciseConfigs['cable-chest-fly'] = {
      ...state.exerciseConfigs['cable-chest-fly'],
      customVariationName: 'Converging chest press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 120,
    };

    const wb = computeWorkbook(state);
    const inclineEp = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'incline-db-press')!;
    const flyEp = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'cable-chest-fly')!;

    expect(inclineEp.exerciseName).toBe('Incline machine chest press');
    expect(inclineEp.baseExerciseName).toBe('Incline dumbbell press');
    expect(inclineEp.isSwapped).toBe(true);
    expect(inclineEp.sets[0].exerciseName).toBe('Incline machine chest press');

    expect(flyEp.exerciseName).toBe('Converging chest press');
    expect(flyEp.isSwapped).toBe(true);
  });
});

describe('resting HR target', () => {
  const rhrTarget = (patch: Partial<TrainingState['assumptions']>) => {
    const state = createDefaultTrainingState();
    state.assumptions = { ...state.assumptions, ...patch };
    return computeWorkbook(state).dashboard.recoveryMilestones.find((m) => m.id === 'rhr')?.target;
  };

  it('is the editable aspiration while Phase 1 is active', () => {
    expect(rhrTarget({ activeMacroPhase: 1, rhrAspiration: 50 })).toBe(50);
  });

  it('follows phase targets for Phases 2–3 and longTermRhrTarget for Phase 4', () => {
    expect(rhrTarget({ activeMacroPhase: 2, rhrAspiration: 50 })).toBe(49);
    expect(rhrTarget({ activeMacroPhase: 3, rhrAspiration: 50 })).toBe(47);
    expect(rhrTarget({ activeMacroPhase: 4 })).toBe(45);
    expect(rhrTarget({ activeMacroPhase: 4, longTermRhrTarget: 44 })).toBe(44);
  });
});

describe('VO2 max trajectory and Phase 1 Build-week 2nd quality sessions', () => {
  it('computes 4-phase RHR (56→45) and VO2 max (42→52) trajectories with blank or anchored baselines', () => {
    const state = createDefaultTrainingState();
    const blankTraj = buildMacroTrajectoryData(state.assumptions, null, null);
    expect(blankTraj.map((p) => p.targetRhr)).toEqual([56, 52, 49, 47, 45]);
    expect(blankTraj.map((p) => p.targetVo2)).toEqual([42, 45, 47.5, 50.5, 52]);
    expect(blankTraj[0].actualVo2).toBeNull();

    const anchoredTraj = buildMacroTrajectoryData(state.assumptions, 54, 41.5, 40);
    expect(anchoredTraj[0].actualVo2).toBe(40);
    expect(anchoredTraj[1].actualVo2).toBe(41.5);
    expect(anchoredTraj.map((p) => p.targetVo2)).toEqual([
      40,
      getPhaseVo2Target(MACRO_PHASES[0], state.assumptions, 40),
      getPhaseVo2Target(MACRO_PHASES[1], state.assumptions, 40),
      getPhaseVo2Target(MACRO_PHASES[2], state.assumptions, 40),
      52,
    ]);
    expect(anchoredTraj.map((p) => p.targetVo2)).toEqual([40, 43.6, 46.6, 50.2, 52]);

    // Explicit baselineVo2Max overrides fallback
    const explicit = { ...state.assumptions, baselineVo2Max: 44 };
    const explicitTraj = buildMacroTrajectoryData(explicit, null, null);
    expect(explicitTraj[0].actualVo2).toBe(44);
    expect(explicitTraj.map((p) => p.targetVo2)).toEqual([44, 46.4, 48.4, 50.8, 52]);
  });

  it('adds 2nd quality sessions in Build weeks W5–11 while keeping Thursday treadmill tests clean', () => {
    const state = createDefaultTrainingState();
    const wb = computeWorkbook(state);
    const getSession = (week: number, day: string) =>
      wb.sessions.find((s) => s.week === week && s.day === day)!;

    expect(getSession(5, 'Thursday').hrZoneType).toBe('threshold');
    expect(getSession(5, 'Thursday').hrLow).toBe(wb.hrZones.thresholdLow);
    expect(getSession(5, 'Thursday').hrHigh).toBe(wb.hrZones.thresholdHigh);

    // Test weeks shift the 2nd quality session to Friday
    expect(getSession(6, 'Thursday').hrZoneType).toBe('conversational');
    expect(getSession(6, 'Friday').hrZoneType).toBe('threshold');
    expect(getSession(10, 'Thursday').hrZoneType).toBe('conversational');
    expect(getSession(10, 'Friday').hrZoneType).toBe('threshold');

    // W7 & W11 feature VO2 booster intervals on Thursday
    expect(getSession(7, 'Thursday').hrZoneType).toBe('interval');
    expect(getSession(9, 'Thursday').hrZoneType).toBe('threshold');
    expect(getSession(11, 'Thursday').hrZoneType).toBe('interval');

    // Day-aware protocol helper returns distinct protocols while preserving 2-arg calls
    const monW5 = buildIntervalProtocolForWeek(5, wb.hrZones);
    const thuW5 = buildIntervalProtocolForWeek(5, wb.hrZones, 'Thursday');
    const friW6 = buildIntervalProtocolForWeek(6, wb.hrZones, 'Friday');
    const thuW7 = buildIntervalProtocolForWeek(7, wb.hrZones, 'Thursday');
    const thuW9 = buildIntervalProtocolForWeek(9, wb.hrZones, 'Thursday');
    const friW10 = buildIntervalProtocolForWeek(10, wb.hrZones, 'Friday');
    const thuW11 = buildIntervalProtocolForWeek(11, wb.hrZones, 'Thursday');

    expect(monW5.id).toBe('w5-7');
    expect(thuW5.id).toBe('threshold-w5');
    expect(thuW5.totalMinutes).toBe(30);
    expect(friW6.id).toBe('threshold-w6');
    expect(friW6.totalMinutes).toBe(25);
    expect(thuW7.id).toBe('vo2-booster-w7');
    expect(thuW7.totalMinutes).toBe(30);
    expect(thuW9.id).toBe('threshold-w9');
    expect(thuW9.totalMinutes).toBe(35);
    expect(friW10.id).toBe('threshold-w10');
    expect(friW10.totalMinutes).toBe(30);
    expect(thuW11.id).toBe('vo2-booster-w11');
    expect(thuW11.totalMinutes).toBe(35);
  });
});
