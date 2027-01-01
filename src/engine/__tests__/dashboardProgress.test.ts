import { describe, expect, it } from 'vitest';
import { createSampleTrainingState } from '../../data/sampleData';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook } from '../calculations';
import {
  computeGoalProgressBars,
  computeTimeHorizonProgress,
} from '../dashboardProgress';
import { markVacationWeek, vacationWeekId } from '../schedule';

describe('dashboard progress horizons and goal bars', () => {
  it('handles blank workbook in Week 0 with zero NaN and null-safe goal states', () => {
    const state = createDefaultTrainingState();
    const computed = computeWorkbook(state);

    const horizon = computeTimeHorizonProgress(computed, state.assumptions, 0);
    expect(horizon.focusWeekInfo.weekId).toBe(0);
    expect(horizon.week.adherence.sessionsPlanned).toBe(5);
    expect(horizon.week.adherence.sessionsDone).toBe(0);
    expect(horizon.week.adherence.overallPct).toBe(0);

    // Month 1 includes W0 when inspecting Week 0
    expect(horizon.month.monthNumber).toBe(1);
    expect(horizon.month.minTrainingWeek).toBe(0);
    expect(horizon.month.maxTrainingWeek).toBe(4);
    expect(horizon.month.adherence.sessionsPlanned).toBe(25);

    // Full Phase spans W0–W12 (65 sessions)
    expect(horizon.phase.adherence.sessionsPlanned).toBe(65);
    expect(horizon.phase.weeksCompleted).toBe(0);
    expect(horizon.phase.totalTrainingWeeks).toBe(13);

    const goals = computeGoalProgressBars(computed, state.assumptions);
    expect(goals.vo2.hasData).toBe(false);
    expect(goals.vo2.phasePct).toBe(0);
    expect(goals.vo2.longTermPct).toBe(0);
    expect(goals.rhr.hasData).toBe(false);
    expect(goals.rhr.phasePct).toBe(0);
    expect(goals.rhr.longTermPct).toBe(0);
    expect(goals.treadmill.hasData).toBe(false);
    expect(goals.treadmill.phasePct).toBe(0);
    expect(goals.treadmill.target).toBeNull();
    expect(goals.strength.maintainingCount).toBe(0);
    expect(goals.strength.items.every((item) => item.loggedPct === 0)).toBe(true);
    expect(goals.strength.items.every((item) => item.reportedPct > 0)).toBe(true);
  });

  it('computes Week, Month, and Phase progress accurately on sample data (Weeks 0–4)', () => {
    const state = createSampleTrainingState();
    const computed = computeWorkbook(state);

    const horizon = computeTimeHorizonProgress(computed, state.assumptions, 3);
    expect(horizon.focusWeekInfo.weekId).toBe(3);
    expect(horizon.week.adherence.sessionsDone).toBe(5);
    expect(horizon.week.adherence.sessionsPlanned).toBe(5);
    expect(horizon.week.adherence.overallPct).toBe(1);

    // Month 1 for Week 3 spans W1–W4 (20 sessions, all done)
    expect(horizon.month.monthNumber).toBe(1);
    expect(horizon.month.minTrainingWeek).toBe(1);
    expect(horizon.month.maxTrainingWeek).toBe(4);
    expect(horizon.month.adherence.sessionsDone).toBe(20);
    expect(horizon.month.adherence.sessionsPlanned).toBe(20);
    expect(horizon.month.adherence.overallPct).toBe(1);

    // Phase 1 spans W0–W12 (25/65 sessions done, 5 completed weeks)
    expect(horizon.phase.adherence.sessionsDone).toBe(25);
    expect(horizon.phase.adherence.sessionsPlanned).toBe(65);
    expect(horizon.phase.weeksCompleted).toBe(5);
    expect(horizon.phase.totalTrainingWeeks).toBe(13);

    // Sample data: VO2 42 → 44 (phase target 45 = 66.7%, long-term 52 = 20%)
    const goals = computeGoalProgressBars(computed, state.assumptions);
    expect(goals.vo2.hasData).toBe(true);
    expect(goals.vo2.latest).toBe(44);
    expect(goals.vo2.phaseTarget).toBe(45);
    expect(goals.vo2.phasePct).toBeCloseTo((2 / 3) * 100, 1);
    expect(goals.vo2.longTermPct).toBeCloseTo(20, 1);

    // Treadmill W1=147, W4=142 -> 5 bpm drop = 100% of Phase 1 target (-5 bpm)
    expect(goals.treadmill.hasData).toBe(true);
    expect(goals.treadmill.target).toBe(142);
    expect(goals.treadmill.phasePct).toBe(100);

    // RHR latest 7d mean dropped from 56 toward 52 (and 45 long-term)
    expect(goals.rhr.hasData).toBe(true);
    expect(goals.rhr.phasePct).toBeGreaterThan(0);
    expect(goals.rhr.phasePct).toBeLessThanOrEqual(100);
    expect(goals.rhr.longTermPct).toBeGreaterThan(0);
  });

  it('slices Month 2 (W5–W8) and Month 3 (W9–W12) with quality VO2/Threshold counts', () => {
    const state = createDefaultTrainingState();
    const computed = computeWorkbook(state);

    const w1 = computeTimeHorizonProgress(computed, state.assumptions, 1);
    expect(w1.week.adherence.qualitySessionsPlanned).toBe(1);

    const w5 = computeTimeHorizonProgress(computed, state.assumptions, 5);
    expect(w5.month.monthNumber).toBe(2);
    expect(w5.month.sublabel).toBe('W5–W8');
    expect(w5.week.adherence.qualitySessionsPlanned).toBe(2);

    const w8 = computeTimeHorizonProgress(computed, state.assumptions, 8);
    expect(w8.month.monthNumber).toBe(2);
    expect(w8.week.adherence.qualitySessionsPlanned).toBe(1);

    const w9 = computeTimeHorizonProgress(computed, state.assumptions, 9);
    expect(w9.month.monthNumber).toBe(3);
    expect(w9.month.sublabel).toBe('W9–W12');
    expect(w9.week.adherence.qualitySessionsPlanned).toBe(2);
  });

  it('marks vacation weeks properly in weekStrip and includes return weeks in month/phase counts', () => {
    const state = markVacationWeek(createDefaultTrainingState(), 5);
    const computed = computeWorkbook(state);

    const horizon = computeTimeHorizonProgress(computed, state.assumptions, vacationWeekId(5));
    expect(horizon.focusWeekInfo.kind).toBe('vacation');
    expect(horizon.week.adherence.sessionsPlanned).toBe(0);
    expect(horizon.week.adherence.overallPct).toBe(0);

    const vacItem = horizon.phase.weekStrip.find((item) => item.weekId === vacationWeekId(5));
    expect(vacItem?.status).toBe('vacation');
    expect(horizon.phase.totalTrainingWeeks).toBe(14); // 13 training + 1 return week
    expect(horizon.month.monthNumber).toBe(2);
    expect(horizon.month.adherence.sessionsPlanned).toBe(23); // W5–W8 plus three return workouts
  });

  it('clamps regressed values to 0% and exceeded values to 100%', () => {
    const state = createDefaultTrainingState();
    state.assumptions.baselineRhr = 56;
    state.assumptions.rhrAspiration = 52;
    state.assumptions.longTermRhrTarget = 45;
    state.assumptions.baselineVo2Max = 42;
    state.assumptions.longTermVo2Target = 52;
    // Regression: RHR went UP (60 > 56), VO2 went DOWN (40 < 42)
    state.garminDaily[0] = {
      rhr: 60,
      hrv: 40,
      vo2: 40,
      sleepH: 6,
      bodyWtLb: null,
      fatigue: 3,
      notes: '',
    };
    const regressed = computeGoalProgressBars(computeWorkbook(state), state.assumptions);
    expect(regressed.rhr.phasePct).toBe(0);
    expect(regressed.rhr.longTermPct).toBe(0);
    expect(regressed.vo2.phasePct).toBe(0);
    expect(regressed.vo2.longTermPct).toBe(0);

    // Exceeded: RHR 43 (<= 45), VO2 55 (>= 52)
    state.garminDaily[1] = {
      rhr: 43,
      hrv: 65,
      vo2: 55,
      sleepH: 8.5,
      bodyWtLb: null,
      fatigue: 1,
      notes: '',
    };
    // Make 7d avg <= 45 by only keeping day 1 in window? Day 0 is 60 so use day 10.
    delete state.garminDaily[0];
    const exceeded = computeGoalProgressBars(computeWorkbook(state), state.assumptions);
    expect(exceeded.rhr.phasePct).toBe(100);
    expect(exceeded.rhr.longTermPct).toBe(100);
    expect(exceeded.vo2.phasePct).toBe(100);
    expect(exceeded.vo2.longTermPct).toBe(100);
  });
});
