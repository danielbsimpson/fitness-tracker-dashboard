import { ArrowRight, Palmtree, RotateCcw } from 'lucide-react';
import { WeekDayPicker, WorkoutHeadline } from '../components/WeekDayPicker';
import { addUtcDays, formatDayMonthLabel } from '../engine/calculations';
import { describeWeek, returnWeekId } from '../engine/schedule';
import type { CalendarDay, ComputedWorkbook, DayOfWeek } from '../engine/types';

interface VacationWeekViewProps {
  phaseDetails: React.ReactNode;
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  breaksForWeek: (week: number) => number[];
  onRemoveBreakDay: (week: number, day: CalendarDay) => void;
  onJumpToToday: () => void;
  onRemoveVacation: (trainingWeek: number) => void;
}

/** Stands in for Today's workout during a vacation week, which has none. */
export function VacationWeekView({
  phaseDetails,
  computed,
  week,
  day,
  onSelectWeekDay,
  breaksForWeek,
  onRemoveBreakDay,
  onJumpToToday,
  onRemoveVacation,
}: VacationWeekViewProps) {
  const { trainingWeek } = describeWeek(week);
  const dateIn = (weekId: number, slot: number) => {
    const start = computed.weeklyMetrics.find((m) => m.week === weekId)?.weekStartIso ?? '';
    return formatDayMonthLabel(addUtcDays(start, slot));
  };

  return (
    <div className="space-y-5">
      <WorkoutHeadline
        title="Vacation week"
        phase={phaseDetails}
        picker={
          <WeekDayPicker
            computed={computed}
            week={week}
            day={day}
            breaksForWeek={breaksForWeek}
            onRemoveBreakDay={onRemoveBreakDay}
            onSelectWeekDay={onSelectWeekDay}
            onJumpToToday={onJumpToToday}
          />
        }
      />

      <div className="glass-card rounded-[var(--alpine-panel-radius)] p-5 sm:p-6 border border-[#eaca9f]/35 space-y-4">
        <div className="flex items-start gap-3">
          <Palmtree className="w-6 h-6 text-[#eaca9f] shrink-0 mt-1" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-tabular text-xs font-semibold text-[#eaca9f]">
              {dateIn(week, 0)} – {dateIn(week, 6)}
            </div>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Vacation Week
            </h2>
            <p className="text-sm text-[var(--alpine-text)] leading-relaxed">
              No workouts this week, and nothing counts against your adherence.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] px-3.5 py-3">
            <dt className="text-[11px] font-semibold text-[var(--alpine-accent)]">
              {dateIn(returnWeekId(trainingWeek), 0)} · Return Warm-up
            </dt>
            <dd className="text-xs text-[var(--alpine-muted)] mt-0.5">
              Three workouts with easy cardio. Push, pull and legs each get two light sets per exercise.
            </dd>
          </div>
          <div className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] px-3.5 py-3">
            <dt className="text-[11px] font-semibold text-[var(--alpine-accent)]">
              {dateIn(trainingWeek, 0)} · Week {trainingWeek} resumes
            </dt>
            <dd className="text-xs text-[var(--alpine-muted)] mt-0.5">
              With your saved working weights
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSelectWeekDay(returnWeekId(trainingWeek), 'Tuesday')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[var(--alpine-control-radius)] text-xs font-bold bg-[var(--alpine-tint)] hover:brightness-110 text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/45 cursor-pointer min-h-[44px]"
          >
            See return week
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <details>
            <summary className="text-[var(--alpine-accent)]">Workout options</summary>
            <button
              type="button"
              onClick={() => onRemoveVacation(trainingWeek)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[var(--alpine-control-radius)] text-xs font-semibold bg-[var(--alpine-input)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] border border-[var(--alpine-line)] cursor-pointer min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Undo Vacation Week
            </button>
          </details>
        </div>
      </div>
    </div>
  );
}
