import { CheckCircle2, Coffee, Crosshair, Palmtree, X } from 'lucide-react';
import {
  CALENDAR_DAYS,
  WEEKEND_BUFFER_DAYS,
  describeWeek,
  weekLabel,
  weekName,
} from '../engine/schedule';
import type {
  CalendarDay,

  ComputedWorkbook,
  DayOfWeek,
} from '../engine/types';

interface WeekDayPickerProps {
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  /** Calendar slots (0 = Monday) taken as breaks in the selected week. */
  breakSlots: number[];
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  onJumpToToday: () => void;
  onRemoveBreakDay?: (week: number, breakDay: CalendarDay) => void;
  /** Given only when the selected week can still be turned into a vacation. */
  onTakeVacation?: () => void;
}

export function WeekDayPicker({
  computed,
  week,
  day,
  breakSlots,
  onSelectWeekDay,
  onJumpToToday,
  onRemoveBreakDay,
  onTakeVacation,
}: WeekDayPickerProps) {
  const isVacation = describeWeek(week).kind === 'vacation';
  const weekSessions = computed.sessions.filter((s) => s.week === week);
  const dropped = weekSessions.filter((s) => s.calendarDay === null);
  const doneCount = weekSessions.filter((s) => s.status === 'Done').length;

  // Only the days in use: Mon–Fri normally, stretching into the weekend as breaks are added
  const calendar = CALENDAR_DAYS.slice(
    0,
    5 + Math.min(breakSlots.length, WEEKEND_BUFFER_DAYS),
  ).map((calendarDay, slot) => ({
    calendarDay,
    isBreak: breakSlots.includes(slot),
    session: weekSessions.find((s) => s.calendarDay === calendarDay),
  }));

  return (
    <div className="glass-card rounded-2xl p-3.5 sm:p-4 space-y-3">
      <details>
        <summary className="text-cyan-200">{weekName(week)} · Change week</summary>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Select Workout
        </div>
        <button
          type="button"
          onClick={onJumpToToday}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/30 text-[11px] font-semibold cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5" />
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
              className={`relative shrink-0 min-w-[44px] h-11 px-2.5 rounded-xl text-xs font-tabular font-bold border transition-all cursor-pointer flex flex-col items-center justify-center leading-tight ${
                active
                  ? isOff
                    ? 'bg-orange-300 text-slate-950 border-orange-200 shadow-[0_0_18px_rgba(253,186,116,0.35)]'
                    : isWarmup
                      ? 'bg-teal-400 text-slate-950 border-teal-300 shadow-[0_0_18px_rgba(45,212,191,0.35)]'
                      : 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.35)]'
                  : isOff
                    ? 'bg-orange-500/12 text-orange-200 border-orange-400/35 hover:bg-orange-500/20'
                    : isWarmup
                      ? 'bg-teal-500/15 text-teal-200 border-teal-400/35 hover:bg-teal-500/25'
                      : isDeload
                        ? 'bg-amber-500/10 text-amber-200 border-amber-400/25 hover:bg-amber-500/20'
                        : 'bg-white/5 text-slate-300 border-white/8 hover:bg-white/10'
              }`}
            >
              <span>{weekLabel(w)}</span>
              {(isWarmup || isOff) && (
                <span className="text-[8px] font-sans font-bold uppercase tracking-wider opacity-85">
                  {isOff ? 'Off' : 'WU'}
                </span>
              )}
              {wDone > 0 && !active && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-lime-400 text-slate-950 text-[9px] font-bold flex items-center justify-center">
                  {wDone}
                </span>
              )}
            </button>
          );
        })}
      </div>

      </details>
      {/* Day pills, on the calendar day each workout lands on */}
      {!isVacation && (
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(auto-fit, minmax(max(44px, calc((100% - 24px) / ${calendar.length})), 1fr))` }}
        >
          {calendar.map(({ calendarDay, isBreak, session }) => {
            if (isBreak) {
              return (
                <button
                  key={calendarDay}
                  type="button"
                  onClick={() => onRemoveBreakDay?.(week, calendarDay)}
                  aria-label={`Remove ${calendarDay} break day`}
                  title="Remove this break day"
                  className="relative py-2.5 px-0.5 rounded-xl text-xs font-semibold border border-dashed border-amber-400/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 cursor-pointer flex flex-col items-center gap-0.5"
                >
                  <X className="absolute top-1 right-1 w-2.5 h-2.5 opacity-60" />
                  <span>{calendarDay.slice(0, 3)}</span>
                  <span className="text-[10px] font-normal opacity-85 inline-flex items-center gap-1">
                    <Coffee className="w-2.5 h-2.5 hidden sm:inline" />
                    Break
                  </span>
                </button>
              );
            }
            if (!session) {
              return (
                <div
                  key={calendarDay}
                  className="py-2.5 px-0.5 rounded-xl text-xs font-semibold border border-white/5 text-slate-500 flex flex-col items-center gap-0.5"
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
                onClick={() => onSelectWeekDay(week, session.day)}
                className={`py-2.5 px-0.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                  active
                    ? 'bg-cyan-500/20 text-white border-cyan-400/45 shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                    : done
                      ? 'bg-lime-500/10 text-lime-200 border-lime-400/25'
                      : 'bg-white/[0.03] text-slate-400 border-white/8 hover:text-slate-200'
                }`}
              >
                <span className="flex flex-wrap justify-center items-center gap-1">
                  {calendarDay.slice(0, 3)}
                  {done && <CheckCircle2 className="w-3 h-3 text-lime-400" />}
                </span>
                <span className="text-[10px] font-normal opacity-75">{session.dateIso.slice(-2)}</span>
              </button>
            );
          })}
        </div>
      )}

      {breakSlots.length > 0 && (
        <p className="text-[11px] text-slate-400 leading-snug">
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
              onClick={() => onSelectWeekDay(week, s.day)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                s.day === day
                  ? 'bg-rose-500/20 text-white border-rose-400/50'
                  : 'bg-rose-500/8 text-rose-200 border-rose-400/25 hover:bg-rose-500/15'
              }`}
            >
              {s.trainingFocus}
            </button>
          ))}
        </div>
      )}

      {onTakeVacation && (
        <button
          type="button"
          onClick={onTakeVacation}
          title={`Turn ${weekName(week)} into a vacation: it and every later week move back two weeks`}
          className="inline-flex flex-wrap items-center gap-x-1.5 min-h-[32px] text-left text-[11px] font-semibold text-orange-200/90 hover:text-orange-100 cursor-pointer"
        >
          <Palmtree className="w-3.5 h-3.5" />
          Take {weekLabel(week)} as a vacation week
          {doneCount > 0 && (
            <span className="font-normal text-slate-400">
              ({doneCount} done {doneCount === 1 ? 'workout moves' : 'workouts move'} with it)
            </span>
          )}
        </button>
      )}
    </div>
  );
}
