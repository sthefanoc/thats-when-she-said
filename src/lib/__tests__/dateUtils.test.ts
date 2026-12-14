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

describe('dateUtils archive & Dec 01 epoch schedule', () => {
  it('anchors Memo #1 at Dec 01, 2026 and Memo #13 at Dec 13, 2026 (12 days later)', () => {
    expect(EPOCH_DATE_KEY).toBe('2026-12-01');
    expect(diffCalendarDays('2026-12-01', '2026-12-13')).toBe(12);

    expect(getDailyScheduleSlot('2026-12-01', 16874)).toEqual({
      puzzleNumber: 1,
      candidateIndex: 0,
    });
    expect(getDailyScheduleSlot('2026-12-13', 16874)).toEqual({
      puzzleNumber: 13,
      candidateIndex: 12,
    });
    expect(getPuzzleNumberForDate('2026-12-01')).toBe(1);
    expect(getPuzzleNumberForDate('2026-12-13')).toBe(13);
  });

  it('lists today plus all 12 prior days back to Dec 01 in newest-first order', () => {
    const dates = getAvailablePuzzleDates('2026-12-13');
    expect(dates).toHaveLength(13);
    expect(dates[0]).toEqual({
      dateKey: '2026-12-13',
      puzzleNumber: 13,
      isToday: true,
    });
    expect(dates[1]).toEqual({
      dateKey: '2026-12-12',
      puzzleNumber: 12,
      isToday: false,
    });
    expect(dates[12]).toEqual({
      dateKey: '2026-12-01',
      puzzleNumber: 1,
      isToday: false,
    });
  });

  it('clamps out-of-range or invalid date keys into [EPOCH_DATE_KEY, todayDateKey]', () => {
    expect(clampPuzzleDateKey('2026-11-30', '2026-12-13')).toBe('2026-12-01');
    expect(clampPuzzleDateKey('2026-12-14', '2026-12-13')).toBe('2026-12-13');
    expect(clampPuzzleDateKey('2026-12-05', '2026-12-13')).toBe('2026-12-05');
    expect(clampPuzzleDateKey('2026-02-30', '2026-12-13')).toBe('2026-12-13');
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-12-01')).toBe(true);
  });

  it('shifts calendar days cleanly across month and year boundaries', () => {
    expect(addCalendarDays('2026-12-13', -12)).toBe('2026-12-01');
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(formatDisplayDate('2026-12-01')).toBe('December 1, 2026');
    expect(formatShortDate('2026-12-01')).toBe('Dec 1, 2026');
  });
});
