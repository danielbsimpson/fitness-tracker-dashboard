import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, setLogKey } from '../calculations';
import { clearTargetOverride, setTargetOverride } from '../targetOverrides';
import type { TrainingState } from '../types';
import { plan } from './helpers';

describe('offline recovery context and high-fatigue review on Today (#26)', () => {
  it('computes dated recovery comparisons against rolling averages and baseline RHR, flagging stale and missing readings', () => {
    const state: TrainingState = createDefaultTrainingState();
    // Week 1 Monday is dayIndex 0; Week 1 Tuesday (bench day) is dayIndex 1
    // Log RHR/HRV/Sleep 4 days before Tuesday (dayIndex -3) -> stale (daysAgo: 4)
    state.garminDaily[-3] = {
      rhr: 63,
      hrv: 58,
      vo2: null,
      sleepH: 7.5,
      bodyWtLb: null,
      fatigue: null,
      notes: '',
    };
    // Log only RHR on dayIndex 1 (today) -> compares against baselineRhr (67) since only 2 RHR readings total?
    // Wait: with 2 readings (63, 65), 28d avg is 64; let's verify single-reading fallback separately!
    const singleRhrState = createDefaultTrainingState();
    singleRhrState.garminDaily[1] = {
      rhr: 65,
      hrv: null,
      vo2: null,
      sleepH: null,
      bodyWtLb: null,
      fatigue: null,
      notes: '',
    };
    const wbSingle = computeWorkbook(singleRhrState);
    const tueSingle = wbSingle.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(tueSingle.recovery.dayIndex).toBe(1);
    expect(tueSingle.recovery.rhr.value).toBe(65);
    expect(tueSingle.recovery.rhr.daysAgo).toBe(0);
    expect(tueSingle.recovery.rhr.isStale).toBe(false);
    expect(tueSingle.recovery.rhr.baseline).toBe(singleRhrState.assumptions.baselineRhr);
    expect(tueSingle.recovery.rhr.delta).toBe(65 - singleRhrState.assumptions.baselineRhr);
    expect(tueSingle.recovery.sleep.value).toBeNull();
    expect(tueSingle.recovery.hrv.value).toBeNull();
    expect(tueSingle.recovery.isHighFatigue).toBe(false);
    expect(tueSingle.recovery.suggestedAdjustments).toEqual([]);

    // Stale reading check (dayIndex -3 vs dayIndex 1 -> 4 days ago, isStale: true)
    const wbStale = computeWorkbook(state);
    const tueStale = wbStale.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(tueStale.recovery.sleep.value).toBe(7.5);
    expect(tueStale.recovery.sleep.daysAgo).toBe(4);
    expect(tueStale.recovery.sleep.isStale).toBe(true);
    expect(tueStale.recovery.hrv.value).toBe(58);
    expect(tueStale.recovery.hrv.daysAgo).toBe(4);
    expect(tueStale.recovery.hrv.isStale).toBe(true);

    // Multi-day history uses 28d rolling avg baseline
    state.garminDaily[0] = {
      rhr: 65,
      hrv: 50,
      vo2: null,
      sleepH: 6.5,
      bodyWtLb: null,
      fatigue: null,
      notes: '',
    };
    state.garminDaily[1] = {
      rhr: 67,
      hrv: 46,
      vo2: null,
      sleepH: 5.5,
      bodyWtLb: null,
      fatigue: null,
      notes: '',
    };
    const wbMulti = computeWorkbook(state);
    const tueMulti = wbMulti.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(tueMulti.recovery.sleep.daysAgo).toBe(0);
    expect(tueMulti.recovery.sleep.isStale).toBe(false);
    expect(tueMulti.recovery.sleep.baseline).toBeCloseTo((7.5 + 6.5 + 5.5) / 3, 5);
    expect(tueMulti.recovery.sleep.delta).toBeCloseTo(5.5 - (7.5 + 6.5 + 5.5) / 3, 5);
    expect(tueMulti.recovery.hrv.baseline).toBeCloseTo((58 + 50 + 46) / 3, 5);
    expect(tueMulti.recovery.rhr.baseline).toBeCloseTo((63 + 65 + 67) / 3, 5);
  });

  it('triggers high-fatigue review ONLY for same-day manual fatigue 4–5 and never alters prescriptions silently', () => {
    const state = createDefaultTrainingState();
    // Stale fatigue 5 logged yesterday (dayIndex 0) -> must NOT trigger on Tuesday (dayIndex 1)
    state.garminDaily[0] = {
      rhr: null,
      hrv: null,
      vo2: null,
      sleepH: null,
      bodyWtLb: null,
      fatigue: 5,
      notes: '',
    };
    const wbYesterday = computeWorkbook(state);
    const tueYesterday = wbYesterday.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(tueYesterday.recovery.todayFatigue).toBeNull();
    expect(tueYesterday.recovery.latestFatigue).toMatchObject({
      value: 5,
      daysAgo: 1,
      isStale: false,
    });
    expect(tueYesterday.recovery.isHighFatigue).toBe(false);
    expect(tueYesterday.recovery.suggestedAdjustments).toEqual([]);

    // Same-day fatigue 4 on Tuesday (dayIndex 1) -> triggers review, leaves bench planTopLb unchanged!
    state.garminDaily[1] = {
      rhr: 70,
      hrv: 40,
      vo2: null,
      sleepH: 5.5,
      bodyWtLb: null,
      fatigue: 4,
      notes: '',
    };
    const wbHigh = computeWorkbook(state);
    const tueHigh = wbHigh.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(tueHigh.recovery.todayFatigue).toBe(4);
    expect(tueHigh.recovery.isHighFatigue).toBe(true);
    expect(tueHigh.recovery.suggestedAdjustments.length).toBeGreaterThan(0);

    const benchPlan = plan(state, 1, 'bench-press');
    expect(benchPlan.planTopLb).toBe(185);
    expect(benchPlan.isTargetOverridden).toBe(false);

    const benchOpt = tueHigh.recovery.suggestedAdjustments.find(
      (a) => a.exerciseId === 'bench-press'
    )!;
    expect(benchOpt.suggestedOverride).toEqual({ loadLb: 175, reps: 5 });
    expect(benchOpt.isAlreadyApplied).toBe(false);

    // Accepting the suggested adjustment applies it via target override and marks isAlreadyApplied
    const accepted = setTargetOverride(
      state,
      1,
      'Tuesday',
      'bench-press',
      benchOpt.suggestedOverride
    );
    expect(plan(accepted, 1, 'bench-press').planTopLb).toBe(175);
    const tueAccepted = computeWorkbook(accepted).sessions.find(
      (s) => s.week === 1 && s.day === 'Tuesday'
    )!;
    expect(
      tueAccepted.recovery.suggestedAdjustments.find((a) => a.exerciseId === 'bench-press')
        ?.isAlreadyApplied
    ).toBe(true);

    // Resetting restores calculated target
    const reset = clearTargetOverride(accepted, 1, 'Tuesday', 'bench-press');
    expect(plan(reset, 1, 'bench-press').planTopLb).toBe(185);
    expect(plan(reset, 1, 'bench-press').isTargetOverridden).toBe(false);

    // Already-started exercises are excluded from suggested adjustments
    const started = {
      ...state,
      setLogs: {
        ...state.setLogs,
        [setLogKey(1, 'bench-press', 1)]: {
          actualLb: 145,
          actualReps: 8,
          rpe: 7,
          rpeSource: 'confirmed' as const,
          notes: '',
        },
      },
    };
    const tueStarted = computeWorkbook(started).sessions.find(
      (s) => s.week === 1 && s.day === 'Tuesday'
    )!;
    expect(
      tueStarted.recovery.suggestedAdjustments.some((a) => a.exerciseId === 'bench-press')
    ).toBe(false);
  });

  it('tracks VO2 max baseline delta with a 14-day staleness window', () => {
    const state = createDefaultTrainingState();
    // Week 0 Monday is dayIndex -7; Week 1 Tuesday is dayIndex 1 (8 days later -> NOT stale for VO2)
    state.garminDaily[-7] = {
      rhr: null,
      hrv: null,
      vo2: 47.0,
      sleepH: null,
      bodyWtLb: null,
      fatigue: null,
      notes: '',
    };
    const wbFresh = computeWorkbook(state);
    const w1Tue = wbFresh.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(w1Tue.recovery.vo2.value).toBe(47.0);
    expect(w1Tue.recovery.vo2.daysAgo).toBe(8);
    expect(w1Tue.recovery.vo2.isStale).toBe(false);
    expect(w1Tue.recovery.vo2.baseline).toBeNull();
    expect(w1Tue.recovery.vo2.delta).toBeNull();

    // Week 3 Tuesday is dayIndex 15 (22 days later -> STALE for VO2)
    const w3Tue = wbFresh.sessions.find((s) => s.week === 3 && s.day === 'Tuesday')!;
    expect(w3Tue.recovery.vo2.daysAgo).toBe(22);
    expect(w3Tue.recovery.vo2.isStale).toBe(true);

    // Second VO2 reading anchors baseline to earliest logged reading (47.0)
    state.garminDaily[1] = {
      rhr: null,
      hrv: null,
      vo2: 48.5,
      sleepH: null,
      bodyWtLb: null,
      fatigue: null,
      notes: '',
    };
    const wbDelta = computeWorkbook(state);
    const w1TueDelta = wbDelta.sessions.find((s) => s.week === 1 && s.day === 'Tuesday')!;
    expect(w1TueDelta.recovery.vo2.value).toBe(48.5);
    expect(w1TueDelta.recovery.vo2.baseline).toBe(47.0);
    expect(w1TueDelta.recovery.vo2.delta).toBe(1.5);
    expect(w1TueDelta.recovery.vo2.isStale).toBe(false);
  });
});
