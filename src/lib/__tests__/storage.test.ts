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
  getArchivePuzzleStatus,
  getEffectiveCharacterStreak,
  getEffectiveEpisodeStreak,
  loadAllPuzzleStates,
  loadDailyState,
  loadUserStats,
  reconcileScheduleMigration,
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

  it('persists and reloads multiple puzzle dates independently and migrates legacy single-day state', () => {
    // Seed legacy single-day key for Jan 01
    const legacyPuzzle = makePuzzle('2026-01-01', 1);
    const legacyState = addNextLine(
      createInitialGameState(legacyPuzzle),
      legacyPuzzle,
    );
    window.localStorage.setItem(
      'twss.dailyState.v1',
      JSON.stringify(legacyState),
    );

    // Save today's state (Dec 14) without overwriting Jan 01
    const todayPuzzle = makePuzzle('2026-12-14', 348);
    let todayState = createInitialGameState(todayPuzzle);
    todayState = submitGuess(
      todayState,
      todayPuzzle,
      2,
      1,
      'The Dundies',
    ).nextState;
    saveDailyState(todayState);

    // Save an in-progress Jun 15 state as well
    const jun15Puzzle = makePuzzle('2026-06-15', 166);
    const jun15State = submitGuess(
      createInitialGameState(jun15Puzzle),
      jun15Puzzle,
      1,
      1,
      'Pilot',
    ).nextState;
    saveDailyState(jun15State);

    expect(loadDailyState('2026-01-01')?.afterCount).toBe(1);
    expect(loadDailyState('2026-12-14')?.status).toBe('won');
    expect(loadDailyState('2026-06-15')?.attempts).toHaveLength(1);
    expect(loadDailyState('2026-12-09')).toBeNull();
    expect(Object.keys(loadAllPuzzleStates()).sort()).toEqual([
      '2026-01-01',
      '2026-06-15',
      '2026-12-14',
    ]);
  });

  it('tracks episode streak and character streak independently and idempotently across days', () => {
    let stats = createEmptyStats();

    // Day 1 (2026-12-13): Win episode on 1st try, MISS character bonus
    const p1 = makePuzzle('2026-12-13', 347);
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
    const p2 = makePuzzle('2026-12-14', 348);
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
    const p3 = makePuzzle('2026-12-15', 349);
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

  it('computes streaks chronologically when solving archived puzzles out of order without wiping today’s active streak', () => {
    let stats = createEmptyStats();

    // 1. Solve today (Dec 14, #348) first -> active streak = 1
    const dec14 = makePuzzle('2026-12-14', 348);
    let s348 = submitGuess(
      createInitialGameState(dec14),
      dec14,
      2,
      1,
      'The Dundies',
    ).nextState;
    s348 = submitBonusGuess(s348, dec14, 'Michael').nextState;
    stats = recordCompletedGame(stats, s348, dec14);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-14')).toBe(1);
    expect(getEffectiveCharacterStreak(stats, '2026-12-14')).toBe(1);

    // 2. Solve Jan 01 (#1) and LOSE both episode and bonus -> today's active streak remains 1!
    const jan01 = makePuzzle('2026-01-01', 1);
    let s01 = createInitialGameState(jan01);
    s01 = submitGuess(s01, jan01, 1, 1, 'Pilot').nextState;
    s01 = submitGuess(s01, jan01, 1, 2, 'Diversity Day').nextState;
    s01 = submitGuess(s01, jan01, 1, 3, 'Health Care').nextState;
    s01 = submitBonusGuess(s01, jan01, 'Dwight').nextState;
    stats = recordCompletedGame(stats, s01, jan01);

    expect(stats.gamesPlayed).toBe(2);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-14')).toBe(1);
    expect(getEffectiveCharacterStreak(stats, '2026-12-14')).toBe(1);

    // 3. Solve Dec 12 (#346), then bridge the gap by solving Dec 13 (#347) -> streak becomes 3!
    const dec12 = makePuzzle('2026-12-12', 346);
    let s346 = submitGuess(
      createInitialGameState(dec12),
      dec12,
      2,
      1,
      'The Dundies',
    ).nextState;
    s346 = submitBonusGuess(s346, dec12, 'Michael').nextState;
    stats = recordCompletedGame(stats, s346, dec12);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-14')).toBe(1);

    const dec13 = makePuzzle('2026-12-13', 347);
    let s347 = submitGuess(
      createInitialGameState(dec13),
      dec13,
      2,
      1,
      'The Dundies',
    ).nextState;
    s347 = submitBonusGuess(s347, dec13, 'Michael').nextState;
    stats = recordCompletedGame(stats, s347, dec13);

    expect(getEffectiveEpisodeStreak(stats, '2026-12-14')).toBe(3);
    expect(getEffectiveCharacterStreak(stats, '2026-12-14')).toBe(3);
    expect(stats.maxStreak).toBe(3);
    expect(stats.maxCharacterStreak).toBe(3);
  });

  it('resolves archive puzzle statuses and ignores stale pre-epoch-shift puzzleNumber entries', () => {
    const staleStats = createEmptyStats();
    staleStats.history['2026-12-14'] = {
      puzzleNumber: 14, // Old Dec 01 epoch puzzleNumber on Dec 14 before Jan 01 shift
      won: true,
      attemptsUsed: 1,
      linesUsed: 1,
      season: 4,
      episode: 9,
      bonusAnswered: true,
      bonusCorrect: true,
      bonusGuess: 'Michael',
    };

    expect(getArchivePuzzleStatus('2026-12-14', 348, staleStats, {})).toBe(
      'unsolved',
    );

    const p348 = makePuzzle('2026-12-14', 348);
    const inProgress = addNextLine(createInitialGameState(p348), p348);
    expect(
      getArchivePuzzleStatus('2026-12-14', 348, staleStats, {
        '2026-12-14': inProgress,
      }),
    ).toBe('in_progress');

    const bonusPending = submitGuess(
      inProgress,
      p348,
      2,
      1,
      'The Dundies',
    ).nextState;
    expect(
      getArchivePuzzleStatus('2026-12-14', 348, staleStats, {
        '2026-12-14': bonusPending,
      }),
    ).toBe('bonus_pending');

    const completed = submitBonusGuess(bonusPending, p348, 'Michael').nextState;
    const updatedStats = recordCompletedGame(staleStats, completed, p348);
    expect(updatedStats.history['2026-12-14']?.puzzleNumber).toBe(348);
    expect(
      getArchivePuzzleStatus('2026-12-14', 348, updatedStats, {
        '2026-12-14': completed,
      }),
    ).toBe('won');
  });

  it('migrates pre-epoch-shift Memo #1 and Memo #13 progress and history from Dec 2026 to Jan 2026', () => {
    const oldDec01Puzzle = makePuzzle('2026-12-01', 1);
    let oldDec01State = submitGuess(
      createInitialGameState(oldDec01Puzzle),
      oldDec01Puzzle,
      2,
      1,
      'The Dundies',
    ).nextState;
    oldDec01State = submitBonusGuess(
      oldDec01State,
      oldDec01Puzzle,
      'Michael',
    ).nextState;
    saveDailyState(oldDec01State);

    const oldDec13Puzzle = makePuzzle('2026-12-13', 13);
    let oldDec13State = submitGuess(
      createInitialGameState(oldDec13Puzzle),
      oldDec13Puzzle,
      2,
      1,
      'The Dundies',
    ).nextState;
    oldDec13State = submitBonusGuess(
      oldDec13State,
      oldDec13Puzzle,
      'Michael',
    ).nextState;
    saveDailyState(oldDec13State);

    // Also seed a lower-progress legacy single-day entry for Memo #1 to ensure completed state wins
    window.localStorage.setItem(
      'twss.dailyState.v1',
      JSON.stringify(createInitialGameState(makePuzzle('2026-12-13', 1))),
    );

    let oldStats = recordCompletedGame(
      createEmptyStats(),
      oldDec01State,
      oldDec01Puzzle,
    );
    oldStats = recordCompletedGame(oldStats, oldDec13State, oldDec13Puzzle);
    saveUserStats(oldStats);

    const { states, stats } = reconcileScheduleMigration();
    expect(states['2026-12-01']).toBeUndefined();
    expect(states['2026-12-13']).toBeUndefined();
    expect(states['2026-01-01']?.puzzleNumber).toBe(1);
    expect(states['2026-01-01']?.dateKey).toBe('2026-01-01');
    expect(states['2026-01-01']?.bonusCorrect).toBe(true);
    expect(states['2026-01-13']?.puzzleNumber).toBe(13);
    expect(states['2026-01-13']?.dateKey).toBe('2026-01-13');
    expect(stats.history['2026-12-01']).toBeUndefined();
    expect(stats.history['2026-12-13']).toBeUndefined();
    expect(stats.history['2026-01-01']?.puzzleNumber).toBe(1);
    expect(stats.history['2026-01-13']?.puzzleNumber).toBe(13);
    expect(stats.gamesPlayed).toBe(2);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-14')).toBe(0);
  });
});
