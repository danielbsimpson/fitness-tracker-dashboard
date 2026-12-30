/**
 * Shared numeric formatting helpers.
 * Uses fixed rounding while omitting redundant trailing decimal zeroes so
 * integer loads show as "185" and fractional increments show as "22.5" or "1.25".
 */
export function fmtNum(
  val: number | null | undefined,
  maxDigits = 1,
  fallback = '—'
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return fallback;
  const safeDigits = Math.min(6, Math.max(0, Math.trunc(maxDigits)));
  const formatted = val.toFixed(safeDigits);
  const trimmed = formatted.includes('.')
    ? formatted.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
    : formatted;
  return trimmed === '-0' ? '0' : trimmed;
}

export function fmtInt(val: number | null | undefined, fallback = '—'): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return fallback;
  return Math.round(val).toLocaleString();
}

export function fmtLb(lb: number | null | undefined, fallback = '—'): string {
  return fmtNum(lb, 2, fallback);
}

export function parseNullableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}
