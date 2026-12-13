const MS_PER_DAY = 86_400_000;

/** Launch date for Daily Memo #1 */
export const EPOCH_DATE_KEY = '2026-12-13';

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
 * Computes exact whole calendar days between two "YYYY-MM-DD" keys (b - a).
 */
export function diffCalendarDays(fromDateKey: string, toDateKey: string): number {
  return Math.round((dateKeyToUtcMs(toDateKey) - dateKeyToUtcMs(fromDateKey)) / MS_PER_DAY);
}

/**
 * Returns the deterministic 0-based schedule index and 1-based puzzle issue number for a dateKey.
 */
export function getDailyScheduleSlot(
  dateKey: string,
  totalCandidates: number,
): { puzzleNumber: number; candidateIndex: number } {
  const daysSinceEpoch = diffCalendarDays(EPOCH_DATE_KEY, dateKey);
  const puzzleNumber = daysSinceEpoch >= 0 ? daysSinceEpoch + 1 : Math.abs(daysSinceEpoch) + 1;
  const candidateIndex = ((daysSinceEpoch % totalCandidates) + totalCandidates) % totalCandidates;
  return { puzzleNumber, candidateIndex };
}

/**
 * Formats an ISO "YYYY-MM-DD" date string nicely (e.g. "March 24, 2005").
 */
export function formatDisplayDate(dateKey: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return 'Unknown';
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  if (
    utcDate.getUTCFullYear() !== y ||
    utcDate.getUTCMonth() !== m - 1 ||
    utcDate.getUTCDate() !== d
  ) {
    return 'Unknown';
  }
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
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  if (
    utcDate.getUTCFullYear() !== y ||
    utcDate.getUTCMonth() !== m - 1 ||
    utcDate.getUTCDate() !== d
  ) {
    return '';
  }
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
