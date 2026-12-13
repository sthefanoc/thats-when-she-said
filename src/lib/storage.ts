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

export function loadDailyState(expectedDateKey: string): DailyGameState | null {
  try {
    const raw = window.localStorage.getItem(DAILY_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyGameState>;
    if (!parsed || parsed.dateKey !== expectedDateKey) return null;
    if (!Array.isArray(parsed.attempts) || !Array.isArray(parsed.speakerOrder)) return null;
    return {
      ...(parsed as DailyGameState),
      bonusGuess: parsed.bonusGuess ?? null,
      bonusCorrect: parsed.bonusCorrect ?? null,
    };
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
 * Returns the user's effective active Episode streak for display on `todayDateKey`.
 * If the last episode win was more than 1 day ago and today hasn't been won yet, the streak has expired.
 */
export function getEffectiveCurrentStreak(stats: UserStats, todayDateKey: string): number {
  if (!stats.lastWonDateKey || stats.currentStreak === 0) return 0;
  const gap = diffCalendarDays(stats.lastWonDateKey, todayDateKey);
  return gap <= 1 ? stats.currentStreak : 0;
}

export const getEffectiveEpisodeStreak = getEffectiveCurrentStreak;

/**
 * Returns the user's effective active Character bonus streak for display on `todayDateKey`.
 * If the last character win was more than 1 day ago and today hasn't been won yet, the streak has expired.
 */
export function getEffectiveCharacterStreak(stats: UserStats, todayDateKey: string): number {
  if (!stats.lastCharacterWonDateKey || stats.characterStreak === 0) return 0;
  const gap = diffCalendarDays(stats.lastCharacterWonDateKey, todayDateKey);
  return gap <= 1 ? stats.characterStreak : 0;
}

/**
 * Records a finished daily game (episode round and/or bonus round) into UserStats
 * idempotently by `state.dateKey`, updating episode and character streaks independently.
 */
export function recordCompletedGame(
  stats: UserStats,
  state: DailyGameState,
  puzzle: DailyPuzzle,
): UserStats {
  if (state.status === 'playing') return stats;

  let nextStats = stats;

  // Milestone 1: Record Episode round completion once per calendar day
  if (!nextStats.history[state.dateKey]) {
    const won = state.status === 'won';
    const attemptsUsed = state.attempts.length;
    const linesUsed = getTotalLinesRevealed(state);

    let nextEpisodeStreak = 0;
    if (won) {
      if (
        nextStats.lastWonDateKey &&
        diffCalendarDays(nextStats.lastWonDateKey, state.dateKey) === 1
      ) {
        nextEpisodeStreak = nextStats.currentStreak + 1;
      } else {
        nextEpisodeStreak = 1;
      }
    }

    const nextDistribution = { ...nextStats.attemptDistribution };
    if (won && (attemptsUsed === 1 || attemptsUsed === 2 || attemptsUsed === 3)) {
      nextDistribution[attemptsUsed] += 1;
    } else {
      nextDistribution.missed += 1;
    }

    nextStats = {
      ...nextStats,
      gamesPlayed: nextStats.gamesPlayed + 1,
      gamesWon: nextStats.gamesWon + (won ? 1 : 0),
      currentStreak: nextEpisodeStreak,
      maxStreak: Math.max(nextStats.maxStreak, nextEpisodeStreak),
      lastCompletedDateKey: state.dateKey,
      lastWonDateKey: won ? state.dateKey : nextStats.lastWonDateKey,
      attemptDistribution: nextDistribution,
      totalLinesUsedOnWins: nextStats.totalLinesUsedOnWins + (won ? linesUsed : 0),
      history: {
        ...nextStats.history,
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
      },
    };
  }

  // Milestone 2: Record Bonus round completion once per calendar day
  const existingRecord = nextStats.history[state.dateKey];
  if (
    state.bonusGuess !== null &&
    state.bonusCorrect !== null &&
    existingRecord &&
    !existingRecord.bonusAnswered
  ) {
    const bonusWon = state.bonusCorrect;
    let nextCharacterStreak = 0;

    if (bonusWon) {
      if (
        nextStats.lastCharacterWonDateKey &&
        diffCalendarDays(nextStats.lastCharacterWonDateKey, state.dateKey) === 1
      ) {
        nextCharacterStreak = nextStats.characterStreak + 1;
      } else {
        nextCharacterStreak = 1;
      }
    }

    nextStats = {
      ...nextStats,
      bonusPlayed: nextStats.bonusPlayed + 1,
      bonusWon: nextStats.bonusWon + (bonusWon ? 1 : 0),
      characterStreak: nextCharacterStreak,
      maxCharacterStreak: Math.max(
        nextStats.maxCharacterStreak,
        nextCharacterStreak,
      ),
      lastCharacterWonDateKey: bonusWon
        ? state.dateKey
        : nextStats.lastCharacterWonDateKey,
      history: {
        ...nextStats.history,
        [state.dateKey]: {
          ...existingRecord,
          bonusAnswered: true,
          bonusCorrect: state.bonusCorrect,
          bonusGuess: state.bonusGuess,
        },
      },
    };
  }

  return nextStats;
}
