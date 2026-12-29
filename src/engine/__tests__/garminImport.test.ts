import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { markVacationWeek } from '../schedule';
import {
  dateIsoToDayIndex,
  mergeGarminDaily,
  parseIntervalsWellnessCsv,
  previewIntervalsWellnessCsv,
} from '../garminImport';

describe('Intervals.icu wellness CSV parsing and unit conversion (#21)', () => {
  it('parses UTF-8 BOM, CRLF endings, quoted fields, and converts units accurately', () => {
    const csv = [
      '\uFEFFid,restingHR,hrv,vo2max,sleepSecs,weight,notes',
      '2027-01-04,64.4,51.6,45.67,27000,83.5,"Slept well,\n""no alarm"""',
      '2027-01-05,62,55,46.0,26100,82.9,"Travel, late flight"',
    ].join('\r\n');

    const parsed = parseIntervalsWellnessCsv(csv);
    expect(parsed.error).toBeNull();
    expect(parsed.skippedInvalidDate).toBe(0);
    expect(parsed.skippedMalformed).toBe(0);
    expect(parsed.rows).toEqual([
      {
        dateIso: '2027-01-04',
        rhr: 64,
        hrv: 52,
        vo2: 45.7,
        sleepH: 7.5,
        bodyWtLb: 184.1,
      },
      {
        dateIso: '2027-01-05',
        rhr: 62,
        hrv: 55,
        vo2: 46,
        sleepH: 7.3,
        bodyWtLb: 182.8,
      },
    ]);
  });

  it('supports case-insensitive date/id and metric headers', () => {
    const csv = [
      'DATE,RESTINGHR,HRV,VO2MAX,SLEEPSECS,WEIGHT',
      '2027-01-04,61,58,47.2,28800,80',
    ].join('\n');
    const parsed = parseIntervalsWellnessCsv(csv);
    expect(parsed.error).toBeNull();
    expect(parsed.rows[0]).toEqual({
      dateIso: '2027-01-04',
      rhr: 61,
      hrv: 58,
      vo2: 47.2,
      sleepH: 8,
      bodyWtLb: 176.4,
    });
  });

  it('returns an error when required headers are missing', () => {
    expect(parseIntervalsWellnessCsv('foo,bar\n1,2').error).toBeTruthy();
    expect(parseIntervalsWellnessCsv('date,notes\n2027-01-04,hi').error).toBeTruthy();
    expect(parseIntervalsWellnessCsv('').error).toBeTruthy();
  });

  it('discards blank, zero, negative, and non-numeric values and counts invalid/malformed rows', () => {
    const csv = [
      'date,restingHR,hrv,vo2max,sleepSecs,weight',
      'not-a-date,60,50,45,25200,80',
      '2027-01-04,0,-5,abc, ,-80',
      '2027-01-06,63,50,45,25200,80',
      '2027-01-05,63,"bad"trailing,45,25200,80',
    ].join('\n');

    const parsed = parseIntervalsWellnessCsv(csv);
    expect(parsed.error).toBeNull();
    expect(parsed.skippedInvalidDate).toBe(1);
    expect(parsed.skippedMalformed).toBe(1);
    expect(parsed.rows).toEqual([
      {
        dateIso: '2027-01-04',
        rhr: null,
        hrv: null,
        vo2: null,
        sleepH: null,
        bodyWtLb: null,
      },
      {
        dateIso: '2027-01-06',
        rhr: 63,
        hrv: 50,
        vo2: 45,
        sleepH: 7,
        bodyWtLb: 176.4,
      },
    ]);
  });

  it('computes exact UTC dayIndex from week1Monday', () => {
    expect(dateIsoToDayIndex('2027-01-04', '2026-12-28')).toBe(-7);
    expect(dateIsoToDayIndex('2027-01-04', '2027-01-04')).toBe(0);
    expect(dateIsoToDayIndex('2027-01-04', '2027-03-28')).toBe(83);
    expect(dateIsoToDayIndex('2027-01-04', '2027-02-30')).toBeNull();
  });
});

describe('mergeGarminDaily and previewIntervalsWellnessCsv (#21)', () => {
  it('filters dates strictly to active timeline bounds including vacation weeks', () => {
    const base = createDefaultTrainingState();
    const csv = [
      'date,restingHR',
      '2026-12-27,60', // day -8 (out of range)
      '2026-12-28,61', // day -7 (in range)
      '2027-03-28,62', // day 83 (in range without vacations)
      '2027-03-29,63', // day 84 (out of range without vacations)
      '2027-04-11,64', // day 97 (last day with 1 vacation week)
      '2027-04-12,65', // day 98 (out of range even with 1 vacation)
    ].join('\n');

    const resBase = mergeGarminDaily(base, parseIntervalsWellnessCsv(csv));
    expect(resBase.summary.daysUpdated).toBe(2);
    expect(resBase.summary.skippedOutOfRange).toBe(4);
    expect(resBase.nextState.garminDaily[-7].rhr).toBe(61);
    expect(resBase.nextState.garminDaily[83].rhr).toBe(62);
    expect(resBase.nextState.garminDaily[-8]).toBeUndefined();
    expect(resBase.nextState.garminDaily[84]).toBeUndefined();

    const withVacation = markVacationWeek(base, 5);
    const resVac = mergeGarminDaily(withVacation, parseIntervalsWellnessCsv(csv));
    expect(resVac.summary.daysUpdated).toBe(4);
    expect(resVac.summary.skippedOutOfRange).toBe(2);
    expect(resVac.nextState.garminDaily[97].rhr).toBe(64);
    expect(Object.keys(resVac.nextState.garminDaily).length).toBeLessThanOrEqual(280);
  });

  it('defaults to fill-empty, supports overwrite-biometrics, and preserves manual fields & other slices', () => {
    const state = createDefaultTrainingState();
    state.garminDaily[0] = {
      rhr: 66,
      hrv: null,
      vo2: 45,
      sleepH: null,
      bodyWtLb: 185,
      fatigue: 4,
      notes: 'Manual note',
    };
    state.sessionLogs['w1-Monday'] = {
      actualMin: 30,
      actualMode: 'Elliptical',
      avgHr: 155,
      hardMin: 8,
      status: 'Done',
      notes: 'Keep me',
    };
    state.setLogs['w1-bench-press-s1'] = {
      actualLb: 145,
      actualReps: 8,
      rpe: 7,
      notes: '',
    };
    state.treadmillTests[1] = {
      actualDate: '2027-01-07',
      final5mHr: 146,
      rpe: 5,
      actualSpeed: 3.2,
      actualIncline: 5,
      actualMin: 20,
      notes: 'Test note',
    };

    const csv = [
      'date,restingHR,hrv,vo2max,sleepSecs,weight',
      '2027-01-04,61,54,0,27000,82.5',
    ].join('\n');

    // Fill-empty mode (default)
    const filled = mergeGarminDaily(state, parseIntervalsWellnessCsv(csv));
    expect(filled.nextState.garminDaily[0]).toEqual({
      rhr: 66, // kept
      hrv: 54, // filled
      vo2: 45, // kept (incoming 0 ignored)
      sleepH: 7.5, // filled
      bodyWtLb: 185, // kept
      fatigue: 4, // preserved
      notes: 'Manual note', // preserved
    });
    expect(filled.nextState.sessionLogs).toEqual(state.sessionLogs);
    expect(filled.nextState.setLogs).toEqual(state.setLogs);
    expect(filled.nextState.treadmillTests).toEqual(state.treadmillTests);

    // Overwrite-biometrics mode
    const overwritten = mergeGarminDaily(state, parseIntervalsWellnessCsv(csv), {
      mode: 'overwrite-biometrics',
    });
    expect(overwritten.nextState.garminDaily[0]).toEqual({
      rhr: 61, // updated
      hrv: 54, // updated
      vo2: 45, // preserved (incoming 0 ignored!)
      sleepH: 7.5, // updated
      bodyWtLb: 181.9, // updated
      fatigue: 4, // preserved
      notes: 'Manual note', // preserved
    });
    expect(overwritten.summary.fieldsUpdated).toBe(4);
    expect(overwritten.nextState.sessionLogs).toEqual(state.sessionLogs);
    expect(overwritten.nextState.setLogs).toEqual(state.setLogs);
    expect(overwritten.nextState.treadmillTests).toEqual(state.treadmillTests);
  });

  it('handles duplicate dates in the same CSV cleanly and is idempotent on repeat imports', () => {
    const state = createDefaultTrainingState();
    const csv = [
      'date,restingHR,hrv',
      '2027-01-04,64,50',
      '2027-01-04,62,55',
    ].join('\n');

    const fillRes = mergeGarminDaily(state, parseIntervalsWellnessCsv(csv), { mode: 'fill-empty' });
    expect(fillRes.nextState.garminDaily[0]).toMatchObject({ rhr: 64, hrv: 50 });

    const overwriteRes = mergeGarminDaily(state, parseIntervalsWellnessCsv(csv), {
      mode: 'overwrite-biometrics',
    });
    expect(overwriteRes.nextState.garminDaily[0]).toMatchObject({ rhr: 62, hrv: 55 });

    // Re-importing identical CSV returns exact same state reference and 0 updates
    const repeat = mergeGarminDaily(overwriteRes.nextState, parseIntervalsWellnessCsv(csv), {
      mode: 'overwrite-biometrics',
    });
    expect(repeat.summary.daysUpdated).toBe(0);
    expect(repeat.summary.fieldsUpdated).toBe(0);
    expect(repeat.dayChanges).toEqual([]);
    expect(repeat.nextState).toBe(overwriteRes.nextState);
  });

  it('builds a preview diff matching what apply commits', () => {
    const state = createDefaultTrainingState();
    state.garminDaily[0] = {
      rhr: 67,
      hrv: null,
      vo2: null,
      sleepH: null,
      bodyWtLb: null,
      fatigue: 3,
      notes: '',
    };
    const csv = [
      'date,restingHR,hrv,sleepSecs',
      '2027-01-04,65,52,25200',
      '2027-01-05,64,53,27000',
      '2026-12-01,60,55,25200', // out of range
    ].join('\n');

    const preview = previewIntervalsWellnessCsv(state, csv, 'fill-empty');
    expect(preview.error).toBeNull();
    expect(preview.summary.daysMatched).toBe(2);
    expect(preview.summary.daysUpdated).toBe(2);
    expect(preview.summary.fieldsUpdated).toBe(5);
    expect(preview.summary.skippedOutOfRange).toBe(1);
    expect(preview.dayChanges[0]).toMatchObject({
      dayIndex: 0,
      dateIso: '2027-01-04',
      dateLabel: 'Mon 1/4',
      changes: [
        { field: 'hrv', label: 'HRV', before: null, after: 52 },
        { field: 'sleepH', label: 'Sleep h', before: null, after: 7 },
      ],
    });
    // Preview must never mutate original state
    expect(state.garminDaily[0].hrv).toBeNull();
    expect(state.garminDaily[1]).toBeUndefined();
  });
});
