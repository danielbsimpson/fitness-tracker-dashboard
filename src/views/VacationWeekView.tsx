import { ArrowRight, Palmtree, RotateCcw } from 'lucide-react';
import { WeekDayPicker, WorkoutHeadline } from '../components/WeekDayPicker';
import { addUtcDays, formatDayMonthLabel } from '../engine/calculations';
import { describeWeek, returnWeekId } from '../engine/schedule';
import type { ComputedWorkbook, DayOfWeek } from '../engine/types';

interface VacationWeekViewProps {
  phaseDetails: React.ReactNode;
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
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
            breakSlots={[]}
            onSelectWeekDay={onSelectWeekDay}
            onJumpToToday={onJumpToToday}
          />
        }
      />

      <div className="rounded-2xl p-5 sm:p-6 bg-gradient-to-br from-orange-500/15 via-amber-500/8 to-transparent border border-orange-400/30 space-y-4">
        <div className="flex items-start gap-3">
          <Palmtree className="w-6 h-6 text-orange-200 shrink-0 mt-1" />
          <div className="space-y-1">
            <div className="font-tabular text-xs font-semibold text-orange-200">
              {dateIn(week, 0)} – {dateIn(week, 6)}
            </div>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Vacation Week
            </h2>
            <p className="text-sm text-slate-200 leading-relaxed">
              No workouts this week, and nothing counts against your adherence.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-[#070B14]/70 border border-white/8 px-3.5 py-3">
            <dt className="text-[11px] font-semibold text-teal-200">
              {dateIn(returnWeekId(trainingWeek), 0)} · Return Warm-up
            </dt>
            <dd className="text-xs text-slate-300 mt-0.5">
              2 light sets per exercise and easy cardio
            </dd>
          </div>
          <div className="rounded-xl bg-[#070B14]/70 border border-white/8 px-3.5 py-3">
            <dt className="text-[11px] font-semibold text-cyan-200">
              {dateIn(trainingWeek, 0)} · Week {trainingWeek} resumes
            </dt>
            <dd className="text-xs text-slate-300 mt-0.5">With your saved working weights</dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSelectWeekDay(returnWeekId(trainingWeek), 'Monday')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-400/15 hover:bg-teal-400/25 text-teal-100 border border-teal-400/40 cursor-pointer min-h-[44px]"
          >
            See return week
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <details>
            <summary>Workout options</summary>
            <button
              type="button"
              onClick={() => onRemoveVacation(trainingWeek)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/6 hover:bg-white/12 text-slate-200 border border-white/10 cursor-pointer min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Undo Vacation Week
            </button>
          </details>
        </div>
      </div>
    </div>
  );
}
