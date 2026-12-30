import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  HeartPulse,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { ComputedReassessReview, GoalTrendForecast } from '../engine/types';
import { fmtLb } from './ui';

interface ReassessReviewPanelProps {
  reassess: ComputedReassessReview;
  currentBlockName?: string;
  onOpenNextBlockDraft?: () => void;
  newerBlockName?: string | null;
  onJumpToNewerBlock?: () => void;
}

function fmtSigned(val: number | null, unit: string, decimals = 1): string {
  if (val === null || !Number.isFinite(val)) return 'Unavailable';
  const rounded = decimals === 0 ? Math.round(val) : Number(val.toFixed(decimals));
  if (Math.abs(rounded) < 1e-9) return `0 ${unit}`;
  return `${rounded > 0 ? '+' : ''}${rounded} ${unit}`;
}

function fmtPct(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return 'Unavailable';
  return `${Math.round(pct * 100)}%`;
}

function forecastBadgeClass(status: GoalTrendForecast['status']): string {
  if (status === 'goal-met') {
    return 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/45';
  }
  if (status === 'projected') {
    return 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/45';
  }
  if (status === 'insufficient-history') {
    return 'bg-[var(--alpine-tint)]/50 text-[var(--alpine-muted)] border-[var(--alpine-line)]';
  }
  return 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/45';
}

export function ReassessReviewPanel({
  reassess,
  currentBlockName,
  onOpenNextBlockDraft,
  newerBlockName,
  onJumpToNewerBlock,
}: ReassessReviewPanelProps) {
  const {
    consistency,
    cardio,
    treadmill,
    big3Progression,
    goalForecasts,
    flaggedExercises,
    exerciseComparisons,
    roadmap,
  } = reassess;

  return (
    <section
      aria-label="Reassess block review"
      className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 space-y-5 overflow-hidden"
    >
      {/* Header + Next Block CTA */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]/85">
            Reassess Block Review{currentBlockName ? ` · ${currentBlockName}` : ''}
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5">
            12-Week Progress &amp; Goal Forecast
          </h3>
          <p className="text-xs text-[var(--alpine-muted)] mt-1 leading-relaxed">
            Compares eligible comparable sessions across strength, conditioning, consistency, and
            open review flags. Missing measurements show as Unavailable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {newerBlockName && onJumpToNewerBlock && (
            <button
              type="button"
              onClick={onJumpToNewerBlock}
              className="min-h-[44px] px-3.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] border border-[var(--alpine-line)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              View {newerBlockName}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          {onOpenNextBlockDraft && (
            <button
              type="button"
              onClick={onOpenNextBlockDraft}
              className="min-h-[44px] px-4 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-accent)] hover:brightness-105 text-[var(--alpine-on-accent)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {newerBlockName ? 'Draft Another Block' : 'Generate Next 12-Week Block'}
            </button>
          )}
        </div>
      </div>

      {/* Consistency & Conditioning KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] p-3.5 space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
            <CalendarCheck className="w-3.5 h-3.5 text-[var(--alpine-accent)] shrink-0" aria-hidden="true" />
            Workouts Completed
          </div>
          <div className="font-tabular text-xl font-bold text-white">
            {consistency.completedWorkouts} / {consistency.scheduledWorkouts}
            <span className="ml-2 text-xs font-semibold text-[var(--alpine-accent)]">
              {fmtPct(consistency.completionPct)}
            </span>
          </div>
          <p className="text-[11px] text-[var(--alpine-muted)] leading-snug">
            {consistency.droppedWorkouts > 0
              ? `${consistency.droppedWorkouts} dropped (missed) · `
              : '0 dropped · '}
            {consistency.skippedWorkouts} skipped · {consistency.remainingWorkouts} remaining
          </p>
          <p className="text-[10px] text-[var(--alpine-muted)]/85">
            Excludes {consistency.vacationWeeksExcluded}{' '}
            {consistency.vacationWeeksExcluded === 1 ? 'vacation week' : 'vacation weeks'} and{' '}
            {consistency.breakDaysExcluded}{' '}
            {consistency.breakDaysExcluded === 1 ? 'rest day' : 'rest days'} from denominator.
          </p>
        </div>

        <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] p-3.5 space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
            <Activity className="w-3.5 h-3.5 text-[#b3dca2] shrink-0" aria-hidden="true" />
            Cardio Minutes
          </div>
          <div className="font-tabular text-xl font-bold text-white">
            {cardio.completedMin === null ? (
              <span className="text-[var(--alpine-muted)] text-base">Unavailable</span>
            ) : (
              <>
                {Math.round(cardio.completedMin)} / {Math.round(cardio.plannedMin)} min
                <span className="ml-2 text-xs font-semibold text-[#b3dca2]">
                  {fmtPct(cardio.completionPct)}
                </span>
              </>
            )}
          </div>
          <p className="text-[11px] text-[var(--alpine-muted)] leading-snug">
            {cardio.loggedSessionsCount} / {cardio.scheduledSessionsCount} sessions with cardio
            logged
            {cardio.completedMin === null ? ` · ${Math.round(cardio.plannedMin)} min planned` : ''}
          </p>
        </div>

        <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] p-3.5 space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
            <HeartPulse className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
            Matched Treadmill Tests
          </div>
          {treadmill.completedMatchedCount === 0 || !treadmill.latest ? (
            <div className="font-tabular text-base font-bold text-[var(--alpine-muted)]">
              Unavailable
            </div>
          ) : (
            <div className="font-tabular text-xl font-bold text-white">
              {Math.round(treadmill.latest.final5mHr)} bpm
              <span
                className={`ml-2 text-xs font-semibold ${
                  treadmill.hrDeltaBpm === null
                    ? 'text-[var(--alpine-muted)]'
                    : treadmill.hrDeltaBpm <= 0
                      ? 'text-[#b3dca2]'
                      : 'text-[#eaca9f]'
                }`}
              >
                {treadmill.hrDeltaBpm === null
                  ? 'Baseline'
                  : fmtSigned(treadmill.hrDeltaBpm, 'bpm', 0)}
              </span>
            </div>
          )}
          <p className="text-[11px] text-[var(--alpine-muted)] leading-snug">
            {treadmill.completedMatchedCount} matched
            {treadmill.unmatchedCount > 0 ? ` · ${treadmill.unmatchedCount} unmatched` : ''}
            {treadmill.first && treadmill.latest && treadmill.completedMatchedCount >= 2
              ? ` · ${treadmill.first.weekLabel} (${Math.round(treadmill.first.final5mHr)}) → ${treadmill.latest.weekLabel} (${Math.round(treadmill.latest.final5mHr)})`
              : ` · ${treadmill.protocolLabel}`}
          </p>
        </div>
      </div>

      {/* Goal Trend Forecasts */}
      <div className="space-y-2.5">
        <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
          <TrendingUp className="w-4 h-4 text-[var(--alpine-accent)] shrink-0" aria-hidden="true" />
          Goal Trend Forecast (Big 3)
        </h4>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {goalForecasts.map((f) => (
            <div
              key={f.id}
              className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] p-3.5 space-y-2.5 min-w-0"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{f.label}</div>
                  <div className="text-[11px] text-[var(--alpine-muted)] font-tabular">
                    Goal: {f.goalLb > 0 ? `${fmtLb(f.goalLb)} lb` : 'Unavailable'}
                    {f.currentLoadLb !== null ? ` · Latest: ${fmtLb(f.currentLoadLb)} lb` : ''}
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wide ${forecastBadgeClass(f.status)}`}
                >
                  {f.statusLabel}
                </span>
              </div>

              <p className="text-[11px] text-[var(--alpine-text)] leading-snug">{f.reason}</p>

              {f.sourceSessions.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-[var(--alpine-line)]/60">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                    Source workouts ({f.sourceSessions.length}/{f.requiredCount})
                  </div>
                  <ul className="space-y-0.5 text-[10px] font-tabular text-[var(--alpine-text)]">
                    {f.sourceSessions.map((s) => (
                      <li key={`${s.blockId ?? 'cur'}-${s.week}-${s.dateIso}`} className="truncate">
                        • {s.blockName ? `${s.blockName} · ` : ''}
                        {s.weekLabel} ({s.dateLabel}): {fmtLb(s.finalLb)} lb × {s.finalReps} @ RPE{' '}
                        {s.finalRpe}
                      </li>
                    ))}
                  </ul>
                  {f.deltasLb.length > 0 && (
                    <div className="text-[10px] font-tabular text-[var(--alpine-muted)]">
                      Deltas: [{f.deltasLb.map((d) => `${d > 0 ? '+' : ''}${d}`).join(', ')}] lb ·
                      Median:{' '}
                      <strong className="text-[var(--alpine-text)]">
                        {f.medianDeltaLb !== null
                          ? `${f.medianDeltaLb > 0 ? '+' : ''}${f.medianDeltaLb} lb`
                          : '—'}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              {f.status === 'projected' && f.assumptions.length > 0 && (
                <ul className="space-y-0.5 pt-1 border-t border-[var(--alpine-line)]/60 text-[10px] text-[var(--alpine-muted)] leading-snug">
                  {f.assumptions.slice(0, 2).map((line, i) => (
                    <li key={i}>• {line}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Big 3 Eligible e1RM Progression */}
      <div className="space-y-2.5">
        <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
          <Target className="w-4 h-4 text-[#b3dca2] shrink-0" aria-hidden="true" />
          Eligible Big 3 e1RM Progression
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {big3Progression.map((lift) => (
            <div
              key={lift.id}
              className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] p-3.5 space-y-1.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">{lift.label}</span>
                {lift.isMaintaining && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-lime-500/15 text-[#b3dca2] border border-[#b3dca2]/45 text-[9px] font-bold uppercase">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    Maintaining
                  </span>
                )}
              </div>
              {lift.bestE1rmLb === null ? (
                <div className="text-sm font-semibold text-[var(--alpine-muted)]">Unavailable</div>
              ) : (
                <>
                  <div className="font-tabular text-lg font-bold text-white">
                    {lift.bestE1rmLb.toFixed(1)} lb
                    <span className="ml-1.5 text-[11px] font-normal text-[var(--alpine-muted)]">
                      best e1RM
                    </span>
                  </div>
                  <div className="text-[11px] font-tabular text-[var(--alpine-text)]">
                    {lift.firstE1rmLb !== null && lift.latestE1rmLb !== null
                      ? `${lift.firstWeekLabel}: ${lift.firstE1rmLb.toFixed(1)} → ${lift.latestWeekLabel}: ${lift.latestE1rmLb.toFixed(1)}`
                      : ''}
                    {lift.e1rmDeltaLb !== null && (
                      <span
                        className={`ml-1.5 font-semibold ${
                          lift.e1rmDeltaLb >= 0 ? 'text-[#b3dca2]' : 'text-[#eaca9f]'
                        }`}
                      >
                        ({fmtSigned(lift.e1rmDeltaLb, 'lb', 1)})
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-tabular text-[var(--alpine-muted)]">
                    Goal: {fmtLb(lift.goalLb)} lb · {fmtPct(lift.pctOfGoal)} of goal ·{' '}
                    {lift.loggedCount} {lift.loggedCount === 1 ? 'session' : 'sessions'}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Currently Flagged Exercises */}
      <div className="space-y-2.5">
        <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
          <AlertTriangle className="w-4 h-4 text-[#eaca9f] shrink-0" aria-hidden="true" />
          Currently Flagged Exercises ({flaggedExercises.length})
        </h4>
        {flaggedExercises.length === 0 ? (
          <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] px-3.5 py-2.5 text-xs text-[var(--alpine-muted)]">
            No unresolved repeated-difficulty or plateau flags right now.
          </div>
        ) : (
          <div className="space-y-2">
            {flaggedExercises.map((flag) => (
              <div
                key={`${flag.exerciseId}-${flag.kind}`}
                className={`rounded-[var(--alpine-control-radius)] border p-3 space-y-1 text-xs ${
                  flag.kind === 'repeated-difficulty'
                    ? 'bg-amber-500/12 border-[#eaca9f]/40 text-[#eaca9f]'
                    : 'bg-[var(--alpine-tint)]/55 border-[var(--alpine-accent)]/40 text-[var(--alpine-text)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-white">
                    {flag.exerciseName}{' '}
                    <span className="text-[10px] font-normal text-[var(--alpine-muted)]">
                      ({flag.day} · {flag.weekLabel})
                    </span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[var(--alpine-input)] border border-[var(--alpine-line)] text-[10px] font-bold uppercase tracking-wider">
                    {flag.kind === 'repeated-difficulty'
                      ? 'Repeated difficulty'
                      : '3-session plateau'}
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-[var(--alpine-text)]">{flag.reason}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* First vs. Latest Comparable Lift Performance */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
          First vs. Latest Comparable Lifts ({exerciseComparisons.length})
        </h4>
        {exerciseComparisons.length === 0 ? (
          <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] px-3.5 py-2.5 text-xs text-[var(--alpine-muted)]">
            Unavailable — log comparable Introduce or Build workouts to compare lift progress.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[var(--alpine-control-radius)] border border-[var(--alpine-line)]">
            <table className="w-full text-left text-[11px] min-w-[520px]">
              <thead className="bg-[var(--alpine-sidebar)] text-[10px] uppercase tracking-wider text-[var(--alpine-muted)] border-b border-[var(--alpine-line)]">
                <tr>
                  <th scope="col" className="py-2 px-3">
                    Exercise
                  </th>
                  <th scope="col" className="py-2 px-3">
                    First
                  </th>
                  <th scope="col" className="py-2 px-3">
                    Latest
                  </th>
                  <th scope="col" className="py-2 px-3">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alpine-line)]/50">
                {exerciseComparisons.map((c) => {
                  const firstLabel =
                    c.loadMode === 'Bodyweight'
                      ? `BW × ${c.first.finalReps}`
                      : `${fmtLb(c.first.finalLb)} lb × ${c.first.finalReps}`;
                  const latestLabel =
                    c.loadMode === 'Bodyweight'
                      ? `BW × ${c.latest.finalReps}`
                      : `${fmtLb(c.latest.finalLb)} lb × ${c.latest.finalReps}`;
                  return (
                    <tr key={c.exerciseId} className="hover:bg-[var(--alpine-tint)]/20">
                      <td className="py-2 px-3">
                        <div className="font-semibold text-white">{c.exerciseName}</div>
                        <div className="text-[10px] text-[var(--alpine-muted)]">
                          {c.day} · {c.sessionCount}{' '}
                          {c.sessionCount === 1 ? 'session' : 'sessions'}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-tabular text-[var(--alpine-muted)]">
                        <div>{firstLabel}</div>
                        <div className="text-[10px] text-[var(--alpine-muted)]/85">
                          {c.first.weekLabel} · RPE {c.first.finalRpe}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-tabular text-[var(--alpine-text)]">
                        <div>{latestLabel}</div>
                        <div className="text-[10px] text-[var(--alpine-muted)]">
                          {c.latest.weekLabel} · RPE {c.latest.finalRpe}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-tabular font-semibold text-[var(--alpine-accent)]">
                        {c.summary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Roadmap & Recovery Goals */}
      <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] p-3.5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--alpine-accent)]/85">
              Active Roadmap Phase {roadmap.activeMacroPhase} · {roadmap.weeksRange}
            </div>
            <div className="text-sm font-bold text-white">{roadmap.phaseName}</div>
          </div>
          <p className="text-[11px] text-[var(--alpine-muted)]">{roadmap.focusSummary}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {roadmap.recoveryMilestones.map((m) => (
            <div
              key={m.id}
              className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-card)] border border-[var(--alpine-line)] px-3 py-2 text-[11px] min-w-0"
            >
              <div className="text-[10px] uppercase tracking-wider text-[var(--alpine-muted)] font-semibold">
                {m.label}
              </div>
              <div className="font-tabular font-bold text-white mt-0.5">
                {m.latest === null ? (
                  <span className="text-[var(--alpine-muted)] font-semibold">Unavailable</span>
                ) : (
                  <>
                    {m.id === 'vo2' ? m.latest.toFixed(1) : Math.round(m.latest)}{' '}
                    <span className="text-[10px] font-normal text-[var(--alpine-muted)]">
                      {m.unit}
                    </span>
                  </>
                )}
              </div>
              <div className="font-tabular text-[10px] text-[var(--alpine-muted)]">
                Base:{' '}
                {m.baseline === null
                  ? 'Unavailable'
                  : `${m.id === 'vo2' ? m.baseline.toFixed(1) : Math.round(m.baseline)} ${m.unit}`}
                {m.target !== null
                  ? ` · Target: ${m.id === 'vo2' ? m.target.toFixed(1) : Math.round(m.target)} ${m.unit}`
                  : ''}
                {m.change !== null
                  ? ` (${fmtSigned(m.change, m.unit, m.id === 'vo2' ? 1 : 0)})`
                  : ''}
              </div>
            </div>
          ))}
        </div>

        <ul className="space-y-1 text-[11px] text-[var(--alpine-text)]">
          {roadmap.graduationCriteria.map((item, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <span className="text-[var(--alpine-accent)] mt-0.5">•</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
