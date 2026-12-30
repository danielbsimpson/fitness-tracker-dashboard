import { Sparkles, Target } from 'lucide-react';
import { useState } from 'react';
import { PhasePanel } from '../components/PhasePanel';
import { ReassessReviewPanel } from '../components/ReassessReviewPanel';
import { RoadmapPanel } from '../components/RoadmapPanel';
import { TelemetryPanel } from '../components/TelemetryPanel';
import { SegmentedTabs } from '../components/ui';
import { MACRO_PHASES } from '../data/longTermRoadmap';
import { computeTimeHorizonProgress } from '../engine/dashboardProgress';
import type {
  ComputedWorkbook,
  DayOfWeek,
  GlobalAssumptions,
  MacroPhaseBlueprint,
} from '../engine/types';

type DashboardTab = `phase-${MacroPhaseBlueprint['phaseNumber']}` | 'roadmap' | 'reassess';

interface DashboardViewProps {
  computed: ComputedWorkbook;
  assumptions: GlobalAssumptions;
  currentWeek?: number;
  onJumpToSession?: (week: number, day: DayOfWeek) => void;
  onUpdateAssumptions: (patch: Partial<GlobalAssumptions>) => void;
  isDemoMode: boolean;
  onEnableDemo: () => void;
  currentBlockName?: string;
  onOpenNextBlockDraft?: () => void;
  newerBlockName?: string | null;
  onJumpToNewerBlock?: () => void;
}

export function DashboardView({
  computed,
  assumptions,
  currentWeek,
  onJumpToSession,
  onUpdateAssumptions,
  isDemoMode,
  onEnableDemo,
  currentBlockName,
  onOpenNextBlockDraft,
  newerBlockName,
  onJumpToNewerBlock,
}: DashboardViewProps) {
  const { activeMacroPhase } = assumptions;
  const [tab, setTab] = useState<DashboardTab>(`phase-${activeMacroPhase}`);
  const phase = MACRO_PHASES.find((p) => tab === `phase-${p.phaseNumber}`);
  const isActivePhase = phase?.phaseNumber === activeMacroPhase;

  const { adherence } = computed.dashboard;
  const hasAnyData =
    adherence.sessionsDone > 0 ||
    adherence.setsDone > 0 ||
    adherence.cardioMinDone > 0 ||
    computed.weeklyMetrics.some((w) => w.rhr7dEnd !== null);

  const activeHorizon = isActivePhase
    ? computeTimeHorizonProgress(computed, assumptions, currentWeek)
    : null;

  const vo2Milestone = computed.dashboard.recoveryMilestones.find((m) => m.id === 'vo2');

  return (
    <div className="space-y-5">
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          ...MACRO_PHASES.map((p) => ({
            id: `phase-${p.phaseNumber}` as DashboardTab,
            label: `Phase ${p.phaseNumber}`,
            marker: p.phaseNumber === activeMacroPhase ? 'Active phase' : undefined,
          })),
          { id: 'roadmap', label: 'Roadmap' },
          { id: 'reassess', label: 'Block Review' },
        ]}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]/85">
            {phase
              ? isActivePhase && activeHorizon
                ? `Phase ${phase.phaseNumber} · ${activeHorizon.focusWeekInfo.label} · ${activeHorizon.month.label} · ${phase.weeksRange}`
                : `Phase ${phase.phaseNumber} · ${phase.weeksRange}`
              : tab === 'reassess'
                ? 'End-of-Block Review & Forecast'
                : '48-Week Cardiovascular & Strength Journey'}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
            {phase
              ? isActivePhase ? (isDemoMode ? 'Progress · Sample data' : 'Progress') : phase.name
              : tab === 'reassess'
                ? 'Reassess Block Review'
                : '4-Phase Long-Term Roadmap'}
          </h2>
          {phase && !isActivePhase && (
            <p className="text-xs text-[var(--alpine-muted)] mt-1">{phase.subtitle}</p>
          )}
        </div>
        {isActivePhase && !hasAnyData && !isDemoMode && (
          <button
            type="button"
            onClick={onEnableDemo}
            className="shrink-0 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/75 hover:bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/45 text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Sample Data
          </button>
        )}
      </div>

      {phase && isActivePhase ? (
        <>
          <TelemetryPanel
            computed={computed}
            assumptions={assumptions}
            currentWeek={currentWeek}
            onJumpToSession={onJumpToSession}
          />
          <div className="pt-4 border-t border-[var(--alpine-line)] space-y-3">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[var(--alpine-accent)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--alpine-text)]">
                Phase {phase.phaseNumber} Goals &amp; Training Blueprint
              </h3>
            </div>
            <PhasePanel
              phase={phase}
              assumptions={assumptions}
              vo2Milestone={vo2Milestone}
              onSetActive={() => onUpdateAssumptions({ activeMacroPhase: phase.phaseNumber })}
            />
          </div>
        </>
      ) : phase ? (
        <PhasePanel
          phase={phase}
          assumptions={assumptions}
          vo2Milestone={vo2Milestone}
          onSetActive={() => onUpdateAssumptions({ activeMacroPhase: phase.phaseNumber })}
        />
      ) : tab === 'reassess' ? (
        <ReassessReviewPanel
          reassess={computed.reassess}
          currentBlockName={currentBlockName}
          onOpenNextBlockDraft={onOpenNextBlockDraft}
          newerBlockName={newerBlockName}
          onJumpToNewerBlock={onJumpToNewerBlock}
        />
      ) : (
        <RoadmapPanel
          computed={computed}
          assumptions={assumptions}
          onUpdateAssumptions={onUpdateAssumptions}
        />
      )}
    </div>
  );
}
