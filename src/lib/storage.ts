import type { DailyGameState, DailyPuzzle, UserStats } from '../types/game';
import { diffCalendarDays } from './dateUtils';
import { getTotalLinesRevealed } from './gameEngine';

const DAILY_STATE_KEY = 'twss.dailyState.v1';
const USER_STATS_KEY = 'twss.userStats.v1';

export function createEmptyStats(): UserStats {
  return {
    gamesPlayed: 0,
    gamesWon: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastCompletedDateKey: null,
    lastWonDateKey: null,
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

export function loadDailyState(expectedDateKey: string): DailyGameState | null {
  try {
    const raw = window.localStorage.getItem(DAILY_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyGameState;
    if (!parsed || parsed.dateKey !== expectedDateKey) return null;
    if (!Array.isArray(parsed.attempts) || !Array.isArray(parsed.speakerOrder)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDailyState(state: DailyGameState): void {
  try {
    window.localStorage.setItem(DAILY_STATE_KEY, JSON.stringify(state));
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
 * Returns the user's effective active streak for display on `todayDateKey`.
 * If the last win was more than 1 day ago and today hasn't been won yet, the streak has expired.
 */
export function getEffectiveCurrentStreak(stats: UserStats, todayDateKey: string): number {
  if (!stats.lastWonDateKey || stats.currentStreak === 0) return 0;
  const gap = diffCalendarDays(stats.lastWonDateKey, todayDateKey);
  return gap <= 1 ? stats.currentStreak : 0;
}

/**
 * Records a finished daily game (won or lost) into UserStats idempotently by `state.dateKey`.
 */
export function recordCompletedGame(
  stats: UserStats,
  state: DailyGameState,
  puzzle: DailyPuzzle,
): UserStats {
  if (state.status === 'playing') return stats;
  // Idempotency guard: never double-count the same calendar day
  if (stats.history[state.dateKey]) return stats;

  const won = state.status === 'won';
  const attemptsUsed = state.attempts.length;
  const linesUsed = getTotalLinesRevealed(state);

  let nextStreak = 0;
  if (won) {
    if (
      stats.lastWonDateKey &&
      diffCalendarDays(stats.lastWonDateKey, state.dateKey) === 1
    ) {
      nextStreak = stats.currentStreak + 1;
    } else {
      nextStreak = 1;
    }
  }

  const nextDistribution = { ...stats.attemptDistribution };
  if (won && (attemptsUsed === 1 || attemptsUsed === 2 || attemptsUsed === 3)) {
    nextDistribution[attemptsUsed] += 1;
  } else {
    nextDistribution.missed += 1;
  }

  return {
    gamesPlayed: stats.gamesPlayed + 1,
    gamesWon: stats.gamesWon + (won ? 1 : 0),
    currentStreak: nextStreak,
    maxStreak: Math.max(stats.maxStreak, nextStreak),
    lastCompletedDateKey: state.dateKey,
    lastWonDateKey: won ? state.dateKey : stats.lastWonDateKey,
    attemptDistribution: nextDistribution,
    totalLinesUsedOnWins: stats.totalLinesUsedOnWins + (won ? linesUsed : 0),
    history: {
      ...stats.history,
      [state.dateKey]: {
        puzzleNumber: state.puzzleNumber,
        won,
        attemptsUsed,
        linesUsed,
        season: puzzle.season,
        episode: puzzle.episode,
      },
    },
  };
}
