import { useEffect, useRef } from 'react';
import { elapsedSeconds } from '../engine/workout';
import { formatMmSs } from '../hooks/useTimers';
import { AlertCircle, CheckCircle2, Trophy, TrendingUp, X } from 'lucide-react';
import type { ComputedSession } from '../engine/types';

interface SessionRecapModalProps {
  open: boolean;
  session: ComputedSession;
  onClose: () => void;
  onResumeIncomplete: () => void;
  onConfirm: () => void;
  onReview: () => void;
  next?: ComputedSession;
}

export function SessionRecapModal({
  open,
  session,
  onClose,
  onResumeIncomplete,
  onConfirm,
  onReview,
  next,
}: SessionRecapModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reviewing = session.status !== 'Done';
  useEffect(() => {
    const node = dialog.current;
    if (open) node?.showModal();
    return () => node?.close();
  }, [open, reviewing]);
  if (!open) return null;
  const { recap } = session;
  const duration = session.finishedAt ? elapsedSeconds(session, session.finishedAt) : null;
  const cardio =
    (session.actualMin ?? 0) > 0
      ? session.actualMin + ' min · ' + (session.actualMode || session.plannedCardio)
      : 'Unlogged';
  if (reviewing)
    return (
      <dialog
        ref={dialog}
        aria-label="Finish Review"
        onCancel={onClose}
        className="session-dialog p-5 space-y-4"
      >
        <h2 className="text-2xl font-bold">Finish Review</h2>
        <p>
          {session.trainingFocus} · {recap.completedSets}/{recap.totalSets} sets
        </p>
        {recap.incompleteExercises.map((item) => (
          <p key={item.exerciseId} className="text-[#eaca9f]">
            {item.exerciseName} · Unlogged sets {item.unloggedSetNumbers.join(', ')}
          </p>
        ))}
        <p>Cardio · {cardio}</p>
        <p className="text-sm text-slate-300">Missing entries will stay blank.</p>
        <div className="flex flex-wrap gap-2">
          <button className="secondary" onClick={onResumeIncomplete}>
            Resume
          </button>
          <button className="primary" onClick={onConfirm}>
            Confirm Finish
          </button>
        </div>
      </dialog>
    );

  return (
    <dialog className="session-dialog" aria-label="Session Recap" ref={dialog} onCancel={onClose}>
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--alpine-card)] border border-[var(--alpine-line)] shadow-2xl">
        <div className="sticky top-0 z-10 px-5 py-4 bg-[var(--alpine-sidebar)] border-b border-[var(--alpine-line)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#b3dca2]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Session Recap
            </div>
            <h3 className="font-display text-lg font-bold text-white truncate">
              {session.trainingFocus}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session recap"
            className="w-10 h-10 rounded-xl bg-white/8 hover:bg-white/14 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <p>
            {duration !== null && <>Duration {formatMmSs(duration)} · </>}Cardio · {cardio}
          </p>
          {next ? (
            <section>
              <h4 className="font-bold text-[var(--alpine-accent)]">Next workout</h4>
              {next.dateLabel} · {next.trainingFocus} · {next.gym}
            </section>
          ) : (
            <section>
              End of block{' '}
              <button className="secondary" onClick={onReview}>
                Review block · Reassess
              </button>
            </section>
          )}
          {/* Totals */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-white/[0.04] border border-white/8 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[var(--alpine-muted)]">Sets</div>
              <div className="font-tabular text-base font-bold text-white mt-0.5">
                {recap.completedSets}/{recap.totalSets}
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-white/8 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[var(--alpine-muted)]">Volume</div>
              <div className="font-tabular text-base font-bold text-white mt-0.5">
                {Math.round(recap.totalVolumeLbReps).toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl bg-violet-500/12 border border-violet-400/30 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-violet-200">PRs</div>
              <div className="font-tabular text-base font-bold text-violet-100 mt-0.5">
                {recap.records.length}
              </div>
            </div>
          </div>

          {/* Personal Records */}
          <section className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-200">
              <Trophy className="w-4 h-4" />
              New Personal Records
            </h4>
            {recap.records.length === 0 ? (
              <p className="text-xs text-[var(--alpine-muted)]">
                No new records this session — baselines are saved for future comparisons.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {recap.records.map((r) => (
                  <div
                    key={`${r.exerciseId}-${r.kind}`}
                    className="px-3 py-1.5 rounded-xl bg-violet-500/15 border border-violet-400/35 text-xs"
                  >
                    <span className="font-semibold text-white">{r.exerciseName}:</span>{' '}
                    <span className="font-tabular text-violet-100 font-bold">{r.label}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* vs Last Comparable */}
          {recap.comparisons.length > 0 && (
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b3dca2]">
                <TrendingUp className="w-4 h-4" />
                vs Last Comparable
              </h4>
              <div className="space-y-1.5">
                {recap.comparisons.map((item) => {
                  const isPositive = item.hasImprovement || item.records.length > 0;
                  const isNegativeOnly = item.hasRegression && !isPositive;
                  const cardCls = isPositive
                    ? 'bg-lime-500/[0.06] border-lime-400/25'
                    : isNegativeOnly
                      ? 'bg-amber-500/[0.07] border-amber-400/25'
                      : 'bg-white/[0.03] border-white/10';
                  const deltaCls = isPositive
                    ? 'text-[#b3dca2]'
                    : isNegativeOnly
                      ? 'text-[#eaca9f]'
                      : 'text-slate-300';
                  return (
                    <div
                      key={item.exerciseId}
                      className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${cardCls}`}
                    >
                      <span className="font-semibold text-white">{item.exerciseName}</span>
                      <span className={`font-tabular ${deltaCls}`}>
                        {item.deltaSummary ?? item.records.map((r) => r.label).join(' · ')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Incomplete Work */}
          {recap.incompleteExercises.length > 0 && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#eaca9f]">
                  <AlertCircle className="w-4 h-4" />
                  Incomplete Work ({recap.incompleteExercises.length})
                </h4>
              </div>
              <p className="text-[11px] text-[var(--alpine-muted)]">
                Unlogged sets were left blank and not auto-filled.
              </p>
              <div className="space-y-1.5">
                {recap.incompleteExercises.map((item) => (
                  <div
                    key={item.exerciseId}
                    className="px-3 py-2 rounded-xl bg-amber-500/8 border border-amber-400/25 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs"
                  >
                    <span className="text-slate-100 truncate">{item.exerciseName}</span>
                    <span className="font-tabular text-[#eaca9f] shrink-0">
                      {item.completedSets}/{item.totalSets} sets
                      {item.unloggedSetNumbers.length > 0 && (
                        <span className="text-amber-100/85">
                          {' '}
                          · Unlogged: {item.unloggedSetNumbers.map((n) => `S${n}`).join(', ')}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Next Targets */}
          {recap.nextTargets.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--alpine-accent)]">
                Next Targets
              </h4>
              <div className="space-y-1.5">
                {recap.nextTargets.map((item) => (
                  <div
                    key={item.exerciseId}
                    className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/8 text-xs space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">{item.exerciseName}</span>
                      <span className="font-tabular text-[var(--alpine-accent)] flex items-center gap-1.5">
                        <strong>{item.nextTargetLabel}</strong>
                        {item.nextTargetWeekLabel && (
                          <span className="text-[10px] text-[var(--alpine-muted)]">
                            ({item.nextTargetWeekLabel})
                          </span>
                        )}
                        {item.isTargetOverridden && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-amber-400/35 text-[9px] font-bold uppercase">
                            Custom
                          </span>
                        )}
                      </span>
                    </div>
                    {item.recommendation && <p className="text-slate-300">{item.recommendation}</p>}
                    {item.interveningPrescriptionLabel && (
                      <div className="text-[10px] font-tabular text-[#eaca9f]/90">
                        Before then: {item.interveningPrescriptionLabel}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[var(--alpine-accent)] hover:brightness-105 text-[var(--alpine-on-accent)] font-bold text-sm cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
