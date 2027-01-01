import { computeWorkbook, sessionKey, setLogKey } from '../engine/calculations';
import type { TrainingState } from '../engine/types';
import {
  EXERCISE_TEMPLATES,
  SESSION_TEMPLATES,
  createDefaultTrainingState,
} from './templateData';

/**
 * Generates a realistic Weeks 0–4 preview dataset so the user can inspect
 * all 5 charts, progress rings, rolling averages, and progression badges
 * without affecting their real saved logs.
 */
export function createSampleTrainingState(): TrainingState {
  const state = createDefaultTrainingState();
  state.assumptions.baselineVo2Max = 42.0;

  // Calibrate starting top loads for sample preview
  const sampleAccessoryTops: Record<string, number> = {
    'smith-squat': 185,
    'db-rdl': 50,
    'db-calf-raise': 45,
    'incline-db-press': 65,
    'seated-shoulder-press': 45,
    'cable-chest-fly': 27.5,
    'cable-lateral-raise': 15,
    'rope-triceps-pushdown': 60,
    'overhead-cable-triceps': 50,
    'lat-pulldown': 140,
    'chest-supported-row': 55,
    'single-arm-cable-row': 55,
    'reverse-pec-deck': 95,
    'ez-bar-curl': 65,
    'hammer-curl': 32.5,
    'smith-bench': 165,
    'single-arm-db-row': 50,
    'db-lateral-raise': 20,
    'lateral-mon': 15,
    'rear-delt-thu': 10,
    'incline-db-press-apt': 50,
    'leg-press': 360,
    'seated-hamstring-curl': 115,
    'bulgarian-split-squat': 35,
    'leg-extension': 130,
    'seated-calf-raise': 90,
    'cable-crunch': 80,
  };
  for (const [id, load] of Object.entries(sampleAccessoryTops)) {
    if (state.exerciseConfigs[id]) {
      state.exerciseConfigs[id].topLoadLb = load;
    }
  }

  // Populate Weeks 0–4 sessions & sets iteratively so progression cascades cleanly
  for (let week = 0; week <= 4; week++) {
    const computed = computeWorkbook(state);
    const wSessions = SESSION_TEMPLATES.filter((s) => s.week === week);
    for (const s of wSessions) {
      const sk = sessionKey(s.week, s.day);
      const delta = s.week === 2 && s.day === 'Friday' ? 5 : 0;
      state.sessionLogs[sk] = {
        actualMin: s.planMin + delta,
        actualMode: s.plannedCardio,
        avgHr:
          s.hrZoneType === 'interval'
            ? 158
            : s.hrZoneType === 'conversational'
              ? week === 0 ? 132 : 141
              : 126,
        hardMin: s.hrZoneType === 'interval' ? (week === 4 ? 6 : 8) : null,
        status: 'Done',
        notes:
          week === 0
            ? 'Warm-up week — crisp movement & easy breathing.'
            : week === 4
              ? 'Deload felt crisp & recovered.'
              : '',
      };
    }

    for (const ex of EXERCISE_TEMPLATES) {
      const ep = computed.exercisePlans.find(
        (row) => row.week === week && row.exerciseId === ex.id
      );
      if (!ep) continue;
      for (const sl of ep.sets) {
        if (!sl.planActive) continue;
        const isFinal = sl.setNumber === ep.planSets;
        // Simulate steady progression: Week 1 & 2 push main lifts +1 rep @ RPE 8
        const pushExtraRep =
          week >= 1 &&
          isFinal &&
          ex.tracksE1rm &&
          (week === 1 || week === 3 || (week === 2 && ex.id === 'back-squat'));
        const reps = (sl.planReps ?? ex.targetFinalReps) + (pushExtraRep ? 1 : 0);
        const rpe =
          week === 0
            ? 5.5
            : week === 4
              ? 6
              : isFinal
                ? ex.tracksE1rm
                  ? 8
                  : 7.5
                : 7;
        state.setLogs[setLogKey(week, ex.id, sl.setNumber)] = {
          actualLb: ex.loadMode === 'Bodyweight' ? null : sl.planLb,
          actualReps: reps,
          rpe,
          notes: '',
        };
      }
    }
  }

  // Populate Week 0 Garmin Daily (-7..-1) plus 28 days of Weeks 1–4
  const w0Rhr = [57, 56, 57, 56, 55, 56, 56];
  for (let i = -7; i < 0; i++) {
    state.garminDaily[i] = {
      rhr: w0Rhr[i + 7],
      hrv: 44 + ((i + 7) % 3),
      vo2: i === -7 ? 42.0 : null,
      sleepH: Number((7.2 + ((i + 7) % 4) * 0.1).toFixed(1)),
      bodyWtLb: Number((185.0 - (i + 7) * 0.05).toFixed(1)),
      fatigue: 2,
      notes: 'Warm-up week baseline',
    };
  }

  const rhrPattern = [
    56, 56, 55, 56, 55, 55, 55,
    55, 54, 55, 54, 54, 54, 54,
    54, 53, 54, 53, 53, 53, 53,
    53, 53, 52, 53, 52, 52, 52,
  ];
  for (let i = 0; i < 28; i++) {
    const week = Math.floor(i / 7) + 1;
    state.garminDaily[i] = {
      rhr: rhrPattern[i],
      hrv: 46 + Math.round(i * 0.45) + (i % 3 === 0 ? 3 : -1),
      vo2: i % 5 === 0 ? Number((42.0 + week * 0.5).toFixed(1)) : null,
      sleepH: Number((7.1 + ((i * 7) % 11) * 0.08).toFixed(1)),
      bodyWtLb: Number((184.5 - i * 0.06).toFixed(1)),
      fatigue: week === 4 ? 2 : i % 7 === 4 ? 4 : 3,
      notes: '',
    };
  }

  // Populate Treadmill Tests for W1, W2, W4
  state.treadmillTests[1] = {
    actualDate: '2027-01-07',
    final5mHr: 147,
    rpe: 5.5,
    actualSpeed: 3.2,
    actualIncline: 5,
    actualMin: 20,
    notes: 'Baseline test after 5m warm-up.',
  };
  state.treadmillTests[2] = {
    actualDate: '2027-01-14',
    final5mHr: 145,
    rpe: 5,
    actualSpeed: 3.2,
    actualIncline: 5,
    actualMin: 20,
    notes: 'Slightly cooler room.',
  };
  state.treadmillTests[4] = {
    actualDate: '2027-01-28',
    final5mHr: 142,
    rpe: 4.5,
    actualSpeed: 3.2,
    actualIncline: 5,
    actualMin: 20,
    notes: 'Noticeably calmer breathing.',
  };

  return state;
}
