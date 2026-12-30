import type { GlobalAssumptions, MacroPhaseBlueprint } from '../engine/types';

export const MACRO_PHASES: MacroPhaseBlueprint[] = [
  {
    phaseNumber: 1,
    name: 'VO2 Foundation & Strength Drive',
    subtitle: 'Ramp VO2 & threshold work to 2×/wk on a Zone 2 base while driving big lifts to 2/3-plate standards',
    focusSummary: 'Build to 2×/wk VO2 & threshold sessions plus Zone 2. Drive the big lifts toward goal.',
    weeksRange: 'Weeks 0–12',
    rhrStartBpm: 56,
    rhrTargetBpm: 52,
    vo2DeltaLabel: '+2.5–4 ml/kg/min',
    vo2TargetOffset: 3,
    vo2DefaultTarget: 45,
    treadmillTargetDelta: '−5 to −8 bpm',
    weeklyCardioRange: '100–165 min/wk',
    cardioSplit: [
      { label: 'Zone 2', pct: 50, color: '#22D3EE' },
      { label: 'VO2 Max', pct: 25, color: '#FB7185' },
      { label: 'Threshold', pct: 15, color: '#FBBF24' },
      { label: 'Recovery', pct: 10, color: '#A3E635' },
    ],
    cardioProtocol: [
      'Week 0 warm-up primer (80 min easy + 2×1m pickups) to rehearse HR zones',
      'Monday VO2 intervals progressing 4×2m → 4×3m → 4×4m @ 90–95% Max HR',
      'Build weeks (W5–11) add a 2nd quality session: 2×8–10m threshold (@ 82–88% Max HR) building to 4×2m/4×3m VO2 boosters (Friday on Thursday test weeks)',
      'Conversational Zone 2 sessions (Muay Thai + elliptical/bike/treadmill) + biweekly matched treadmill test (3.2 mph / 5% incline / 20 min)',
    ],
    strengthStrategy:
      'Drive Barbell Bench toward 225 lb (2 plates), Back Squat toward 315 lb (3 plates), and Deadlift toward 315 lb (3 plates) with ascending 4-set pyramids.',
    maintenanceRule:
      'Once any big lift hits target weight for 5–8 clean reps (RPE ≤ 9.5), hold that weight and shift excess recovery energy into aerobic volume.',
    graduationCriteria: [
      '7-day Resting HR trending ≤ 52 bpm',
      'VO2 max up +2.5–4 ml/kg/min from Garmin baseline',
      'Completing 4×4m VO2 + 2nd weekly threshold/VO2 session without excessive fatigue',
      'Matched treadmill final-5m HR down ≥ 5 bpm vs Week 1 & main lifts nearing 225 / 315 / 315 lb',
    ],
  },
  {
    phaseNumber: 2,
    name: 'VO2 Max Expansion & Threshold Engine',
    subtitle: '2× weekly VO2 & lactate-threshold work atop longer Zone 2 to deepen stroke volume',
    focusSummary: '2×/wk VO2 & threshold sessions plus longer Zone 2. Hold any lift that reached its goal.',
    weeksRange: 'Weeks 13–24',
    rhrStartBpm: 52,
    rhrTargetBpm: 49,
    vo2DeltaLabel: '+5–6.5 ml/kg/min',
    vo2TargetOffset: 5.5,
    vo2DefaultTarget: 47.5,
    treadmillTargetDelta: '−8 to −12 bpm',
    weeklyCardioRange: '165–220 min/wk',
    cardioSplit: [
      { label: 'Zone 2', pct: 55, color: '#22D3EE' },
      { label: 'VO2 Max', pct: 25, color: '#FB7185' },
      { label: 'Threshold', pct: 15, color: '#FBBF24' },
      { label: 'Recovery', pct: 5, color: '#A3E635' },
    ],
    cardioProtocol: [
      'Monday Norwegian VO2 intervals progressing 4×4m → 5×4m @ 90–95% Max HR',
      'Thursday 2nd quality session alternating 2×15m lactate threshold (@ 82–88% Max HR) and 6×2m / 5×3m VO2 intervals',
      'Extend 2–3× Zone 2 sessions to 35–45 min for cardiac stroke volume',
      'Maintain standardized treadmill benchmark every 2–3 weeks',
    ],
    strengthStrategy:
      'Convert any main lift that has reached 225/315 lb × 5–8 reps into Maintenance Mode (2–3 crisp working sets). Keep pushing lifts still below target.',
    maintenanceRule:
      'Hold target plate weight inside 5–8 reps @ RPE 7–8.5 so systemic fatigue stays low while cardio climbs past 3 hours/week.',
    graduationCriteria: [
      '7-day Resting HR trending ≤ 49 bpm',
      'VO2 max up +5 ml/kg/min from starting baseline',
      'Able to sustain 45-min Zone 2 without noticeable cardiac drift',
      'Holding 225 / 315 / 315 lb for 5–8 clean reps',
    ],
  },
  {
    phaseNumber: 3,
    name: 'VO2 Max Peak & Polarized 80/20',
    subtitle: 'High-volume polarized aerobic conditioning with 2×/wk peak VO2 interval blocks',
    focusSummary: 'High-volume polarized cardio with 2×/wk VO2 peak intervals. All three big lifts in maintenance.',
    weeksRange: 'Weeks 25–36',
    rhrStartBpm: 49,
    rhrTargetBpm: 47,
    vo2DeltaLabel: '+7.5–9.5 ml/kg/min',
    vo2TargetOffset: 8.5,
    vo2DefaultTarget: 50.5,
    treadmillTargetDelta: '−12 to −16 bpm',
    weeklyCardioRange: '210–265 min/wk',
    cardioSplit: [
      { label: 'Strict Z2', pct: 75, color: '#22D3EE' },
      { label: 'VO2 Max', pct: 25, color: '#FB7185' },
    ],
    cardioProtocol: [
      'Strict polarized intensity discipline: easy stays genuinely easy',
      '75% Volume: 45–60 min continuous Zone 2 (incline walk, bike, elliptical, easy jog) to push RHR ≤ 47 bpm',
      '25% Quality: 2×/wk VO2 peak sessions (4×4m / 5×4m + 30/30s or 5×3m @ 90–95% Max HR & hard Muay Thai rounds)',
      'Deload every 4th week (−35% cardio volume, 1× short intervals, maintain 2–3 lift sets)',
    ],
    strengthStrategy:
      'All three big lifts in steady Maintenance Mode (225 lb Bench, 315 lb Squat, 315 lb Deadlift × 5–8 reps). Rotate accessory variations every 4–6 weeks for joint longevity.',
    maintenanceRule:
      '2 crisp top sets at target weight within 5–8 reps @ RPE 7–8 preserves near-100% strength while freeing huge aerobic recovery bandwidth.',
    graduationCriteria: [
      '7-day Resting HR trending ≤ 47 bpm',
      'VO2 max up +8 ml/kg/min from baseline (approaching 50–52 ml/kg/min)',
      'Treadmill HR down ≥ 12 bpm (or upgrade test speed/incline to establish new baseline)',
      'Effortless repeatability across 5–8 reps on 2/3-plate lifts with rising Garmin HRV',
    ],
  },
  {
    phaseNumber: 4,
    name: 'Elite VO2 Max & Athletic Longevity',
    subtitle: 'Lock in ≤45 bpm resting HR and Excellent/Superior VO2 max year-round',
    focusSummary: 'Undulating VO2 peak & Zone 2 base mini-blocks. Hold the big lifts at 5–8 reps year-round.',
    weeksRange: 'Weeks 37–48+',
    rhrStartBpm: 47,
    rhrTargetBpm: 45,
    vo2DeltaLabel: '+10+ ml/kg/min',
    vo2TargetOffset: 10,
    vo2DefaultTarget: 52,
    treadmillTargetDelta: '< 3% drift (upgraded pace)',
    weeklyCardioRange: '230–280 min/wk',
    cardioSplit: [
      { label: 'Zone 2', pct: 70, color: '#22D3EE' },
      { label: 'VO2 Max', pct: 20, color: '#FB7185' },
      { label: 'Threshold', pct: 10, color: '#FBBF24' },
    ],
    cardioProtocol: [
      '4-week mini-blocks alternating 2-week VO2 shock microcycles (2–3×/wk intervals) with Zone 2 consolidation',
      'Quarterly upgraded treadmill test (e.g., 3.5 mph / 6% incline) with <3% HR drift',
      'Prioritize 7.5–8.5h sleep and HRV-guided recovery days to sustain ~45 bpm RHR',
      'Run 1 quarterly VO2 PR, race, or fight-camp mini-peak',
    ],
    strengthStrategy:
      'Sustain 2-plate Bench & 3-plate Squat/Deadlift standards year-round inside 5–8 reps while cycling through Joint-Friendly, Free-Weight, and Dumbbell presets.',
    maintenanceRule:
      'Lock loads at 225 / 315 / 315 lb × 5–8 reps; bump volume or choose a fresh variation before chasing heavier maxes.',
    graduationCriteria: [
      'Resting HR consistently ≤ 45 bpm across 28-day rolling windows',
      'VO2 max sustained at or above 52 ml/kg/min (Excellent–Superior tier)',
      'Zero nagging joint pain with 4–6 week accessory variation rotation',
      'Quarterly 2/3-plate strength check completed smoothly @ RPE ≤ 8',
    ],
  },
];

export function getMacroPhase(phaseNumber: MacroPhaseBlueprint['phaseNumber']): MacroPhaseBlueprint {
  return MACRO_PHASES.find((p) => p.phaseNumber === phaseNumber) ?? MACRO_PHASES[0];
}

/** Phase 1 uses baseline→aspiration; Phase 4 respects longTermRhrTarget; Phases 2–3 are fixed. */
export function getPhaseRhrRange(
  phase: MacroPhaseBlueprint,
  { baselineRhr, rhrAspiration, longTermRhrTarget }: GlobalAssumptions
): { startBpm: number; targetBpm: number } {
  if (phase.phaseNumber === 1) {
    return { startBpm: baselineRhr, targetBpm: rhrAspiration };
  }
  if (phase.phaseNumber === 4) {
    return { startBpm: phase.rhrStartBpm, targetBpm: longTermRhrTarget };
  }
  return { startBpm: phase.rhrStartBpm, targetBpm: phase.rhrTargetBpm };
}

const TREADMILL_DROP_BPM_BY_PHASE: Record<MacroPhaseBlueprint['phaseNumber'], number> = {
  1: 5,
  2: 8,
  3: 12,
  4: 12,
};

export function getPhaseTreadmillDropBpm(
  phaseNumber: MacroPhaseBlueprint['phaseNumber']
): number {
  return TREADMILL_DROP_BPM_BY_PHASE[phaseNumber];
}

export function getDefaultVo2BaselineReference(longTermVo2Target: number): number {
  return Math.max(35, Number((longTermVo2Target - 10).toFixed(1)));
}

const VO2_PHASE_FRACTIONS: Record<MacroPhaseBlueprint['phaseNumber'], number> = {
  1: 0.3,
  2: 0.55,
  3: 0.85,
  4: 1,
};

export function getPhaseVo2Target(
  phase: MacroPhaseBlueprint,
  assumptions: GlobalAssumptions,
  baselineVo2Override?: number | null
): number {
  const startVo2 =
    baselineVo2Override ??
    assumptions.baselineVo2Max ??
    getDefaultVo2BaselineReference(assumptions.longTermVo2Target);
  const endVo2 = assumptions.longTermVo2Target;
  if (phase.phaseNumber === 4) {
    return Number(Math.max(startVo2, endVo2).toFixed(1));
  }
  const span = Math.max(0, endVo2 - startVo2);
  return Number((startVo2 + span * VO2_PHASE_FRACTIONS[phase.phaseNumber]).toFixed(1));
}

export interface MacroTrajectoryPoint {
  label: string;
  phase: number;
  targetRhr: number;
  targetVo2: number;
  actualRhr: number | null;
  actualVo2: number | null;
}

export function buildMacroTrajectoryData(
  assumptions: GlobalAssumptions,
  latestRhr: number | null,
  latestVo2: number | null,
  effectiveBaselineVo2?: number | null
): MacroTrajectoryPoint[] {
  const startRhr = assumptions.baselineRhr;
  const p1Rhr = assumptions.rhrAspiration;
  const endRhr = assumptions.longTermRhrTarget;
  const anchoredBaselineVo2 = effectiveBaselineVo2 ?? assumptions.baselineVo2Max;
  const startVo2 =
    anchoredBaselineVo2 ?? getDefaultVo2BaselineReference(assumptions.longTermVo2Target);

  const rhrSteps = [
    startRhr,
    p1Rhr,
    Math.round(p1Rhr - (p1Rhr - endRhr) * (3 / 7)),
    Math.round(p1Rhr - (p1Rhr - endRhr) * (5 / 7)),
    endRhr,
  ];

  const vo2Steps = [
    Number(startVo2.toFixed(1)),
    ...MACRO_PHASES.map((phase) => getPhaseVo2Target(phase, assumptions, startVo2)),
  ];

  const labels = ['Baseline', 'Phase 1', 'Phase 2', 'Phase 3', 'Phase 4'];
  return labels.map((label, idx) => ({
    label,
    phase: idx,
    targetRhr: rhrSteps[idx],
    targetVo2: vo2Steps[idx],
    actualRhr:
      idx === 0
        ? startRhr
        : idx === assumptions.activeMacroPhase && latestRhr !== null
          ? Number(latestRhr.toFixed(1))
          : null,
    actualVo2:
      idx === 0
        ? anchoredBaselineVo2 !== null
          ? Number(anchoredBaselineVo2.toFixed(1))
          : null
        : idx === assumptions.activeMacroPhase && latestVo2 !== null
          ? Number(latestVo2.toFixed(1))
          : null,
  }));
}
