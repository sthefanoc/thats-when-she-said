import { beforeEach, describe, expect, it } from 'vitest';
import type { DailyPuzzle } from '../../types/game';
import {
  addNextLine,
  createInitialGameState,
  submitGuess,
} from '../gameEngine';
import {
  createEmptyStats,
  getEffectiveCurrentStreak,
  loadDailyState,
  loadUserStats,
  recordCompletedGame,
  saveDailyState,
  saveUserStats,
} from '../storage';

function makePuzzle(dateKey: string, puzzleNumber: number): DailyPuzzle {
  return {
    puzzleNumber,
    dateKey,
    season: 2,
    episode: 1,
    startLineIndex: 1,
    episodeMeta: {
      season: 2,
      episode: 1,
      title: 'The Dundies',
      director: 'Greg Daniels',
      writers: ['Mindy Kaling'],
      airDate: '2005-09-20',
      imdbRating: 8.7,
      lineCount: 3,
    },
    lines: [
      { lineIndex: 0, speaker: 'Pam', text: 'Before quote.', scene: 0 },
      { lineIndex: 1, speaker: 'Michael', text: 'Tonight is the Dundies!', scene: 0 },
      { lineIndex: 2, speaker: 'Jim', text: 'After quote.', scene: 0 },
    ],
  };
}

describe('storage & stats', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists and reloads daily state only for matching calendar date', () => {
    const p1 = makePuzzle('2026-12-13', 1);
    let state = createInitialGameState(p1);
    state = addNextLine(state, p1);
    saveDailyState(state);

    expect(loadDailyState('2026-12-13')?.afterCount).toBe(1);
    expect(loadDailyState('2026-12-14')).toBeNull();
  });

  it('tracks streaks, attempt distribution, and idempotency across consecutive days', () => {
    let stats = createEmptyStats();

    // Day 1: win on 1st attempt with 1 sentence
    const p1 = makePuzzle('2026-12-13', 1);
    const s1 = submitGuess(
      createInitialGameState(p1),
      p1,
      2,
      1,
      'The Dundies',
    ).nextState;
    stats = recordCompletedGame(stats, s1, p1);
    // Recording same day twice is idempotent
    stats = recordCompletedGame(stats, s1, p1);

    expect(stats.gamesPlayed).toBe(1);
    expect(stats.gamesWon).toBe(1);
    expect(stats.currentStreak).toBe(1);
    expect(stats.attemptDistribution[1]).toBe(1);

    // Day 2: win on 2nd attempt with 2 sentences
    const p2 = makePuzzle('2026-12-14', 2);
    let s2 = createInitialGameState(p2);
    s2 = submitGuess(s2, p2, 1, 1, 'Pilot').nextState;
    s2 = addNextLine(s2, p2);
    s2 = submitGuess(s2, p2, 2, 1, 'The Dundies').nextState;
    stats = recordCompletedGame(stats, s2, p2);

    expect(stats.gamesPlayed).toBe(2);
    expect(stats.gamesWon).toBe(2);
    expect(stats.currentStreak).toBe(2);
    expect(stats.maxStreak).toBe(2);
    expect(stats.attemptDistribution[2]).toBe(1);
    expect(stats.totalLinesUsedOnWins).toBe(3);

    saveUserStats(stats);
    const reloaded = loadUserStats();
    expect(reloaded.currentStreak).toBe(2);
    expect(getEffectiveCurrentStreak(reloaded, '2026-12-15')).toBe(2);
    // Skipping a full day expires the effective streak
    expect(getEffectiveCurrentStreak(reloaded, '2026-12-16')).toBe(0);
  });
});
