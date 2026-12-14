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
    // Seed legacy single-day key for Dec 01
    const legacyPuzzle = makePuzzle('2026-12-01', 1);
    const legacyState = addNextLine(
      createInitialGameState(legacyPuzzle),
      legacyPuzzle,
    );
    window.localStorage.setItem(
      'twss.dailyState.v1',
      JSON.stringify(legacyState),
    );

    // Save today's state (Dec 13) without overwriting Dec 01
    const todayPuzzle = makePuzzle('2026-12-13', 13);
    let todayState = createInitialGameState(todayPuzzle);
    todayState = submitGuess(
      todayState,
      todayPuzzle,
      2,
      1,
      'The Dundies',
    ).nextState;
    saveDailyState(todayState);

    // Save an in-progress Dec 05 state as well
    const dec05Puzzle = makePuzzle('2026-12-05', 5);
    const dec05State = submitGuess(
      createInitialGameState(dec05Puzzle),
      dec05Puzzle,
      1,
      1,
      'Pilot',
    ).nextState;
    saveDailyState(dec05State);

    expect(loadDailyState('2026-12-01')?.afterCount).toBe(1);
    expect(loadDailyState('2026-12-13')?.status).toBe('won');
    expect(loadDailyState('2026-12-05')?.attempts).toHaveLength(1);
    expect(loadDailyState('2026-12-09')).toBeNull();
    expect(Object.keys(loadAllPuzzleStates()).sort()).toEqual([
      '2026-12-01',
      '2026-12-05',
      '2026-12-13',
    ]);
  });

  it('tracks episode streak and character streak independently and idempotently across days', () => {
    let stats = createEmptyStats();

    // Day 1 (2026-12-13): Win episode on 1st try, MISS character bonus
    const p1 = makePuzzle('2026-12-13', 13);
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
    const p2 = makePuzzle('2026-12-14', 14);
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
    const p3 = makePuzzle('2026-12-15', 15);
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

    // 1. Solve today (Dec 13, #13) first -> active streak = 1
    const dec13 = makePuzzle('2026-12-13', 13);
    let s13 = submitGuess(
      createInitialGameState(dec13),
      dec13,
      2,
      1,
      'The Dundies',
    ).nextState;
    s13 = submitBonusGuess(s13, dec13, 'Michael').nextState;
    stats = recordCompletedGame(stats, s13, dec13);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-13')).toBe(1);
    expect(getEffectiveCharacterStreak(stats, '2026-12-13')).toBe(1);

    // 2. Solve Dec 01 (#1) and LOSE both episode and bonus -> today's active streak remains 1!
    const dec01 = makePuzzle('2026-12-01', 1);
    let s01 = createInitialGameState(dec01);
    s01 = submitGuess(s01, dec01, 1, 1, 'Pilot').nextState;
    s01 = submitGuess(s01, dec01, 1, 2, 'Diversity Day').nextState;
    s01 = submitGuess(s01, dec01, 1, 3, 'Health Care').nextState;
    s01 = submitBonusGuess(s01, dec01, 'Dwight').nextState;
    stats = recordCompletedGame(stats, s01, dec01);

    expect(stats.gamesPlayed).toBe(2);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-13')).toBe(1);
    expect(getEffectiveCharacterStreak(stats, '2026-12-13')).toBe(1);

    // 3. Solve Dec 11 (#11), then bridge the gap by solving Dec 12 (#12) -> streak becomes 3!
    const dec11 = makePuzzle('2026-12-11', 11);
    let s11 = submitGuess(
      createInitialGameState(dec11),
      dec11,
      2,
      1,
      'The Dundies',
    ).nextState;
    s11 = submitBonusGuess(s11, dec11, 'Michael').nextState;
    stats = recordCompletedGame(stats, s11, dec11);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-13')).toBe(1);

    const dec12 = makePuzzle('2026-12-12', 12);
    let s12 = submitGuess(
      createInitialGameState(dec12),
      dec12,
      2,
      1,
      'The Dundies',
    ).nextState;
    s12 = submitBonusGuess(s12, dec12, 'Michael').nextState;
    stats = recordCompletedGame(stats, s12, dec12);

    expect(getEffectiveEpisodeStreak(stats, '2026-12-13')).toBe(3);
    expect(getEffectiveCharacterStreak(stats, '2026-12-13')).toBe(3);
    expect(stats.maxStreak).toBe(3);
    expect(stats.maxCharacterStreak).toBe(3);
  });

  it('resolves archive puzzle statuses and ignores stale pre-epoch-shift puzzleNumber entries', () => {
    const staleStats = createEmptyStats();
    staleStats.history['2026-12-13'] = {
      puzzleNumber: 1, // Old epoch puzzleNumber on Dec 13 before Dec 01 archive shift
      won: true,
      attemptsUsed: 1,
      linesUsed: 1,
      season: 4,
      episode: 9,
      bonusAnswered: true,
      bonusCorrect: true,
      bonusGuess: 'Michael',
    };

    expect(getArchivePuzzleStatus('2026-12-13', 13, staleStats, {})).toBe(
      'unsolved',
    );

    const p13 = makePuzzle('2026-12-13', 13);
    const inProgress = addNextLine(createInitialGameState(p13), p13);
    expect(
      getArchivePuzzleStatus('2026-12-13', 13, staleStats, {
        '2026-12-13': inProgress,
      }),
    ).toBe('in_progress');

    const bonusPending = submitGuess(
      inProgress,
      p13,
      2,
      1,
      'The Dundies',
    ).nextState;
    expect(
      getArchivePuzzleStatus('2026-12-13', 13, staleStats, {
        '2026-12-13': bonusPending,
      }),
    ).toBe('bonus_pending');

    const completed = submitBonusGuess(bonusPending, p13, 'Michael').nextState;
    const updatedStats = recordCompletedGame(staleStats, completed, p13);
    expect(updatedStats.history['2026-12-13']?.puzzleNumber).toBe(13);
    expect(
      getArchivePuzzleStatus('2026-12-13', 13, updatedStats, {
        '2026-12-13': completed,
      }),
    ).toBe('won');
  });

  it('migrates pre-epoch-shift Memo #1 progress and history from 2026-12-13 to 2026-12-01', () => {
    const oldEpochPuzzle = makePuzzle('2026-12-13', 1);
    let oldState = submitGuess(
      createInitialGameState(oldEpochPuzzle),
      oldEpochPuzzle,
      2,
      1,
      'The Dundies',
    ).nextState;
    oldState = submitBonusGuess(oldState, oldEpochPuzzle, 'Michael').nextState;

    window.localStorage.setItem('twss.dailyState.v1', JSON.stringify(oldState));
    const oldStats = recordCompletedGame(
      createEmptyStats(),
      oldState,
      oldEpochPuzzle,
    );
    saveUserStats(oldStats);

    const { states, stats } = reconcileScheduleMigration();
    expect(states['2026-12-13']).toBeUndefined();
    expect(states['2026-12-01']?.puzzleNumber).toBe(1);
    expect(states['2026-12-01']?.dateKey).toBe('2026-12-01');
    expect(stats.history['2026-12-13']).toBeUndefined();
    expect(stats.history['2026-12-01']?.puzzleNumber).toBe(1);
    expect(stats.gamesPlayed).toBe(1);
    expect(getEffectiveEpisodeStreak(stats, '2026-12-13')).toBe(0);
  });
});
