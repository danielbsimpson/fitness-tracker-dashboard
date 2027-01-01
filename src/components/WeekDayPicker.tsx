import { useId, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Coffee, X } from 'lucide-react';
import {
  CALENDAR_DAYS,
  WEEKEND_BUFFER_DAYS,
  describeWeek,
  getWorkoutSlots,
  weekName,
} from '../engine/schedule';
import { DAYS_ORDER } from '../data/templateData';
import type { CalendarDay, ComputedWorkbook, DayOfWeek } from '../engine/types';

interface WeekDayPickerProps {
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  /** Calendar slots (0 = Monday) taken as breaks in the selected week. */
  breaksForWeek: (week: number) => number[];
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  onJumpToToday: () => void;
  onRemoveBreakDay: (week: number, breakDay: CalendarDay) => void;
}

export function WeekDayPicker({
  computed,
  week: currentWeek,
  day: currentDay,
  breaksForWeek,
  onSelectWeekDay,
  onJumpToToday,
  onRemoveBreakDay,
}: WeekDayPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<{ week: number; day: DayOfWeek } | null>(null);
  const week = preview?.week ?? currentWeek;
  const breakSlots = breaksForWeek(week);
  const index = computed.timeline.findIndex((w) => w.id === week);
  const openDay = (selectedDay: DayOfWeek) => {
    dialog.current?.close();
    onSelectWeekDay(week, selectedDay);
  };
  const isVacation = describeWeek(week).kind === 'vacation';
  const weekSessions = computed.sessions.filter((s) => s.week === week);
  const selected =
    weekSessions.find((s) => s.day === (preview?.day ?? currentDay)) ?? weekSessions[0];
  const day = selected?.day ?? currentDay;
  const exercises = computed.exercisePlans.filter((ep) => ep.week === week && ep.day === day);
  const dropped = weekSessions.filter((s) => s.calendarDay === null);

  // Only the days in use: Mon–Fri normally, stretching into the weekend as breaks are added
  const calendar = CALENDAR_DAYS.slice(0, 5 + Math.min(breakSlots.length, WEEKEND_BUFFER_DAYS)).map(
    (calendarDay, slot) => ({
      calendarDay,
      isBreak: breakSlots.includes(slot),
      session: weekSessions.find((s) => s.calendarDay === calendarDay),
    })
  );

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setPreview({ week: currentWeek, day: currentDay });
          dialog.current?.showModal();
        }}
        className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-obsidian/70 px-3 text-xs font-semibold text-accent cursor-pointer hover:bg-elevated"
      >
        <CalendarDays className="size-4" aria-hidden="true" />
        Change workout
      </button>
      <dialog
        ref={dialog}
        className="session-dialog workout-picker"
        aria-labelledby="picker-title"
        onClose={() => setPreview(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--alpine-line)]">
          <h2 id="picker-title" className="font-bold text-lg">
            Select workout
          </h2>
          <button
            type="button"
            aria-label="Close workout selector"
            onClick={() => dialog.current?.close()}
          >
            <X className="size-5 mx-auto" aria-hidden="true" />
          </button>
        </div>
        <div
          className="overflow-y-auto overscroll-contain p-4 space-y-4"
          key={preview ? 'preview' : 'closed'}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous week"
              disabled={index <= 0}
              onClick={() => setPreview({ week: computed.timeline[index - 1].id, day })}
            >
              <ChevronLeft className="mx-auto size-5" aria-hidden="true" />
            </button>
            <select
              aria-label="Training week"
              value={week}
              className="control-input flex-1 px-2"
              onChange={(event) => setPreview({ week: Number(event.target.value), day })}
            >
              {computed.timeline.map(({ id }) => {
                const done = computed.weeklyMetrics.find((m) => m.week === id)?.sessionsDone;
                return (
                  <option key={id} value={id}>
                    {weekName(id)}
                    {done ? ' · ' + done + ' done' : ''}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              aria-label="Next week"
              disabled={index >= computed.timeline.length - 1}
              onClick={() => setPreview({ week: computed.timeline[index + 1].id, day })}
            >
              <ChevronRight className="mx-auto size-5" aria-hidden="true" />
            </button>
          </div>
          {/* Day pills, on the calendar day each workout lands on */}
          {!isVacation && (
            <div
              className="grid gap-1.5"
              style={{
                gridTemplateColumns: `repeat(auto-fit, minmax(max(44px, calc((100% - ${(calendar.length - 1) * 6}px) / ${calendar.length})), 1fr))`,
              }}
            >
              {calendar.map(({ calendarDay, isBreak, session }) => {
                if (isBreak) {
                  return (
                    <button
                      key={calendarDay}
                      type="button"
                      onClick={() => {
                        onRemoveBreakDay(week, calendarDay);
                        const slot = CALENDAR_DAYS.indexOf(calendarDay);
                        const restored = getWorkoutSlots(
                          breakSlots.filter((value) => value !== slot)
                        ).indexOf(slot);
                        if (restored >= 0) openDay(DAYS_ORDER[restored]);
                      }}
                      aria-label={`Undo ${calendarDay} break`}
                      title="Remove this break day"
                      className="relative py-2.5 px-0.5 rounded-[var(--alpine-control-radius)] text-xs font-semibold border border-dashed border-[#eaca9f]/50 bg-amber-500/12 text-[#eaca9f] hover:bg-amber-500/20 cursor-pointer flex flex-col items-center gap-0.5"
                    >
                      <X
                        className="absolute top-1 right-1 w-2.5 h-2.5 opacity-70"
                        aria-hidden="true"
                      />
                      <span>{calendarDay.slice(0, 3)}</span>
                      <span className="text-[10px] font-normal opacity-90 inline-flex items-center gap-1">
                        <Coffee className="w-2.5 h-2.5 hidden sm:inline" aria-hidden="true" />
                        Break
                      </span>
                    </button>
                  );
                }
                if (!session) {
                  return (
                    <div
                      key={calendarDay}
                      className="py-2.5 px-0.5 rounded-[var(--alpine-control-radius)] text-xs font-semibold border border-[var(--alpine-line)]/50 text-[var(--alpine-muted)]/70 flex flex-col items-center gap-0.5"
                    >
                      <span>{calendarDay.slice(0, 3)}</span>
                      <span className="text-[10px] font-normal">Rest</span>
                    </div>
                  );
                }
                const active = session.day === day;
                const done = session.status === 'Done';
                return (
                  <button
                    key={calendarDay}
                    type="button"
                    aria-label={
                      session.dateLabel + ' ' + session.trainingFocus + ' ' + session.status
                    }
                    aria-pressed={active}
                    onClick={() => setPreview({ week, day: session.day })}
                    className={`py-2.5 px-0.5 rounded-[var(--alpine-control-radius)] text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                      active
                        ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/60'
                        : done
                          ? 'bg-lime-500/12 text-[#b3dca2] border-[#b3dca2]/40'
                          : 'bg-[var(--alpine-input)] text-[var(--alpine-muted)] border-[var(--alpine-line)] hover:text-[var(--alpine-text)]'
                    }`}
                  >
                    <span className="flex flex-wrap justify-center items-center gap-1">
                      {calendarDay.slice(0, 3)}
                      {done && (
                        <CheckCircle2 className="w-3 h-3 text-[#b3dca2]" aria-hidden="true" />
                      )}
                    </span>
                    <span className="text-[10px] font-normal opacity-80">
                      {session.dateIso.slice(-2)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {breakSlots.length > 0 && (
            <p className="text-[11px] text-[var(--alpine-muted)] leading-snug">
              Workouts moved back around your {breakSlots.length === 1 ? 'break day' : 'break days'}
              . Tap a break to undo it.
            </p>
          )}

          {dropped.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-rose-300">Dropped this week:</span>
              {dropped.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={s.day === day}
                  onClick={() => setPreview({ week, day: s.day })}
                  className={`px-2.5 py-1.5 rounded-[var(--alpine-control-radius)] text-[11px] font-semibold border cursor-pointer ${
                    s.day === day
                      ? 'bg-rose-500/20 text-white border-rose-400/50'
                      : 'bg-rose-500/10 text-rose-200 border-rose-400/30 hover:bg-rose-500/20'
                  }`}
                >
                  {s.trainingFocus}
                </button>
              ))}
            </div>
          )}
          {isVacation ? (
            <p className="text-sm text-caution">Vacation week · No workouts scheduled</p>
          ) : (
            selected && (
              <section
                key={selected.key}
                className="rounded-2xl border border-accent/30 bg-inset p-3"
              >
                <p className="text-xs font-semibold text-accent">
                  {selected.calendarDay ? selected.dateLabel : 'Dropped'} · {selected.gym}
                </p>
                <h3 className="font-bold mt-1">{selected.trainingFocus}</h3>
                <p className="text-sm text-[var(--alpine-muted)]">
                  {selected.plannedCardio} · {selected.planMin} min
                </p>
                <details className="mt-2 border-t border-[var(--alpine-line)]">
                  <summary className="text-accent">View exercises ({exercises.length})</summary>
                  <ul className="space-y-2 text-sm">
                    {exercises.map((ep) => (
                      <li key={ep.key} className="flex justify-between gap-3">
                        {ep.exerciseName}
                        <span className="shrink-0 text-[var(--alpine-muted)]">
                          {ep.totalSets} sets
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </section>
            )
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-[var(--alpine-line)] p-3 text-sm font-semibold">
          <button
            type="button"
            className="rounded-full text-accent bg-elevated"
            onClick={() => {
              dialog.current?.close();
              onJumpToToday();
            }}
          >
            Jump to Today
          </button>
          <button
            type="button"
            className="rounded-full bg-accent text-obsidian"
            onClick={() => openDay(day)}
          >
            {isVacation ? 'Open vacation' : 'Open workout'}
          </button>
        </div>
      </dialog>
    </>
  );
}

interface WorkoutHeadlineProps {
  artwork?: string;
  title: string;
  picker: ReactNode;
  phase: ReactNode;
  children?: ReactNode;
  gymControl?: ReactNode;
  onBreak?: () => void;
  warning?: string;
}

export function WorkoutHeadline({
  artwork,
  title,
  picker,
  phase,
  children,
  gymControl,
  onBreak,
  warning,
}: WorkoutHeadlineProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();

  return (
    <section className="session-panel glass-card rounded-[var(--alpine-panel-radius)]">
      <div className="alpine-session p-4 sm:p-[22px]" data-illustrated={artwork ? true : undefined}>
        <h2 className="alpine-today-title">{title}</h2>
        <div className="session-body mt-3">
          <div className="session-controls">
            {(gymControl || onBreak) && (
              <div className="flex flex-wrap items-center gap-2">
                {gymControl}
                {onBreak && (
                  <button
                    type="button"
                    onClick={onBreak}
                    className="inline-flex items-center gap-2 min-h-[44px] rounded-full px-3.5 text-xs sm:text-sm font-semibold text-[#eaca9f] bg-[#101b2a]/60 hover:bg-[#101b2a]/80 border border-[var(--alpine-muted)]/30 cursor-pointer"
                  >
                    <Coffee className="size-4 shrink-0" aria-hidden="true" />
                    Break Day
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {picker}
              <button
                type="button"
                aria-expanded={detailsOpen}
                aria-controls={detailsId}
                onClick={() => setDetailsOpen((open) => !open)}
                className="inline-flex items-center gap-1.5 min-h-[44px] rounded-full px-3 text-xs sm:text-sm font-semibold text-[var(--alpine-text)] bg-obsidian/60 hover:bg-obsidian/80 border border-[var(--alpine-muted)]/30 cursor-pointer aria-expanded:border-accent/60 aria-expanded:text-accent"
              >
                Details
                <ChevronDown className={detailsOpen ? 'size-4 rotate-180' : 'size-4'} aria-hidden="true" />
              </button>
            </div>
          </div>
          {artwork && (
            <div className="session-figure" aria-hidden="true">
              <img src={artwork} alt="" />
            </div>
          )}
        </div>
        {warning && <p className="mt-2 text-[#eaca9f] text-sm">{warning}</p>}
      </div>
      <div
        data-workout-details
        id={detailsId}
        hidden={!detailsOpen}
        className="divide-y divide-[var(--alpine-line)] px-4 sm:px-[22px]"
      >
        {children}
        <details name="today-info">
          <summary className="text-accent">Training phase</summary>
          {phase}
        </details>
      </div>
    </section>
  );
}
