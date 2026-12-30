import { HistoryRow } from '../components/HistoryRow';
import { Check, Cloud, Flame, HeartPulse, Play, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { detectTodayWeekAndDay } from '../engine/calculations';
import type {
  GarminImportPreview,
  GarminImportResult,
  GarminImportSummary,
  GarminMergeMode,
} from '../engine/garminImport';
import { weekLabel, weekName } from '../engine/schedule';
import type {
  ComputedWorkbook,
  GarminDailyInput,
  GlobalAssumptions,
  TreadmillTestInput,
  WellnessSyncConfig,
} from '../engine/types';
import { PhaseBadge, SegmentedTabs, fmtNum, parseNullableNumber } from '../components/ui';

type TrackSubTab = 'garmin' | 'treadmill' | 'metrics';

interface TrackViewProps {
  computed: ComputedWorkbook;
  assumptions: GlobalAssumptions;
  onUpdateGarmin: (dayIndex: number, patch: Partial<GarminDailyInput>) => void;
  onPreviewGarminCsv: (csvText: string, mode: GarminMergeMode) => GarminImportPreview;
  onImportGarminCsv: (csvText: string, mode: GarminMergeMode) => GarminImportResult;
  onUpdateTreadmill: (week: number, patch: Partial<TreadmillTestInput>) => void;
  onLaunchTreadmillTimer: () => void;
  cloudSignedIn?: boolean;
  cloudOnline?: boolean;
  wellnessSyncConfig?: WellnessSyncConfig | null;
  wellnessSyncBusy?: boolean;
  onUpdateWellnessSync?: (
    patch: Partial<Pick<WellnessSyncConfig, 'enabled' | 'mergeMode'>>
  ) => Promise<boolean>;
  onOpenAuth?: () => void;
}

function formatImportCounts(summary: GarminImportSummary): string {
  const skipped = [
    summary.skippedOutOfRange > 0 ? `${summary.skippedOutOfRange} out of range` : null,
    summary.skippedInvalidDate > 0 ? `${summary.skippedInvalidDate} invalid date` : null,
    summary.skippedMalformed > 0 ? `${summary.skippedMalformed} malformed` : null,
  ].filter(Boolean);
  const base =
    summary.daysUpdated === 0
      ? 'No new values to import (already up to date)'
      : `Updated ${summary.daysUpdated} day${summary.daysUpdated === 1 ? '' : 's'} (${summary.fieldsUpdated} value${summary.fieldsUpdated === 1 ? '' : 's'})`;
  return skipped.length > 0 ? `${base} · ${skipped.join(', ')} skipped` : base;
}

export function TrackView({
  computed,
  assumptions,
  onUpdateGarmin,
  onPreviewGarminCsv,
  onImportGarminCsv,
  onUpdateTreadmill,
  onLaunchTreadmillTimer,
  cloudSignedIn = false,
  cloudOnline = true,
  wellnessSyncConfig = null,
  wellnessSyncBusy = false,
  onUpdateWellnessSync,
  onOpenAuth,
}: TrackViewProps) {
  const [subTab, setSubTab] = useState<TrackSubTab>('garmin');
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [csvDraft, setCsvDraft] = useState<{ fileName: string; csvText: string } | null>(null);
  const [mergeMode, setMergeMode] = useState<GarminMergeMode>('fill-empty');
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const csvPreview = csvDraft ? onPreviewGarminCsv(csvDraft.csvText, mergeMode) : null;

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportFeedback(null);
      setMergeMode('fill-empty');
      setCsvDraft({ fileName: file.name, csvText: String(reader.result ?? '') });
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.onerror = () => {
      setImportFeedback({ ok: false, text: 'Could not read the selected CSV file.' });
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleConfirmCsvImport = () => {
    if (!csvDraft || !csvPreview || csvPreview.error) return;
    const result = onImportGarminCsv(csvDraft.csvText, mergeMode);
    setImportFeedback({ ok: true, text: formatImportCounts(result.summary) });
    setCsvDraft(null);
  };

  const todayInfo = detectTodayWeekAndDay(assumptions);
  const todayGarmin =
    computed.garminDays.find((d) => d.dayIndex === todayInfo.dayIndex) ?? computed.garminDays[0];
  const latestVo2 =
    computed.dashboard.recoveryMilestones.find((m) => m.id === 'vo2')?.latest ?? null;

  const filteredGarmin = computed.garminDays.filter((d) =>
    weekFilter === 'all' ? true : d.week === Number(weekFilter)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]/85">
            Biometrics & Testing
          </p>
          <h2 className="font-display text-2xl font-bold text-white tracking-tight mt-0.5">
            Recovery
          </h2>
        </div>

        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { id: 'garmin', label: 'Garmin Daily' },
            { id: 'treadmill', label: 'Treadmill Tests' },
            { id: 'metrics', label: 'Weekly Metrics' },
          ]}
        />
      </div>

      {/* GARMIN DAILY */}
      {subTab === 'garmin' && (
        <div className="space-y-4">
          {/* Quick Today's Garmin Card */}
          <div className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border border-[var(--alpine-line)]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[var(--alpine-accent)]" />
                <h3 className="font-display font-bold text-white text-sm">
                  Quick Log · {todayGarmin.dateLabel} ({weekLabel(todayGarmin.week)})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-tabular text-xs">
                <span className="text-[#b3dca2]">Latest VO2: {fmtNum(latestVo2, 1)}</span>
                <span className="text-[var(--alpine-accent)]">7d RHR: {fmtNum(todayGarmin.rhr7dAvg, 1)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                  RHR bpm
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="e.g. 56"
                  value={todayGarmin.rhr ?? ''}
                  onChange={(e) =>
                    onUpdateGarmin(todayGarmin.dayIndex, {
                      rhr: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                  HRV ms
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="e.g. 50"
                  value={todayGarmin.hrv ?? ''}
                  onChange={(e) =>
                    onUpdateGarmin(todayGarmin.dayIndex, {
                      hrv: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                  VO2 max
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  placeholder="e.g. 42"
                  value={todayGarmin.vo2 ?? ''}
                  onChange={(e) =>
                    onUpdateGarmin(todayGarmin.dayIndex, {
                      vo2: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                  Sleep h
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  placeholder="e.g. 7.5"
                  value={todayGarmin.sleepH ?? ''}
                  onChange={(e) =>
                    onUpdateGarmin(todayGarmin.dayIndex, {
                      sleepH: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                  Body wt lb
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  placeholder="e.g. 185"
                  value={todayGarmin.bodyWtLb ?? ''}
                  onChange={(e) =>
                    onUpdateGarmin(todayGarmin.dayIndex, {
                      bodyWtLb: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                  Fatigue 1–5
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="5"
                  placeholder="e.g. 3"
                  value={todayGarmin.fatigue ?? ''}
                  onChange={(e) =>
                    onUpdateGarmin(todayGarmin.dayIndex, {
                      fatigue: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                />
              </label>
            </div>
          </div>

          <RecoverySummary
            days={computed.garminDays.filter((d) => d.dayIndex <= todayGarmin.dayIndex)}
          />
          {/* Opt-in Scheduled Daily Wellness Sync (Firebase) */}
          <div className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border border-[var(--alpine-line)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[var(--alpine-accent)]" />
                <h3 className="font-display font-bold text-white text-sm">
                  Scheduled Daily Wellness Sync
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    !cloudSignedIn
                      ? 'bg-[var(--alpine-tint)]/55 text-[var(--alpine-muted)] border-[var(--alpine-line)]'
                      : wellnessSyncConfig?.lastStatus === 'error'
                        ? 'bg-rose-500/15 text-rose-200 border-rose-400/35'
                        : wellnessSyncConfig?.enabled
                          ? 'bg-lime-500/15 text-lime-200 border-lime-400/35'
                          : 'bg-white/5 text-slate-300 border-white/10'
                  }`}
                >
                  {!cloudSignedIn
                    ? 'Signed out'
                    : wellnessSyncConfig?.enabled
                      ? wellnessSyncConfig.lastStatus === 'error'
                        ? 'Error'
                        : 'Enabled'
                      : 'Disabled'}
                </span>
              </div>

              {cloudSignedIn && onUpdateWellnessSync ? (
                <button
                  type="button"
                  disabled={wellnessSyncBusy || !cloudOnline}
                  onClick={() =>
                    void onUpdateWellnessSync({
                      enabled: !(wellnessSyncConfig?.enabled === true),
                    })
                  }
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    wellnessSyncConfig?.enabled
                      ? 'bg-white/8 hover:bg-white/14 text-slate-100 border-white/15'
                      : 'bg-[var(--alpine-accent)] hover:brightness-105 text-[var(--alpine-on-accent)] border-[var(--alpine-accent)]'
                  }`}
                >
                  {wellnessSyncConfig?.enabled ? 'Disable Daily Sync' : 'Enable Daily Sync'}
                </button>
              ) : (
                onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="min-h-[44px] px-3.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/80 hover:bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-line)] text-xs font-semibold cursor-pointer"
                  >
                    Sign in to enable
                  </button>
                )
              )}
            </div>

            <p className="text-[11px] text-[var(--alpine-muted)] leading-relaxed">
              Opt-in server-side sync via Intervals.icu merges valid RHR, HRV, VO2, sleep, and body
              weight into your active block daily — preserving manual fatigue, notes, workouts, and
              tests. Manual entry and offline CSV import always work without this.
            </p>

            {cloudSignedIn && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="text-slate-300 font-tabular space-x-2">
                  <span>
                    Last sync:{' '}
                    <strong className="text-white">
                      {wellnessSyncConfig?.lastSyncAt
                        ? new Date(wellnessSyncConfig.lastSyncAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })
                        : 'Never'}
                    </strong>
                  </span>
                  {wellnessSyncConfig?.lastSummary && (
                    <span className="text-[var(--alpine-muted)]">· {wellnessSyncConfig.lastSummary}</span>
                  )}
                </div>

                {wellnessSyncConfig?.enabled && onUpdateWellnessSync && (
                  <select
                    aria-label="Scheduled sync merge mode"
                    disabled={wellnessSyncBusy || !cloudOnline}
                    value={wellnessSyncConfig.mergeMode}
                    onChange={(e) =>
                      void onUpdateWellnessSync({
                        mergeMode: e.target.value as 'overwrite-biometrics' | 'fill-empty',
                      })
                    }
                    className="h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-[11px] text-slate-200 cursor-pointer disabled:opacity-45"
                  >
                    <option value="overwrite-biometrics">Update Garmin metrics</option>
                    <option value="fill-empty">Fill blanks only</option>
                  </select>
                )}
              </div>
            )}

            {cloudSignedIn && !cloudOnline && (
              <p className="text-[11px] text-[#eaca9f]">
                Offline — scheduled sync settings can be changed when reconnected.
              </p>
            )}

            {wellnessSyncConfig?.lastError && (
              <p role="alert" className="text-[11px] text-rose-300">
                {wellnessSyncConfig.lastError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter Garmin week"
                value={weekFilter}
                onChange={(e) => setWeekFilter(e.target.value)}
                className="h-9 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-slate-200 cursor-pointer"
              >
                <option value="all">All {computed.garminDays.length} days</option>
                {computed.timeline.map(({ id }) => (
                  <option key={id} value={String(id)}>
                    {weekName(id)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/75 hover:bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/40 text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileChange}
                className="hidden"
              />
            </div>
            <span className="text-[11px] text-[var(--alpine-muted)]">
              Rolling averages use available observations in trailing 7d / 28d windows
            </span>
          </div>

          {importFeedback && (
            <div
              role="status"
              className={`rounded-xl px-3.5 py-2.5 border flex items-start justify-between gap-2 text-xs ${
                importFeedback.ok
                  ? 'bg-lime-500/10 border-lime-400/35 text-lime-100'
                  : 'bg-rose-500/10 border-rose-400/35 text-rose-100'
              }`}
            >
              <span>{importFeedback.text}</span>
              <button
                type="button"
                onClick={() => setImportFeedback(null)}
                aria-label="Dismiss import message"
                className="text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {csvDraft && csvPreview && (
            <div className="glass-card rounded-2xl p-4 border border-cyan-400/35 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-white text-sm">
                    Intervals.icu Wellness CSV Preview
                  </h3>
                  <p className="text-[11px] text-[var(--alpine-muted)] truncate mt-0.5">{csvDraft.fileName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCsvDraft(null)}
                  aria-label="Cancel CSV import"
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {csvPreview.error ? (
                <div
                  role="alert"
                  className="rounded-xl p-3 bg-rose-500/10 border border-rose-400/35 text-xs text-rose-200"
                >
                  {csvPreview.error}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMergeMode('fill-empty')}
                      aria-pressed={mergeMode === 'fill-empty'}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        mergeMode === 'fill-empty'
                          ? 'bg-cyan-400/20 text-cyan-100 border-cyan-400/45'
                          : 'bg-white/[0.03] text-[var(--alpine-muted)] border-white/10 hover:text-slate-200'
                      }`}
                    >
                      Fill blanks only (safe default)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMergeMode('overwrite-biometrics')}
                      aria-pressed={mergeMode === 'overwrite-biometrics'}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        mergeMode === 'overwrite-biometrics'
                          ? 'bg-amber-400/20 text-amber-100 border-amber-400/45'
                          : 'bg-white/[0.03] text-[var(--alpine-muted)] border-white/10 hover:text-slate-200'
                      }`}
                    >
                      Overwrite Garmin metrics
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-tabular text-xs">
                    <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] p-2">
                      <div className="text-[10px] font-sans uppercase text-[var(--alpine-muted)]">
                        Matched days
                      </div>
                      <div className="font-bold text-white mt-0.5">
                        {csvPreview.summary.daysMatched}
                      </div>
                    </div>
                    <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] p-2">
                      <div className="text-[10px] font-sans uppercase text-[var(--alpine-muted)]">
                        Days to update
                      </div>
                      <div className="font-bold text-[var(--alpine-accent)] mt-0.5">
                        {csvPreview.summary.daysUpdated}
                      </div>
                    </div>
                    <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] p-2">
                      <div className="text-[10px] font-sans uppercase text-[var(--alpine-muted)]">
                        Values to update
                      </div>
                      <div className="font-bold text-[#b3dca2] mt-0.5">
                        {csvPreview.summary.fieldsUpdated}
                      </div>
                    </div>
                    <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] p-2">
                      <div className="text-[10px] font-sans uppercase text-[var(--alpine-muted)]">
                        Skipped rows
                      </div>
                      <div className="font-bold text-[#eaca9f] mt-0.5">
                        {csvPreview.summary.skippedOutOfRange +
                          csvPreview.summary.skippedInvalidDate +
                          csvPreview.summary.skippedMalformed}
                      </div>
                    </div>
                  </div>

                  {(csvPreview.summary.skippedOutOfRange > 0 ||
                    csvPreview.summary.skippedInvalidDate > 0 ||
                    csvPreview.summary.skippedMalformed > 0) && (
                    <p className="text-[11px] text-[#eaca9f]/90">
                      Skipped: {csvPreview.summary.skippedOutOfRange} outside active timeline ·{' '}
                      {csvPreview.summary.skippedInvalidDate} invalid date ·{' '}
                      {csvPreview.summary.skippedMalformed} malformed.
                    </p>
                  )}

                  {csvPreview.dayChanges.length > 0 ? (
                    <div className="max-h-52 overflow-y-auto rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] divide-y divide-[var(--alpine-line)]/45">
                      {csvPreview.dayChanges.map((day) => (
                        <div
                          key={day.dayIndex}
                          className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]"
                        >
                          <span className="font-tabular font-semibold text-slate-200 shrink-0">
                            {day.dateLabel} ({day.dateIso})
                          </span>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-tabular text-slate-300">
                            {day.changes.map((c) => (
                              <span key={c.field}>
                                <span className="text-[var(--alpine-muted)]">{c.label}:</span>{' '}
                                {c.before !== null ? c.before : '—'} →{' '}
                                <strong className="text-[var(--alpine-accent)]">{c.after}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-300">
                      All matched dates are already up to date with these settings.
                    </p>
                  )}

                  <p className="text-[11px] text-[var(--alpine-muted)]">
                    Manual fatigue ratings, notes, workouts, set logs, and treadmill tests are never
                    changed.
                  </p>
                </>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCsvDraft(null)}
                  className="h-10 px-4 rounded-xl bg-white/8 hover:bg-white/12 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(csvPreview.error) || csvPreview.summary.daysUpdated === 0}
                  onClick={handleConfirmCsvImport}
                  className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-xs font-bold ${
                    Boolean(csvPreview.error) || csvPreview.summary.daysUpdated === 0
                      ? 'bg-white/10 text-slate-500 cursor-not-allowed'
                      : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  Apply Import
                </button>
              </div>
            </div>
          )}

          {/* 84-day Garmin Table */}
          <div className="glass-card rounded-[var(--alpine-panel-radius)] overflow-hidden">
            <div className="overflow-x-auto max-h-[65vh]">
              <table className="history w-full text-left text-xs whitespace-nowrap">
                <thead className="bg-[var(--alpine-sidebar)] text-[var(--alpine-muted)] uppercase tracking-wider text-[10px] border-b border-[var(--alpine-line)] sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Wk</th>
                    <th className="px-3 py-3">RHR</th>
                    <th className="px-3 py-3">HRV</th>
                    <th className="px-3 py-3">VO2</th>
                    <th className="px-3 py-3">Sleep h</th>
                    <th className="px-3 py-3">Wt lb</th>
                    <th className="px-3 py-3">Fatg</th>
                    <th className="px-3 py-3">RHR 7d</th>
                    <th className="px-3 py-3">RHR 28d</th>
                    <th className="px-3 py-3">HRV 7d</th>
                    <th className="px-3 py-3">HRV 28d</th>
                    <th className="px-3 py-3">Slp 7d</th>
                    <th className="px-3 py-3">Slp 28d</th>
                    <th className="px-3 py-3">VO2 7d</th>
                    <th className="px-3 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--alpine-line)]/45">
                  {filteredGarmin.map((d) => (
                    <HistoryRow
                      key={d.dayIndex}
                      title={d.dateLabel + ' · ' + weekLabel(d.week)}
                      info={
                        'RHR ' +
                        fmtNum(d.rhr) +
                        ' · HRV ' +
                        fmtNum(d.hrv) +
                        ' · Sleep ' +
                        fmtNum(d.sleepH)
                      }
                      className={d.dayIndex === todayInfo.dayIndex ? 'bg-[var(--alpine-tint)]/45' : ''}
                    >
                      <td data-field="Date" className="px-3 py-1.5 font-tabular text-slate-200">
                        {d.dateLabel}
                      </td>
                      <td data-field="Wk" className="px-3 py-1.5 font-tabular text-[var(--alpine-muted)]">
                        {weekLabel(d.week)}
                      </td>
                      <td data-field="RHR" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · RHR'}
                          type="number"
                          inputMode="numeric"
                          value={d.rhr ?? ''}
                          onChange={(e) =>
                            onUpdateGarmin(d.dayIndex, { rhr: parseNullableNumber(e.target.value) })
                          }
                          className="w-14 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                        />
                      </td>
                      <td data-field="HRV" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · HRV'}
                          type="number"
                          inputMode="numeric"
                          value={d.hrv ?? ''}
                          onChange={(e) =>
                            onUpdateGarmin(d.dayIndex, { hrv: parseNullableNumber(e.target.value) })
                          }
                          className="w-14 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                        />
                      </td>
                      <td data-field="VO2" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · VO2'}
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          value={d.vo2 ?? ''}
                          onChange={(e) =>
                            onUpdateGarmin(d.dayIndex, { vo2: parseNullableNumber(e.target.value) })
                          }
                          className="w-14 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                        />
                      </td>
                      <td data-field="Sleep h" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · Sleep h'}
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          value={d.sleepH ?? ''}
                          onChange={(e) =>
                            onUpdateGarmin(d.dayIndex, {
                              sleepH: parseNullableNumber(e.target.value),
                            })
                          }
                          className="w-14 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                        />
                      </td>
                      <td data-field="Wt lb" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · Wt lb'}
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          value={d.bodyWtLb ?? ''}
                          onChange={(e) =>
                            onUpdateGarmin(d.dayIndex, {
                              bodyWtLb: parseNullableNumber(e.target.value),
                            })
                          }
                          className="w-16 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                        />
                      </td>
                      <td data-field="Fatg" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · Fatg'}
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max="5"
                          value={d.fatigue ?? ''}
                          onChange={(e) =>
                            onUpdateGarmin(d.dayIndex, {
                              fatigue: parseNullableNumber(e.target.value),
                            })
                          }
                          className="w-12 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                        />
                      </td>
                      <td data-field="RHR 7d" className="px-3 py-1.5 font-tabular text-[var(--alpine-accent)]">
                        {fmtNum(d.rhr7dAvg, 1)}
                      </td>
                      <td data-field="RHR 28d" className="px-3 py-1.5 font-tabular text-[#eaca9f]">
                        {fmtNum(d.rhr28dAvg, 1)}
                      </td>
                      <td data-field="HRV 7d" className="px-3 py-1.5 font-tabular text-slate-300">
                        {fmtNum(d.hrv7dAvg, 1)}
                      </td>
                      <td data-field="HRV 28d" className="px-3 py-1.5 font-tabular text-[var(--alpine-muted)]">
                        {fmtNum(d.hrv28dAvg, 1)}
                      </td>
                      <td data-field="Slp 7d" className="px-3 py-1.5 font-tabular text-slate-300">
                        {fmtNum(d.sleep7dAvg, 1)}
                      </td>
                      <td data-field="Slp 28d" className="px-3 py-1.5 font-tabular text-[var(--alpine-muted)]">
                        {fmtNum(d.sleep28dAvg, 1)}
                      </td>
                      <td data-field="VO2 7d" className="px-3 py-1.5 font-tabular text-[#b3dca2]">
                        {fmtNum(d.vo27dAvg, 1)}
                      </td>
                      <td data-field="Notes" className="px-2 py-1.5">
                        <input
                          placeholder="—"
                          aria-label={d.dateLabel + ' · Notes'}
                          type="text"
                          value={d.notes}
                          onChange={(e) => onUpdateGarmin(d.dayIndex, { notes: e.target.value })}
                          className="w-32 h-8 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-slate-200"
                        />
                      </td>
                    </HistoryRow>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TREADMILL TESTS */}
      {subTab === 'treadmill' && (
        <div className="space-y-4">
          <div className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border border-[#eaca9f]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#eaca9f]">
                <Flame className="w-4 h-4" />
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Standardized Protocol
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-200">
                5-min warm-up before the{' '}
                <strong className="font-tabular">
                  {computed.treadmillTests[0]?.durationMin}-min
                </strong>{' '}
                test at{' '}
                <strong className="font-tabular">
                  {computed.treadmillTests[0]?.speedMph} mph /{' '}
                  {computed.treadmillTests[0]?.inclinePct}% incline
                </strong>
                . Record final 5-minute mean HR. Replace Thursday aerobic work.
              </p>
            </div>
            <button
              type="button"
              onClick={onLaunchTreadmillTimer}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#eaca9f] text-[var(--alpine-on-accent)] font-bold text-xs hover:brightness-105 cursor-pointer min-h-[44px]"
            >
              <Play className="w-3.5 h-3.5" />
              Launch Test Timer
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {computed.treadmillTests.map((t) => (
              <div key={t.week} className="glass-card rounded-[var(--alpine-panel-radius)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
                      Week {t.week} · {t.plannedDateLabel}
                    </div>
                    <div className="font-tabular text-xs text-[var(--alpine-muted)] mt-0.5">
                      Planned: {t.speedMph} mph · {t.inclinePct}% · {t.durationMin} min
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        t.matchedSettings === 'Yes'
                          ? 'bg-lime-500/15 text-[#b3dca2] border-lime-400/35'
                          : t.matchedSettings === 'No'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-400/35'
                            : 'bg-[var(--alpine-tint)]/55 text-[var(--alpine-muted)] border-[var(--alpine-line)]'
                      }`}
                    >
                      {t.matchedSettings === 'Yes'
                        ? 'Matched'
                        : t.matchedSettings === 'No'
                          ? 'Mismatch'
                          : 'Pending'}
                    </span>
                    {t.hrVsBaseline !== null && (
                      <span
                        className={`font-tabular text-xs font-bold ${
                          t.hrVsBaseline <= 0 ? 'text-[#b3dca2]' : 'text-rose-300'
                        }`}
                      >
                        {t.hrVsBaseline > 0 ? `+${t.hrVsBaseline}` : t.hrVsBaseline} bpm vs W1
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--alpine-muted)] uppercase font-semibold">
                      Final 5m HR
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      placeholder="bpm"
                      value={t.final5mHr ?? ''}
                      onChange={(e) =>
                        onUpdateTreadmill(t.week, {
                          final5mHr: parseNullableNumber(e.target.value),
                        })
                      }
                      className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--alpine-muted)] uppercase font-semibold">RPE</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      value={t.rpe ?? ''}
                      onChange={(e) =>
                        onUpdateTreadmill(t.week, { rpe: parseNullableNumber(e.target.value) })
                      }
                      className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                    />
                  </label>
                  <label className="space-y-1 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-[var(--alpine-muted)] uppercase font-semibold">
                      Actual date
                    </span>
                    <input
                      type="date"
                      value={t.actualDate}
                      onChange={(e) => onUpdateTreadmill(t.week, { actualDate: e.target.value })}
                      className="w-full h-10 px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--alpine-muted)] uppercase font-semibold">
                      Act speed
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      placeholder={String(t.speedMph)}
                      value={t.actualSpeed ?? ''}
                      onChange={(e) =>
                        onUpdateTreadmill(t.week, {
                          actualSpeed: parseNullableNumber(e.target.value),
                        })
                      }
                      className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--alpine-muted)] uppercase font-semibold">
                      Act incline %
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      placeholder={String(t.inclinePct)}
                      value={t.actualIncline ?? ''}
                      onChange={(e) =>
                        onUpdateTreadmill(t.week, {
                          actualIncline: parseNullableNumber(e.target.value),
                        })
                      }
                      className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--alpine-muted)] uppercase font-semibold">
                      Act min
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      placeholder={String(t.durationMin)}
                      value={t.actualMin ?? ''}
                      onChange={(e) =>
                        onUpdateTreadmill(t.week, {
                          actualMin: parseNullableNumber(e.target.value),
                        })
                      }
                      className="w-full h-10 px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-sm text-white"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  placeholder="Conditions, room temp, caffeine, machine notes..."
                  value={t.notes}
                  onChange={(e) => onUpdateTreadmill(t.week, { notes: e.target.value })}
                  className="w-full h-9 px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-slate-200 placeholder:text-slate-500"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* WEEKLY METRICS */}
      {subTab === 'metrics' && (
        <div className="glass-card rounded-[var(--alpine-panel-radius)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="history w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-[var(--alpine-sidebar)] text-[var(--alpine-muted)] uppercase tracking-wider text-[10px] border-b border-[var(--alpine-line)]">
                <tr>
                  <th className="px-3 py-3">Wk</th>
                  <th className="px-3 py-3">Start</th>
                  <th className="px-3 py-3">Phase</th>
                  <th className="px-3 py-3">Sess</th>
                  <th className="px-3 py-3">Plan m</th>
                  <th className="px-3 py-3">Act m</th>
                  <th className="px-3 py-3">Cardio %</th>
                  <th className="px-3 py-3">Plan sets</th>
                  <th className="px-3 py-3">Done sets</th>
                  <th className="px-3 py-3">Volume</th>
                  <th className="px-3 py-3">Bench e1RM</th>
                  <th className="px-3 py-3">Squat e1RM</th>
                  <th className="px-3 py-3">DL e1RM</th>
                  <th className="px-3 py-3">RHR mean</th>
                  <th className="px-3 py-3">RHR 7d</th>
                  <th className="px-3 py-3">RHR 28d</th>
                  <th className="px-3 py-3">HRV mean</th>
                  <th className="px-3 py-3">Sleep avg</th>
                  <th className="px-3 py-3">VO2 mean</th>
                  <th className="px-3 py-3">Test HR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alpine-line)]/45 font-tabular">
                {computed.weeklyMetrics.map((w) => (
                  <HistoryRow
                    key={w.week}
                    title={weekName(w.week)}
                    info={w.weekStartLabel + ' · ' + w.sessionsDone + ' workouts'}
                  >
                    <td data-field="Wk" className="px-3 py-2.5 font-bold text-white">
                      {weekLabel(w.week)}
                    </td>
                    <td data-field="Start" className="px-3 py-2.5 text-[var(--alpine-muted)]">
                      {w.weekStartLabel}
                    </td>
                    <td data-field="Phase" className="px-3 py-2.5 font-sans">
                      <PhaseBadge phase={w.phase} />
                    </td>
                    <td data-field="Sess" className="px-3 py-2.5 text-slate-200">
                      {w.phase === 'Vacation' ? 'Off' : `${w.sessionsDone}/${w.sessionsPlanned}`}
                      {w.sessionsDropped > 0 && (
                        <span className="text-rose-300"> · {w.sessionsDropped} dropped</span>
                      )}
                    </td>
                    <td data-field="Plan m" className="px-3 py-2.5 text-[var(--alpine-muted)]">
                      {w.planMin}
                    </td>
                    <td data-field="Act m" className="px-3 py-2.5 text-[var(--alpine-accent)]">
                      {w.actualMin ?? '—'}
                    </td>
                    <td data-field="Cardio %" className="px-3 py-2.5 text-[var(--alpine-accent)]">
                      {w.cardioCompletion !== null
                        ? `${Math.round(w.cardioCompletion * 100)}%`
                        : '—'}
                    </td>
                    <td data-field="Plan sets" className="px-3 py-2.5 text-[var(--alpine-muted)]">
                      {w.plannedSets}
                    </td>
                    <td data-field="Done sets" className="px-3 py-2.5 text-[#b3dca2]">
                      {w.loggedSets}
                    </td>
                    <td data-field="Volume" className="px-3 py-2.5 text-slate-200">
                      {w.volumeLbReps !== null ? Math.round(w.volumeLbReps).toLocaleString() : '—'}
                    </td>
                    <td data-field="Bench e1RM" className="px-3 py-2.5 text-[var(--alpine-accent)]">
                      {fmtNum(w.benchE1rm, 1)}
                    </td>
                    <td data-field="Squat e1RM" className="px-3 py-2.5 text-[#b3dca2]">
                      {fmtNum(w.squatE1rm, 1)}
                    </td>
                    <td data-field="DL e1RM" className="px-3 py-2.5 text-indigo-300">
                      {fmtNum(w.deadliftE1rm, 1)}
                    </td>
                    <td data-field="RHR mean" className="px-3 py-2.5 text-slate-300">
                      {fmtNum(w.rhrMean, 1)}
                    </td>
                    <td data-field="RHR 7d" className="px-3 py-2.5 text-[var(--alpine-accent)]">
                      {fmtNum(w.rhr7dEnd, 1)}
                    </td>
                    <td data-field="RHR 28d" className="px-3 py-2.5 text-[#eaca9f]">
                      {fmtNum(w.rhr28dEnd, 1)}
                    </td>
                    <td data-field="HRV mean" className="px-3 py-2.5 text-slate-300">
                      {fmtNum(w.hrvMean, 1)}
                    </td>
                    <td data-field="Sleep avg" className="px-3 py-2.5 text-slate-300">
                      {fmtNum(w.sleepHAvg, 1)}
                    </td>
                    <td data-field="VO2 mean" className="px-3 py-2.5 text-lime-200">
                      {fmtNum(w.vo2Mean, 1)}
                    </td>
                    <td data-field="Test HR" className="px-3 py-2.5 text-rose-300">
                      {fmtNum(w.testHr, 1)}
                    </td>
                  </HistoryRow>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function RecoverySummary({ days }: { days: ComputedWorkbook['garminDays'] }) {
  const recent = days.slice(-7);
  return (
    <section className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5">
      <h3 className="font-bold text-white">7-day averages · through {recent.at(-1)?.dateLabel}</h3>
      <p className="text-xs text-[var(--alpine-muted)] mt-0.5">
        Direction compares the first and last recorded readings.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-3">
        {(
          [
            ['rhr', 'RHR', 'bpm'],
            ['hrv', 'HRV', 'ms'],
            ['sleepH', 'Sleep', 'h'],
            ['vo2', 'VO₂', 'ml/kg/min'],
          ] as const
        ).map(([field, label, unit]) => {
          const values = recent.flatMap((d) => d[field] ?? []);
          const delta = values.at(-1)! - values[0];
          const direction =
            values.length < 2
              ? 'No trend'
              : delta === 0
                ? '→ Stable'
                : delta > 0
                  ? '↑ Up'
                  : '↓ Down';
          const mean = values.length
            ? fmtNum(values.reduce((a, b) => a + b, 0) / values.length) + ' ' + unit
            : '—';
          return (
            <div key={field} className="text-sm text-[var(--alpine-text)]">
              {label}
              <strong className="text-[var(--alpine-accent)] font-tabular block text-lg font-bold mt-0.5">
                {mean}
              </strong>
              <span className="text-xs text-[var(--alpine-muted)]">
                {direction} · {values.length}/7 days
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
