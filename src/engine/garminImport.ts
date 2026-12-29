import { addUtcDays, formatDayMonthLabel, parseUtcDate } from './calculations';
import { FIRST_DAY_INDEX, getTimeline, lastDayIndex } from './schedule';
import type { GarminDailyInput, TrainingState } from './types';

export type GarminBiometricField = 'rhr' | 'hrv' | 'vo2' | 'sleepH' | 'bodyWtLb';
export type GarminMergeMode = 'fill-empty' | 'overwrite-biometrics';

export interface ExternalWellnessRow {
  dateIso: string; // YYYY-MM-DD
  rhr: number | null;
  hrv: number | null;
  vo2: number | null;
  sleepH: number | null;
  bodyWtLb: number | null;
}

export interface ParsedWellnessCsv {
  rows: ExternalWellnessRow[];
  skippedInvalidDate: number;
  skippedMalformed: number;
  error: string | null;
}

export interface GarminFieldChange {
  field: GarminBiometricField;
  label: string;
  before: number | null;
  after: number;
}

export interface GarminDayPreview {
  dayIndex: number;
  dateIso: string;
  dateLabel: string;
  changes: GarminFieldChange[];
}

export interface GarminImportSummary {
  rowsParsed: number;
  daysMatched: number;
  daysUpdated: number;
  daysUnchanged: number;
  fieldsUpdated: number;
  skippedOutOfRange: number;
  skippedInvalidDate: number;
  skippedMalformed: number;
}

export interface GarminImportPreview {
  mode: GarminMergeMode;
  summary: GarminImportSummary;
  dayChanges: GarminDayPreview[];
  error: string | null;
}

export interface GarminImportResult {
  nextState: TrainingState;
  summary: GarminImportSummary;
  dayChanges: GarminDayPreview[];
}

const BIOMETRIC_FIELDS: Array<{ field: GarminBiometricField; label: string }> = [
  { field: 'rhr', label: 'RHR' },
  { field: 'hrv', label: 'HRV' },
  { field: 'vo2', label: 'VO2' },
  { field: 'sleepH', label: 'Sleep h' },
  { field: 'bodyWtLb', label: 'Wt lb' },
];

const KG_TO_LB = 2.2046226218;
const MS_PER_DAY = 86_400_000;

function emptyGarminDay(): GarminDailyInput {
  return {
    rhr: null,
    hrv: null,
    vo2: null,
    sleepH: null,
    bodyWtLb: null,
    fatigue: null,
    notes: '',
  };
}

function parsePositiveNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function roundPositive(val: number | null, decimals: number): number | null {
  if (val === null) return null;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(val * factor) / factor;
  return rounded > 0 ? rounded : null;
}

/**
 * Parses an RFC 4180 CSV document into logical records while supporting quoted fields
 * with embedded newlines and `""` escapes.
 * Returns null for a record when quotes are unclosed or followed by stray characters.
 */
function parseCsvRecords(csvText: string): Array<string[] | null> {
  const text = csvText.replace(/^\uFEFF/, '');
  const records: Array<string[] | null> = [];
  let i = 0;

  while (i < text.length) {
    // Skip empty blank lines
    if (text[i] === '\r' || text[i] === '\n') {
      i++;
      continue;
    }

    const fields: string[] = [];
    let malformed = false;

    while (i <= text.length) {
      if (i === text.length || text[i] === '\r' || text[i] === '\n') {
        fields.push('');
        if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
        else if (text[i] === '\r' || text[i] === '\n') i++;
        break;
      }

      if (text[i] === '"') {
        i++;
        let field = '';
        let closed = false;
        while (i < text.length) {
          if (text[i] === '"') {
            if (text[i + 1] === '"') {
              field += '"';
              i += 2;
            } else {
              closed = true;
              i++;
              break;
            }
          } else {
            field += text[i];
            i++;
          }
        }
        if (!closed) {
          malformed = true;
          break;
        }
        fields.push(field);
        if (i === text.length || text[i] === '\r' || text[i] === '\n') {
          if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
          else if (text[i] === '\r' || text[i] === '\n') i++;
          break;
        }
        if (text[i] !== ',') {
          malformed = true;
          while (i < text.length && text[i] !== '\r' && text[i] !== '\n') i++;
          if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
          else if (text[i] === '\r' || text[i] === '\n') i++;
          break;
        }
        i++;
      } else {
        let end = i;
        while (end < text.length && text[end] !== ',' && text[end] !== '\r' && text[end] !== '\n') {
          end++;
        }
        fields.push(text.slice(i, end));
        i = end;
        if (i === text.length || text[i] === '\r' || text[i] === '\n') {
          if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
          else if (text[i] === '\r' || text[i] === '\n') i++;
          break;
        }
        i++; // skip comma
      }
    }

    records.push(malformed ? null : fields);
  }

  return records;
}

/**
 * Converts a YYYY-MM-DD date into the workbook's integer dayIndex relative to week1Monday.
 * Returns null if either date is invalid or the difference is not a whole day.
 */
export function dateIsoToDayIndex(week1Monday: string, dateIso: string): number | null {
  const start = parseUtcDate(week1Monday);
  const target = parseUtcDate(dateIso);
  if (!start || !target) return null;
  const diffDays = (target.getTime() - start.getTime()) / MS_PER_DAY;
  return Number.isInteger(diffDays) ? diffDays : null;
}

/**
 * Parses an Intervals.icu Wellness CSV offline with unit conversions and row validation.
 */
export function parseIntervalsWellnessCsv(csvText: string): ParsedWellnessCsv {
  const records = parseCsvRecords(csvText);
  if (records.length === 0) {
    return {
      rows: [],
      skippedInvalidDate: 0,
      skippedMalformed: 0,
      error: 'The CSV file is empty.',
    };
  }

  const headerFields = records[0];
  if (!headerFields || headerFields.length === 0) {
    return {
      rows: [],
      skippedInvalidDate: 0,
      skippedMalformed: 0,
      error: 'Could not read CSV header row.',
    };
  }

  const headerIndex = new Map<string, number>();
  headerFields.forEach((h, idx) => {
    const key = h.trim().toLowerCase();
    if (key && !headerIndex.has(key)) {
      headerIndex.set(key, idx);
    }
  });

  const dateCol = headerIndex.get('date') ?? headerIndex.get('id');
  const rhrCol = headerIndex.get('restinghr');
  const hrvCol = headerIndex.get('hrv');
  const vo2Col = headerIndex.get('vo2max');
  const sleepCol = headerIndex.get('sleepsecs');
  const weightCol = headerIndex.get('weight');

  if (dateCol === undefined) {
    return {
      rows: [],
      skippedInvalidDate: 0,
      skippedMalformed: 0,
      error: 'Missing required "date" or "id" column.',
    };
  }

  const hasAnyMetricCol =
    rhrCol !== undefined ||
    hrvCol !== undefined ||
    vo2Col !== undefined ||
    sleepCol !== undefined ||
    weightCol !== undefined;
  if (!hasAnyMetricCol) {
    return {
      rows: [],
      skippedInvalidDate: 0,
      skippedMalformed: 0,
      error:
        'Missing wellness metric columns. Expected at least one of: restingHR, hrv, vo2max, sleepSecs, weight.',
    };
  }

  const rows: ExternalWellnessRow[] = [];
  let skippedInvalidDate = 0;
  let skippedMalformed = 0;

  for (let r = 1; r < records.length; r++) {
    const fields = records[r];
    if (!fields || fields.length > headerFields.length) {
      skippedMalformed++;
      continue;
    }

    const rawDate = (fields[dateCol] ?? '').trim();
    if (!rawDate || !parseUtcDate(rawDate)) {
      skippedInvalidDate++;
      continue;
    }

    const rhrRaw = rhrCol !== undefined ? parsePositiveNumber(fields[rhrCol]) : null;
    const hrvRaw = hrvCol !== undefined ? parsePositiveNumber(fields[hrvCol]) : null;
    const vo2Raw = vo2Col !== undefined ? parsePositiveNumber(fields[vo2Col]) : null;
    const sleepRaw = sleepCol !== undefined ? parsePositiveNumber(fields[sleepCol]) : null;
    const weightRaw = weightCol !== undefined ? parsePositiveNumber(fields[weightCol]) : null;

    rows.push({
      dateIso: rawDate,
      rhr: roundPositive(rhrRaw, 0),
      hrv: roundPositive(hrvRaw, 0),
      vo2: roundPositive(vo2Raw, 1),
      sleepH: sleepRaw !== null ? roundPositive(sleepRaw / 3600, 1) : null,
      bodyWtLb: weightRaw !== null ? roundPositive(weightRaw * KG_TO_LB, 1) : null,
    });
  }

  return {
    rows,
    skippedInvalidDate,
    skippedMalformed,
    error: null,
  };
}

/**
 * Merges parsed wellness rows into state.garminDaily strictly within the active timeline bounds.
 * Always preserves manual fatigue, notes, and all non-garminDaily state slices.
 * Returns the original state reference unchanged when no values change (idempotent).
 */
export function mergeGarminDaily(
  state: TrainingState,
  input: ParsedWellnessCsv | ExternalWellnessRow[],
  options?: { mode?: GarminMergeMode }
): GarminImportResult {
  const isParsed = !Array.isArray(input);
  const rows = isParsed ? input.rows : input;
  const skippedInvalidDate = isParsed ? input.skippedInvalidDate : 0;
  const skippedMalformed = isParsed ? input.skippedMalformed : 0;
  const mode: GarminMergeMode = options?.mode ?? 'fill-empty';

  const timeline = getTimeline(state.assumptions);
  const maxDayIndex = lastDayIndex(timeline);

  const matchedDayIndices = new Set<number>();
  const workingByDay = new Map<number, { dateIso: string; entry: GarminDailyInput }>();
  let skippedOutOfRange = 0;
  let extraInvalidDates = 0;

  for (const row of rows) {
    const dayIndex = dateIsoToDayIndex(state.assumptions.week1Monday, row.dateIso);
    if (dayIndex === null) {
      extraInvalidDates++;
      continue;
    }
    if (dayIndex < FIRST_DAY_INDEX || dayIndex > maxDayIndex) {
      skippedOutOfRange++;
      continue;
    }

    matchedDayIndices.add(dayIndex);
    const existing = state.garminDaily[dayIndex];
    const current =
      workingByDay.get(dayIndex) ?? {
        dateIso: row.dateIso,
        entry: existing ? { ...existing } : emptyGarminDay(),
      };

    for (const { field } of BIOMETRIC_FIELDS) {
      const incoming = row[field];
      if (incoming === null || !Number.isFinite(incoming) || incoming <= 0) continue;
      if (mode === 'fill-empty') {
        if (current.entry[field] === null) {
          current.entry[field] = incoming;
        }
      } else {
        current.entry[field] = incoming;
      }
    }

    workingByDay.set(dayIndex, current);
  }

  const dayChanges: GarminDayPreview[] = [];
  const nextGarminDaily: TrainingState['garminDaily'] = { ...state.garminDaily };
  let fieldsUpdated = 0;

  const sortedDays = Array.from(workingByDay.keys()).sort((a, b) => a - b);
  for (const dayIndex of sortedDays) {
    const { dateIso, entry } = workingByDay.get(dayIndex)!;
    const original = state.garminDaily[dayIndex];
    const changes: GarminFieldChange[] = [];

    for (const { field, label } of BIOMETRIC_FIELDS) {
      const before = original ? original[field] : null;
      const after = entry[field];
      if (after !== null && after !== before) {
        changes.push({ field, label, before, after });
      }
    }

    if (changes.length > 0) {
      fieldsUpdated += changes.length;
      nextGarminDaily[dayIndex] = {
        ...entry,
        fatigue: original ? original.fatigue : null,
        notes: original ? original.notes : '',
      };
      const dt = addUtcDays(state.assumptions.week1Monday, dayIndex);
      dayChanges.push({
        dayIndex,
        dateIso,
        dateLabel: formatDayMonthLabel(dt) || dateIso,
        changes,
      });
    }
  }

  const daysUpdated = dayChanges.length;
  const daysMatched = matchedDayIndices.size;
  const summary: GarminImportSummary = {
    rowsParsed: rows.length,
    daysMatched,
    daysUpdated,
    daysUnchanged: Math.max(0, daysMatched - daysUpdated),
    fieldsUpdated,
    skippedOutOfRange,
    skippedInvalidDate: skippedInvalidDate + extraInvalidDates,
    skippedMalformed,
  };

  if (daysUpdated === 0) {
    return {
      nextState: state,
      summary,
      dayChanges: [],
    };
  }

  return {
    nextState: {
      ...state,
      garminDaily: nextGarminDaily,
    },
    summary,
    dayChanges,
  };
}

/**
 * Parses an Intervals.icu Wellness CSV and returns a non-mutating import preview.
 */
export function previewIntervalsWellnessCsv(
  state: TrainingState,
  csvText: string,
  mode: GarminMergeMode = 'fill-empty'
): GarminImportPreview {
  const parsed = parseIntervalsWellnessCsv(csvText);
  if (parsed.error) {
    return {
      mode,
      summary: {
        rowsParsed: 0,
        daysMatched: 0,
        daysUpdated: 0,
        daysUnchanged: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: 0,
        skippedInvalidDate: parsed.skippedInvalidDate,
        skippedMalformed: parsed.skippedMalformed,
      },
      dayChanges: [],
      error: parsed.error,
    };
  }

  const result = mergeGarminDaily(state, parsed, { mode });
  return {
    mode,
    summary: result.summary,
    dayChanges: result.dayChanges,
    error: null,
  };
}
