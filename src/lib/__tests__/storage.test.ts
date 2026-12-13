import { beforeEach, describe, expect, it } from 'vitest';
import type { DailyPuzzle } from '../../types/game';
import {
  addNextLine,
  createInitialGameState,
  submitBonusGuess,
  submitGuess,
} from '../gameEngine';
import {
  createEmptyStats,
  getEffectiveCharacterStreak,
  getEffectiveEpisodeStreak,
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

describe('storage & independent streaks', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists and reloads daily state only for matching calendar date, normalizing legacy states', () => {
    const p1 = makePuzzle('2026-12-13', 1);
    let state = createInitialGameState(p1);
    state = addNextLine(state, p1);
    saveDailyState(state);

    const loaded = loadDailyState('2026-12-13');
    expect(loaded?.afterCount).toBe(1);
    expect(loaded?.bonusGuess).toBeNull();
    expect(loaded?.bonusCorrect).toBeNull();
    expect(loadDailyState('2026-12-14')).toBeNull();
  });

  it('tracks episode streak and character streak independently and idempotently across days', () => {
    let stats = createEmptyStats();

    // Day 1 (2026-12-13): Win episode on 1st try, MISS character bonus
    const p1 = makePuzzle('2026-12-13', 1);
    let s1 = submitGuess(
      createInitialGameState(p1),
      p1,
      2,
      1,
      'The Dundies',
    ).nextState;
    // Record right after episode win (before bonus)
    stats = recordCompletedGame(stats, s1, p1);
    expect(stats.gamesPlayed).toBe(1);
    expect(stats.currentStreak).toBe(1);
    expect(stats.bonusPlayed).toBe(0);
    expect(stats.characterStreak).toBe(0);

    // Now complete bonus round (missed: guessed Dwight instead of Michael)
    s1 = submitBonusGuess(s1, p1, 'Dwight').nextState;
    stats = recordCompletedGame(stats, s1, p1);
    // Recording again is idempotent
    stats = recordCompletedGame(stats, s1, p1);

    expect(stats.gamesPlayed).toBe(1);
    expect(stats.gamesWon).toBe(1);
    expect(stats.currentStreak).toBe(1);
    expect(stats.bonusPlayed).toBe(1);
    expect(stats.bonusWon).toBe(0);
    expect(stats.characterStreak).toBe(0);

    // Day 2 (2026-12-14): LOSE episode (3 wrong tries), WIN character bonus!
    const p2 = makePuzzle('2026-12-14', 2);
    let s2 = createInitialGameState(p2);
    s2 = submitGuess(s2, p2, 1, 1, 'Pilot').nextState;
    s2 = submitGuess(s2, p2, 1, 2, 'Diversity Day').nextState;
    s2 = submitGuess(s2, p2, 1, 3, 'Health Care').nextState;
    stats = recordCompletedGame(stats, s2, p2);

    s2 = submitBonusGuess(s2, p2, 'Michael').nextState;
    stats = recordCompletedGame(stats, s2, p2);

    expect(stats.gamesPlayed).toBe(2);
    expect(stats.gamesWon).toBe(1);
    expect(stats.currentStreak).toBe(0); // Episode streak reset
    expect(stats.maxStreak).toBe(1);
    expect(stats.bonusPlayed).toBe(2);
    expect(stats.bonusWon).toBe(1);
    expect(stats.characterStreak).toBe(1); // Character streak started!
    expect(stats.maxCharacterStreak).toBe(1);

    // Day 3 (2026-12-15): WIN episode on 2nd try AND WIN character bonus!
    const p3 = makePuzzle('2026-12-15', 3);
    let s3 = createInitialGameState(p3);
    s3 = submitGuess(s3, p3, 1, 1, 'Pilot').nextState;
    s3 = addNextLine(s3, p3);
    s3 = submitGuess(s3, p3, 2, 1, 'The Dundies').nextState;
    s3 = submitBonusGuess(s3, p3, 'Michael').nextState;
    stats = recordCompletedGame(stats, s3, p3);

    expect(stats.gamesPlayed).toBe(3);
    expect(stats.gamesWon).toBe(2);
    expect(stats.currentStreak).toBe(1); // Episode streak restarted at 1
    expect(stats.maxStreak).toBe(1);
    expect(stats.characterStreak).toBe(2); // Character streak grew to 2!
    expect(stats.maxCharacterStreak).toBe(2);

    saveUserStats(stats);
    const reloaded = loadUserStats();
    expect(getEffectiveEpisodeStreak(reloaded, '2026-12-16')).toBe(1);
    expect(getEffectiveCharacterStreak(reloaded, '2026-12-16')).toBe(2);
    // Skipping a full day expires both effective streaks
    expect(getEffectiveEpisodeStreak(reloaded, '2026-12-17')).toBe(0);
    expect(getEffectiveCharacterStreak(reloaded, '2026-12-17')).toBe(0);
  });
});
