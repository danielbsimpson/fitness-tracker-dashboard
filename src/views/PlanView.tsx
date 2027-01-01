import { HistoryRow } from '../components/HistoryRow';
import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { EXERCISE_TEMPLATES } from '../data/templateData';
import { formatTargetLabel } from '../engine/calculations';
import { CALENDAR_DAYS, weekLabel, weekName } from '../engine/schedule';
import type {
  ComputedWorkbook,
  DayOfWeek,
  NextTargetOverride,
  SessionLogInput,
  SessionStatus,
  SetLogInput,
} from '../engine/types';
import {
  ActionBadge,
  PhaseBadge,
  SegmentedTabs,
  fmtNum,
  parseNullableNumber,
} from '../components/ui';

type PlanSubTab = 'weekly' | 'exercise' | 'sets';

interface PlanViewProps {
  selectedWeek: number;
  onReview: (week: number, day: DayOfWeek) => void;
  computed: ComputedWorkbook;
  onUpdateSession: (key: string, patch: Partial<SessionLogInput>) => void;
  onUpdateSet: (key: string, patch: Partial<SetLogInput>) => void;
  onUpdateExerciseNote: (epKey: string, note: string) => void;
  onSetTargetOverride: (
    week: number,
    day: DayOfWeek,
    exerciseId: string,
    override: NextTargetOverride
  ) => void;
  onClearTargetOverride: (week: number, day: DayOfWeek, exerciseId: string) => void;
  onJumpToSession: (week: number, day: DayOfWeek) => void;
}

export function PlanView({
  selectedWeek,
  onReview,
  computed,
  onUpdateSession,
  onUpdateSet,
  onUpdateExerciseNote,
  onSetTargetOverride,
  onClearTargetOverride,
  onJumpToSession,
}: PlanViewProps) {
  const [subTab, setSubTab] = useState<PlanSubTab>('weekly');
  const [weekFilter, setWeekFilter] = useState<string>(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
      ? String(selectedWeek)
      : 'all'
  );
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [gymFilter, setGymFilter] = useState<string>('all');
  const [exerciseFilter, setExerciseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filteredSessions = computed.sessions.filter((s) => {
    if (weekFilter !== 'all' && s.week !== Number(weekFilter)) return false;
    if (gymFilter !== 'all' && s.gym !== gymFilter) return false;
    if (statusFilter !== 'all' && (s.status || 'Open') !== statusFilter) return false;
    return true;
  });

  // Vacations have no sessions of their own, so the weekly table shows them as a divider
  const weeklyRows = computed.timeline
    .map(({ id, kind }) => ({
      id,
      isVacation: kind === 'vacation',
      sessions: filteredSessions.filter((s) => s.week === id),
    }))
    .filter(({ id, isVacation, sessions }) =>
      isVacation
        ? gymFilter === 'all' &&
          statusFilter === 'all' &&
          (weekFilter === 'all' || id === Number(weekFilter))
        : sessions.length > 0
    );

  const filteredExercises = computed.exercisePlans.filter((ep) => {
    if (weekFilter !== 'all' && ep.week !== Number(weekFilter)) return false;
    if (dayFilter !== 'all' && (ep.calendarDay ?? 'Dropped') !== dayFilter) return false;
    if (exerciseFilter !== 'all' && ep.exerciseId !== exerciseFilter) return false;
    return true;
  });

  const filteredSets = computed.setLogs.filter((sl) => {
    if (weekFilter !== 'all' && sl.week !== Number(weekFilter)) return false;
    if (dayFilter !== 'all' && (sl.calendarDay ?? 'Dropped') !== dayFilter) return false;
    if (exerciseFilter !== 'all' && sl.exerciseId !== exerciseFilter) return false;
    if (statusFilter !== 'all' && (sl.status || 'Open') !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]/85">
            Full Workbook Tables
          </p>
          <h2 className="font-display text-2xl font-bold text-white tracking-tight mt-0.5">
            Program
          </h2>
        </div>

        <SegmentedTabs
          value={subTab}
          onChange={(next) => {
            setSubTab(next);
            setStatusFilter('all');
          }}
          options={[
            { id: 'weekly', label: `Weekly Plan (${computed.sessions.length})` },
            { id: 'exercise', label: `Exercise Plan (${computed.exercisePlans.length})` },
            { id: 'sets', label: `Set Log (${computed.setLogs.length.toLocaleString()})` },
          ]}
        />
      </div>

      {/* Filters */}
      <div className="glass-card rounded-[var(--alpine-panel-radius)] p-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter week"
          value={weekFilter}
          onChange={(e) => setWeekFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-[var(--alpine-text)] cursor-pointer"
        >
          <option value="all">All weeks (0–12)</option>
          {computed.timeline.map(({ id }) => (
            <option key={id} value={String(id)}>
              {weekName(id)}
            </option>
          ))}
        </select>

        {subTab === 'weekly' && (
          <select
            aria-label="Filter gym"
            value={gymFilter}
            onChange={(e) => setGymFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-[var(--alpine-text)] cursor-pointer"
          >
            <option value="all">All gyms</option>
            <option value="Apartment">Apartment</option>
            <option value="Office">Office</option>
          </select>
        )}

        {subTab !== 'weekly' && (
          <>
            <select
              aria-label="Filter day"
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-[var(--alpine-text)] cursor-pointer"
            >
              <option value="all">All days</option>
              {[...CALENDAR_DAYS, 'Dropped'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter exercise"
              value={exerciseFilter}
              onChange={(e) => setExerciseFilter(e.target.value)}
              className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-[var(--alpine-text)] max-w-[220px] cursor-pointer"
            >
              <option value="all">All exercises ({EXERCISE_TEMPLATES.length})</option>
              {EXERCISE_TEMPLATES.map((ex) => {
                const activeName =
                  computed.exercisePlans.find((ep) => ep.exerciseId === ex.id)?.exerciseName ??
                  ex.name;
                return (
                  <option key={ex.id} value={ex.id}>
                    {activeName} · {ex.day}
                  </option>
                );
              })}
            </select>
          </>
        )}

        {subTab === 'weekly' && (
          <select
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-[var(--alpine-text)] cursor-pointer"
          >
            <option value="all">All statuses</option>
            <option value="Done">Done</option>
            <option value="In progress">In progress</option>
            <option value="Skipped">Skipped</option>
            <option value="Open">Not started</option>
          </select>
        )}

        {subTab === 'sets' && (
          <select
            aria-label="Filter set status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-[var(--alpine-text)] cursor-pointer"
          >
            <option value="all">All set statuses</option>
            <option value="Logged">Logged</option>
            <option value="Incomplete">Incomplete</option>
            <option value="Invalid">Invalid</option>
            <option value="Open">Blank active</option>
            <option value="Optional / off">Optional / off</option>
          </select>
        )}

        <span className="ml-auto self-center text-xs font-tabular text-[var(--alpine-muted)]">
          {subTab === 'weekly'
            ? `${filteredSessions.length} sessions`
            : subTab === 'exercise'
              ? `${filteredExercises.length} rows`
              : `${filteredSets.length} sets`}
        </span>
      </div>

      {/* WEEKLY PLAN TABLE */}
      {subTab === 'weekly' && (
        <div className="glass-card rounded-[var(--alpine-panel-radius)] overflow-hidden">
          <div className="program-scroll program-weekly overflow-x-auto max-h-[70vh]">
            <table className="history w-full text-left text-xs whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-[var(--alpine-sidebar)] text-[var(--alpine-muted)] uppercase tracking-wider text-[10px] border-b border-[var(--alpine-line)]">
                <tr>
                  <th data-field="Wk" className="px-3 py-3">Wk</th>
                  <th data-field="Date" className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Day</th>
                  <th className="px-3 py-3">Gym</th>
                  <th className="px-3 py-3">Phase</th>
                  <th className="px-3 py-3">Planned Cardio</th>
                  <th className="px-3 py-3">Plan m</th>
                  <th className="px-3 py-3">HR Zone</th>
                  <th className="px-3 py-3">Act m</th>
                  <th className="px-3 py-3">Avg HR</th>
                  <th className="px-3 py-3">Hard m</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alpine-line)]/45">
                {weeklyRows.map(({ id, isVacation, sessions }) =>
                  isVacation ? (
                    <tr key={id} className="bg-orange-500/[0.06] text-orange-200">
                      <td data-field="Wk" className="px-3 py-2.5 font-tabular font-bold">{weekLabel(id)}</td>
                      <td data-field="Date" className="px-3 py-2.5 font-tabular">
                        {computed.weeklyMetrics.find((m) => m.week === id)?.weekStartLabel}
                      </td>
                      <td className="px-3 py-2.5" colSpan={11}>
                        Vacation week, no workouts planned
                      </td>
                    </tr>
                  ) : (
                    sessions.map((s, index) => (
                      <HistoryRow
                        key={s.key}
                        group={index === 0 ? weekName(s.week) : undefined}
                        title={s.trainingFocus}
                        info={
                          (s.calendarDay ? s.dateLabel : 'Dropped') +
                          ' · ' +
                          s.gym +
                          ' · ' +
                          (s.status || 'Open')
                        }
                        onOpen={() => onJumpToSession(s.week, s.day)}
                      >
                        <td
                          data-field="Wk"
                          className="px-3 py-2 font-tabular font-bold text-[var(--alpine-text)]"
                        >
                          {weekLabel(s.week)}
                        </td>
                        <td data-field="Date" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                          {s.dateLabel || '—'}
                        </td>
                        <td data-field="Day" className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => onJumpToSession(s.week, s.day)}
                            aria-label={`Open the ${s.trainingFocus} workout in ${weekName(s.week)}`}
                            className={`inline-flex items-center gap-1 font-semibold cursor-pointer ${
                              s.calendarDay === null
                                ? 'text-rose-300 hover:text-rose-200'
                                : 'text-[var(--alpine-accent)] hover:text-[var(--alpine-accent)]'
                            }`}
                          >
                            {s.calendarDay?.slice(0, 3) ?? 'Dropped'}
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </td>
                        <td data-field="Gym" className="px-3 py-2 text-[var(--alpine-muted)]">
                          <span>{s.gym}</span>
                          {s.isGymOverridden && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/15 text-[#eaca9f] border border-[#eaca9f]/45">
                              switched
                            </span>
                          )}
                        </td>
                        <td data-field="Phase" className="px-3 py-2">
                          <PhaseBadge phase={s.phase} />
                        </td>
                        <td data-field="Planned Cardio" className="px-3 py-2">
                          <input
                            aria-label={s.trainingFocus + ' · Planned Cardio'}
                            type="text"
                            value={s.plannedCardio}
                            onChange={(e) =>
                              onUpdateSession(s.key, { plannedCardio: e.target.value })
                            }
                            className="w-44 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-[var(--alpine-text)]"
                          />
                        </td>
                        <td data-field="Plan m" className="px-3 py-2">
                          <input
                            aria-label={s.trainingFocus + ' · Plan m'}
                            type="number"
                            value={s.planMin}
                            onChange={(e) =>
                              onUpdateSession(s.key, {
                                planMin: parseNullableNumber(e.target.value) ?? 0,
                              })
                            }
                            className="w-14 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-[var(--alpine-text)]"
                          />
                        </td>
                        <td data-field="HR Zone" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                          {s.hrLow}–{s.hrHigh}
                        </td>
                        <td data-field="Act m" className="px-3 py-2">
                          <input
                            aria-label={s.trainingFocus + ' · Act m'}
                            type="number"
                            placeholder="—"
                            value={s.actualMin ?? ''}
                            onChange={(e) =>
                              onUpdateSession(s.key, {
                                actualMin: parseNullableNumber(e.target.value),
                              })
                            }
                            className="w-14 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                          />
                        </td>
                        <td data-field="Avg HR" className="px-3 py-2">
                          <input
                            aria-label={s.trainingFocus + ' · Avg HR'}
                            type="number"
                            placeholder="—"
                            value={s.avgHr ?? ''}
                            onChange={(e) =>
                              onUpdateSession(s.key, {
                                avgHr: parseNullableNumber(e.target.value),
                              })
                            }
                            className="w-14 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                          />
                        </td>
                        <td data-field="Hard m" className="px-3 py-2">
                          <input
                            aria-label={s.trainingFocus + ' · Hard m'}
                            type="number"
                            placeholder="—"
                            value={s.hardMin ?? ''}
                            onChange={(e) =>
                              onUpdateSession(s.key, {
                                hardMin: parseNullableNumber(e.target.value),
                              })
                            }
                            className="w-14 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white"
                          />
                        </td>
                        <td data-field="Status" className="px-3 py-2">
                          <select
                            aria-label={s.trainingFocus + ' · Status'}
                            value={s.status}
                            onChange={(e) =>
                              e.target.value === 'Done'
                                ? onReview(s.week, s.day)
                                : onUpdateSession(s.key, {
                                    status: e.target.value as SessionStatus,
                                  })
                            }
                            className={`h-8 px-2 rounded-lg border text-xs cursor-pointer ${
                              s.status === 'Done'
                                ? 'bg-lime-500/15 border-[#b3dca2]/45 text-[#b3dca2]'
                                : 'bg-[var(--alpine-input)] border-[var(--alpine-input-line)] text-[var(--alpine-text)]'
                            }`}
                          >
                            <option value="">—</option>
                            <option value="In progress">In progress</option>
                            <option value="Done">Done</option>
                            <option value="Skipped">Skipped</option>
                          </select>
                        </td>
                        <td data-field="Notes" className="px-3 py-2">
                          <input
                            aria-label={s.trainingFocus + ' · Notes'}
                            type="text"
                            placeholder="Notes"
                            value={s.notes}
                            onChange={(e) => onUpdateSession(s.key, { notes: e.target.value })}
                            className="w-36 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-[var(--alpine-text)]"
                          />
                        </td>
                      </HistoryRow>
                    ))
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EXERCISE PLAN TABLE */}
      {subTab === 'exercise' && (
        <div className="glass-card rounded-[var(--alpine-panel-radius)] overflow-hidden">
          <div className="program-scroll program-exercises overflow-x-auto max-h-[70vh]">
            <table className="history w-full text-left text-xs whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-[var(--alpine-sidebar)] text-[var(--alpine-muted)] uppercase tracking-wider text-[10px] border-b border-[var(--alpine-line)]">
                <tr>
                  <th data-field="Wk" className="px-3 py-3">Wk</th>
                  <th data-field="Date" className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Phase</th>
                  <th data-field="Exercise" className="px-3 py-3">Exercise</th>
                  <th className="px-3 py-3">Mode</th>
                  <th className="px-3 py-3">Sets</th>
                  <th className="px-3 py-3">Base</th>
                  <th className="px-3 py-3">Plan top</th>
                  <th className="px-3 py-3">Done</th>
                  <th className="px-3 py-3">Final lb</th>
                  <th className="px-3 py-3">Reps</th>
                  <th className="px-3 py-3">RPE</th>
                  <th className="px-3 py-3">Volume</th>
                  <th className="px-3 py-3">e1RM</th>
                  <th className="px-3 py-3">Action</th>
                  <th className="px-3 py-3">Target</th>
                  <th className="px-3 py-3">Next target</th>
                  <th className="px-3 py-3">Reason</th>
                  <th className="px-3 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alpine-line)]/45">
                {filteredExercises.map((ep) => (
                  <HistoryRow
                    key={ep.key}
                    title={ep.exerciseName}
                    info={
                      weekLabel(ep.week) +
                      ' · ' +
                      (ep.calendarDay ? ep.shortDate : 'Dropped') +
                      ' · ' +
                      ep.completedSets +
                      '/' +
                      ep.totalSets +
                      ' sets'
                    }
                  >
                    <td data-field="Wk" className="px-3 py-2 font-tabular font-bold text-[var(--alpine-text)]">
                      {weekLabel(ep.week)}
                    </td>
                    <td data-field="Date" className="px-3 py-2 font-tabular text-[var(--alpine-muted)]">
                      {ep.calendarDay === null ? 'Dropped' : ep.shortDate}
                    </td>
                    <td data-field="Phase" className="px-3 py-2">
                      <PhaseBadge phase={ep.phase} />
                    </td>
                    <td data-field="Exercise" className="px-3 py-2 font-medium text-white">
                      <span>{ep.exerciseName}</span>
                      {ep.isSessionSwap && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-violet-500/20 text-violet-200 border border-violet-400/35">
                          Today
                        </span>
                      )}
                      {ep.isHistoryLocked && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-white/10 text-[var(--alpine-text)] border border-white/15">
                          History
                        </span>
                      )}
                    </td>
                    <td data-field="Mode" className="px-3 py-2 text-[var(--alpine-muted)]">
                      {ep.loadMode}
                    </td>
                    <td data-field="Sets" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {ep.planSets}
                      {ep.addedSets > 0 && <span className="text-[var(--alpine-accent)]"> +{ep.addedSets}</span>}
                    </td>
                    <td data-field="Base" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {fmtNum(ep.baseTopLb, 1)}
                    </td>
                    <td data-field="Plan top" className="px-3 py-2 font-tabular text-[var(--alpine-accent)]">
                      {fmtNum(ep.planTopLb, 1)}
                    </td>
                    <td data-field="Done" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {ep.completedSets}
                    </td>
                    <td data-field="Final lb" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {fmtNum(ep.finalLb, 1)}
                    </td>
                    <td data-field="Reps" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {ep.finalReps ?? '—'}
                    </td>
                    <td data-field="RPE" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {ep.finalRpe ?? '—'}
                    </td>
                    <td data-field="Volume" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {ep.volumeLbReps !== null
                        ? Math.round(ep.volumeLbReps).toLocaleString()
                        : '—'}
                    </td>
                    <td data-field="e1RM" className="px-3 py-2 font-tabular text-[#b3dca2]">
                      {ep.tracksE1rm ? fmtNum(ep.bestE1rmLb, 1) : ''}
                    </td>
                    <td data-field="Action" className="px-3 py-2">
                      <ActionBadge action={ep.action} incrementLb={ep.incrementLb} />
                    </td>
                    <td data-field="Target" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      <div>{ep.plannedTargetLabel}</div>
                      {ep.isTargetOverridden && (
                        <div className="mt-0.5 flex items-center gap-1 text-[10px]">
                          <span className="px-1 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45 font-bold uppercase">
                            Custom
                          </span>
                          <span className="text-[var(--alpine-muted)]">
                            Calc:{' '}
                            {formatTargetLabel(
                              ep.loadMode,
                              ep.calculatedBaseTopLb,
                              ep.calculatedTargetFinalReps
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => onClearTargetOverride(ep.week, ep.day, ep.exerciseId)}
                            className="text-amber-200 underline hover:text-white cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      )}
                    </td>
                    <td data-field="Next target" className="px-3 py-2 font-tabular text-[var(--alpine-accent)]">
                      {ep.nextRegularTarget ? (
                        <div>
                          <div className="flex items-center gap-1">
                            <span>
                              {ep.nextRegularTarget.label}
                              {ep.nextRegularTarget.weekLabel && (
                                <span className="ml-1 text-[10px] text-[var(--alpine-muted)]">
                                  ({ep.nextRegularTarget.weekLabel})
                                </span>
                              )}
                            </span>
                            {ep.nextRegularTarget.isOverridden && (
                              <span className="px-1 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45 text-[9px] font-bold uppercase">
                                Custom
                              </span>
                            )}
                          </div>
                          {ep.nextRegularTarget.isOverridden &&
                            ep.nextRegularTarget.week !== null && (
                              <div className="flex items-center gap-1 text-[10px] text-[var(--alpine-muted)]">
                                <span>Calc: {ep.nextRegularTarget.calculatedLabel}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onClearTargetOverride(
                                      ep.nextRegularTarget!.week!,
                                      ep.day,
                                      ep.exerciseId
                                    )
                                  }
                                  className="text-amber-200 underline hover:text-white cursor-pointer"
                                >
                                  Reset
                                </button>
                              </div>
                            )}
                          {ep.nextRegularTarget.interveningPrescriptionLabel && (
                            <div className="text-[10px] text-amber-200/90">
                              Before: {ep.nextRegularTarget.interveningPrescriptionLabel}
                            </div>
                          )}
                        </div>
                      ) : (
                        fmtNum(ep.nextBaseLb, 1)
                      )}
                    </td>
                    <td
                      data-field="Reason"
                      className="px-3 py-2 max-w-[260px] whitespace-normal text-[11px] leading-snug text-[var(--alpine-text)]"
                    >
                      <div>{ep.decisionReason || '—'}</div>
                      {ep.effortEfficiencyProgress && (
                        <div className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-teal-500/18 text-teal-200 border border-teal-400/35 text-[10px] font-semibold">
                          {ep.effortEfficiencyProgress.label}
                        </div>
                      )}
                      {ep.repeatedDifficultyReview && (
                        <div className="mt-1 p-1.5 rounded-lg bg-amber-500/12 border border-amber-400/30 text-[10px] text-amber-100 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold uppercase tracking-wider text-amber-200">
                              Review
                            </span>
                            {ep.repeatedDifficultyReview.isApplied ? (
                              <span className="text-lime-200 font-semibold">
                                Applied ({ep.repeatedDifficultyReview.suggestedLabel})
                              </span>
                            ) : ep.repeatedDifficultyReview.alreadyReduced ? (
                              <span className="text-[var(--alpine-text)]">Auto-reduced</span>
                            ) : (
                              ep.repeatedDifficultyReview.canApply &&
                              ep.repeatedDifficultyReview.suggestedOverride &&
                              ep.repeatedDifficultyReview.targetWeek !== null && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetTargetOverride(
                                      ep.repeatedDifficultyReview!.targetWeek!,
                                      ep.day,
                                      ep.exerciseId,
                                      ep.repeatedDifficultyReview!.suggestedOverride!
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-amber-400/25 hover:bg-amber-400/35 text-amber-50 font-bold border border-amber-400/45 cursor-pointer"
                                >
                                  Apply {ep.repeatedDifficultyReview.suggestedLabel}
                                </button>
                              )
                            )}
                          </div>
                          <ul className="space-y-0.5 text-[var(--alpine-text)]/90">
                            {ep.repeatedDifficultyReview.sessions.map((s) => (
                              <li key={`${s.blockId ?? 'cur'}-${s.week}`}>• {s.summary}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {ep.plateauReview && (
                        <div className="mt-1 p-1.5 rounded-lg bg-sky-500/12 border border-sky-400/30 text-[10px] text-sky-100 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold uppercase tracking-wider text-sky-200">
                              Plateau
                            </span>
                            {ep.plateauReview.isApplied ? (
                              <span className="text-lime-200 font-semibold">
                                Applied ({ep.plateauReview.suggestedLabel})
                              </span>
                            ) : (
                              ep.plateauReview.canAdjust &&
                              ep.plateauReview.suggestedOverride &&
                              ep.plateauReview.targetWeek !== null && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetTargetOverride(
                                      ep.plateauReview!.targetWeek!,
                                      ep.day,
                                      ep.exerciseId,
                                      ep.plateauReview!.suggestedOverride!
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-sky-400/25 hover:bg-sky-400/35 text-sky-50 font-bold border border-sky-400/45 cursor-pointer"
                                >
                                  Apply {ep.plateauReview.suggestedLabel}
                                </button>
                              )
                            )}
                          </div>
                          <ul className="space-y-0.5 text-[var(--alpine-text)]/90">
                            {ep.plateauReview.sessions.map((s) => (
                              <li key={`${s.blockId ?? 'cur'}-${s.week}`}>• {s.summary}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </td>
                    <td data-field="Notes" className="px-3 py-2">
                      <input
                        aria-label={ep.exerciseName + ' · Notes'}
                        type="text"
                        value={ep.notes}
                        onChange={(e) => onUpdateExerciseNote(ep.key, e.target.value)}
                        className="w-32 h-8 px-2 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-[var(--alpine-text)]"
                      />
                    </td>
                  </HistoryRow>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SET LOG TABLE */}
      {subTab === 'sets' && (
        <div className="glass-card rounded-[var(--alpine-panel-radius)] overflow-hidden">
          {weekFilter === 'all' && exerciseFilter === 'all' && statusFilter === 'all' && (
            <div className="px-4 py-2 bg-[var(--alpine-tint)]/55 border-b border-[var(--alpine-line)] text-xs text-[var(--alpine-accent)]">
              Showing first 150 of {filteredSets.length} rows — filter by Week, Day, or Exercise to
              inspect any specific set.
            </div>
          )}
          <div className="program-scroll program-sets overflow-x-auto max-h-[70vh]">
            <table className="history w-full text-left text-xs whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-[var(--alpine-sidebar)] text-[var(--alpine-muted)] uppercase tracking-wider text-[10px] border-b border-[var(--alpine-line)]">
                <tr>
                  <th data-field="Wk" className="px-3 py-3">Wk</th>
                  <th data-field="Day" className="px-3 py-3">Day</th>
                  <th data-field="Exercise" className="px-3 py-3">Exercise</th>
                  <th data-field="Set" className="px-3 py-3">Set</th>
                  <th className="px-3 py-3">Active</th>
                  <th className="px-3 py-3">Plan lb</th>
                  <th className="px-3 py-3">Plan reps</th>
                  <th className="px-3 py-3">Actual lb</th>
                  <th className="px-3 py-3">Actual reps</th>
                  <th className="px-3 py-3">RPE</th>
                  <th className="px-3 py-3">Vol</th>
                  <th className="px-3 py-3">e1RM</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alpine-line)]/45">
                {(weekFilter === 'all' && exerciseFilter === 'all' && statusFilter === 'all'
                  ? filteredSets.slice(0, 150)
                  : filteredSets
                ).map((sl) => (
                  <HistoryRow
                    key={sl.key}
                    title={sl.exerciseName + ' · Set ' + sl.setNumber}
                    info={
                      weekLabel(sl.week) +
                      ' · ' +
                      (sl.calendarDay ?? 'Dropped') +
                      ' · ' +
                      (sl.status || 'Open')
                    }
                    className={sl.planActive ? '' : 'opacity-60'}
                  >
                    <td data-field="Wk" className="px-3 py-2 font-tabular font-bold text-[var(--alpine-text)]">
                      {weekLabel(sl.week)}
                    </td>
                    <td data-field="Day" className="px-3 py-2 text-[var(--alpine-muted)]">
                      {sl.calendarDay?.slice(0, 3) ?? 'Dropped'}
                    </td>
                    <td data-field="Exercise" className="px-3 py-2 font-medium text-white">
                      {sl.exerciseName}
                    </td>
                    <td data-field="Set" className="px-3 py-2 font-tabular text-[var(--alpine-muted)]">
                      {sl.setNumber}
                    </td>
                    <td data-field="Active" className="px-3 py-2">
                      {sl.isAdded ? 'Added' : sl.planActive ? 'Yes' : 'No'}
                    </td>
                    <td data-field="Plan lb" className="px-3 py-2 font-tabular text-[var(--alpine-accent)]">
                      {fmtNum(sl.planLb, 1)}
                    </td>
                    <td data-field="Plan reps" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {sl.planReps ?? '—'}
                    </td>
                    <td data-field="Actual lb" className="px-3 py-2">
                      {sl.loadMode === 'Bodyweight' ? (
                        <span className="text-slate-500">BW</span>
                      ) : (
                        <input
                          aria-label={sl.exerciseName + ' set ' + sl.setNumber + ' · Actual lb'}
                          type="number"
                          inputMode="decimal"
                          disabled={!sl.planActive}
                          aria-invalid={Boolean(sl.validationErrors.actualLb)}
                          value={sl.actualLb ?? ''}
                          onChange={(e) =>
                            onUpdateSet(sl.key, {
                              actualLb: parseNullableNumber(e.target.value),
                            })
                          }
                          className={`w-16 h-8 px-2 rounded-lg font-tabular text-xs text-white ${
                            sl.validationErrors.actualLb
                              ? 'bg-rose-500/12 border border-rose-400/80'
                              : 'bg-[var(--alpine-input)] border border-[var(--alpine-input-line)]'
                          }`}
                        />
                      )}
                      {sl.validationErrors.actualLb && (
                        <p className="mt-1 w-32 whitespace-normal text-[11px] leading-snug text-rose-300">
                          {sl.validationErrors.actualLb}
                        </p>
                      )}
                      {sl.noRackWarning && (
                        <p className="mt-1 w-36 whitespace-normal text-[11px] leading-snug text-amber-200">
                          {sl.noRackWarning}
                        </p>
                      )}
                    </td>
                    <td data-field="Actual reps" className="px-3 py-2">
                      <input
                        aria-label={sl.exerciseName + ' set ' + sl.setNumber + ' · Actual reps'}
                        type="number"
                        inputMode="numeric"
                        disabled={!sl.planActive}
                        aria-invalid={Boolean(sl.validationErrors.actualReps)}
                        value={sl.actualReps ?? ''}
                        onChange={(e) =>
                          onUpdateSet(sl.key, {
                            actualReps: parseNullableNumber(e.target.value),
                          })
                        }
                        className={`w-14 h-8 px-2 rounded-lg font-tabular text-xs text-white ${
                          sl.validationErrors.actualReps
                            ? 'bg-rose-500/12 border border-rose-400/80'
                            : 'bg-[var(--alpine-input)] border border-[var(--alpine-input-line)]'
                        }`}
                      />
                      {sl.validationErrors.actualReps && (
                        <p className="mt-1 w-32 whitespace-normal text-[11px] leading-snug text-rose-300">
                          {sl.validationErrors.actualReps}
                        </p>
                      )}
                    </td>
                    <td data-field="RPE" className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <input
                          aria-label={sl.exerciseName + ' set ' + sl.setNumber + ' · RPE'}
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min="1"
                          max="10"
                          disabled={!sl.planActive}
                          aria-invalid={Boolean(sl.validationErrors.rpe)}
                          value={sl.rpe ?? ''}
                          onChange={(e) => {
                            const val = parseNullableNumber(e.target.value);
                            onUpdateSet(sl.key, {
                              rpe: val,
                              rpeSource: val === null ? undefined : 'confirmed',
                            });
                          }}
                          className={`w-14 h-8 px-2 rounded-lg font-tabular text-xs text-white ${
                            sl.validationErrors.rpe
                              ? 'bg-rose-500/12 border border-rose-400/80'
                              : sl.isRpeEstimated
                                ? 'bg-amber-500/12 border border-[#eaca9f]/60 border-dashed'
                                : 'bg-[var(--alpine-input)] border border-[var(--alpine-input-line)]'
                          }`}
                        />
                        {sl.isRpeEstimated && (
                          <button
                            type="button"
                            onClick={() => onUpdateSet(sl.key, { rpeSource: 'confirmed' })}
                            aria-label={`Confirm RPE ${sl.rpe} for ${sl.exerciseName} set ${sl.setNumber}`}
                            className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] border border-[#eaca9f]/50 text-[10px] font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                        )}
                      </div>
                      {sl.validationErrors.rpe && (
                        <p className="mt-1 w-32 whitespace-normal text-[11px] leading-snug text-rose-300">
                          {sl.validationErrors.rpe}
                        </p>
                      )}
                    </td>
                    <td data-field="Vol" className="px-3 py-2 font-tabular text-[var(--alpine-text)]">
                      {sl.volumeLbReps !== null
                        ? Math.round(sl.volumeLbReps).toLocaleString()
                        : '—'}
                    </td>
                    <td data-field="e1RM" className="px-3 py-2 font-tabular text-[#b3dca2]">
                      {sl.tracksE1rm ? fmtNum(sl.e1rmLb, 1) : ''}
                    </td>
                    <td data-field="Status" className="px-3 py-2">
                      <span
                        className={`text-[11px] font-semibold ${
                          sl.status === 'Logged'
                            ? 'text-[#b3dca2]'
                            : sl.status === 'Invalid'
                              ? 'text-rose-300'
                              : sl.status === 'Incomplete'
                                ? 'text-[#eaca9f]'
                                : 'text-slate-500'
                        }`}
                      >
                        {sl.status || '—'}
                      </span>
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
