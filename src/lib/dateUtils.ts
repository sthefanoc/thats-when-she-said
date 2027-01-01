const MS_PER_DAY = 86_400_000;

/** Launch date for Daily Memo #1 (Jan 01, 2026) */
export const EPOCH_DATE_KEY = '2026-01-01';

export interface ArchiveDateEntry {
  dateKey: string;
  puzzleNumber: number;
  isToday: boolean;
}

/**
 * Validates that a string is a real Gregorian "YYYY-MM-DD" calendar date without silent rollover.
 */
export function isValidDateKey(dateKey: string): boolean {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  return (
    utcDate.getUTCFullYear() === y &&
    utcDate.getUTCMonth() === m - 1 &&
    utcDate.getUTCDate() === d
  );
}

/**
 * Formats a Date into the user's local calendar date key ("YYYY-MM-DD").
 */
export function getLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a "YYYY-MM-DD" plain calendar date key into a UTC midnight timestamp
 * so calendar day arithmetic is immune to DST transitions and local timezone offsets.
 */
export function dateKeyToUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes exact whole calendar days between two "YYYY-MM-DD" keys (toDateKey - fromDateKey).
 */
export function diffCalendarDays(fromDateKey: string, toDateKey: string): number {
  return Math.round((dateKeyToUtcMs(toDateKey) - dateKeyToUtcMs(fromDateKey)) / MS_PER_DAY);
}

/**
 * Shifts a "YYYY-MM-DD" date key by `deltaDays` whole calendar days without DST drift.
 */
export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Clamps a requested puzzle date key into the playable range [EPOCH_DATE_KEY, todayDateKey].
 */
export function clampPuzzleDateKey(dateKey: string, todayDateKey: string): string {
  if (!isValidDateKey(dateKey)) return todayDateKey;
  if (diffCalendarDays(EPOCH_DATE_KEY, todayDateKey) < 0) return todayDateKey;
  if (diffCalendarDays(EPOCH_DATE_KEY, dateKey) < 0) return EPOCH_DATE_KEY;
  if (diffCalendarDays(dateKey, todayDateKey) < 0) return todayDateKey;
  return dateKey;
}

/**
 * Returns the 1-based puzzle issue number for a calendar date key relative to EPOCH_DATE_KEY.
 */
export function getPuzzleNumberForDate(dateKey: string): number {
  const daysSinceEpoch = diffCalendarDays(EPOCH_DATE_KEY, dateKey);
  return Math.max(1, daysSinceEpoch + 1);
}

export function getSharedPuzzleDate(value: string | null, today: string): string {
  if (!value || !/^[1-9]\d*$/.test(value)) return today;
  const number = Number(value);
  if (number >= getPuzzleNumberForDate(today)) return today;
  return addCalendarDays(EPOCH_DATE_KEY, number - 1);
}

/**
 * Returns all playable puzzle dates from `todayDateKey` back to `EPOCH_DATE_KEY` (newest first).
 */
export function getAvailablePuzzleDates(todayDateKey: string): ArchiveDateEntry[] {
  const totalSpan = diffCalendarDays(EPOCH_DATE_KEY, todayDateKey);
  if (totalSpan < 0) {
    return [
      {
        dateKey: todayDateKey,
        puzzleNumber: 1,
        isToday: true,
      },
    ];
  }

  const entries: ArchiveDateEntry[] = [];
  for (let offset = totalSpan; offset >= 0; offset--) {
    const dateKey = addCalendarDays(EPOCH_DATE_KEY, offset);
    entries.push({
      dateKey,
      puzzleNumber: offset + 1,
      isToday: dateKey === todayDateKey,
    });
  }
  return entries;
}

/**
 * Returns the deterministic 0-based schedule index and 1-based puzzle issue number for a dateKey.
 */
export function getDailyScheduleSlot(
  dateKey: string,
  totalCandidates: number,
): { puzzleNumber: number; candidateIndex: number } {
  const daysSinceEpoch = diffCalendarDays(EPOCH_DATE_KEY, dateKey);
  const puzzleNumber = Math.max(1, daysSinceEpoch + 1);
  const candidateIndex = ((daysSinceEpoch % totalCandidates) + totalCandidates) % totalCandidates;
  return { puzzleNumber, candidateIndex };
}

/**
 * Formats an ISO "YYYY-MM-DD" date string nicely (e.g. "March 24, 2005").
 */
export function formatDisplayDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return 'Unknown';
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate);
}

/**
 * Formats an ISO "YYYY-MM-DD" date string concisely for shareable summaries (e.g. "Dec 13, 2026").
 * Returns an empty string if the date key is missing or invalid.
 */
export function formatShortDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate);
}

/**
 * Returns HH:MM:SS remaining until local midnight.
 */
export function getCountdownToLocalMidnight(now: Date = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((tomorrow.getTime() - now.getTime()) / 1000));
  const hours = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const seconds = String(diffSec % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}
