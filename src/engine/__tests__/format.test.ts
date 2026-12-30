import { describe, expect, it } from 'vitest';
import { formatTargetLabel } from '../calculations';
import { fmtInt, fmtLb, fmtNum, parseNullableNumber } from '../format';

describe('numeric formatting utilities', () => {
  describe('fmtNum', () => {
    it('omits redundant trailing .0 decimals while preserving fractional values', () => {
      expect(fmtNum(185, 1)).toBe('185');
      expect(fmtNum(100, 2)).toBe('100');
      expect(fmtNum(185.04, 1)).toBe('185');
      expect(fmtNum(2.5, 1)).toBe('2.5');
      expect(fmtNum(7.5, 2)).toBe('7.5');
      expect(fmtNum(1.25, 2)).toBe('1.25');
      expect(fmtNum(1.5, 3)).toBe('1.5');
    });

    it('keeps integer zeroes intact', () => {
      expect(fmtNum(100, 0)).toBe('100');
      expect(fmtNum(1000, 1)).toBe('1000');
      expect(fmtNum(0, 2)).toBe('0');
    });

    it('normalizes -0 and preserves negative fractionals', () => {
      expect(fmtNum(-0.04, 1)).toBe('0');
      expect(fmtNum(-0, 2)).toBe('0');
      expect(fmtNum(-2.5, 2)).toBe('-2.5');
      expect(fmtNum(-10, 1)).toBe('-10');
    });

    it('returns fallback for nullish or non-finite values', () => {
      expect(fmtNum(null)).toBe('—');
      expect(fmtNum(undefined)).toBe('—');
      expect(fmtNum(Number.NaN)).toBe('—');
      expect(fmtNum(Number.POSITIVE_INFINITY)).toBe('—');
      expect(fmtNum(Number.NEGATIVE_INFINITY, 1, 'N/A')).toBe('N/A');
    });
  });

  describe('fmtLb', () => {
    it('omits .0 and preserves half- and quarter-lb increments', () => {
      expect(fmtLb(185)).toBe('185');
      expect(fmtLb(185.0)).toBe('185');
      expect(fmtLb(2.5)).toBe('2.5');
      expect(fmtLb(7.5)).toBe('7.5');
      expect(fmtLb(22.5)).toBe('22.5');
      expect(fmtLb(1.25)).toBe('1.25');
    });

    it('returns fallback for nullish or invalid loads', () => {
      expect(fmtLb(null)).toBe('—');
      expect(fmtLb(undefined)).toBe('—');
      expect(fmtLb(Number.NaN)).toBe('—');
      expect(fmtLb(null, 'BW')).toBe('BW');
    });
  });

  describe('fmtInt', () => {
    it('rounds and formats finite integers and falls back otherwise', () => {
      expect(fmtInt(1234.6)).toBe('1,235');
      expect(fmtInt(0)).toBe('0');
      expect(fmtInt(null)).toBe('—');
      expect(fmtInt(undefined, '0')).toBe('0');
      expect(fmtInt(Number.NaN)).toBe('—');
    });
  });

  describe('parseNullableNumber', () => {
    it('parses finite numbers and returns null for empty or invalid input', () => {
      expect(parseNullableNumber('')).toBeNull();
      expect(parseNullableNumber('   ')).toBeNull();
      expect(parseNullableNumber('abc')).toBeNull();
      expect(parseNullableNumber('Infinity')).toBeNull();
      expect(parseNullableNumber('0')).toBe(0);
      expect(parseNullableNumber('22.5')).toBe(22.5);
      expect(parseNullableNumber(' 185 ')).toBe(185);
    });
  });

  describe('formatTargetLabel', () => {
    it('formats integer, half-step, quarter-step, and bodyweight targets cleanly', () => {
      expect(formatTargetLabel('Total', 185, 5)).toBe('185 lb × 5');
      expect(formatTargetLabel('Per hand', 22.5, 10)).toBe('22.5 lb × 10');
      expect(formatTargetLabel('Total', 1.25, 12)).toBe('1.25 lb × 12');
      expect(formatTargetLabel('Bodyweight', null, 15)).toBe('BW × 15');
      expect(formatTargetLabel('Total', null, 8)).toBe('8 reps');
    });
  });
});
