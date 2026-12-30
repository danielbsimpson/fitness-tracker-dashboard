import type { ReactNode } from 'react';
import { CheckCircle2, Coffee, Crosshair, X } from 'lucide-react';
import {
  CALENDAR_DAYS,
  WEEKEND_BUFFER_DAYS,
  describeWeek,
  getWorkoutSlots,
  weekLabel,
  weekName,
} from '../engine/schedule';
import { DAYS_ORDER } from '../data/templateData';
import type { CalendarDay, ComputedWorkbook, DayOfWeek } from '../engine/types';

interface WeekDayPickerProps {
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  /** Calendar slots (0 = Monday) taken as breaks in the selected week. */
  breakSlots: number[];
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  onJumpToToday: () => void;
  onRemoveBreakDay?: (week: number, breakDay: CalendarDay) => void;
}

export function WeekDayPicker({
  computed,
  week,
  day,
  breakSlots,
  onSelectWeekDay,
  onJumpToToday,
  onRemoveBreakDay,
}: WeekDayPickerProps) {
  const openDay = (button: HTMLButtonElement, selectedDay: DayOfWeek) => {
    onSelectWeekDay(week, selectedDay);
    const details = button.closest<HTMLDetailsElement>('details[data-workout-details]');
    if (details) {
      details.open = false;
      details.querySelector('summary')?.focus({ preventScroll: true });
      details.closest('section')?.scrollIntoView({ block: 'nearest' });
    }
  };
  const isVacation = describeWeek(week).kind === 'vacation';
  const weekSessions = computed.sessions.filter((s) => s.week === week);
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
    <details className="space-y-3 pb-1">
      <summary className="text-[var(--alpine-accent)]">{weekName(week)}</summary>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
          Select Workout
        </div>
        <button
          type="button"
          onClick={onJumpToToday}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/75 hover:bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/40 text-xs font-semibold cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
          Jump to Today
        </button>
      </div>

      {/* Week pills */}
      <div className="flex flex-wrap items-center gap-1.5 no-scrollbar pb-0.5">
        {computed.timeline.map(({ id: w, kind, phase }) => {
          const active = w === week;
          const isOff = kind === 'vacation';
          const isWarmup = phase === 'Warm-up';
          const isDeload = phase === 'Deload' || phase === 'Reassess';
          const wDone = computed.weeklyMetrics.find((m) => m.week === w)?.sessionsDone ?? 0;
          return (
            <button
              key={w}
              type="button"
              onClick={() => onSelectWeekDay(w, day)}
              title={weekName(w)}
              className={`relative shrink-0 min-w-[44px] h-11 px-2.5 rounded-[var(--alpine-control-radius)] text-xs font-tabular font-bold border transition-all cursor-pointer flex flex-col items-center justify-center leading-tight ${
                active
                  ? isOff
                    ? 'bg-[#eaca9f] text-[var(--alpine-on-accent)] border-[#eaca9f]'
                    : 'bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] border-[var(--alpine-accent)]'
                  : isOff
                    ? 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/40 hover:bg-amber-500/25'
                    : isWarmup
                      ? 'bg-[var(--alpine-tint)]/70 text-[var(--alpine-accent)] border-[var(--alpine-accent)]/40 hover:bg-[var(--alpine-tint)]'
                      : isDeload
                        ? 'bg-amber-500/12 text-[#eaca9f] border-[#eaca9f]/35 hover:bg-amber-500/22'
                        : 'bg-[var(--alpine-input)] text-[var(--alpine-text)] border-[var(--alpine-line)] hover:bg-[var(--alpine-tint)]/60'
              }`}
            >
              <span>{weekLabel(w)}</span>
              {(isWarmup || isOff) && (
                <span className="text-[8px] font-sans font-bold uppercase tracking-wider opacity-85">
                  {isOff ? 'Off' : 'WU'}
                </span>
              )}
              {wDone > 0 && !active && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#b3dca2] text-[var(--alpine-on-accent)] text-[9px] font-bold flex items-center justify-center">
                  {wDone}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {/* Day pills, on the calendar day each workout lands on */}
      {!isVacation && (
        <div
          className="grid gap-1.5"
          style={{
            gridTemplateColumns: `repeat(auto-fit, minmax(max(44px, calc((100% - 24px) / ${calendar.length})), 1fr))`,
          }}
        >
          {calendar.map(({ calendarDay, isBreak, session }) => {
            if (isBreak) {
              return (
                <button
                  key={calendarDay}
                  type="button"
                  onClick={(event) => {
                    onRemoveBreakDay?.(week, calendarDay);
                    const slot = CALENDAR_DAYS.indexOf(calendarDay);
                    const restored = getWorkoutSlots(
                      breakSlots.filter((value) => value !== slot)
                    ).indexOf(slot);
                    if (restored >= 0) openDay(event.currentTarget, DAYS_ORDER[restored]);
                  }}
                  aria-label={`Undo ${calendarDay} break`}
                  title="Remove this break day"
                  className="relative py-2.5 px-0.5 rounded-[var(--alpine-control-radius)] text-xs font-semibold border border-dashed border-[#eaca9f]/50 bg-amber-500/12 text-[#eaca9f] hover:bg-amber-500/20 cursor-pointer flex flex-col items-center gap-0.5"
                >
                  <X className="absolute top-1 right-1 w-2.5 h-2.5 opacity-70" aria-hidden="true" />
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
                aria-label={session.dateLabel + ' ' + session.trainingFocus + ' ' + session.status}
                aria-pressed={active}
                onClick={(event) => openDay(event.currentTarget, session.day)}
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
                  {done && <CheckCircle2 className="w-3 h-3 text-[#b3dca2]" aria-hidden="true" />}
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
          Workouts moved back around your {breakSlots.length === 1 ? 'break day' : 'break days'}.
          Tap a break to undo it.
        </p>
      )}

      {!isVacation && (
        <div className="grid gap-2 sm:grid-cols-2">
          {weekSessions
            .filter((session) => session.calendarDay)
            .map((session) => {
              const exercises = computed.exercisePlans.filter(
                (ep) => ep.week === week && ep.day === session.day
              );
              return (
                <section
                  key={session.key}
                  className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)]/75 border border-[var(--alpine-line)] px-3 py-2 text-sm"
                >
                  <button
                    className="text-left w-full text-[var(--alpine-accent)] font-bold"
                    onClick={(event) => openDay(event.currentTarget, session.day)}
                  >
                    {session.dateLabel} · {session.trainingFocus}
                  </button>
                  <p className="text-xs text-[var(--alpine-muted)]">
                    {session.gym} · {session.plannedCardio} · {session.planMin} min
                  </p>
                  <ul className="mt-2 space-y-1 text-[var(--alpine-text)]">
                    {exercises.map((ep) => (
                      <li key={ep.key} className="flex justify-between gap-3">
                        <span>{ep.exerciseName}</span>
                        <span className="text-[var(--alpine-muted)] shrink-0">
                          {ep.totalSets} sets
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
        </div>
      )}
      {dropped.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-rose-300">Dropped this week:</span>
          {dropped.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={(event) => openDay(event.currentTarget, s.day)}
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
    </details>
  );
}

interface WorkoutHeadlineProps {
  title: string;
  picker: ReactNode;
  phase: ReactNode;
  children?: ReactNode;
  gymControl?: ReactNode;
  onBreak?: () => void;
  warning?: string;
}

export function WorkoutHeadline({
  title,
  picker,
  phase,
  children,
  gymControl,
  onBreak,
  warning,
}: WorkoutHeadlineProps) {
  return (
    <section className="alpine-session p-4 sm:p-[22px]">
      <h2 className="alpine-today-title">{title}</h2>
      {(gymControl || onBreak) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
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
      <div className="mt-2">
        <details data-workout-details>
          <summary className="text-[var(--alpine-accent)] w-fit pr-3">Details</summary>
          <div className="border-t border-[var(--alpine-line)] mt-2 divide-y divide-[var(--alpine-line)]">
            {picker}
            <details className="pb-1">
              <summary className="text-[var(--alpine-accent)]">Phase</summary>
              {phase}
            </details>
            {children}
          </div>
        </details>
      </div>
      {warning && <p className="mt-2 text-[#eaca9f] text-sm">{warning}</p>}
    </section>
  );
}
