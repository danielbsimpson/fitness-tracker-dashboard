import * as XLSX from 'xlsx';
import { MACRO_PHASES, getPhaseRhrRange, getPhaseVo2Target } from '../data/longTermRoadmap';
import { resolveExerciseVariation } from '../data/exerciseVariations';
import { EXERCISE_TEMPLATES, GUIDE_NOTES, GUIDE_STEPS } from '../data/templateData';
import { CALENDAR_DAYS, describeWeek, weekLabel } from './schedule';
import type { ComputedWorkbook, TrainingState } from './types';

function roundOrBlank(val: number | null, digits = 1): number | string {
  if (val === null || !Number.isFinite(val)) return '';
  const f = Math.pow(10, digits);
  return Math.round(val * f) / f;
}

/** Training weeks stay numeric for sorting; vacation and return weeks show their label. */
function weekCell(week: number): number | string {
  return describeWeek(week).kind === 'training' ? week : weekLabel(week);
}

export function exportWorkbookToXlsx(
  state: TrainingState,
  computed: ComputedWorkbook,
  blockMeta?: { id: string; name: string; blockNumber?: number }
): void {
  const wb = buildWorkbookForXlsx(state, computed, blockMeta);
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const slug = blockMeta
    ? `_${blockMeta.name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`
    : '';
  XLSX.writeFile(wb, `Hybrid_Training_12_Weeks${slug}_Export_${dateStr}.xlsx`);
}

export function buildWorkbookForXlsx(
  state: TrainingState,
  computed: ComputedWorkbook,
  blockMeta?: { id: string; name: string; blockNumber?: number }
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const { assumptions } = state;

  // 1. Dashboard
  const dashRows: Array<Array<string | number>> = [
    [
      blockMeta
        ? `12-week hybrid training dashboard — ${blockMeta.name}`
        : '12-week hybrid training dashboard',
    ],
    ['Dashboard'],
    [],
    ['Strength milestone', 'Reported e1RM', 'Best logged e1RM', 'Goal lb', '% of goal'],
    ...computed.dashboard.strengthMilestones.map((m) => [
      m.label,
      roundOrBlank(m.reportedE1rm, 1),
      roundOrBlank(m.bestLoggedE1rm, 1),
      m.goalLb,
      m.pctOfGoal !== null ? `${Math.round(m.pctOfGoal * 100)}%` : '',
    ]),
    [],
    ['Cardio & recovery', 'Baseline', 'Latest recorded', 'Target', 'Change'],
    ...computed.dashboard.recoveryMilestones.map((m) => [
      m.label,
      roundOrBlank(m.baseline, 1),
      roundOrBlank(m.latest, 1),
      roundOrBlank(m.target, 1),
      roundOrBlank(m.change, 1),
    ]),
    [],
    ['Plan adherence', 'Completed', 'Planned', 'Completion'],
    [
      'Sessions',
      computed.dashboard.adherence.sessionsDone,
      computed.dashboard.adherence.sessionsPlanned,
      `${Math.round(computed.dashboard.adherence.sessionsPct * 100)}%`,
    ],
    ['Sessions dropped by break days', computed.dashboard.adherence.sessionsDropped, '', ''],
    [
      'Cardio minutes',
      computed.dashboard.adherence.cardioMinDone,
      computed.dashboard.adherence.cardioMinPlanned,
      `${Math.round(computed.dashboard.adherence.cardioPct * 100)}%`,
    ],
    [
      'Working sets',
      computed.dashboard.adherence.setsDone,
      computed.dashboard.adherence.setsPlanned,
      `${Math.round(computed.dashboard.adherence.setsPct * 100)}%`,
    ],
    [],
    ['Actual charts populate as training is logged. e1RM is an estimate, not a tested maximum.'],
  ];
  const wsDash = XLSX.utils.aoa_to_sheet(dashRows);
  XLSX.utils.book_append_sheet(wb, wsDash, 'Dashboard');

  // 2. Weekly Plan
  const wpRows: Array<Array<string | number>> = [
    [
      'Week',
      'Date',
      'Day',
      'Gym',
      'Training focus',
      'Phase',
      'Planned cardio',
      'Plan min',
      'Intensity',
      'HR low',
      'HR high',
      'Actual min',
      'Actual mode',
      'Avg HR',
      'Hard min',
      'Status',
      'Session notes',
    ],
    ...computed.sessions.map((s) => [
      weekCell(s.week),
      s.dateIso,
      s.calendarDay ?? 'Dropped',
      s.gym,
      s.trainingFocus,
      s.phase,
      s.plannedCardio,
      s.planMin,
      s.intensity,
      s.hrLow,
      s.hrHigh,
      s.actualMin ?? '',
      s.actualMode,
      s.avgHr ?? '',
      s.hardMin ?? '',
      s.status || (s.calendarDay === null ? 'Dropped' : ''),
      s.notes,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wpRows), 'Weekly Plan');

  // 3. Assumptions
  const settingsPairs: Array<[string, string | number]> = [
    ['Week 1 Monday', assumptions.week1Monday],
    ['Age (years)', assumptions.age],
    ['Baseline RHR (bpm)', assumptions.baselineRhr],
    ['Max HR override (bpm)', assumptions.maxHrOverride ?? ''],
    ['Estimated max HR', computed.hrZones.estimatedMaxHr],
    ['Active max HR', computed.hrZones.activeMaxHr],
    ['Aerobic lower HRR', assumptions.aerobicLowerHrr],
    ['Aerobic upper HRR', assumptions.aerobicUpperHrr],
    ['Interval lower % max', assumptions.intervalLowerPctMax],
    ['Interval upper % max', assumptions.intervalUpperPctMax],
    ['Aerobic low (bpm)', computed.hrZones.aerobicLow],
    ['Aerobic high (bpm)', computed.hrZones.aerobicHigh],
    ['Threshold low (bpm)', computed.hrZones.thresholdLow],
    ['Threshold high (bpm)', computed.hrZones.thresholdHigh],
    ['Interval low (bpm)', computed.hrZones.intervalLow],
    ['Interval high (bpm)', computed.hrZones.intervalHigh],
    ['Progression RPE ceiling', assumptions.progressionRpeCeiling],
    ['Reduce load fraction', assumptions.reduceLoadFraction],
    ['Deload load factor', assumptions.deloadLoadFactor],
    ['RHR aspiration (bpm)', assumptions.rhrAspiration],
    ['Baseline VO2 max', assumptions.baselineVo2Max ?? ''],
    ['Treadmill speed (mph)', assumptions.treadmillSpeedMph],
    ['Treadmill incline (%)', assumptions.treadmillInclinePct],
    ['Treadmill test minutes', assumptions.treadmillTestMinutes],
    ['Bench baseline weight', assumptions.benchBaselineWeight],
    ['Bench baseline reps', assumptions.benchBaselineReps],
    ['Squat baseline weight', assumptions.squatBaselineWeight],
    ['Squat baseline reps', assumptions.squatBaselineReps],
    ['Deadlift baseline weight', assumptions.deadliftBaselineWeight],
    ['Deadlift baseline reps', assumptions.deadliftBaselineReps],
    ['Bench goal (lb)', assumptions.benchGoalLb],
    ['Squat goal (lb)', assumptions.squatGoalLb],
    ['Deadlift goal (lb)', assumptions.deadliftGoalLb],
    ['Active macro phase', assumptions.activeMacroPhase],
    ['Warm-up load factor', assumptions.warmupLoadFactor],
    ['Maintenance min reps', assumptions.strengthMaintenanceMinReps],
    ['Maintenance max reps', assumptions.strengthMaintenanceMaxReps],
    ['Long-term RHR target (bpm)', assumptions.longTermRhrTarget],
    ['Long-term VO2 target', assumptions.longTermVo2Target],
    ['Home pulley planning limit (lb)', assumptions.pulleyLimitLb],
    ['No-rack press limit (lb)', assumptions.noRackPressLimitLb],
    ['No-rack squat limit (lb)', assumptions.noRackSquatLimitLb],
    ['Vacation before week', assumptions.vacationWeeks.join(', ')],
    [
      'Break days',
      Object.entries(assumptions.breakDays)
        .map(([week, slots]) => `${week.toUpperCase()}: ${slots.map((s) => CALENDAR_DAYS[s]).join(', ')}`)
        .join(' | '),
    ],
  ];
  const assumRows: Array<Array<string | number>> = [
    [
      'Training setting',
      'Value',
      '',
      'Exercise settings',
      'Load convention',
      'Top load (lb)',
      'Increment (lb)',
      'Ratio 1',
      'Ratio 2',
      'Ratio 3',
      'Ratio 4',
    ],
  ];
  const maxLen = Math.max(settingsPairs.length, EXERCISE_TEMPLATES.length);
  for (let i = 0; i < maxLen; i++) {
    const sp = settingsPairs[i];
    const ex = EXERCISE_TEMPLATES[i];
    const cfg = ex ? state.exerciseConfigs[ex.id] : undefined;
    assumRows.push([
      sp ? sp[0] : '',
      sp ? sp[1] : '',
      '',
      ex ? resolveExerciseVariation(ex, cfg).name : '',
      cfg ? cfg.loadMode : '',
      cfg?.topLoadLb ?? '',
      cfg?.incrementLb ?? '',
      cfg?.ratios[0] ?? '',
      cfg?.ratios[1] ?? '',
      cfg?.ratios[2] ?? '',
      cfg?.ratios[3] ?? '',
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(assumRows), 'Assumptions');

  // 4. Exercise Plan
  const epRows: Array<Array<string | number>> = [
    [
      'Week',
      'Date',
      'Phase',
      'Exercise',
      'Category',
      'Load mode',
      'Plan sets',
      'Added sets',
      'Base top lb',
      'Plan top lb',
      'Completed sets',
      'Final lb',
      'Final reps',
      'Final RPE',
      'Volume lb-reps',
      'Final e1RM lb',
      'Action',
      'Next base lb',
      'Target final reps',
      'Next target reps',
      'Planned target',
      'Increase threshold',
      'Next regular target',
      'Decision reason',
      'Set range',
      'Notes',
    ],
    ...computed.exercisePlans.map((ep) => [
      weekCell(ep.week),
      ep.dateIso,
      ep.phase,
      ep.exerciseName,
      ep.category,
      ep.loadMode,
      ep.planSets,
      ep.addedSets,
      roundOrBlank(ep.baseTopLb, 1),
      roundOrBlank(ep.planTopLb, 1),
      ep.completedSets,
      roundOrBlank(ep.finalLb, 1),
      ep.finalReps ?? '',
      ep.finalRpe ?? '',
      roundOrBlank(ep.volumeLbReps, 1),
      roundOrBlank(ep.finalE1rmLb, 1),
      ep.action,
      roundOrBlank(ep.nextBaseLb, 1),
      ep.targetFinalReps,
      ep.nextTargetFinalReps,
      ep.plannedTargetLabel,
      ep.increaseThresholdLabel ?? '',
      ep.nextRegularTarget
        ? `${ep.nextRegularTarget.weekLabel ? `${ep.nextRegularTarget.weekLabel}: ` : ''}${ep.nextRegularTarget.label}`
        : '',
      ep.decisionReason,
      ep.setRangeLabel,
      ep.notes,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(epRows), 'Exercise Plan');

  // 5. Set Log
  const slRows: Array<Array<string | number>> = [
    [
      'Week',
      'Date',
      'Session',
      'Exercise',
      'Set',
      'Plan active',
      'Plan lb',
      'Plan reps',
      'Actual lb',
      'Actual reps',
      'RPE',
      'Set logged',
      'Volume lb-reps',
      'e1RM lb',
      'Load mode',
      'Set status',
      'Notes',
    ],
    ...computed.setLogs.map((sl) => [
      weekCell(sl.week),
      sl.dateIso,
      sl.calendarDay ?? 'Dropped',
      sl.exerciseName,
      sl.setNumber,
      sl.isAdded ? 'Added' : sl.planActive ? 'Yes' : 'No',
      roundOrBlank(sl.planLb, 1),
      sl.planReps ?? '',
      roundOrBlank(sl.actualLb, 1),
      sl.actualReps ?? '',
      sl.rpe ?? '',
      sl.isLogged ? 'Yes' : '',
      roundOrBlank(sl.volumeLbReps, 1),
      roundOrBlank(sl.e1rmLb, 1),
      sl.loadMode,
      sl.status,
      sl.notes,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(slRows), 'Set Log');

  // 6. Garmin Daily
  const gRows: Array<Array<string | number>> = [
    [
      'Date',
      'Week',
      'RHR bpm',
      'HRV ms',
      'VO2 ml/kg/min',
      'Sleep h',
      'Body wt lb',
      'Fatigue 1-5',
      'RHR 7d avg',
      'RHR 28d avg',
      'HRV 7d avg',
      'HRV 28d avg',
      'Sleep 7d avg',
      'Sleep 28d avg',
      'VO2 7d avg',
      'Notes',
    ],
    ...computed.garminDays.map((g) => [
      g.dateIso,
      weekCell(g.week),
      g.rhr ?? '',
      g.hrv ?? '',
      g.vo2 ?? '',
      g.sleepH ?? '',
      g.bodyWtLb ?? '',
      g.fatigue ?? '',
      roundOrBlank(g.rhr7dAvg, 1),
      roundOrBlank(g.rhr28dAvg, 1),
      roundOrBlank(g.hrv7dAvg, 1),
      roundOrBlank(g.hrv28dAvg, 1),
      roundOrBlank(g.sleep7dAvg, 1),
      roundOrBlank(g.sleep28dAvg, 1),
      roundOrBlank(g.vo27dAvg, 1),
      g.notes,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(gRows), 'Garmin Daily');

  // 7. Treadmill Tests
  const ttRows: Array<Array<string | number>> = [
    [
      'Week',
      'Planned date',
      'Actual date',
      'Speed mph',
      'Incline %',
      'Duration min',
      'Final 5m HR',
      'RPE',
      'Matched settings?',
      'HR vs baseline',
      'Actual speed',
      'Actual incline',
      'Actual min',
      'Notes',
    ],
    ...computed.treadmillTests.map((t) => [
      t.week,
      t.plannedDateIso,
      t.actualDate,
      t.speedMph,
      t.inclinePct,
      t.durationMin,
      t.final5mHr ?? '',
      t.rpe ?? '',
      t.matchedSettings,
      t.hrVsBaseline ?? '',
      t.actualSpeed ?? '',
      t.actualIncline ?? '',
      t.actualMin ?? '',
      t.notes,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ttRows), 'Treadmill Tests');

  // 8. Weekly Metrics
  const wmRows: Array<Array<string | number>> = [
    [
      'Week',
      'Week start',
      'Phase',
      'Sessions done',
      'Sessions dropped',
      'Plan min',
      'Actual min',
      'Planned sets',
      'Logged sets',
      'Volume lb-reps',
      'Bench e1RM',
      'Squat e1RM',
      'Deadlift e1RM',
      'RHR mean',
      'RHR 7d end',
      'RHR 28d end',
      'HRV mean',
      'Sleep h avg',
      'VO2 mean',
      'Test HR',
      'Cardio completion',
    ],
    ...computed.weeklyMetrics.map((w) => [
      weekCell(w.week),
      w.weekStartIso,
      w.phase,
      w.sessionsDone,
      w.sessionsDropped,
      w.planMin,
      w.actualMin ?? '',
      w.plannedSets,
      w.loggedSets,
      roundOrBlank(w.volumeLbReps, 1),
      roundOrBlank(w.benchE1rm, 1),
      roundOrBlank(w.squatE1rm, 1),
      roundOrBlank(w.deadliftE1rm, 1),
      roundOrBlank(w.rhrMean, 1),
      roundOrBlank(w.rhr7dEnd, 1),
      roundOrBlank(w.rhr28dEnd, 1),
      roundOrBlank(w.hrvMean, 1),
      roundOrBlank(w.sleepHAvg, 1),
      roundOrBlank(w.vo2Mean, 1),
      roundOrBlank(w.testHr, 1),
      w.cardioCompletion !== null ? `${Math.round(w.cardioCompletion * 100)}%` : '',
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wmRows), 'Weekly Metrics');

  // 9. START.HERE
  const guideRows: Array<Array<string>> = [
    ['Step', 'Instructions'],
    ...GUIDE_STEPS.map((g) => [g.step, g.detail]),
    ...GUIDE_NOTES.map((n) => [n.title, n.body]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guideRows), 'START.HERE');

  // 10. 4-Phase Roadmap
  const vo2Baseline =
    computed.dashboard.recoveryMilestones.find((m) => m.id === 'vo2')?.baseline ??
    assumptions.baselineVo2Max;
  const roadmapRows: Array<Array<string | number>> = [
    [
      'Phase',
      'Name',
      'Weeks',
      'RHR Start (bpm)',
      'RHR Target (bpm)',
      'VO2 Target (ml/kg/min)',
      'VO2 Target Delta',
      'Treadmill Delta',
      'Weekly Cardio',
      'Strength Strategy',
      'Maintenance Rule',
      'Graduation Criteria',
    ],
    ...MACRO_PHASES.map((p) => {
      const rhr = getPhaseRhrRange(p, assumptions);
      return [
        `Phase ${p.phaseNumber}`,
        p.name,
        p.weeksRange,
        rhr.startBpm,
        rhr.targetBpm,
        getPhaseVo2Target(p, assumptions, vo2Baseline),
        p.vo2DeltaLabel,
        p.treadmillTargetDelta,
        p.weeklyCardioRange,
        p.strengthStrategy,
        p.maintenanceRule,
        p.graduationCriteria.join(' | '),
      ];
    }),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(roadmapRows), '4-Phase Roadmap');
  return wb;
}
