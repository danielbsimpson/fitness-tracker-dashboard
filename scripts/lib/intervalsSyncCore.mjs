export const FIRST_DAY_INDEX = -7;
export const MAX_GARMIN_DAILY_KEYS = 280;
export const WORKBOOK_DOC_ID = 'hybrid12';
export const BLOCKS_SUBCOLLECTION = 'blocks';
export const INTEGRATIONS_SUBCOLLECTION = 'integrations';
export const WELLNESS_SYNC_DOC_ID = 'wellnessSync';

const KG_TO_LB = 2.2046226218;
const MS_PER_DAY = 86_400_000;
const BIOMETRIC_FIELDS = [
  ['rhr', 'RHR'],
  ['hrv', 'HRV'],
  ['vo2', 'VO2'],
  ['sleepH', 'Sleep h'],
  ['bodyWtLb', 'Wt lb'],
];

function parseUtcDateIso(iso) {
  if (typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function addUtcDaysIso(iso, offsetDays) {
  const dt = parseUtcDateIso(iso);
  if (!dt) return null;
  const next = new Date(dt.getTime() + offsetDays * MS_PER_DAY);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function positiveRounded(value, decimals) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return rounded > 0 ? rounded : null;
}

function emptyGarminDay() {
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

function cleanGarminDay(entry) {
  const safeNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    rhr: safeNum(entry?.rhr),
    hrv: safeNum(entry?.hrv),
    vo2: safeNum(entry?.vo2),
    sleepH: safeNum(entry?.sleepH),
    bodyWtLb: safeNum(entry?.bodyWtLb),
    fatigue: safeNum(entry?.fatigue),
    notes: typeof entry?.notes === 'string' ? entry.notes : '',
  };
}

export function computeSyncDateRange(assumptions, todayIso) {
  const week1Monday = assumptions?.week1Monday;
  const startIso = addUtcDaysIso(week1Monday, FIRST_DAY_INDEX);
  if (!startIso) return null;

  const vacationCount = Array.isArray(assumptions?.vacationWeeks)
    ? assumptions.vacationWeeks.length
    : 0;
  const totalWeeks = 13 + 2 * vacationCount;
  const lastOffset = FIRST_DAY_INDEX + totalWeeks * 7 - 1;
  const endIso = addUtcDaysIso(week1Monday, lastOffset);
  if (!endIso) return null;

  const effectiveToday =
    typeof todayIso === 'string' && parseUtcDateIso(todayIso)
      ? todayIso
      : new Date().toISOString().slice(0, 10);
  const bufferedToday = addUtcDaysIso(effectiveToday, 1) ?? endIso;
  const newestIso = bufferedToday < endIso ? bufferedToday : endIso;
  const oldestIso = startIso <= newestIso ? startIso : newestIso;

  return {
    startOffset: FIRST_DAY_INDEX,
    lastOffset,
    oldestIso,
    newestIso,
  };
}

export function parseIntervalsWellnessJson(rawJson) {
  if (!Array.isArray(rawJson)) {
    return {
      rows: [],
      skippedInvalidDate: 0,
      skippedMalformed: 0,
      error: 'Expected wellness API response to be a JSON array.',
    };
  }

  const rows = [];
  let skippedInvalidDate = 0;
  let skippedMalformed = 0;

  for (const item of rawJson) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skippedMalformed++;
      continue;
    }
    const rawDate = typeof item.id === 'string' ? item.id.trim() : '';
    if (!rawDate || !parseUtcDateIso(rawDate)) {
      skippedInvalidDate++;
      continue;
    }
    const sleepSecs = positiveRounded(item.sleepSecs, 0);
    const weightKg = positiveRounded(item.weight, 3);
    rows.push({
      dateIso: rawDate,
      rhr: positiveRounded(item.restingHR, 0),
      hrv: positiveRounded(item.hrv, 0),
      vo2: positiveRounded(item.vo2max, 1),
      sleepH: sleepSecs !== null ? positiveRounded(sleepSecs / 3600, 1) : null,
      bodyWtLb: weightKg !== null ? positiveRounded(weightKg * KG_TO_LB, 1) : null,
    });
  }

  return {
    rows,
    skippedInvalidDate,
    skippedMalformed,
    error: null,
  };
}

export function mergeActiveBlockGarminDaily(
  state,
  parsed,
  mode = 'overwrite-biometrics'
) {
  const effectiveMode =
    mode === 'fill-empty' ? 'fill-empty' : 'overwrite-biometrics';
  const assumptions = state?.assumptions ?? {};
  const startDt = parseUtcDateIso(assumptions.week1Monday);
  const vacationCount = Array.isArray(assumptions.vacationWeeks)
    ? assumptions.vacationWeeks.length
    : 0;
  const totalWeeks = 13 + 2 * vacationCount;
  const lastOffset = FIRST_DAY_INDEX + totalWeeks * 7 - 1;

  const existingMap =
    state?.garminDaily && typeof state.garminDaily === 'object'
      ? state.garminDaily
      : {};
  const nextGarminDaily = {};
  for (const [k, v] of Object.entries(existingMap)) {
    // Preserve all pre-existing entries (including manual fatigue/notes if timeline shifted)
    nextGarminDaily[k] = cleanGarminDay(v);
  }

  let skippedOutOfRange = 0;
  let extraInvalidDates = 0;
  let daysUpdated = 0;
  let fieldsUpdated = 0;
  const changedDays = new Map();

  if (startDt) {
    for (const row of parsed.rows ?? []) {
      const targetDt = parseUtcDateIso(row.dateIso);
      if (!targetDt) {
        extraInvalidDates++;
        continue;
      }
      const diffDays = (targetDt.getTime() - startDt.getTime()) / MS_PER_DAY;
      if (!Number.isInteger(diffDays)) {
        extraInvalidDates++;
        continue;
      }
      if (diffDays < FIRST_DAY_INDEX || diffDays > lastOffset) {
        skippedOutOfRange++;
        continue;
      }

      const key = String(diffDays);
      const original = existingMap[key] ? cleanGarminDay(existingMap[key]) : null;
      const working = nextGarminDaily[key]
        ? { ...nextGarminDaily[key] }
        : emptyGarminDay();

      // Always preserve manual fatigue and notes
      working.fatigue = original ? original.fatigue : null;
      working.notes = original ? original.notes : '';

      for (const [field] of BIOMETRIC_FIELDS) {
        const incoming = row[field];
        if (typeof incoming !== 'number' || !Number.isFinite(incoming) || incoming <= 0) {
          continue;
        }
        if (effectiveMode === 'fill-empty') {
          if (working[field] === null) {
            working[field] = incoming;
          }
        } else {
          working[field] = incoming;
        }
      }

      nextGarminDaily[key] = working;
      changedDays.set(key, { original, working });
    }
  }

  for (const [key, { original, working }] of changedDays.entries()) {
    let dayFieldChanges = 0;
    for (const [field] of BIOMETRIC_FIELDS) {
      const before = original ? original[field] : null;
      const after = working[field];
      if (after !== null && after !== before) {
        dayFieldChanges++;
      }
    }
    if (dayFieldChanges > 0) {
      daysUpdated++;
      fieldsUpdated += dayFieldChanges;
    } else if (!original) {
      delete nextGarminDaily[key];
    }
  }

  const totalKeys = Object.keys(nextGarminDaily).length;
  if (totalKeys > MAX_GARMIN_DAILY_KEYS) {
    return {
      ok: false,
      error: `Merged garminDaily exceeds ${MAX_GARMIN_DAILY_KEYS}-entry Firestore cap.`,
      nextGarminDaily: existingMap,
      daysUpdated: 0,
      fieldsUpdated: 0,
      skippedOutOfRange,
      skippedInvalidDate: (parsed.skippedInvalidDate ?? 0) + extraInvalidDates,
      skippedMalformed: parsed.skippedMalformed ?? 0,
    };
  }

  return {
    ok: true,
    error: null,
    nextGarminDaily,
    daysUpdated,
    fieldsUpdated,
    skippedOutOfRange,
    skippedInvalidDate: (parsed.skippedInvalidDate ?? 0) + extraInvalidDates,
    skippedMalformed: parsed.skippedMalformed ?? 0,
  };
}

export function sanitizeSyncErrorMessage(rawMessage, secrets = []) {
  let msg = typeof rawMessage === 'string' ? rawMessage : 'Wellness sync failed.';
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 4) {
      msg = msg.split(secret).join('[redacted]');
    }
  }
  msg = msg.replace(/\s+/g, ' ').trim();
  return (msg || 'Wellness sync failed.').slice(0, 220);
}

export function formatAggregateSyncLog(result) {
  return `Sync complete (status=${result.status}, mode=${result.mode}, dryRun=${Boolean(result.dryRun)}): fetched=${result.fetched ?? 0}, updatedDays=${result.daysUpdated ?? 0}, updatedFields=${result.fieldsUpdated ?? 0}, skippedOutOfRange=${result.skippedOutOfRange ?? 0}, skippedInvalidDate=${result.skippedInvalidDate ?? 0}, skippedMalformed=${result.skippedMalformed ?? 0}`;
}

export async function runScheduledWellnessSync({
  db,
  uid,
  apiKey,
  modeOverride,
  dryRun = false,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now(),
  todayIso,
}) {
  const safeNow = Math.max(1, Math.round(nowMs));
  const rootRef = db.doc(`users/${uid}/workbooks/${WORKBOOK_DOC_ID}`);
  const syncRef = db.doc(
    `users/${uid}/workbooks/${WORKBOOK_DOC_ID}/${INTEGRATIONS_SUBCOLLECTION}/${WELLNESS_SYNC_DOC_ID}`
  );

  const initialSyncSnap = await syncRef.get();
  if (!initialSyncSnap.exists) {
    return {
      status: 'disabled',
      mode: 'overwrite-biometrics',
      dryRun,
      writes: 0,
      fetched: 0,
      daysUpdated: 0,
      fieldsUpdated: 0,
      skippedOutOfRange: 0,
      skippedInvalidDate: 0,
      skippedMalformed: 0,
    };
  }
  const initialSync = initialSyncSnap.data() ?? {};
  if (initialSync.enabled !== true) {
    return {
      status: 'disabled',
      mode:
        initialSync.mergeMode === 'fill-empty' ? 'fill-empty' : 'overwrite-biometrics',
      dryRun,
      writes: 0,
      fetched: 0,
      daysUpdated: 0,
      fieldsUpdated: 0,
      skippedOutOfRange: 0,
      skippedInvalidDate: 0,
      skippedMalformed: 0,
    };
  }

  const effectiveMode =
    modeOverride === 'fill-empty' || modeOverride === 'overwrite-biometrics'
      ? modeOverride
      : initialSync.mergeMode === 'fill-empty'
        ? 'fill-empty'
        : 'overwrite-biometrics';

  const initialRootSnap = await rootRef.get();
  if (!initialRootSnap.exists) {
    return {
      status: 'missing-workbook',
      mode: effectiveMode,
      dryRun,
      writes: 0,
      fetched: 0,
      daysUpdated: 0,
      fieldsUpdated: 0,
      skippedOutOfRange: 0,
      skippedInvalidDate: 0,
      skippedMalformed: 0,
    };
  }
  const initialRoot = initialRootSnap.data() ?? {};
  let initialTargetState = null;
  if (initialRoot.version === 2 && typeof initialRoot.activeBlockId === 'string') {
    const activeBlockRef = db.doc(
      `users/${uid}/workbooks/${WORKBOOK_DOC_ID}/${BLOCKS_SUBCOLLECTION}/${initialRoot.activeBlockId}`
    );
    const blockSnap = await activeBlockRef.get();
    if (!blockSnap.exists) {
      return {
        status: 'missing-workbook',
        mode: effectiveMode,
        dryRun,
        writes: 0,
        fetched: 0,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: 0,
        skippedInvalidDate: 0,
        skippedMalformed: 0,
      };
    }
    initialTargetState = blockSnap.data()?.state ?? null;
  } else if (initialRoot.version === 1) {
    initialTargetState = initialRoot.state ?? null;
  }

  const buildSyncErrorDoc = (summary, errMsg) => ({
    version: 1,
    enabled: true,
    mergeMode: effectiveMode,
    updatedAt: safeNow,
    lastSyncAt: safeNow,
    lastStatus: 'error',
    lastSummary: summary,
    lastError: errMsg,
    lastDaysUpdated: 0,
    lastFieldsUpdated: 0,
  });

  const range = computeSyncDateRange(initialTargetState?.assumptions, todayIso);
  if (!range) {
    const errMsg = 'Invalid week1Monday date in workbook assumptions.';
    let writes = 0;
    if (!dryRun) {
      writes = await db.runTransaction(async (tx) => {
        const txSyncSnap = await tx.get(syncRef);
        if (!txSyncSnap.exists || txSyncSnap.data()?.enabled !== true) return 0;
        tx.set(syncRef, buildSyncErrorDoc('Sync failed: invalid timeline configuration.', errMsg), {
          merge: true,
        });
        return 1;
      });
    }
    return {
      status: writes === 0 && !dryRun ? 'disabled' : 'error',
      mode: effectiveMode,
      dryRun,
      writes,
      error: errMsg,
      fetched: 0,
      daysUpdated: 0,
      fieldsUpdated: 0,
      skippedOutOfRange: 0,
      skippedInvalidDate: 0,
      skippedMalformed: 0,
    };
  }

  const encodedAuth = Buffer.from(`API_KEY:${apiKey}`).toString('base64');
  const recordFetchError = async (rawErr) => {
    const sanitized = sanitizeSyncErrorMessage(rawErr, [apiKey, uid, encodedAuth]);
    let writes = 0;
    if (!dryRun) {
      writes = await db.runTransaction(async (tx) => {
        const txSyncSnap = await tx.get(syncRef);
        if (!txSyncSnap.exists || txSyncSnap.data()?.enabled !== true) return 0;
        tx.set(
          syncRef,
          buildSyncErrorDoc('Scheduled wellness sync failed. Will retry next run.', sanitized),
          { merge: true }
        );
        return 1;
      });
    }
    if (writes === 0 && !dryRun) {
      return {
        status: 'disabled',
        mode: effectiveMode,
        dryRun,
        writes: 0,
        fetched: 0,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: 0,
        skippedInvalidDate: 0,
        skippedMalformed: 0,
      };
    }
    return {
      status: 'error',
      mode: effectiveMode,
      dryRun,
      writes,
      error: sanitized,
      fetched: 0,
      daysUpdated: 0,
      fieldsUpdated: 0,
      skippedOutOfRange: 0,
      skippedInvalidDate: 0,
      skippedMalformed: 0,
    };
  };

  let rawJson;
  try {
    const authHeader = `Basic ${encodedAuth}`;
    const url = `https://intervals.icu/api/v1/athlete/0/wellness?oldest=${range.oldestIso}&newest=${range.newestIso}`;
    const res = await fetchImpl(url, {
      headers: { Authorization: authHeader },
    });
    if (!res?.ok) {
      return await recordFetchError(`Wellness API returned HTTP ${res?.status ?? 'error'}.`);
    }
    try {
      rawJson = await res.json();
    } catch {
      return await recordFetchError('Malformed JSON response from wellness API.');
    }
  } catch (err) {
    return await recordFetchError(err instanceof Error ? err.message : 'Network error fetching wellness data.');
  }

  const parsed = parseIntervalsWellnessJson(rawJson);
  if (parsed.error) {
    return await recordFetchError(parsed.error);
  }

  const txResult = await db.runTransaction(async (tx) => {
    const txSyncSnap = await tx.get(syncRef);
    if (!txSyncSnap.exists || txSyncSnap.data()?.enabled !== true) {
      return {
        status: 'disabled',
        mode: effectiveMode,
        dryRun,
        writes: 0,
        fetched: parsed.rows.length,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: 0,
        skippedInvalidDate: parsed.skippedInvalidDate,
        skippedMalformed: parsed.skippedMalformed,
      };
    }

    const txSyncData = txSyncSnap.data() ?? {};
    const txRootSnap = await tx.get(rootRef);
    if (!txRootSnap.exists) {
      return {
        status: 'missing-workbook',
        mode: effectiveMode,
        dryRun,
        writes: 0,
        fetched: parsed.rows.length,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: 0,
        skippedInvalidDate: parsed.skippedInvalidDate,
        skippedMalformed: parsed.skippedMalformed,
      };
    }
    const txRoot = txRootSnap.data() ?? {};
    const isV2 = txRoot.version === 2 && typeof txRoot.activeBlockId === 'string';
    const activeBlockRef = isV2
      ? db.doc(
          `users/${uid}/workbooks/${WORKBOOK_DOC_ID}/${BLOCKS_SUBCOLLECTION}/${txRoot.activeBlockId}`
        )
      : null;
    const txBlockSnap = activeBlockRef ? await tx.get(activeBlockRef) : null;
    if (isV2 && (!txBlockSnap || !txBlockSnap.exists)) {
      return {
        status: 'missing-workbook',
        mode: effectiveMode,
        dryRun,
        writes: 0,
        fetched: parsed.rows.length,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: 0,
        skippedInvalidDate: parsed.skippedInvalidDate,
        skippedMalformed: parsed.skippedMalformed,
      };
    }

    const targetState = isV2 ? txBlockSnap.data()?.state : txRoot.state;
    const merged = mergeActiveBlockGarminDaily(targetState, parsed, effectiveMode);
    if (!merged.ok) {
      if (!dryRun) {
        tx.set(
          syncRef,
          buildSyncErrorDoc(
            'Sync aborted: Firestore bounds exceeded.',
            sanitizeSyncErrorMessage(merged.error, [apiKey, uid, encodedAuth])
          ),
          { merge: true }
        );
      }
      return {
        status: 'error',
        mode: effectiveMode,
        dryRun,
        writes: dryRun ? 0 : 1,
        error: merged.error,
        fetched: parsed.rows.length,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: merged.skippedOutOfRange,
        skippedInvalidDate: merged.skippedInvalidDate,
        skippedMalformed: merged.skippedMalformed,
      };
    }

    if (dryRun) {
      return {
        status: merged.daysUpdated > 0 ? 'dry-run' : 'no-change',
        mode: effectiveMode,
        dryRun: true,
        writes: 0,
        fetched: parsed.rows.length,
        daysUpdated: merged.daysUpdated,
        fieldsUpdated: merged.fieldsUpdated,
        skippedOutOfRange: merged.skippedOutOfRange,
        skippedInvalidDate: merged.skippedInvalidDate,
        skippedMalformed: merged.skippedMalformed,
      };
    }

    if (merged.daysUpdated === 0) {
      const prevStatus = txSyncData.lastStatus;
      if (prevStatus === 'never' || prevStatus === 'error') {
        tx.set(syncRef, {
          version: 1,
          enabled: true,
          mergeMode: effectiveMode,
          updatedAt: safeNow,
          lastSyncAt: safeNow,
          lastStatus: 'no-change',
          lastSummary: 'Up to date (0 changes)',
          lastError: null,
          lastDaysUpdated: 0,
          lastFieldsUpdated: 0,
        });
        return {
          status: 'no-change',
          mode: effectiveMode,
          dryRun: false,
          writes: 1,
          fetched: parsed.rows.length,
          daysUpdated: 0,
          fieldsUpdated: 0,
          skippedOutOfRange: merged.skippedOutOfRange,
          skippedInvalidDate: merged.skippedInvalidDate,
          skippedMalformed: merged.skippedMalformed,
        };
      }
      return {
        status: 'no-change',
        mode: effectiveMode,
        dryRun: false,
        writes: 0,
        fetched: parsed.rows.length,
        daysUpdated: 0,
        fieldsUpdated: 0,
        skippedOutOfRange: merged.skippedOutOfRange,
        skippedInvalidDate: merged.skippedInvalidDate,
        skippedMalformed: merged.skippedMalformed,
      };
    }

    if (isV2 && activeBlockRef) {
      tx.update(activeBlockRef, {
        'state.garminDaily': merged.nextGarminDaily,
        updatedAt: safeNow,
      });
      tx.update(rootRef, { updatedAt: safeNow });
    } else {
      tx.update(rootRef, {
        'state.garminDaily': merged.nextGarminDaily,
        updatedAt: safeNow,
      });
    }

    const summary = `Updated ${merged.daysUpdated} day${merged.daysUpdated === 1 ? '' : 's'} (${merged.fieldsUpdated} value${merged.fieldsUpdated === 1 ? '' : 's'})`;
    tx.set(syncRef, {
      version: 1,
      enabled: true,
      mergeMode: effectiveMode,
      updatedAt: safeNow,
      lastSyncAt: safeNow,
      lastStatus: 'success',
      lastSummary: summary,
      lastError: null,
      lastDaysUpdated: merged.daysUpdated,
      lastFieldsUpdated: merged.fieldsUpdated,
    });

    return {
      status: 'success',
      mode: effectiveMode,
      dryRun: false,
      writes: isV2 ? 3 : 2,
      fetched: parsed.rows.length,
      daysUpdated: merged.daysUpdated,
      fieldsUpdated: merged.fieldsUpdated,
      skippedOutOfRange: merged.skippedOutOfRange,
      skippedInvalidDate: merged.skippedInvalidDate,
      skippedMalformed: merged.skippedMalformed,
    };
  });

  return txResult;
}
