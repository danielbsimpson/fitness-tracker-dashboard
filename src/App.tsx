import { updateSession } from './engine/workout';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivePhaseBanner } from './components/ActivePhaseBanner';
import { AuthModal } from './components/AuthModal';
import { ExerciseSwapModal, type SwapModalContext } from './components/ExerciseSwapModal';
import { GymTimerDrawer } from './components/GymTimerDrawer';
import type { RestTimerControls } from './components/InlineRestTimer';
import { NavShell, parseNavTabFromHash, type NavTab } from './components/NavShell';
import { NextBlockDraftModal } from './components/NextBlockDraftModal';
import { createSampleTrainingState } from './data/sampleData';
import { EXERCISE_TEMPLATES } from './data/templateData';
import { addSet, removeAddedSet } from './engine/addedSets';
import {
  createDefaultMultiBlockState,
  createInitialBlock,
  getActiveBlock,
  getBlockById,
  updateBlockState,
} from './engine/blocks';
import {
  MAX_SETS_PER_EXERCISE,
  buildIntervalProtocolForWeek,
  buildTreadmillTestProtocol,
  canTakeVacation,
  computeMultiBlockWorkbook,
  detectTodayWeekAndDay,
  sessionKey,
  setLogKey,
} from './engine/calculations';
import {
  applyExerciseSwap,
  applyVariationPresetSafely,
  revertSessionExerciseSwap,
  setSessionGymOverride,
  type ApplySwapParams,
} from './engine/swaps';
import { clearTargetOverride, setTargetOverride } from './engine/targetOverrides';
import { confirmNextBlockDraft, generateNextBlockDraft } from './engine/nextBlockDraft';
import {
  mergeGarminDaily,
  parseIntervalsWellnessCsv,
  previewIntervalsWellnessCsv,
  type GarminImportResult,
  type GarminMergeMode,
} from './engine/garminImport';
import {
  canTakeBreakDay,
  describeWeek,
  getBreakSlots,
  markBreakDay,
  markVacationWeek,
  removeBreakDay,
  removeVacationWeek,
  vacationWeekId,
  weekLabel,
} from './engine/schedule';
import {
  exportWorkbookStoreAsJson,
  loadPreferences,
  loadWorkbookStore,
  parseImportedWorkbookJson,
  popRealWorkbookAfterDemo,
  savePreferences,
  saveWorkbookStore,
  stashRealWorkbookForDemo,
  type AppPreferences,
} from './engine/storage';
import type {
  CalendarDay,
  DayOfWeek,
  ExerciseConfigOverride,
  GarminDailyInput,
  GlobalAssumptions,
  GymLocation,
  MultiBlockWorkbookState,
  NextBlockDraft,
  NextTargetOverride,
  IntervalProtocol,
  SessionLogInput,
  SetLogInput,
  TrainingState,
  TreadmillTestInput,
} from './engine/types';
import { preferredScrollBehavior } from './hooks/feedback';
import { useCloudSync } from './hooks/useCloudSync';
import { formatMmSs, useTimers } from './hooks/useTimers';
import { TodayView } from './views/TodayView';
import { VacationWeekView } from './views/VacationWeekView';

const DashboardView = lazy(() =>
  import('./views/DashboardView').then((module) => ({ default: module.DashboardView }))
);
const MoreView = lazy(() =>
  import('./views/MoreView').then((module) => ({ default: module.MoreView }))
);
const PlanView = lazy(() =>
  import('./views/PlanView').then((module) => ({ default: module.PlanView }))
);
const TrackView = lazy(() =>
  import('./views/TrackView').then((module) => ({ default: module.TrackView }))
);

async function exportWorkbookToXlsx(
  ...args: Parameters<typeof import('./engine/excelExport').exportWorkbookToXlsx>
) {
  const exporter = await import('./engine/excelExport');
  exporter.exportWorkbookToXlsx(...args);
}

export default function App() {
  const [workbookStore, setWorkbookStore] = useState<MultiBlockWorkbookState>(() =>
    loadWorkbookStore()
  );
  const [viewedBlockId, setViewedBlockId] = useState<string>(() => workbookStore.activeBlockId);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [prefs, setPrefs] = useState<AppPreferences>(() => loadPreferences());
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    parseNavTabFromHash(window.location.hash)
  );

  const currentBlock = getBlockById(workbookStore, viewedBlockId) ?? getActiveBlock(workbookStore);
  const state = currentBlock.state;

  const setState = useCallback(
    (updater: TrainingState | ((prev: TrainingState) => TrainingState)) => {
      setWorkbookStore((prevStore) => {
        const target = getBlockById(prevStore, viewedBlockId) ?? getActiveBlock(prevStore);
        const nextState = typeof updater === 'function' ? updater(target.state) : updater;
        return updateBlockState(prevStore, target.id, nextState);
      });
    },
    [viewedBlockId]
  );

  const initialDay = useMemo(
    () => detectTodayWeekAndDay(state.assumptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [pickedWeek, setPickedWeek] = useState<number>(initialDay.week);
  const [pickedDay, setSelectedDay] = useState<DayOfWeek>(initialDay.day);

  const [followToday, setFollowToday] = useState(true);
  const previewSelection = useRef({
    week: pickedWeek,
    day: pickedDay,
    block: viewedBlockId,
    followToday,
  });
  const [reviewRequested, setReviewRequested] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [timerMode, setTimerMode] = useState<'rest' | 'interval'>('rest');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [swapModalTarget, setSwapModalTarget] = useState<{
    slotId: string;
    week?: number;
    day?: DayOfWeek;
    initialVariationId?: string;
  } | null>(null);
  const [nextBlockDraft, setNextBlockDraft] = useState<NextBlockDraft | null>(null);
  const [showSignInHint, setShowSignInHint] = useState(() => {
    try {
      return localStorage.getItem('hybrid_training_hide_signin_hint') !== '1';
    } catch {
      return true;
    }
  });

  const timers = useTimers(prefs.timerSoundEnabled, prefs.hapticsEnabled);

  const handleApplyRemoteStore = useCallback((next: MultiBlockWorkbookState) => {
    setWorkbookStore(next);
    setViewedBlockId((cur) => (next.blocks.some((b) => b.id === cur) ? cur : next.activeBlockId));
    saveWorkbookStore(next);
  }, []);

  const cloudSync = useCloudSync({
    store: workbookStore,
    isDemoMode,
    onApplyRemoteStore: handleApplyRemoteStore,
  });

  // Automatically open conflict resolution modal if both local & cloud have data
  useEffect(() => {
    if (cloudSync.pendingConflict) {
      setAuthModalOpen(true);
    }
  }, [cloudSync.pendingConflict]);

  const handleDismissSignInHint = useCallback(() => {
    setShowSignInHint(false);
    try {
      localStorage.setItem('hybrid_training_hide_signin_hint', '1');
    } catch {
      // ignore
    }
  }, []);

  // Sync URL hash for zero-404 GitHub Pages navigation
  useEffect(() => {
    const onHashChange = () => setActiveTab(parseNavTabFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleTabChange = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    if (window.location.hash !== `#${tab}`) {
      window.location.hash = `#${tab}`;
    }
    window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
  }, []);

  // Persist real store (skip overwriting user data while in Demo Mode)
  useEffect(() => {
    if (!isDemoMode) {
      saveWorkbookStore(workbookStore);
    }
  }, [workbookStore, isDemoMode]);

  useEffect(() => {
    savePreferences(prefs);
  }, [prefs]);

  const [asOf, setAsOf] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => {
      const now = new Date();
      setAsOf((prev) => (prev.toDateString() === now.toDateString() ? prev : now));
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  const computed = useMemo(
    () => computeMultiBlockWorkbook(workbookStore, currentBlock.id, asOf),
    [workbookStore, currentBlock.id, asOf]
  );

  // A vacation or return week can vanish under the selection (undo, sync, import)
  const selectedWeek = computed.timeline.some((w) => w.id === pickedWeek)
    ? pickedWeek
    : describeWeek(pickedWeek).trainingWeek;
  const selectedWeekInfo = describeWeek(selectedWeek);
  const weekSessions = computed.sessions.filter((session) => session.week === selectedWeek);
  const selectedDay = weekSessions.some((session) => session.day === pickedDay)
    ? pickedDay
    : (weekSessions[0]?.day ?? pickedDay);

  const selectedSession = weekSessions.find(session => session.day === selectedDay);
  const suggestedWeekProtocol = useMemo(() => {
    const protocol = buildIntervalProtocolForWeek(selectedWeek, computed.hrZones, selectedDay);
    if (selectedSession?.originalCardio === undefined ||
        (selectedSession.hrZoneType !== 'interval' && selectedSession.hrZoneType !== 'threshold' &&
         selectedSession.intensity !== 'Warm-up primer')) return protocol;
    return { ...protocol, title: selectedSession.plannedCardio + ' · ' + protocol.title };
  }, [selectedWeek, computed.hrZones, selectedDay, selectedSession]);

  const treadmillProtocol = useMemo(
    () => buildTreadmillTestProtocol(state.assumptions),
    [state.assumptions]
  );

  // State updaters
  const handleUpdateAssumptions = useCallback((patch: Partial<GlobalAssumptions>) => {
    setState((prev) => ({
      ...prev,
      assumptions: { ...prev.assumptions, ...patch },
    }));
  }, []);

  const handleUpdateExerciseConfig = useCallback(
    (exerciseId: string, patch: Partial<ExerciseConfigOverride>) => {
      setState((prev) => {
        const cur = prev.exerciseConfigs[exerciseId];
        if (!cur) return prev;
        if (patch.loadMode !== undefined && patch.loadMode !== cur.loadMode) {
          const nextInc =
            patch.loadMode === 'Bodyweight'
              ? null
              : patch.incrementLb !== undefined
                ? patch.incrementLb
                : (cur.incrementLb ?? 5);
          const nextTop =
            patch.loadMode === 'Bodyweight'
              ? null
              : patch.topLoadLb !== undefined
                ? patch.topLoadLb
                : null;
          return applyExerciseSwap(prev, {
            slotId: exerciseId,
            scope: 'all-unlogged',
            variationId: cur.selectedVariationId ?? exerciseId,
            customName: cur.customVariationName,
            loadMode: patch.loadMode,
            incrementLb: nextInc,
            topLoadLb: nextTop,
          });
        }
        return {
          ...prev,
          exerciseConfigs: {
            ...prev.exerciseConfigs,
            [exerciseId]: { ...cur, ...patch },
          },
        };
      });
    },
    []
  );

  const handleUpdateRestOverride = useCallback(
    (exerciseId: string, seconds: number | null) => {
      handleUpdateExerciseConfig(exerciseId, { restSecOverride: seconds ?? undefined });
    },
    [handleUpdateExerciseConfig]
  );

  const handleApplySwap = useCallback((params: ApplySwapParams) => {
    setState((prev) => applyExerciseSwap(prev, params));
  }, []);

  const handleRevertSessionSwap = useCallback((week: number, day: DayOfWeek, slotId: string) => {
    setState((prev) => revertSessionExerciseSwap(prev, week, day, slotId));
  }, []);

  const handleToggleSessionGym = useCallback(
    (week: number, day: DayOfWeek, nextGym: GymLocation) => {
      setState((prev) => setSessionGymOverride(prev, week, day, nextGym));
    },
    []
  );

  const handleSetTargetOverride = useCallback(
    (week: number, day: DayOfWeek, exerciseId: string, override: NextTargetOverride) => {
      setState((prev) => setTargetOverride(prev, week, day, exerciseId, override));
    },
    []
  );

  const handleClearTargetOverride = useCallback(
    (week: number, day: DayOfWeek, exerciseId: string) => {
      setState((prev) => clearTargetOverride(prev, week, day, exerciseId));
    },
    []
  );

  const handleMarkBreakDay = useCallback((week: number, workoutDay: DayOfWeek) => {
    setState((prev) => markBreakDay(prev, week, workoutDay));
  }, []);

  const handleRemoveBreakDay = useCallback((week: number, breakDay: CalendarDay) => {
    setState((prev) => removeBreakDay(prev, week, breakDay));
  }, []);

  const handleTakeVacation = useCallback((trainingWeek: number) => {
    setState((prev) => markVacationWeek(prev, trainingWeek));
    setPickedWeek(vacationWeekId(trainingWeek));
  }, []);

  const handleRemoveVacation = useCallback((trainingWeek: number) => {
    setState((prev) => removeVacationWeek(prev, trainingWeek));
    setPickedWeek(trainingWeek);
  }, []);

  const handleApplyPreset = useCallback((presetId: string) => {
    setState((prev) => applyVariationPresetSafely(prev, presetId));
  }, []);

  const swapModalContext = useMemo<SwapModalContext | null>(() => {
    if (!swapModalTarget) return null;
    const slot = EXERCISE_TEMPLATES.find((e) => e.id === swapModalTarget.slotId);
    if (!slot) return null;
    const { week, day } = swapModalTarget;
    if (week !== undefined && day !== undefined) {
      const session = computed.sessions.find((s) => s.week === week && s.day === day);
      const currentPlan = computed.exercisePlans.find(
        (ep) => ep.week === week && ep.exerciseId === slot.id
      );
      let hasEnteredSetWeights = false;
      for (let s = 1; s <= MAX_SETS_PER_EXERCISE; s++) {
        const raw = state.setLogs[setLogKey(week, slot.id, s)];
        if (raw && raw.actualLb !== null) {
          hasEnteredSetWeights = true;
          break;
        }
      }
      return {
        slotId: slot.id,
        week,
        day,
        gym: session?.gym ?? slot.gym,
        currentPlan,
        hasEnteredSetWeights,
        initialVariationId: swapModalTarget.initialVariationId,
      };
    }
    return {
      slotId: slot.id,
      gym: slot.gym,
    };
  }, [swapModalTarget, computed, state.setLogs]);

  const handleUpdateSession = useCallback((key: string, patch: Partial<SessionLogInput>) => {
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      sessionLogs: { ...prev.sessionLogs, [key]: updateSession(prev.sessionLogs[key], patch, now) },
    }));
  }, []);

  const handleUpdateSet = useCallback(
    (key: string, patch: Partial<SetLogInput>) => {
      const row = computed.setLogs.find((s) => s.key === key);
      const now = Date.now();
      setState((prev) => {
        const existing = prev.setLogs[key] ?? {
          actualLb: null,
          actualReps: null,
          rpe: null,
          notes: '',
        };
        const next: SetLogInput = { ...existing, ...patch };
        if (next.rpe === null || ('rpeSource' in patch && patch.rpeSource === undefined)) {
          delete next.rpeSource;
        }
        const session = row && sessionKey(row.week, row.day);
        const log = session ? prev.sessionLogs[session] : undefined;
        const entering = patch.actualLb != null || patch.actualReps != null || patch.rpe != null;
        const track =
          entering && row && session && log?.status !== 'Done' && log?.status !== 'Skipped';
        return {
          ...prev,
          sessionLogs:
            track && session && row
              ? {
                  ...prev.sessionLogs,
                  [session]: updateSession(
                    log,
                    { status: 'In progress', lastExercise: row.exercisePlanKey },
                    now
                  ),
                }
              : prev.sessionLogs,
          setLogs: {
            ...prev.setLogs,
            [key]: next,
          },
        };
      });
    },
    [computed]
  );

  const handleAddSet = useCallback((week: number, slotId: string) => {
    setState((prev) => addSet(prev, week, slotId));
  }, []);

  const handleRemoveAddedSet = useCallback((week: number, slotId: string, setNumber: number) => {
    setState((prev) => removeAddedSet(prev, week, slotId, setNumber));
  }, []);

  const handleUpdateExerciseNote = useCallback((epKey: string, note: string) => {
    setState((prev) => ({
      ...prev,
      exerciseNotes: { ...prev.exerciseNotes, [epKey]: note },
    }));
  }, []);

  const handleUpdateGarmin = useCallback((dayIndex: number, patch: Partial<GarminDailyInput>) => {
    setState((prev) => {
      const existing = prev.garminDaily[dayIndex] ?? {
        rhr: null,
        hrv: null,
        vo2: null,
        sleepH: null,
        bodyWtLb: null,
        fatigue: null,
        notes: '',
      };
      return {
        ...prev,
        garminDaily: {
          ...prev.garminDaily,
          [dayIndex]: { ...existing, ...patch },
        },
      };
    });
  }, []);

  const handlePreviewGarminCsv = useCallback(
    (csvText: string, mode: GarminMergeMode) => previewIntervalsWellnessCsv(state, csvText, mode),
    [state]
  );

  const handleImportGarminCsv = useCallback(
    (csvText: string, mode: GarminMergeMode): GarminImportResult => {
      const parsed = parseIntervalsWellnessCsv(csvText);
      const result = mergeGarminDaily(state, parsed, { mode });
      if (!parsed.error && result.summary.daysUpdated > 0) {
        setState((prev) => mergeGarminDaily(prev, parsed, { mode }).nextState);
      }
      return result;
    },
    [state]
  );

  const handleUpdateTreadmill = useCallback((week: number, patch: Partial<TreadmillTestInput>) => {
    setState((prev) => {
      const existing = prev.treadmillTests[week] ?? {
        actualDate: '',
        final5mHr: null,
        rpe: null,
        actualSpeed: null,
        actualIncline: null,
        actualMin: null,
        notes: '',
      };
      return {
        ...prev,
        treadmillTests: {
          ...prev.treadmillTests,
          [week]: { ...existing, ...patch },
        },
      };
    });
  }, []);

  // Demo mode (non-destructive, isolates all real blocks)
  const handleEnableDemo = useCallback(() => {
    if (isDemoMode) return;
    previewSelection.current = {
      week: pickedWeek,
      day: selectedDay,
      block: viewedBlockId,
      followToday,
    };
    setFollowToday(false);
    stashRealWorkbookForDemo(workbookStore);
    const demoStore: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-1',
      blocks: [createInitialBlock(createSampleTrainingState())],
    };
    setWorkbookStore(demoStore);
    setViewedBlockId('block-1');
    setIsDemoMode(true);
    setPickedWeek(3);
    setSelectedDay('Tuesday');
  }, [isDemoMode, workbookStore, pickedWeek, selectedDay, viewedBlockId, followToday]);

  const handleExitDemo = useCallback(() => {
    const restored = popRealWorkbookAfterDemo() ?? loadWorkbookStore();
    setWorkbookStore(restored);
    const selection = previewSelection.current;
    setPickedWeek(selection.week);
    setSelectedDay(selection.day);
    setFollowToday(selection.followToday);
    setViewedBlockId(selection.block);
    setIsDemoMode(false);
  }, []);

  const handleResetAll = useCallback(() => {
    if (isDemoMode) {
      popRealWorkbookAfterDemo();
      setIsDemoMode(false);
    }
    const blank = createDefaultMultiBlockState();
    setWorkbookStore(blank);
    setViewedBlockId(blank.activeBlockId);
    saveWorkbookStore(blank);
  }, [isDemoMode]);

  const handleImportJson = useCallback((text: string) => {
    const imported = parseImportedWorkbookJson(text);
    setIsDemoMode(false);
    popRealWorkbookAfterDemo();
    setWorkbookStore(imported);
    setViewedBlockId(imported.activeBlockId);
    saveWorkbookStore(imported);
  }, []);

  const handleSelectViewedBlock = useCallback(
    (id: string) => {
      setViewedBlockId(id);
      const nextBlock = getBlockById(workbookStore, id);
      if (nextBlock) {
        const info = detectTodayWeekAndDay(nextBlock.state.assumptions);
        setPickedWeek(info.week);
        setSelectedDay(info.day);
      }
    },
    [workbookStore]
  );

  const handleExportBlockXlsx = useCallback(
    (blockId: string) => {
      const target = getBlockById(workbookStore, blockId) ?? currentBlock;
      const targetComputed = computeMultiBlockWorkbook(workbookStore, target.id);
      exportWorkbookToXlsx(target.state, targetComputed, target);
    },
    [workbookStore, currentBlock]
  );

  const newerBlock = useMemo(() => {
    const ordered = [...workbookStore.blocks].sort((a, b) => a.blockNumber - b.blockNumber);
    const idx = ordered.findIndex((b) => b.id === currentBlock.id);
    return idx !== -1 && idx < ordered.length - 1 ? ordered[idx + 1] : null;
  }, [workbookStore.blocks, currentBlock.id]);

  const handleOpenNextBlockDraft = useCallback(() => {
    setNextBlockDraft(generateNextBlockDraft(workbookStore, currentBlock.id));
  }, [workbookStore, currentBlock.id]);

  const handleConfirmNextBlockDraft = useCallback(
    (editedDraft: NextBlockDraft) => {
      const { nextStore, createdBlock } = confirmNextBlockDraft(workbookStore, editedDraft);
      setWorkbookStore(nextStore);
      setViewedBlockId(createdBlock.id);
      setPickedWeek(1);
      setSelectedDay('Monday');
      setNextBlockDraft(null);
      handleTabChange('today');
    },
    [workbookStore, handleTabChange]
  );

  const handleJumpToToday = useCallback(() => {
    setFollowToday(true);
    const info = detectTodayWeekAndDay(state.assumptions);
    setPickedWeek(info.week);
    setSelectedDay(info.day);
  }, [state.assumptions]);

  const handleSelectWeekDay = useCallback((week: number, day: DayOfWeek) => {
    setFollowToday(false);
    setPickedWeek(week);
    setSelectedDay(day);
  }, []);

  const handleJumpToSession = useCallback(
    (week: number, day: DayOfWeek) => {
      handleSelectWeekDay(week, day);
      handleTabChange('today');
    },
    [handleSelectWeekDay, handleTabChange]
  );

  // Timer trigger helpers
  const { startRest, toggleRest, adjustRest, resetRest } = timers;
  const restControls = useMemo<RestTimerControls>(
    () => ({ start: startRest, toggle: toggleRest, adjust: adjustRest, reset: resetRest }),
    [startRest, toggleRest, adjustRest, resetRest]
  );

  // Only a timer launched from a workout can log automatically to that workout.
  const cardioTimer = useRef<{
    blockId: string;
    demo: boolean;
    key: string;
    protocol: IntervalProtocol;
    activity: string | undefined;
    skipped: boolean;
  } | null>(null);
  const interval = timers.intervalState;
  const handleLaunchIntervalTimer = (protocol = suggestedWeekProtocol) => {
    const key = sessionKey(selectedWeek, selectedDay);
    const owner = cardioTimer.current;
    if (
      !owner ||
      owner.key !== key ||
      owner.blockId !== currentBlock.id ||
      owner.demo !== isDemoMode ||
      owner.protocol.id !== protocol.id ||
      owner.activity !== selectedSession?.plannedCardio ||
      interval.completed
    ) {
      cardioTimer.current = {
        blockId: currentBlock.id,
        demo: isDemoMode,
        key,
        protocol,
        activity: selectedSession?.plannedCardio,
        skipped: false,
      };
      timers.loadProtocol(protocol);
    }
    setTimerMode('interval');
    setTimerOpen(true);
  };

  useEffect(() => {
    const owner = cardioTimer.current;
    if (!owner) return;
    if (
      owner.blockId !== currentBlock.id ||
      owner.demo !== isDemoMode ||
      owner.protocol !== interval.protocol
    ) {
      cardioTimer.current = null;
      return;
    }
    const session = computed.sessions.find((s) => s.key === owner.key);
    if (!session?.calendarDay || session.plannedCardio !== owner.activity ||
        session.status === 'Done' || session.status === 'Skipped') {
      cardioTimer.current = null;
      return;
    }
    if (interval.running && !session.status)
      handleUpdateSession(owner.key, { status: 'In progress' });
    if (!interval.completed) return;
    cardioTimer.current = null;
    if (owner.skipped || session.actualMin !== null) return;
    handleUpdateSession(owner.key, {
      actualMin: owner.protocol.totalMinutes,
      actualMode: session.actualMode || session.plannedCardio,
    });
    if (
      activeTab === 'today' &&
      timerMode === 'interval' &&
      owner.key === sessionKey(selectedWeek, selectedDay)
    )
      setTimerOpen(false);
  }, [
    interval.protocol,
    interval.running,
    interval.completed,
    computed.sessions,
    currentBlock.id,
    isDemoMode,
    handleUpdateSession,
    activeTab,
    timerMode,
    selectedWeek,
    selectedDay,
  ]);

  const handleLaunchTreadmillTimer = useCallback(() => {
    cardioTimer.current = null;
    timers.loadProtocol(treadmillProtocol, false);
    setTimerMode('interval');
    setTimerOpen(true);
  }, [timers, treadmillProtocol]);

  const handleLogProtocolToSession = useCallback(
    (minutes: number, modeLabel: string) => {
      handleUpdateSession(sessionKey(selectedWeek, selectedDay), {
        actualMin: minutes,
        actualMode: modeLabel,
      });
      setTimerOpen(false);
      handleTabChange('today');
    },
    [handleUpdateSession, selectedWeek, selectedDay, handleTabChange]
  );

  const runningTimerSec = timers.intervalState.running
    ? timers.intervalState.remainingSec
    : timers.rest.running
      ? timers.rest.remainingSec
      : null;
  const isRestPaused = !timers.rest.running && timers.rest.remainingSec !== timers.rest.totalSec;
  const today = detectTodayWeekAndDay(state.assumptions, asOf);
  const restDay =
    followToday &&
    computed.progress.week === selectedWeek &&
    !computed.sessions.some(
      (s) =>
        s.week === selectedWeek &&
        s.calendarDay === asOf.toLocaleDateString('en-US', { weekday: 'long' })
    );
  const inlineRest =
    !restDay &&
    activeTab === 'today' &&
    !timers.intervalState.running &&
    computed.exercisePlans.some((ep) => ep.week === selectedWeek && ep.day === selectedDay);
  const timerBadgeSec = inlineRest
    ? null
    : (runningTimerSec ?? (isRestPaused ? timers.rest.remainingSec : null));

  const phaseDetails = (
    <ActivePhaseBanner
      assumptions={state.assumptions}
      week={selectedWeek}
      vo2Milestone={computed.dashboard.recoveryMilestones.find((m) => m.id === 'vo2')}
    />
  );
  const workoutContext = {
    computed,
    phaseDetails,
    week: selectedWeek,
    day: selectedDay,
    onSelectWeekDay: handleSelectWeekDay,
    onJumpToToday: handleJumpToToday,
    breaksForWeek: (week: number) => getBreakSlots(state.assumptions, week),
    onRemoveBreakDay: handleRemoveBreakDay,
    onRemoveVacation: handleRemoveVacation,
  };
  return (
    <NavShell
      activeTab={activeTab}
      onTabChange={handleTabChange}
      activeMacroPhase={state.assumptions.activeMacroPhase}
      activeWeekLabel={weekLabel(selectedWeek)}
      activePhase={selectedWeekInfo.phase}
      isDemoMode={isDemoMode}
      onExitDemo={handleExitDemo}
      onOpenTimer={() => setTimerOpen(true)}
      onExportXlsx={() => exportWorkbookToXlsx(state, computed, currentBlock)}
      timerBadgeText={timerBadgeSec !== null ? formatMmSs(timerBadgeSec) : null}
      timerActive={!inlineRest && runningTimerSec !== null}
      timerRemainingSec={inlineRest ? null : runningTimerSec}
      syncStatus={cloudSync.syncStatus}
      userEmail={cloudSync.user?.email ?? null}
      onOpenAuth={() => setAuthModalOpen(true)}
      showSignInHint={showSignInHint && cloudSync.isConfigured}
      onDismissSignInHint={handleDismissSignInHint}
      blocks={workbookStore.blocks}
      activeBlockId={workbookStore.activeBlockId}
      viewedBlockId={currentBlock.id}
      onSelectViewedBlock={handleSelectViewedBlock}
    >
      {activeTab === 'today' && selectedWeekInfo.kind === 'vacation' && (
        <VacationWeekView
          {...workoutContext}
        />
      )}

      {activeTab === 'today' && selectedWeekInfo.kind !== 'vacation' && (
        <TodayView
          {...workoutContext}
          restDate={
            restDay
              ? computed.garminDays.find((d) => d.dayIndex === today.dayIndex)?.dateLabel
              : undefined
          }
          reviewRequested={reviewRequested}
          onReviewOpened={() => setReviewRequested(false)}
          onMarkBreakDay={
            canTakeBreakDay(state, selectedWeek, selectedDay)
              ? () => handleMarkBreakDay(selectedWeek, selectedDay)
              : undefined
          }
          onTakeVacation={
            canTakeVacation(state.assumptions, selectedWeek)
              ? () => handleTakeVacation(selectedWeek)
              : undefined
          }
          onUpdateSession={handleUpdateSession}
          onUpdateSet={handleUpdateSet}
          onUpdateGarmin={handleUpdateGarmin}
          onAddSet={handleAddSet}
          onRemoveAddedSet={handleRemoveAddedSet}
          onUpdateExerciseNote={handleUpdateExerciseNote}
          onLaunchIntervalTimer={handleLaunchIntervalTimer}
          onLaunchTreadmillTimer={() => handleLaunchIntervalTimer(treadmillProtocol)}
          rest={timers.rest}
          restControls={restControls}
          exerciseConfigs={state.exerciseConfigs}
          onUpdateRestOverride={handleUpdateRestOverride}
          onApplySwap={handleApplySwap}
          onOpenSwapModal={(slotId, week, day, initialVariationId) =>
            setSwapModalTarget({ slotId, week, day, initialVariationId })
          }
          onToggleSessionGym={handleToggleSessionGym}
          onRevertSessionSwap={handleRevertSessionSwap}
          onSetTargetOverride={handleSetTargetOverride}
          onClearTargetOverride={handleClearTargetOverride}
          equipmentLimits={state.assumptions}
          autoStartRest={prefs.autoStartRestTimer}
          haptics={prefs.hapticsEnabled}
          focusMode={prefs.focusModeEnabled}
          onToggleFocus={() => setPrefs((p) => ({ ...p, focusModeEnabled: !p.focusModeEnabled }))}
          currentBlockName={currentBlock.name}
          onOpenNextBlockDraft={handleOpenNextBlockDraft}
          newerBlockName={newerBlock?.name ?? null}
          onJumpToNewerBlock={newerBlock ? () => handleSelectViewedBlock(newerBlock.id) : undefined}
        />
      )}

      <Suspense fallback={<p role="status">Loading…</p>}>
        {activeTab === 'dashboard' && (
          <DashboardView
            computed={computed}
            assumptions={state.assumptions}
            currentWeek={selectedWeek}
            onJumpToSession={handleJumpToSession}
            onUpdateAssumptions={handleUpdateAssumptions}
            isDemoMode={isDemoMode}
            onEnableDemo={handleEnableDemo}
            currentBlockName={currentBlock.name}
            onOpenNextBlockDraft={handleOpenNextBlockDraft}
            newerBlockName={newerBlock?.name ?? null}
            onJumpToNewerBlock={
              newerBlock ? () => handleSelectViewedBlock(newerBlock.id) : undefined
            }
          />
        )}

        {activeTab === 'plan' && (
          <PlanView
            selectedWeek={selectedWeek}
            onReview={(week, day) => {
              setReviewRequested(true);
              handleJumpToSession(week, day);
            }}
            computed={computed}
            onUpdateSession={handleUpdateSession}
            onUpdateSet={handleUpdateSet}
            onUpdateExerciseNote={handleUpdateExerciseNote}
            onSetTargetOverride={handleSetTargetOverride}
            onClearTargetOverride={handleClearTargetOverride}
            onJumpToSession={handleJumpToSession}
          />
        )}

        {activeTab === 'track' && (
          <TrackView
            computed={computed}
            assumptions={state.assumptions}
            onUpdateGarmin={handleUpdateGarmin}
            onPreviewGarminCsv={handlePreviewGarminCsv}
            onImportGarminCsv={handleImportGarminCsv}
            onUpdateTreadmill={handleUpdateTreadmill}
            onLaunchTreadmillTimer={handleLaunchTreadmillTimer}
            cloudSignedIn={Boolean(cloudSync.user)}
            cloudOnline={cloudSync.isOnline}
            wellnessSyncConfig={cloudSync.wellnessSyncConfig}
            wellnessSyncBusy={cloudSync.wellnessSyncBusy}
            onUpdateWellnessSync={cloudSync.updateWellnessSync}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'more' && (
          <MoreView
            prefs={prefs}
            onPreferences={(patch) => {
              setPrefs((p) => ({ ...p, ...patch }));
              if (patch.onboardingDismissed === false) window.scrollTo(0, 0);
            }}
            onRecovery={() => handleTabChange('track')}
            state={state}
            computed={computed}
            isDemoMode={isDemoMode}
            onUpdateAssumptions={handleUpdateAssumptions}
            onUpdateExerciseConfig={handleUpdateExerciseConfig}
            onApplyPreset={handleApplyPreset}
            onOpenSwapModal={(slotId) => setSwapModalTarget({ slotId })}
            onExportXlsx={() => exportWorkbookToXlsx(state, computed, currentBlock)}
            onExportJson={() => exportWorkbookStoreAsJson(workbookStore)}
            onImportJson={handleImportJson}
            onEnableDemo={handleEnableDemo}
            onExitDemo={handleExitDemo}
            onResetAll={handleResetAll}
            syncStatus={cloudSync.syncStatus}
            userEmail={cloudSync.user?.email ?? null}
            lastSyncedAt={cloudSync.lastSyncedAt}
            onOpenAuth={() => setAuthModalOpen(true)}
            blocks={workbookStore.blocks}
            activeBlockId={workbookStore.activeBlockId}
            viewedBlockId={currentBlock.id}
            onSelectViewedBlock={handleSelectViewedBlock}
            onExportBlockXlsx={handleExportBlockXlsx}
          />
        )}
      </Suspense>

      {!prefs.onboardingDismissed && (activeTab === 'today' || activeTab === 'more') && (
        <aside className="mt-5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/85 border border-[var(--alpine-line)] px-4 py-3 text-sm text-[var(--alpine-text)] flex items-center justify-between gap-4 mb-2 shadow-[0_6px_20px_#0000000c]">
          <p>
            Set your start date in More → Training settings. Choose a workout on Today to begin.
          </p>
          <button
            className="shrink-0 text-[var(--alpine-accent)] hover:underline font-semibold cursor-pointer"
            onClick={() => setPrefs((p) => ({ ...p, onboardingDismissed: true }))}
          >
            Dismiss
          </button>
        </aside>
      )}
      <NextBlockDraftModal
        draft={nextBlockDraft}
        onClose={() => setNextBlockDraft(null)}
        onConfirm={handleConfirmNextBlockDraft}
      />

      <ExerciseSwapModal
        context={swapModalContext}
        config={swapModalTarget ? (state.exerciseConfigs[swapModalTarget.slotId] ?? null) : null}
        computed={computed}
        assumptions={state.assumptions}
        onClose={() => setSwapModalTarget(null)}
        onApplySwap={handleApplySwap}
        onRevertSessionSwap={handleRevertSessionSwap}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        isConfigured={cloudSync.isConfigured}
        user={cloudSync.user}
        authError={cloudSync.authError}
        onClearError={cloudSync.clearAuthError}
        syncStatus={cloudSync.syncStatus}
        lastSyncedAt={cloudSync.lastSyncedAt}
        syncError={cloudSync.syncError}
        pendingConflict={cloudSync.pendingConflict}
        isDemoMode={isDemoMode}
        onSignInGoogle={cloudSync.signInWithGoogle}
        onSignInEmail={cloudSync.signInWithEmail}
        onSignUpEmail={cloudSync.signUpWithEmail}
        onSignOut={cloudSync.signOutUser}
        onSyncNow={cloudSync.forceSyncNow}
        onUseCloud={cloudSync.resolveConflictUseCloud}
        onUseLocal={cloudSync.resolveConflictUseLocal}
      />

      <GymTimerDrawer
        open={timerOpen}
        mode={timerMode}
        onModeChange={setTimerMode}
        onClose={() => setTimerOpen(false)}
        rest={timers.rest}
        intervalState={timers.intervalState}
        onStartRest={timers.startRest}
        onToggleRest={timers.toggleRest}
        onAdjustRest={timers.adjustRest}
        onResetRest={timers.resetRest}
        onLoadProtocol={(protocol, start) => {
          cardioTimer.current = null;
          timers.loadProtocol(protocol, start);
        }}
        onToggleInterval={timers.toggleInterval}
        onSkipIntervalStep={() => {
          if (cardioTimer.current) cardioTimer.current.skipped = true;
          timers.skipIntervalStep();
        }}
        onResetInterval={() => {
          if (cardioTimer.current) cardioTimer.current.skipped = false;
          timers.resetInterval();
        }}
        suggestedWeekProtocol={suggestedWeekProtocol}
        treadmillProtocol={treadmillProtocol}
        autoStartRest={prefs.autoStartRestTimer}
        onToggleAutoStartRest={() =>
          setPrefs((p) => ({ ...p, autoStartRestTimer: !p.autoStartRestTimer }))
        }
        soundEnabled={prefs.timerSoundEnabled}
        onToggleSound={() => setPrefs((p) => ({ ...p, timerSoundEnabled: !p.timerSoundEnabled }))}
        // A vacation week has no workout to log to
        onLogProtocolToSession={
          selectedWeekInfo.kind === 'vacation' ? undefined : handleLogProtocolToSession
        }
      />
    </NavShell>
  );
}
