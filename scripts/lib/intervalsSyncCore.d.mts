import type { GarminDailyInput, TrainingState } from '../../src/engine/types';

export interface ParsedWellnessJsonRow {
  dateIso: string;
  rhr: number | null;
  hrv: number | null;
  vo2: number | null;
  sleepH: number | null;
  bodyWtLb: number | null;
}

export interface ParsedWellnessJsonResult {
  rows: ParsedWellnessJsonRow[];
  skippedInvalidDate: number;
  skippedMalformed: number;
  error: string | null;
}

export interface MergeActiveBlockResult {
  ok: boolean;
  error: string | null;
  nextGarminDaily: Record<string, GarminDailyInput>;
  daysUpdated: number;
  fieldsUpdated: number;
  skippedOutOfRange: number;
  skippedInvalidDate: number;
  skippedMalformed: number;
}

export interface ScheduledSyncResult {
  status: 'disabled' | 'missing-workbook' | 'success' | 'no-change' | 'dry-run' | 'error';
  mode: 'overwrite-biometrics' | 'fill-empty';
  dryRun: boolean;
  writes: number;
  error?: string | null;
  fetched: number;
  daysUpdated: number;
  fieldsUpdated: number;
  skippedOutOfRange: number;
  skippedInvalidDate: number;
  skippedMalformed: number;
}

export const FIRST_DAY_INDEX: number;
export const MAX_GARMIN_DAILY_KEYS: number;

export function computeSyncDateRange(
  assumptions: TrainingState['assumptions'] | undefined,
  todayIso?: string
): { startOffset: number; lastOffset: number; oldestIso: string; newestIso: string } | null;

export function parseIntervalsWellnessJson(rawJson: unknown): ParsedWellnessJsonResult;

export function mergeActiveBlockGarminDaily(
  state: TrainingState,
  parsed: ParsedWellnessJsonResult,
  mode?: 'overwrite-biometrics' | 'fill-empty'
): MergeActiveBlockResult;

export function sanitizeSyncErrorMessage(rawMessage: unknown, secrets?: string[]): string;

export function formatAggregateSyncLog(result: ScheduledSyncResult): string;

export function runScheduledWellnessSync(params: {
  db: unknown;
  uid: string;
  apiKey: string;
  modeOverride?: 'overwrite-biometrics' | 'fill-empty';
  dryRun?: boolean;
  fetchImpl?: (url: string, init?: { headers?: Record<string, string> }) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
  }>;
  nowMs?: number;
  todayIso?: string;
}): Promise<ScheduledSyncResult>;
