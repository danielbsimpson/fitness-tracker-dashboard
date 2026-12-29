import type { GlobalAssumptions, MacroPhaseBlueprint } from '../engine/types';

export const MACRO_PHASES: MacroPhaseBlueprint[] = [
  {
    phaseNumber: 1,
    name: 'Foundation & Strength Drive',
    subtitle: 'Build aerobic base & drive toward 2/3-plate standards',
    focusSummary: 'Weekly VO2 intervals on an easy aerobic base. Build all three big lifts toward goal.',
    weeksRange: 'Weeks 0–12',
    rhrStartBpm: 67,
    rhrTargetBpm: 60,
    vo2DeltaLabel: '+2–3 ml/kg/min',
    vo2TargetOffset: 2.5,
    vo2DefaultTarget: 48,
    treadmillTargetDelta: '−5 to −8 bpm',
    weeklyCardioRange: '100–165 min/wk',
    cardioSplit: [
      { label: 'Zone 2', pct: 60, color: '#22D3EE' },
      { label: 'VO2 Max', pct: 25, color: '#FB7185' },
      { label: 'Recovery', pct: 15, color: '#A3E635' },
    ],
    cardioProtocol: [
      'Week 0 warm-up primer (80 min easy + 2×1m pickups) to rehearse HR zones',
      '1× weekly VO2 intervals progressing 4×2m → 4×3m → 4×4m @ 90–95% Max HR',
      '3× conversational Zone 2 sessions (Muay Thai + elliptical/bike/treadmill)',
      'Biweekly matched treadmill test (3.2 mph / 5% incline / 20 min)',
    ],
    strengthStrategy:
      'Drive Barbell Bench toward 225 lb (2 plates), Back Squat toward 315 lb (3 plates), and Deadlift toward 315 lb (3 plates) with ascending 4-set pyramids.',
    maintenanceRule:
      'Once any big lift hits target weight for 5–8 clean reps (RPE ≤ 9.5), hold that weight and shift excess recovery energy into aerobic volume.',
    graduationCriteria: [
      '7-day Resting HR trending ≤ 60 bpm',
      'Matched treadmill final-5m HR down ≥ 5 bpm vs Week 1',
      'Consistent 4×4m interval completion without excessive fatigue',
      'Main lifts approaching or maintaining 225 / 315 / 315 lb',
    ],
  },
  {
    phaseNumber: 2,
    name: 'Aerobic Engine & Threshold Expansion',
    subtitle: 'Deepen stroke volume & add lactate-threshold tempo work',
    focusSummary: 'Longer Zone 2 plus threshold work. Hold any lift that reached its goal.',
    weeksRange: 'Weeks 13–24',
    rhrStartBpm: 60,
    rhrTargetBpm: 56,
    vo2DeltaLabel: '+4–5 ml/kg/min',
    vo2TargetOffset: 4.5,
    vo2DefaultTarget: 50,
    treadmillTargetDelta: '−8 to −12 bpm',
    weeklyCardioRange: '160–210 min/wk',
    cardioSplit: [
      { label: 'Zone 2', pct: 65, color: '#22D3EE' },
      { label: 'Threshold', pct: 15, color: '#FBBF24' },
      { label: 'VO2 Max', pct: 15, color: '#FB7185' },
      { label: 'Recovery', pct: 5, color: '#A3E635' },
    ],
    cardioProtocol: [
      'Keep 1× weekly VO2 intervals (5×3m or 4×4m @ 90–95% Max HR)',
      'Add 1× lactate-threshold tempo session (2×12–15m @ 80–85% Max HR)',
      'Extend 2–3× Zone 2 sessions to 35–45 min for cardiac stroke volume',
      'Maintain standardized treadmill benchmark every 2–3 weeks',
    ],
    strengthStrategy:
      'Convert any main lift that has reached 225/315 lb × 5–8 reps into Maintenance Mode (2–3 crisp working sets). Keep pushing lifts still below target.',
    maintenanceRule:
      'Hold target plate weight inside 5–8 reps @ RPE 7–8.5 so systemic fatigue stays low while cardio climbs past 3 hours/week.',
    graduationCriteria: [
      '7-day Resting HR trending ≤ 56 bpm',
      'VO2 max up +4 ml/kg/min from starting baseline',
      'Able to sustain 45-min Zone 2 without noticeable cardiac drift',
      'Holding 225 / 315 / 315 lb for 5–8 clean reps',
    ],
  },
  {
    phaseNumber: 3,
    name: 'VO2 Max Peak & Polarized 80/20',
    subtitle: 'High-volume polarized aerobic conditioning with peak interval efficiency',
    focusSummary: 'High-volume 80/20 cardio split. All three big lifts in maintenance.',
    weeksRange: 'Weeks 25–36',
    rhrStartBpm: 56,
    rhrTargetBpm: 52,
    vo2DeltaLabel: '+6–8 ml/kg/min',
    vo2TargetOffset: 7,
    vo2DefaultTarget: 53,
    treadmillTargetDelta: '−12 to −16 bpm',
    weeklyCardioRange: '200–250 min/wk',
    cardioSplit: [
      { label: 'Strict Z2', pct: 80, color: '#22D3EE' },
      { label: 'Norwegian 4×4', pct: 20, color: '#FB7185' },
    ],
    cardioProtocol: [
      'Strict 80/20 polarized distribution: easy stays genuinely easy',
      '80% Volume: 45–60 min continuous Zone 2 (incline walk, bike, elliptical, easy jog)',
      '20% Quality: Norwegian 4×4m or 5×4m @ 90–95% Max HR + hard Muay Thai rounds',
      'Deload every 4th week (−35% cardio volume, maintain 2–3 maintenance lift sets)',
    ],
    strengthStrategy:
      'All three big lifts in steady Maintenance Mode (225 lb Bench, 315 lb Squat, 315 lb Deadlift × 5–8 reps). Rotate accessory variations every 4–6 weeks for joint longevity.',
    maintenanceRule:
      '2 crisp top sets at target weight within 5–8 reps @ RPE 7–8 preserves near-100% strength while freeing huge aerobic recovery bandwidth.',
    graduationCriteria: [
      '7-day Resting HR trending ≤ 52 bpm',
      'Treadmill HR down ≥ 12 bpm (or upgrade test speed/incline to establish new baseline)',
      'Garmin HRV trending meaningfully above Phase 1 average',
      'Effortless repeatability across 5–8 reps on 2/3-plate lifts',
    ],
  },
  {
    phaseNumber: 4,
    name: 'Athletic Longevity & Elite Efficiency',
    subtitle: 'Sustainable high-output hybrid lifestyle year-round',
    focusSummary: 'Cardio in 4-week mini-blocks. Hold the big lifts at 5–8 reps year-round.',
    weeksRange: 'Weeks 37–48+',
    rhrStartBpm: 52,
    rhrTargetBpm: 50,
    vo2DeltaLabel: '+8–10+ ml/kg/min',
    vo2TargetOffset: 9,
    vo2DefaultTarget: 55,
    treadmillTargetDelta: '< 3% drift (upgraded pace)',
    weeklyCardioRange: '220–260 min/wk',
    cardioSplit: [
      { label: 'Zone 2', pct: 75, color: '#22D3EE' },
      { label: 'Threshold', pct: 10, color: '#FBBF24' },
      { label: 'VO2 Max', pct: 15, color: '#FB7185' },
    ],
    cardioProtocol: [
      'Undulate 4-week mini-blocks alternating VO2 maintenance, Zone 2 base, and Muay Thai sparring',
      'Quarterly upgraded treadmill test (e.g., 3.5 mph / 6% incline) with <3% HR drift',
      'Prioritize 7.5–8.5h sleep and HRV-guided recovery days',
      'Run 1 mini-peak per quarter if aiming for a race, fight camp, or VO2 PR',
    ],
    strengthStrategy:
      'Sustain 2-plate Bench & 3-plate Squat/Deadlift standards year-round inside 5–8 reps while cycling through Joint-Friendly, Free-Weight, and Dumbbell presets.',
    maintenanceRule:
      'Lock loads at 225 / 315 / 315 lb × 5–8 reps; bump volume or choose a fresh variation before chasing heavier maxes.',
    graduationCriteria: [
      'Resting HR consistently ≤ 50–52 bpm across 28-day rolling windows',
      'VO2 max sustained in top tier for age bracket',
      'Zero nagging joint pain with 4–6 week accessory variation rotation',
      'Quarterly 2/3-plate strength check completed smoothly @ RPE ≤ 8',
    ],
  },
];

export function getMacroPhase(phaseNumber: MacroPhaseBlueprint['phaseNumber']): MacroPhaseBlueprint {
  return MACRO_PHASES.find((p) => p.phaseNumber === phaseNumber) ?? MACRO_PHASES[0];
}

/** Phase 1 runs between the user's own baseline and aspiration; later phases are fixed. */
export function getPhaseRhrRange(
  phase: MacroPhaseBlueprint,
  { baselineRhr, rhrAspiration }: GlobalAssumptions
): { startBpm: number; targetBpm: number } {
  return phase.phaseNumber === 1
    ? { startBpm: baselineRhr, targetBpm: rhrAspiration }
    : { startBpm: phase.rhrStartBpm, targetBpm: phase.rhrTargetBpm };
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
  latestVo2: number | null
): MacroTrajectoryPoint[] {
  const startRhr = assumptions.baselineRhr;
  const endRhr = assumptions.longTermRhrTarget;
  const startVo2 = assumptions.baselineVo2Max ?? 45.5;
  const endVo2 = assumptions.longTermVo2Target;

  const rhrSteps = [
    startRhr,
    Math.round(startRhr - (startRhr - endRhr) * 0.45),
    Math.round(startRhr - (startRhr - endRhr) * 0.7),
    endRhr,
    Math.max(42, endRhr - 2),
  ];

  const vo2Steps = [
    Number(startVo2.toFixed(1)),
    Number((startVo2 + (endVo2 - startVo2) * 0.3).toFixed(1)),
    Number((startVo2 + (endVo2 - startVo2) * 0.55).toFixed(1)),
    Number((startVo2 + (endVo2 - startVo2) * 0.85).toFixed(1)),
    Number(endVo2.toFixed(1)),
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
      idx === 0 && assumptions.baselineVo2Max !== null
        ? Number(assumptions.baselineVo2Max.toFixed(1))
        : idx === assumptions.activeMacroPhase && latestVo2 !== null
          ? Number(latestVo2.toFixed(1))
          : null,
  }));
}
