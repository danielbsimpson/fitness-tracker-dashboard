import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Cloud,
  Download,
  FileJson,
  RefreshCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { SyncStatus } from '../hooks/useCloudSync';
import { VARIATION_PRESETS, resolveExerciseVariation } from '../data/exerciseVariations';
import {
  DEFAULT_ASSUMPTIONS,
  EXERCISE_TEMPLATES,
  GUIDE_NOTES,
  GUIDE_STEPS,
} from '../data/templateData';
import { summarizeTrainingState } from '../firebase/sync';
import type {
  ComputedWorkbook,
  ExerciseConfigOverride,
  GlobalAssumptions,
  LoadMode,
  TrainingBlock,
  TrainingState,
} from '../engine/types';
import { parseNullableNumber } from '../components/ui';

import type { AppPreferences } from '../engine/storage';
import { HistoryRow } from '../components/HistoryRow';

interface MoreViewProps {
  prefs: AppPreferences;
  onPreferences: (patch: Partial<AppPreferences>) => void;
  onRecovery: () => void;
  state: TrainingState;
  computed: ComputedWorkbook;
  isDemoMode: boolean;
  onUpdateAssumptions: (patch: Partial<GlobalAssumptions>) => void;
  onUpdateExerciseConfig: (exerciseId: string, patch: Partial<ExerciseConfigOverride>) => void;
  onApplyPreset: (presetId: string) => void;
  onOpenSwapModal: (slotId: string) => void;
  onExportXlsx: () => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  onEnableDemo: () => void;
  onExitDemo: () => void;
  onResetAll: () => void;
  syncStatus: SyncStatus;
  userEmail: string | null;
  lastSyncedAt: number | null;
  onOpenAuth: () => void;
  blocks: TrainingBlock[];
  activeBlockId: string;
  viewedBlockId: string;
  onSelectViewedBlock: (blockId: string) => void;
  onExportBlockXlsx: (blockId: string) => void;
}

export function MoreView({
  prefs,
  onPreferences,
  onRecovery,
  state,
  computed,
  isDemoMode,
  onUpdateAssumptions,
  onUpdateExerciseConfig,
  onApplyPreset,
  onOpenSwapModal,
  onExportXlsx,
  onExportJson,
  onImportJson,
  onEnableDemo,
  onExitDemo,
  onResetAll,
  syncStatus,
  userEmail,
  lastSyncedAt,
  onOpenAuth,
  blocks,
  activeBlockId,
  viewedBlockId,
  onSelectViewedBlock,
  onExportBlockXlsx,
}: MoreViewProps) {
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const a = state.assumptions;
  const { hrZones } = computed;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImportJson(String(reader.result ?? ''));
        setImportMsg({ ok: true, text: 'Backup imported successfully.' });
      } catch (err) {
        setImportMsg({
          ok: false,
          text: err instanceof Error ? err.message : 'Failed to import backup.',
        });
      }
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]/85">
            Configure & Manage
          </p>
          <h2 className="font-display text-2xl font-bold text-white tracking-tight mt-0.5">More</h2>
        </div>
      </div>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Training settings</summary>
        <div className="space-y-4 pb-4">
          {' '}
          {/* Live HR Zone Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="glass-card rounded-2xl p-3.5 text-center border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-[var(--alpine-muted)] font-semibold">
                Active Max HR
              </div>
              <div className="font-tabular text-xl font-bold text-white mt-0.5">
                {hrZones.activeMaxHr} bpm
              </div>
              <div className="text-[10px] text-slate-500">Est. {hrZones.estimatedMaxHr}</div>
            </div>
            <div className="glass-card rounded-2xl p-3.5 text-center border border-cyan-400/20">
              <div className="text-[10px] uppercase tracking-wider text-[var(--alpine-accent)] font-semibold">
                Aerobic HRR
              </div>
              <div className="font-tabular text-xl font-bold text-white mt-0.5">
                {hrZones.aerobicLow}–{hrZones.aerobicHigh}
              </div>
              <div className="text-[10px] text-slate-500">
                {Math.round(a.aerobicLowerHrr * 100)}–{Math.round(a.aerobicUpperHrr * 100)}% HRR
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5 text-center border border-amber-400/25">
              <div className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
                Threshold
              </div>
              <div className="font-tabular text-xl font-bold text-white mt-0.5">
                {hrZones.thresholdLow}–{hrZones.thresholdHigh}
              </div>
              <div className="text-[10px] text-slate-500">82–88% Max</div>
            </div>
            <div className="glass-card rounded-2xl p-3.5 text-center border border-rose-400/25">
              <div className="text-[10px] uppercase tracking-wider text-rose-300 font-semibold">
                VO2 Intervals
              </div>
              <div className="font-tabular text-xl font-bold text-white mt-0.5">
                {hrZones.intervalLow}–{hrZones.intervalHigh}
              </div>
              <div className="text-[10px] text-slate-500">
                {Math.round(a.intervalLowerPctMax * 100)}–{Math.round(a.intervalUpperPctMax * 100)}%
                Max
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Week 1 Monday
              </span>
              <input
                type="date"
                value={a.week1Monday}
                onChange={(e) => onUpdateAssumptions({ week1Monday: e.target.value })}
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">Age (yrs)</span>
              <input
                type="number"
                value={a.age}
                onChange={(e) =>
                  onUpdateAssumptions({ age: parseNullableNumber(e.target.value) ?? a.age })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Baseline RHR
              </span>
              <input
                type="number"
                value={a.baselineRhr}
                onChange={(e) =>
                  onUpdateAssumptions({
                    baselineRhr: parseNullableNumber(e.target.value) ?? a.baselineRhr,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Max HR Override
              </span>
              <input
                type="number"
                placeholder={`Est. ${hrZones.estimatedMaxHr}`}
                value={a.maxHrOverride ?? ''}
                onChange={(e) =>
                  onUpdateAssumptions({ maxHrOverride: parseNullableNumber(e.target.value) })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-teal-300">
                Active Phase
              </span>
              <select
                value={a.activeMacroPhase}
                onChange={(e) =>
                  onUpdateAssumptions({
                    activeMacroPhase: Number(e.target.value) as 1 | 2 | 3 | 4,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-accent)]/35 text-xs text-white cursor-pointer"
              >
                <option value="1">Phase 1 (W0–12)</option>
                <option value="2">Phase 2 (W13–24)</option>
                <option value="3">Phase 3 (W25–36)</option>
                <option value="4">Phase 4 (W37–48+)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Treadmill mph
              </span>
              <input
                type="number"
                step="0.1"
                value={a.treadmillSpeedMph}
                onChange={(e) =>
                  onUpdateAssumptions({
                    treadmillSpeedMph: parseNullableNumber(e.target.value) ?? a.treadmillSpeedMph,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Treadmill incline %
              </span>
              <input
                type="number"
                step="0.5"
                value={a.treadmillInclinePct}
                onChange={(e) =>
                  onUpdateAssumptions({
                    treadmillInclinePct:
                      parseNullableNumber(e.target.value) ?? a.treadmillInclinePct,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Treadmill min
              </span>
              <input
                type="number"
                value={a.treadmillTestMinutes}
                onChange={(e) =>
                  onUpdateAssumptions({
                    treadmillTestMinutes:
                      parseNullableNumber(e.target.value) ?? a.treadmillTestMinutes,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
          </div>
        </div>
      </details>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Goals and progression</summary>
        <div className="space-y-4 pb-4">
          {' '}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Phase 1 RHR Goal
              </span>
              <input
                type="number"
                value={a.rhrAspiration}
                onChange={(e) =>
                  onUpdateAssumptions({
                    rhrAspiration: parseNullableNumber(e.target.value) ?? a.rhrAspiration,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Baseline VO2 Max
              </span>
              <input
                type="number"
                step="0.1"
                placeholder="Optional"
                value={a.baselineVo2Max ?? ''}
                onChange={(e) =>
                  onUpdateAssumptions({ baselineVo2Max: parseNullableNumber(e.target.value) })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                RPE Ceiling
              </span>
              <input
                type="number"
                step="0.5"
                value={a.progressionRpeCeiling}
                onChange={(e) =>
                  onUpdateAssumptions({
                    progressionRpeCeiling:
                      parseNullableNumber(e.target.value) ?? a.progressionRpeCeiling,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Deload Factor %
              </span>
              <input
                type="number"
                value={Math.round(a.deloadLoadFactor * 100)}
                onChange={(e) =>
                  onUpdateAssumptions({
                    deloadLoadFactor: (parseNullableNumber(e.target.value) ?? 85) / 100,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                Reduce Load %
              </span>
              <input
                type="number"
                value={Math.round(a.reduceLoadFraction * 100)}
                onChange={(e) =>
                  onUpdateAssumptions({
                    reduceLoadFraction: (parseNullableNumber(e.target.value) ?? 5) / 100,
                  })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
              />
            </label>
          </div>
          <div className="pt-3 border-t border-white/8 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-accent)]">
                Bench Goal (lb)
              </span>
              <input
                type="number"
                value={a.benchGoalLb}
                onChange={(e) =>
                  onUpdateAssumptions({
                    benchGoalLb: parseNullableNumber(e.target.value) ?? a.benchGoalLb,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-accent)]/40 font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[#b3dca2]">
                Squat Goal (lb)
              </span>
              <input
                type="number"
                value={a.squatGoalLb}
                onChange={(e) =>
                  onUpdateAssumptions({
                    squatGoalLb: parseNullableNumber(e.target.value) ?? a.squatGoalLb,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[#b3dca2]/40 font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-indigo-300">
                Deadlift Goal (lb)
              </span>
              <input
                type="number"
                value={a.deadliftGoalLb}
                onChange={(e) =>
                  onUpdateAssumptions({
                    deadliftGoalLb: parseNullableNumber(e.target.value) ?? a.deadliftGoalLb,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-indigo-400/35 font-tabular text-sm text-white"
              />
            </label>
          </div>
          <div className="pt-3 border-t border-white/8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-teal-300">
                Warm-up Load %
              </span>
              <input
                type="number"
                value={Math.round(a.warmupLoadFactor * 100)}
                onChange={(e) =>
                  onUpdateAssumptions({
                    warmupLoadFactor: (parseNullableNumber(e.target.value) ?? 70) / 100,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-accent)]/35 font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-emerald-300">
                Maint. Min Reps
              </span>
              <input
                type="number"
                value={a.strengthMaintenanceMinReps}
                onChange={(e) =>
                  onUpdateAssumptions({
                    strengthMaintenanceMinReps: parseNullableNumber(e.target.value) ?? 5,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[#b3dca2]/35 font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-emerald-300">
                Maint. Max Reps
              </span>
              <input
                type="number"
                value={a.strengthMaintenanceMaxReps}
                onChange={(e) =>
                  onUpdateAssumptions({
                    strengthMaintenanceMaxReps: parseNullableNumber(e.target.value) ?? 8,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[#b3dca2]/35 font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[var(--alpine-accent)]">
                Long-Term RHR
              </span>
              <input
                type="number"
                value={a.longTermRhrTarget}
                onChange={(e) =>
                  onUpdateAssumptions({
                    longTermRhrTarget:
                      parseNullableNumber(e.target.value) ?? DEFAULT_ASSUMPTIONS.longTermRhrTarget,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-accent)]/40 font-tabular text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase text-[#b3dca2]">
                Long-Term VO2
              </span>
              <input
                type="number"
                step="0.5"
                value={a.longTermVo2Target}
                onChange={(e) =>
                  onUpdateAssumptions({
                    longTermVo2Target:
                      parseNullableNumber(e.target.value) ?? DEFAULT_ASSUMPTIONS.longTermVo2Target,
                  })
                }
                className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[#b3dca2]/40 font-tabular text-sm text-white"
              />
            </label>
          </div>
        </div>
      </details>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Equipment and gyms</summary>
        <div className="space-y-4 pb-4">
          {' '}
          {/* No-Rack Weight Limits */}
          <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="font-display font-bold text-white text-sm uppercase tracking-wider">
                Apartment Equipment Limits
              </h3>
              <p className="text-[11px] text-[var(--alpine-muted)] mt-0.5">
                Press and squat limits include the bar. The pulley limit controls workout targets.
                Check the equipment rating before increasing it.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  ['pulleyLimitLb', 'Home pulley limit (lb)', 'Planning ceiling only'],
                  ['noRackPressLimitLb', 'Press Limit (lb)', 'Floor press'],
                  ['noRackSquatLimitLb', 'Squat Limit (lb)', 'Front and Zercher squats'],
                ] as const
              ).map(([field, label, lifts]) => (
                <label key={field} className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
                    {label}
                  </span>
                  <input
                    type="number"
                    min="5"
                    step="5"
                    value={a[field]}
                    onChange={(e) => {
                      const limitLb = parseNullableNumber(e.target.value);
                      if (limitLb !== null && limitLb > 0)
                        onUpdateAssumptions({ [field]: limitLb });
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                  />
                  <span className="block text-[11px] text-[var(--alpine-muted)]">{lifts}</span>
                </label>
              ))}
            </div>
          </div>
          {/* Quick Variation Presets */}
          <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="font-display font-bold text-white text-sm uppercase tracking-wider">
                Quick Exercise Variation Presets
              </h3>
              <p className="text-[11px] text-[var(--alpine-muted)] mt-0.5">
                Rotate accessory exercises in one tap while keeping your 3 main barbell lifts.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {VARIATION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className="p-3 rounded-xl bg-white/[0.03] hover:bg-cyan-500/12 border border-[var(--alpine-line)] hover:border-cyan-400/35 text-left transition-all cursor-pointer space-y-1"
                >
                  <div className="font-display font-bold text-xs text-[var(--alpine-accent)]">{preset.label}</div>
                  <p className="text-[11px] text-[var(--alpine-muted)] leading-snug">{preset.description}</p>
                </button>
              ))}
            </div>
          </div>
          {/* Exercise catalog */}
          <div className="glass-card rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
              <h3 className="font-display font-bold text-white text-sm uppercase tracking-wider">
                Exercise Calibration ({EXERCISE_TEMPLATES.length} Slots · Apartment &amp; Office)
              </h3>
            </div>
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="history w-full text-left text-xs whitespace-nowrap">
                <thead className="bg-[var(--alpine-sidebar)] text-[var(--alpine-muted)] uppercase tracking-wider text-[10px] border-b border-[var(--alpine-line)] sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-3">Exercise</th>
                    <th className="px-3 py-3">Swap</th>
                    <th className="px-3 py-3">Day</th>
                    <th className="px-3 py-3">Load mode</th>
                    <th className="px-3 py-3">W1 Top lb</th>
                    <th className="px-3 py-3">Inc lb</th>
                    <th className="px-3 py-3">Ratios</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--alpine-line)]/45">
                  {EXERCISE_TEMPLATES.map((ex) => {
                    const cfg = state.exerciseConfigs[ex.id];
                    const resolved = resolveExerciseVariation(ex, cfg);
                    return (
                      <HistoryRow key={ex.id} title={resolved.name} info={ex.day}>
                        <td data-field="Exercise" className="px-3 py-2 font-medium text-white">
                          <div>{resolved.name}</div>
                          {resolved.isSwapped && (
                            <div className="text-[10px] text-[var(--alpine-accent)]/80">Default: {ex.name}</div>
                          )}
                        </td>
                        <td data-field="Swap" className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => onOpenSwapModal(ex.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/6 hover:bg-cyan-500/20 text-slate-200 hover:text-[var(--alpine-accent)] border border-[var(--alpine-line)] text-[11px] font-semibold cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            Swap
                          </button>
                        </td>
                        <td data-field="Day" className="px-3 py-2 text-[var(--alpine-muted)]">
                          {ex.day.slice(0, 3)}
                        </td>
                        <td data-field="Load mode" className="px-3 py-2">
                          <select
                            aria-label={resolved.name + ' · Load mode'}
                            value={cfg.loadMode}
                            onChange={(e) =>
                              onUpdateExerciseConfig(ex.id, {
                                loadMode: e.target.value as LoadMode,
                              })
                            }
                            className="h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-slate-200 cursor-pointer"
                          >
                            <option value="Total">Total</option>
                            <option value="Per hand">Per hand</option>
                            <option value="Per side">Per side</option>
                            <option value="Bodyweight">Bodyweight</option>
                          </select>
                        </td>
                        <td data-field="W1 Top lb" className="px-3 py-2">
                          <input
                            aria-label={resolved.name + ' · W1 Top lb'}
                            type="number"
                            disabled={cfg.loadMode === 'Bodyweight'}
                            placeholder="Blank"
                            value={cfg.topLoadLb ?? ''}
                            onChange={(e) =>
                              onUpdateExerciseConfig(ex.id, {
                                topLoadLb: parseNullableNumber(e.target.value),
                              })
                            }
                            className="w-20 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                          />
                        </td>
                        <td data-field="Inc lb" className="px-3 py-2">
                          <input
                            aria-label={resolved.name + ' · Inc lb'}
                            type="number"
                            step="0.5"
                            disabled={cfg.loadMode === 'Bodyweight'}
                            placeholder="—"
                            value={cfg.incrementLb ?? ''}
                            onChange={(e) =>
                              onUpdateExerciseConfig(ex.id, {
                                incrementLb: parseNullableNumber(e.target.value),
                              })
                            }
                            className="w-16 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                          />
                        </td>
                        <td data-field="Ratios" className="px-3 py-2 font-tabular text-[var(--alpine-muted)]">
                          {cfg.ratios
                            .map((r) => `${(r * 100).toFixed((r * 100) % 1 === 0 ? 0 : 1)}%`)
                            .join(' / ')}
                        </td>
                      </HistoryRow>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-white/6 text-[11px] text-[var(--alpine-muted)] space-y-1">
              <p>
                For dumbbells/cable per side, enter one hand/side. Volume is recorded-load × reps,
                not bilateral tonnage.
              </p>
              <p>
                Use lat pulldown for consistent load tracking; pull-ups: log added load only and
                note substitution.
              </p>
            </div>
          </div>
        </div>
      </details>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Timers and notifications</summary>
        <div className="space-y-4 pb-4">
          {(
            [
              ['autoStartRestTimer', 'Auto-start rest timer'],
              ['timerSoundEnabled', 'Timer sound'],
              ['hapticsEnabled', 'Haptics'],
              ['focusModeEnabled', 'Focus Mode'],
            ] as const
          ).map(([field, label]) => (
            <label className="flex gap-3 min-h-11 items-center" key={field}>
              <input
                type="checkbox"
                className="size-5 accent-[var(--alpine-accent)]"
                checked={prefs[field]}
                onChange={(e) => onPreferences({ [field]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>
      </details>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Integrations</summary>
        <div className="space-y-4 pb-4">
          {' '}
          <div className="glass-card rounded-2xl p-5 space-y-3 md:col-span-2 border border-cyan-400/25">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-[var(--alpine-accent)]" />
                  <h3 className="font-display font-bold text-white text-base">
                    Cloud Sync (Firebase)
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      syncStatus === 'synced'
                        ? 'bg-lime-500/15 text-[#b3dca2] border-lime-400/35'
                        : syncStatus === 'syncing' || syncStatus === 'connecting'
                          ? 'bg-cyan-500/15 text-[var(--alpine-accent)] border-cyan-400/35'
                          : syncStatus === 'offline'
                            ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                            : syncStatus === 'error'
                              ? 'bg-rose-500/15 text-rose-200 border-rose-400/35'
                              : 'bg-white/5 text-[var(--alpine-muted)] border-white/10'
                    }`}
                  >
                    {syncStatus === 'signed-out'
                      ? 'Not signed in'
                      : syncStatus === 'synced'
                        ? 'Synced'
                        : syncStatus === 'syncing'
                          ? 'Syncing…'
                          : syncStatus === 'connecting'
                            ? 'Connecting…'
                            : syncStatus === 'offline'
                              ? 'Offline'
                              : 'Error'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {userEmail ? (
                    <>
                      Connected as <strong className="text-white">{userEmail}</strong>.{' '}
                      {lastSyncedAt
                        ? `Last synced ${new Date(lastSyncedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`
                        : 'Every edit auto-saves to Cloud Firestore.'}
                    </>
                  ) : (
                    'Sign in with Google or email to automatically save and sync every workout across your phone and laptop.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] font-bold text-xs hover:brightness-105 cursor-pointer min-h-[44px] rounded-[var(--alpine-control-radius)]"
              >
                <Cloud className="w-4 h-4" />
                {userEmail ? 'Manage Sync & Account' : 'Sign In to Enable Sync'}
              </button>
            </div>
          </div>
          <button className="secondary" onClick={onRecovery}>
            Scheduled daily wellness sync · Recovery
          </button>
        </div>
      </details>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Backup and export</summary>
        <div className="space-y-4 pb-4">
          {' '}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="glass-card rounded-2xl p-5 space-y-3 md:col-span-2 border border-[var(--alpine-line)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-white text-base">
                    Training Blocks &amp; History ({blocks.length})
                  </h3>
                  <p className="text-xs text-[var(--alpine-muted)]">
                    Browse prior blocks without modifying your active block, or export any block to
                    Excel.
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {[...blocks]
                  .sort((a, b) => b.blockNumber - a.blockNumber)
                  .map((b) => {
                    const summary = summarizeTrainingState(b.state);
                    const isActive = b.id === activeBlockId;
                    const isViewed = b.id === viewedBlockId;
                    return (
                      <div
                        key={b.id}
                        className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
                          isViewed
                            ? 'bg-cyan-500/10 border-cyan-400/35'
                            : 'bg-white/[0.03] border-white/8'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-white">{b.name}</span>
                            {isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-lime-500/20 text-lime-200 border border-lime-400/35 text-[9px] font-bold uppercase">
                                Active
                              </span>
                            )}
                            {isViewed && !isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/35 text-[9px] font-bold uppercase">
                                Viewing
                              </span>
                            )}
                          </div>
                          <div className="font-tabular text-[11px] text-[var(--alpine-muted)]">
                            Start {b.state.assumptions.week1Monday} · {summary.sets} sets ·{' '}
                            {summary.sessions} sessions
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectViewedBlock(b.id)}
                            className="min-h-[34px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-100 border border-[var(--alpine-line)] font-semibold cursor-pointer"
                          >
                            {isViewed ? 'Viewing' : 'View'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportBlockXlsx(b.id)}
                            className="min-h-[34px] px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-[var(--alpine-accent)] border border-cyan-400/30 font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            .xlsx
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <h3 className="font-display font-bold text-white text-base">
                Export to Excel (.xlsx)
              </h3>
              <p className="text-xs text-[var(--alpine-muted)] leading-relaxed">
                Downloads a complete 10-sheet Excel workbook containing your current logs, pyramid
                targets, Garmin rolling averages, treadmill checks, weekly metrics, and 4-phase
                roadmap.
              </p>
              <button
                type="button"
                onClick={onExportXlsx}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] font-bold text-sm hover:brightness-105 cursor-pointer rounded-[var(--alpine-control-radius)]"
              >
                <Download className="w-4 h-4" />
                Download 10-Sheet Excel Workbook
              </button>
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <h3 className="font-display font-bold text-white text-base">
                JSON Backup & Transfer
              </h3>
              <p className="text-xs text-[var(--alpine-muted)] leading-relaxed">
                Move your entire training state between phone and laptop, or keep an offline
                snapshot. Data is stored locally in this browser.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onExportJson}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/8 hover:bg-white/12 text-slate-100 border border-[var(--alpine-line)] text-xs font-semibold cursor-pointer"
                >
                  <FileJson className="w-4 h-4 text-[var(--alpine-accent)]" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/8 hover:bg-white/12 text-slate-100 border border-[var(--alpine-line)] text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[#b3dca2]" />
                  Import JSON
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
              {importMsg && (
                <p
                  className={`text-xs font-medium ${importMsg.ok ? 'text-[#b3dca2]' : 'text-rose-300'}`}
                >
                  {importMsg.text}
                </p>
              )}
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <h3 className="font-display font-bold text-white text-base">Sample Data Preview</h3>
              <p className="text-xs text-[var(--alpine-muted)] leading-relaxed">
                Explore all 5 charts, progress rings, and progression badges using five weeks
                (W0–W4) of realistic demo logs. Your real data is safely stashed and restored on
                exit.
              </p>
              {isDemoMode ? (
                <button
                  type="button"
                  onClick={onExitDemo}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#eaca9f] text-[var(--alpine-on-accent)] font-bold text-xs cursor-pointer rounded-[var(--alpine-control-radius)]"
                >
                  <RefreshCcw className="w-4 h-4" />
                  Exit Preview & Restore My Data
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onEnableDemo}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-[var(--alpine-accent)] border border-cyan-400/35 font-semibold text-xs cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  Preview with Sample Data
                </button>
              )}
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3 border border-rose-500/20">
              <h3 className="font-display font-bold text-rose-200 text-base">Reset All Data</h3>
              <p className="text-xs text-[var(--alpine-muted)] leading-relaxed">
                Clears every logged set, cardio session, Garmin entry, treadmill test, and restores
                default settings.
              </p>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-400/30 font-semibold text-xs cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Reset Workbook to Blank
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="py-2.5 rounded-xl bg-white/8 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setConfirmReset(false);
                    }}
                    className="py-2.5 rounded-xl bg-rose-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </details>
      <details className="settings-group glass-card rounded-[var(--alpine-panel-radius)] px-4 sm:px-5">
        <summary>Help and onboarding</summary>
        <div className="space-y-4 pb-4">
          <button
            className="secondary"
            onClick={() => onPreferences({ onboardingDismissed: false })}
          >
            Show setup guide
          </button>
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 text-[var(--alpine-accent)]">
                <BookOpen className="w-4 h-4" />
                <h3 className="font-display font-bold text-white text-sm uppercase tracking-wider">
                  Setup and safety
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {GUIDE_STEPS.map((g) => (
                  <div
                    key={g.step}
                    className="p-3.5 rounded-xl bg-white/[0.03] border border-white/6 space-y-1"
                  >
                    <div className="font-display text-xs font-bold text-[var(--alpine-accent)]">{g.step}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{g.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {GUIDE_NOTES.map((n) => (
                <div
                  key={n.title}
                  className={`glass-card rounded-2xl p-4 space-y-1.5 ${
                    n.title.includes('Safety') ? 'border border-amber-400/30' : ''
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {n.title.includes('Safety') && (
                      <AlertTriangle className="w-4 h-4 text-amber-300" />
                    )}
                    <h4 className="font-display font-bold text-white text-sm">{n.title}</h4>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}
