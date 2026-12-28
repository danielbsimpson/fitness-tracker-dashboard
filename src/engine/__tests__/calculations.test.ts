import { describe, expect, it } from 'vitest';
import {
  computeWorkbook,
  roundToIncrement,
  setLogKey,
  sessionKey,
} from '../calculations';
import { createDefaultTrainingState } from '../../data/templateData';

describe('Hybrid Training 12-week workbook Excel parity', () => {
  it('matches default blank workbook totals, HR zones, and reported e1RMs', () => {
    const state = createDefaultTrainingState();
    const wb = computeWorkbook(state);

    // HR zones (Age 37, Baseline RHR 67)
    expect(wb.hrZones.estimatedMaxHr).toBe(182);
    expect(wb.hrZones.activeMaxHr).toBe(182);
    expect(wb.hrZones.aerobicLow).toBe(136);
    expect(wb.hrZones.aerobicHigh).toBe(148);
    expect(wb.hrZones.intervalLow).toBe(164);
    expect(wb.hrZones.intervalHigh).toBe(173);

    // Total counts
    expect(wb.sessions).toHaveLength(60);
    expect(wb.exercisePlans).toHaveLength(348); // 29 exercises * 12 weeks
    expect(wb.garminDays).toHaveLength(84);
    expect(wb.treadmillTests).toHaveLength(7);
    expect(wb.weeklyMetrics).toHaveLength(12);

    // Adherence planned totals
    expect(wb.dashboard.adherence.sessionsPlanned).toBe(60);
    expect(wb.dashboard.adherence.cardioMinPlanned).toBe(1505);
    expect(wb.dashboard.adherence.setsPlanned).toBe(1022);
    expect(wb.dashboard.adherence.sessionsDone).toBe(0);

    // Per-week planned working sets match Excel
    expect(wb.weeklyMetrics[0].plannedSets).toBe(80); // W1 Intro
    expect(wb.weeklyMetrics[1].plannedSets).toBe(80); // W2 Intro
    expect(wb.weeklyMetrics[2].plannedSets).toBe(97); // W3 Build
    expect(wb.weeklyMetrics[3].plannedSets).toBe(61); // W4 Deload
    expect(wb.weeklyMetrics[7].plannedSets).toBe(61); // W8 Deload
    expect(wb.weeklyMetrics[11].plannedSets).toBe(61); // W12 Reassess

    // Reported e1RMs
    const [bench, squat, deadlift] = wb.dashboard.strengthMilestones;
    expect(bench.reportedE1rm).toBe(214.5);
    expect(squat.reportedE1rm).toBe(332.5);
    expect(deadlift.reportedE1rm).toBe(309.2);

    // Timezone-safe Week 1 Monday & Week 12 Friday dates
    expect(wb.sessions[0].dateIso).toBe('2027-01-04');
    expect(wb.sessions[59].dateIso).toBe('2027-03-26');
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
    state.garminDaily[0] = { rhr: 68, hrv: 45, vo2: 44, sleepH: 7.0, bodyWtLb: 185, fatigue: 3, notes: '' };
    state.garminDaily[2] = { rhr: 64, hrv: 50, vo2: null, sleepH: 8.0, bodyWtLb: null, fatigue: null, notes: '' };
    state.garminDaily[8] = { rhr: 60, hrv: 55, vo2: 45.5, sleepH: 7.5, bodyWtLb: null, fatigue: null, notes: '' };

    const wb = computeWorkbook(state);
    // Day 2: window [0..2], non-null RHR = [68, 64] -> 66.0
    expect(wb.garminDays[2].rhr7dAvg).toBe(66);
    // Day 8 (W2 Tue): 7d window [2..8], non-null RHR = [64, 60] -> 62.0; 28d window [0..8] = [68, 64, 60] -> 64.0
    expect(wb.garminDays[8].rhr7dAvg).toBe(62);
    expect(wb.garminDays[8].rhr28dAvg).toBe(64);
    // Weekly Metrics W1 Sunday end = day 6 (7d avg of [68, 64] = 66)
    expect(wb.weeklyMetrics[0].rhr7dEnd).toBe(66);
    // Dashboard latest RHR 7d uses last row with non-null RHR (day 8)
    const rhrMilestone = wb.dashboard.recoveryMilestones.find((m) => m.id === 'rhr')!;
    expect(rhrMilestone.latest).toBe(62);
    expect(rhrMilestone.change).toBe(-5);
    const vo2Milestone = wb.dashboard.recoveryMilestones.find((m) => m.id === 'vo2')!;
    expect(vo2Milestone.latest).toBe(45.5);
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
    expect(tm.change).toBe(-5);
    expect(wb.dashboard.adherence.sessionsDone).toBe(1);
    expect(wb.dashboard.adherence.cardioMinDone).toBe(30);
  });
});
