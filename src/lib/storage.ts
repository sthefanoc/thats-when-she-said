import type {
  CompletedGameRecord,
  DailyGameState,
  DailyPuzzle,
  UserStats,
} from '../types/game';
import {
  EPOCH_DATE_KEY,
  addCalendarDays,
  diffCalendarDays,
} from './dateUtils';
import { getTotalLinesRevealed } from './gameEngine';

const LEGACY_DAILY_STATE_KEY = 'twss.dailyState.v1';
const PUZZLE_STATES_KEY = 'twss.puzzleStates.v1';
const USER_STATS_KEY = 'twss.userStats.v1';

export type ArchivePuzzleStatus =
  | 'unsolved'
  | 'in_progress'
  | 'bonus_pending'
  | 'won'
  | 'lost';

export function createEmptyStats(): UserStats {
  return {
    gamesPlayed: 0,
    gamesWon: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastCompletedDateKey: null,
    lastWonDateKey: null,
    bonusPlayed: 0,
    bonusWon: 0,
    characterStreak: 0,
    maxCharacterStreak: 0,
    lastCharacterWonDateKey: null,
    attemptDistribution: {
      1: 0,
      2: 0,
      3: 0,
      missed: 0,
    },
    totalLinesUsedOnWins: 0,
    history: {},
  };
}

function normalizeGameState(rawState: unknown): DailyGameState | null {
  if (!rawState || typeof rawState !== 'object') return null;
  const parsed = rawState as Partial<DailyGameState>;
  if (
    typeof parsed.dateKey !== 'string' ||
    typeof parsed.puzzleNumber !== 'number' ||
    !Array.isArray(parsed.attempts) ||
    !Array.isArray(parsed.speakerOrder)
  ) {
    return null;
  }
  return {
    ...(parsed as DailyGameState),
    bonusGuess: parsed.bonusGuess ?? null,
    bonusCorrect: parsed.bonusCorrect ?? null,
    completedAt: parsed.completedAt ?? null,
  };
}

/**
 * Loads all saved per-date puzzle states, migrating any legacy single-day state seamlessly.
 */
export function loadAllPuzzleStates(): Record<string, DailyGameState> {
  const result: Record<string, DailyGameState> = {};

  try {
    const legacyRaw = window.localStorage.getItem(LEGACY_DAILY_STATE_KEY);
    if (legacyRaw) {
      const legacyParsed = normalizeGameState(JSON.parse(legacyRaw));
      if (legacyParsed) {
        result[legacyParsed.dateKey] = legacyParsed;
      }
    }
  } catch {
    // Ignore malformed legacy entry
  }

  try {
    const rawMap = window.localStorage.getItem(PUZZLE_STATES_KEY);
    if (rawMap) {
      const parsedMap = JSON.parse(rawMap) as Record<string, unknown>;
      if (parsedMap && typeof parsedMap === 'object') {
        for (const [dateKey, value] of Object.entries(parsedMap)) {
          const normalized = normalizeGameState(value);
          if (normalized && normalized.dateKey === dateKey) {
            result[dateKey] = normalized;
          }
        }
      }
    }
  } catch {
    // Ignore malformed map
  }

  return result;
}

export function loadDailyState(expectedDateKey: string): DailyGameState | null {
  const allStates = loadAllPuzzleStates();
  return allStates[expectedDateKey] ?? null;
}

export function saveDailyState(state: DailyGameState): void {
  try {
    const allStates = loadAllPuzzleStates();
    allStates[state.dateKey] = state;
    window.localStorage.setItem(PUZZLE_STATES_KEY, JSON.stringify(allStates));
  } catch {
    // Ignore storage quota / private mode failures gracefully
  }
}

export function loadUserStats(): UserStats {
  try {
    const raw = window.localStorage.getItem(USER_STATS_KEY);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw) as Partial<UserStats>;
    const base = createEmptyStats();
    return {
      ...base,
      ...parsed,
      attemptDistribution: {
        ...base.attemptDistribution,
        ...(parsed.attemptDistribution ?? {}),
      },
      history: {
        ...(parsed.history ?? {}),
      },
    };
  } catch {
    return createEmptyStats();
  }
}

export function saveUserStats(stats: UserStats): void {
  try {
    window.localStorage.setItem(USER_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota / private mode failures gracefully
  }
}

/**
 * Returns the user's effective active Episode streak for display on `todayDateKey`.
 * If the last episode win was more than 1 day ago and today hasn't been won yet, the streak has expired.
 */
export function getEffectiveCurrentStreak(stats: UserStats, todayDateKey: string): number {
  if (!stats.lastWonDateKey || stats.currentStreak === 0) return 0;
  const gap = diffCalendarDays(stats.lastWonDateKey, todayDateKey);
  return gap >= 0 && gap <= 1 ? stats.currentStreak : 0;
}

export const getEffectiveEpisodeStreak = getEffectiveCurrentStreak;

/**
 * Returns the user's effective active Character bonus streak for display on `todayDateKey`.
 * If the last character win was more than 1 day ago and today hasn't been won yet, the streak has expired.
 */
export function getEffectiveCharacterStreak(stats: UserStats, todayDateKey: string): number {
  if (!stats.lastCharacterWonDateKey || stats.characterStreak === 0) return 0;
  const gap = diffCalendarDays(stats.lastCharacterWonDateKey, todayDateKey);
  return gap >= 0 && gap <= 1 ? stats.characterStreak : 0;
}

/**
 * Computes deterministic aggregate statistics and chronological calendar streaks from `history`,
 * so solving archived puzzles out of chronological order updates totals and streaks accurately.
 */
export function recomputeStatsFromHistory(
  history: Record<string, CompletedGameRecord>,
): UserStats {
  const sortedDates = Object.keys(history).sort();
  if (sortedDates.length === 0) {
    return createEmptyStats();
  }

  let gamesWon = 0;
  let totalLinesUsedOnWins = 0;
  const attemptDistribution = {
    1: 0,
    2: 0,
    3: 0,
    missed: 0,
  };

  let currentStreak = 0;
  let maxStreak = 0;
  let lastWonDateKey: string | null = null;

  let bonusPlayed = 0;
  let bonusWon = 0;
  let characterStreak = 0;
  let maxCharacterStreak = 0;
  let lastCharacterWonDateKey: string | null = null;

  for (const dateKey of sortedDates) {
    const record = history[dateKey];
    if (!record) continue;

    if (record.won) {
      gamesWon += 1;
      totalLinesUsedOnWins += record.linesUsed;
      if (
        record.attemptsUsed === 1 ||
        record.attemptsUsed === 2 ||
        record.attemptsUsed === 3
      ) {
        attemptDistribution[record.attemptsUsed] += 1;
      } else {
        attemptDistribution.missed += 1;
      }

      if (
        lastWonDateKey !== null &&
        diffCalendarDays(lastWonDateKey, dateKey) === 1
      ) {
        currentStreak += 1;
      } else {
        currentStreak = 1;
      }
      lastWonDateKey = dateKey;
      maxStreak = Math.max(maxStreak, currentStreak);
    } else {
      attemptDistribution.missed += 1;
      currentStreak = 0;
    }

    if (record.bonusAnswered) {
      bonusPlayed += 1;
      if (record.bonusCorrect) {
        bonusWon += 1;
        if (
          lastCharacterWonDateKey !== null &&
          diffCalendarDays(lastCharacterWonDateKey, dateKey) === 1
        ) {
          characterStreak += 1;
        } else {
          characterStreak = 1;
        }
        lastCharacterWonDateKey = dateKey;
        maxCharacterStreak = Math.max(maxCharacterStreak, characterStreak);
      } else {
        characterStreak = 0;
      }
    }
  }

  return {
    gamesPlayed: sortedDates.length,
    gamesWon,
    currentStreak,
    maxStreak,
    lastCompletedDateKey: sortedDates[sortedDates.length - 1] ?? null,
    lastWonDateKey,
    bonusPlayed,
    bonusWon,
    characterStreak,
    maxCharacterStreak,
    lastCharacterWonDateKey,
    attemptDistribution,
    totalLinesUsedOnWins,
    history,
  };
}

/**
 * Records a finished daily or archived game (episode round and/or bonus round) into UserStats
 * idempotently by `(state.dateKey, state.puzzleNumber)`, updating episode and character streaks
 * chronologically even when previous puzzles are solved out of order.
 */
export function recordCompletedGame(
  stats: UserStats,
  state: DailyGameState,
  puzzle: DailyPuzzle,
): UserStats {
  if (state.status === 'playing') return stats;

  let nextHistory = stats.history;
  let changed = false;

  const existingForDate = nextHistory[state.dateKey];
  const matchesScheduledPuzzle =
    existingForDate !== undefined &&
    existingForDate.puzzleNumber === state.puzzleNumber;

  // Milestone 1: Record Episode round completion once per puzzle date/number
  if (!matchesScheduledPuzzle) {
    const won = state.status === 'won';
    const attemptsUsed = state.attempts.length;
    const linesUsed = getTotalLinesRevealed(state);

    nextHistory = {
      ...nextHistory,
      [state.dateKey]: {
        puzzleNumber: state.puzzleNumber,
        won,
        attemptsUsed,
        linesUsed,
        season: puzzle.season,
        episode: puzzle.episode,
        bonusAnswered: false,
        bonusCorrect: null,
        bonusGuess: null,
      },
    };
    changed = true;
  }

  // Milestone 2: Record Bonus round completion once per puzzle date/number
  const currentRecord = nextHistory[state.dateKey];
  if (
    state.bonusGuess !== null &&
    state.bonusCorrect !== null &&
    currentRecord &&
    !currentRecord.bonusAnswered
  ) {
    nextHistory = {
      ...nextHistory,
      [state.dateKey]: {
        ...currentRecord,
        bonusAnswered: true,
        bonusCorrect: state.bonusCorrect,
        bonusGuess: state.bonusGuess,
      },
    };
    changed = true;
  }

  if (!changed) {
    return stats;
  }

  return recomputeStatsFromHistory(nextHistory);
}

/**
 * Resolves the display status of a puzzle date in the Archive view, verifying puzzleNumber
 * alignment so pre-epoch-shift records never display stale statuses.
 */
export function getArchivePuzzleStatus(
  dateKey: string,
  expectedPuzzleNumber: number,
  stats: UserStats,
  allPuzzleStates: Record<string, DailyGameState>,
): ArchivePuzzleStatus {
  const savedState = allPuzzleStates[dateKey];
  if (savedState && savedState.puzzleNumber === expectedPuzzleNumber) {
    if (savedState.status !== 'playing') {
      if (savedState.bonusGuess === null) return 'bonus_pending';
      return savedState.status === 'won' ? 'won' : 'lost';
    }
    if (
      savedState.attempts.length > 0 ||
      savedState.beforeCount > 0 ||
      savedState.afterCount > 0
    ) {
      return 'in_progress';
    }
  }

  const historyRecord = stats.history[dateKey];
  if (historyRecord && historyRecord.puzzleNumber === expectedPuzzleNumber) {
    if (historyRecord.bonusAnswered === false) return 'bonus_pending';
    return historyRecord.won ? 'won' : 'lost';
  }

  return 'unsolved';
}

function getStateProgressRank(state: DailyGameState): number {
  if (state.bonusGuess !== null) return 300;
  if (state.status !== 'playing') return 200;
  return state.attempts.length * 10 + state.beforeCount + state.afterCount;
}

function getHistoryProgressRank(record: CompletedGameRecord): number {
  return record.bonusAnswered ? 2 : 1;
}

/**
 * Re-keys any saved puzzle states or completed history entries whose `puzzleNumber`
 * was recorded under an earlier launch epoch (e.g., `2026-12-13` or `2026-12-01`
 * before the archive epoch moved back to `2026-01-01`) to their canonical
 * schedule date (`EPOCH_DATE_KEY + (puzzleNumber - 1)` days).
 */
export function reconcileScheduleMigration(): {
  states: Record<string, DailyGameState>;
  stats: UserStats;
} {
  const rawStates = loadAllPuzzleStates();
  let statesChanged = false;
  const nextStates: Record<string, DailyGameState> = {};

  for (const [dateKey, state] of Object.entries(rawStates)) {
    if (!Number.isInteger(state.puzzleNumber) || state.puzzleNumber < 1) {
      statesChanged = true;
      continue;
    }
    const canonicalDateKey = addCalendarDays(
      EPOCH_DATE_KEY,
      state.puzzleNumber - 1,
    );
    const normalizedState =
      dateKey === canonicalDateKey
        ? state
        : {
            ...state,
            dateKey: canonicalDateKey,
          };

    if (dateKey !== canonicalDateKey) {
      statesChanged = true;
    }

    const existingInNext = nextStates[canonicalDateKey];
    if (
      !existingInNext ||
      getStateProgressRank(normalizedState) > getStateProgressRank(existingInNext)
    ) {
      nextStates[canonicalDateKey] = normalizedState;
    } else if (existingInNext !== normalizedState) {
      statesChanged = true;
    }
  }

  if (statesChanged) {
    try {
      window.localStorage.removeItem(LEGACY_DAILY_STATE_KEY);
      window.localStorage.setItem(PUZZLE_STATES_KEY, JSON.stringify(nextStates));
    } catch {
      // Ignore storage failures
    }
  }

  const rawStats = loadUserStats();
  let historyChanged = false;
  const nextHistory: Record<string, CompletedGameRecord> = {};

  for (const [dateKey, record] of Object.entries(rawStats.history)) {
    if (!Number.isInteger(record.puzzleNumber) || record.puzzleNumber < 1) {
      historyChanged = true;
      continue;
    }
    const canonicalDateKey = addCalendarDays(
      EPOCH_DATE_KEY,
      record.puzzleNumber - 1,
    );
    if (dateKey !== canonicalDateKey) {
      historyChanged = true;
    }

    const existingInNext = nextHistory[canonicalDateKey];
    if (
      !existingInNext ||
      getHistoryProgressRank(record) > getHistoryProgressRank(existingInNext)
    ) {
      nextHistory[canonicalDateKey] = record;
    } else if (existingInNext !== record) {
      historyChanged = true;
    }
  }

  const nextStats = historyChanged
    ? recomputeStatsFromHistory(nextHistory)
    : rawStats;

  if (historyChanged) {
    saveUserStats(nextStats);
  }

  return {
    states: statesChanged ? nextStates : rawStates,
    stats: nextStats,
  };
}
