import { describe, expect, it } from 'vitest';
import {
  EPOCH_DATE_KEY,
  addCalendarDays,
  clampPuzzleDateKey,
  diffCalendarDays,
  formatDisplayDate,
  formatShortDate,
  getAvailablePuzzleDates,
  getDailyScheduleSlot,
  getPuzzleNumberForDate,
  isValidDateKey,
} from '../dateUtils';

describe('dateUtils archive & Jan 01, 2026 epoch schedule', () => {
  it('anchors Memo #1 at Jan 01, 2026 and Memo #348 at Dec 14, 2026 (347 days later)', () => {
    expect(EPOCH_DATE_KEY).toBe('2026-01-01');
    expect(diffCalendarDays('2026-01-01', '2026-12-14')).toBe(347);

    expect(getDailyScheduleSlot('2026-01-01', 16874)).toEqual({
      puzzleNumber: 1,
      candidateIndex: 0,
    });
    expect(getDailyScheduleSlot('2026-12-14', 16874)).toEqual({
      puzzleNumber: 348,
      candidateIndex: 347,
    });
    expect(getPuzzleNumberForDate('2026-01-01')).toBe(1);
    expect(getPuzzleNumberForDate('2026-12-14')).toBe(348);
  });

  it('lists today plus all prior days back to Jan 01, 2026 in newest-first order', () => {
    const dates = getAvailablePuzzleDates('2026-12-14');
    expect(dates).toHaveLength(348);
    expect(dates[0]).toEqual({
      dateKey: '2026-12-14',
      puzzleNumber: 348,
      isToday: true,
    });
    expect(dates[1]).toEqual({
      dateKey: '2026-12-13',
      puzzleNumber: 347,
      isToday: false,
    });
    expect(dates[347]).toEqual({
      dateKey: '2026-01-01',
      puzzleNumber: 1,
      isToday: false,
    });
  });

  it('clamps out-of-range or invalid date keys into [EPOCH_DATE_KEY, todayDateKey]', () => {
    expect(clampPuzzleDateKey('2025-12-31', '2026-12-14')).toBe('2026-01-01');
    expect(clampPuzzleDateKey('2026-12-15', '2026-12-14')).toBe('2026-12-14');
    expect(clampPuzzleDateKey('2026-06-15', '2026-12-14')).toBe('2026-06-15');
    expect(clampPuzzleDateKey('2026-02-30', '2026-12-14')).toBe('2026-12-14');
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-01-01')).toBe(true);
  });

  it('shifts calendar days cleanly across month and year boundaries', () => {
    expect(addCalendarDays('2026-12-14', -347)).toBe('2026-01-01');
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(formatDisplayDate('2026-01-01')).toBe('January 1, 2026');
    expect(formatShortDate('2026-01-01')).toBe('Jan 1, 2026');
  });
});
