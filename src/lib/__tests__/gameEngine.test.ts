import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyPuzzle } from '../../types/game';
import {
  MAX_ATTEMPTS,
  MAX_EXTRA_LINES,
  SHARE_APP_URL,
  addNextLine,
  addPreviousLine,
  buildShareSummary,
  canAddNextLine,
  canAddPreviousLine,
  createInitialGameState,
  getAnonymizedSpeakerLabel,
  getRevealedLines,
  getTotalLinesRevealed,
  isBonusRoundPending,
  isGameFullyCompleted,
  submitBonusGuess,
  submitGuess,
  toItalicText,
} from '../gameEngine';

function createMockPuzzle(): DailyPuzzle {
  return {
    puzzleNumber: 1,
    dateKey: '2026-12-13',
    season: 4,
    episode: 9,
    startLineIndex: 5,
    episodeMeta: {
      season: 4,
      episode: 9,
      title: 'Dinner Party',
      director: 'Paul Feig',
      writers: ['Gene Stupnitsky', 'Lee Eisenberg'],
      airDate: '2008-04-10',
      imdbRating: 9.5,
      lineCount: 11,
    },
    lines: [
      { lineIndex: 0, speaker: 'Jim', text: 'Line zero.', scene: 1 },
      { lineIndex: 1, speaker: 'Pam', text: 'Line one.', scene: 1 },
      { lineIndex: 2, speaker: 'Jan', text: 'Line two.', scene: 2 },
      { lineIndex: 3, speaker: 'Michael', text: 'Line three.', scene: 2 },
      { lineIndex: 4, speaker: 'Jim', text: 'Line four.', scene: 2 },
      {
        lineIndex: 5,
        speaker: 'Michael',
        text: 'Sometimes I will just stand here and watch television for hours.',
        scene: 2,
      },
      { lineIndex: 6, speaker: 'Jim', text: 'Line six.', scene: 2 },
      { lineIndex: 7, speaker: 'Pam', text: 'Line seven.', scene: 2 },
      { lineIndex: 8, speaker: 'Dwight', text: 'Line eight.', scene: 2 },
      { lineIndex: 9, speaker: 'Angela', text: 'Line nine.', scene: 2 },
      { lineIndex: 10, speaker: 'Michael', text: 'Line ten.', scene: 2 },
    ],
  };
}

describe('gameEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 12));
  });
  afterEach(() => { vi.useRealTimers(); });

  it('links past results to their puzzle number', () => {
    const puzzle = { ...createMockPuzzle(), dateKey: '2026-01-01' };
    const summary = buildShareSummary(createInitialGameState(puzzle), puzzle);
    expect(summary.split('\n').at(-1)).toBe(`${SHARE_APP_URL}?puzzle=1`);
  });

  it('starts with 1 sentence revealed and anonymizes starting speaker as Speaker A', () => {
    const puzzle = createMockPuzzle();
    const state = createInitialGameState(puzzle);

    expect(getTotalLinesRevealed(state)).toBe(1);
    expect(getRevealedLines(state, puzzle)).toHaveLength(1);
    expect(getRevealedLines(state, puzzle)[0].lineIndex).toBe(5);
    expect(getAnonymizedSpeakerLabel('Michael', state.speakerOrder)).toBe('Speaker A');
    expect(isBonusRoundPending(state)).toBe(false);
    expect(isGameFullyCompleted(state)).toBe(false);
  });

  it('allows adding previous and next lines up to a maximum of 5 extra lines', () => {
    const puzzle = createMockPuzzle();
    let state = createInitialGameState(puzzle);

    state = addPreviousLine(state, puzzle); // line 4 (Jim -> Speaker B)
    state = addNextLine(state, puzzle); // line 6 (Jim -> still Speaker B)
    state = addNextLine(state, puzzle); // line 7 (Pam -> Speaker C)
    state = addPreviousLine(state, puzzle); // line 3 (Michael -> Speaker A)
    state = addNextLine(state, puzzle); // line 8 (Dwight -> Speaker D)

    expect(state.beforeCount + state.afterCount).toBe(MAX_EXTRA_LINES);
    expect(getTotalLinesRevealed(state)).toBe(6);
    expect(canAddPreviousLine(state, puzzle)).toBe(false);
    expect(canAddNextLine(state, puzzle)).toBe(false);

    // Attempting to add a 6th extra line is a no-op
    const unchanged = addNextLine(state, puzzle);
    expect(getTotalLinesRevealed(unchanged)).toBe(6);

    // Speaker labels remain stable in order of first reveal
    expect(getAnonymizedSpeakerLabel('Michael', state.speakerOrder)).toBe('Speaker A');
    expect(getAnonymizedSpeakerLabel('Jim', state.speakerOrder)).toBe('Speaker B');
    expect(getAnonymizedSpeakerLabel('Pam', state.speakerOrder)).toBe('Speaker C');
    expect(getAnonymizedSpeakerLabel('Dwight', state.speakerOrder)).toBe('Speaker D');
  });

  it('checks season and episode, unlocks bonus round, and builds share summary with bonus outcome', () => {
    const puzzle = createMockPuzzle();
    let state = createInitialGameState(puzzle);

    // Cannot submit bonus guess while still playing episode round
    expect(submitBonusGuess(state, puzzle, 'Michael').error).toMatch(/finish guessing/i);

    // Attempt 1: Wrong season (S2E9)
    const try1 = submitGuess(state, puzzle, 2, 9, 'E-mail Surveillance');
    expect(try1.error).toBeUndefined();
    expect(try1.attempt).toMatchObject({
      attemptNumber: 1,
      linesUsed: 1,
      seasonCorrect: false,
      episodeCorrect: false,
    });
    state = try1.nextState;
    expect(state.status).toBe('playing');

    // Add 2 extra lines before Attempt 2
    state = addPreviousLine(state, puzzle);
    state = addNextLine(state, puzzle);

    // Attempt 2: Right season (S4), wrong episode (E3)
    const try2 = submitGuess(state, puzzle, 4, 3, 'Launch Party');
    expect(try2.attempt).toMatchObject({
      attemptNumber: 2,
      linesUsed: 3,
      seasonCorrect: true,
      episodeCorrect: false,
    });
    state = try2.nextState;
    expect(state.status).toBe('playing');

    // Duplicate guess does not consume the 3rd attempt
    const dup = submitGuess(state, puzzle, 4, 3, 'Launch Party');
    expect(dup.error).toMatch(/already guessed/i);
    expect(dup.nextState.attempts).toHaveLength(2);

    // Attempt 3: Correct season and episode (S4E9)
    state = addNextLine(state, puzzle);
    const try3 = submitGuess(state, puzzle, 4, 9, 'Dinner Party');
    state = try3.nextState;
    expect(state.status).toBe('won');
    expect(state.attempts).toHaveLength(MAX_ATTEMPTS);
    expect(isBonusRoundPending(state)).toBe(true);
    expect(isGameFullyCompleted(state)).toBe(false);

    // Invalid/unknown character name does not burn the bonus guess
    const invalidBonus = submitBonusGuess(state, puzzle, 'Micheal Typo');
    expect(invalidBonus.error).toMatch(/select a character/i);
    expect(invalidBonus.nextState.bonusGuess).toBeNull();

    // Valid bonus guess (full name alias resolves to canonical 'Michael')
    const validBonus = submitBonusGuess(state, puzzle, 'Michael Scott');
    expect(validBonus.error).toBeUndefined();
    expect(validBonus.bonusCorrect).toBe(true);
    state = validBonus.nextState;
    expect(state.bonusGuess).toBe('Michael');
    expect(state.bonusCorrect).toBe(true);
    expect(isBonusRoundPending(state)).toBe(false);
    expect(isGameFullyCompleted(state)).toBe(true);

    const share = buildShareSummary(state, puzzle);
    expect(share.split('\n')).toEqual([
      "That's When She Said #1 · Dec 13, 2026 ☕📎 (3/3 tries)",
      '',
      '“𝘚𝘰𝘮𝘦𝘵𝘪𝘮𝘦𝘴 𝘐 𝘸𝘪𝘭𝘭 𝘫𝘶𝘴𝘵 𝘴𝘵𝘢𝘯𝘥 𝘩𝘦𝘳𝘦 𝘢𝘯𝘥 𝘸𝘢𝘵𝘤𝘩 𝘵𝘦𝘭𝘦𝘷𝘪𝘴𝘪𝘰𝘯 𝘧𝘰𝘳 𝘩𝘰𝘶𝘳𝘴.”',
      '',
      'Try 1: 📄1/6 🟥🟥',
      'Try 2: 📄3/6 🟩🟥',
      'Try 3: 📄4/6 🟩🟩',
      'Bonus (Who said it): 🗣️🟩',
      '',
      SHARE_APP_URL,
    ]);
  });

  it('transitions to bonus round after 3 failed episode attempts and records missed bonus in share text', () => {
    const puzzle = createMockPuzzle();
    let state = createInitialGameState(puzzle);

    state = submitGuess(state, puzzle, 1, 1, 'Pilot').nextState;
    state = submitGuess(state, puzzle, 2, 1, 'The Dundies').nextState;
    state = submitGuess(state, puzzle, 3, 1, 'Gay Witch Hunt').nextState;

    expect(state.status).toBe('lost');
    expect(state.attempts).toHaveLength(3);
    expect(isBonusRoundPending(state)).toBe(true);

    // Wrong character guess on bonus round
    const bonusRes = submitBonusGuess(state, puzzle, 'Dwight');
    expect(bonusRes.bonusCorrect).toBe(false);
    state = bonusRes.nextState;
    expect(isGameFullyCompleted(state)).toBe(true);

    const share = buildShareSummary(state, puzzle);
    expect(share).toContain('#1 · Dec 13, 2026');
    expect(share).toContain('(X/3 tries)');
    expect(share).toContain(
      '\n\n“𝘚𝘰𝘮𝘦𝘵𝘪𝘮𝘦𝘴 𝘐 𝘸𝘪𝘭𝘭 𝘫𝘶𝘴𝘵 𝘴𝘵𝘢𝘯𝘥 𝘩𝘦𝘳𝘦 𝘢𝘯𝘥 𝘸𝘢𝘵𝘤𝘩 𝘵𝘦𝘭𝘦𝘷𝘪𝘴𝘪𝘰𝘯 𝘧𝘰𝘳 𝘩𝘰𝘶𝘳𝘴.”\n\n',
    );
    expect(share).toContain('Bonus (Who said it): 🗣️🟥');
    expect(share.endsWith(`\n\n${SHARE_APP_URL}`)).toBe(true);
  });

  it('formats italic text cleanly and handles missing puzzle or pre-quoted starting lines in share summary', () => {
    expect(toItalicText("That's 100% Señor!")).toBe("𝘛𝘩𝘢𝘵'𝘴 100% 𝘚𝘦ñ𝘰𝘳!");

    const puzzle = createMockPuzzle();
    let state = createInitialGameState(puzzle);
    state = submitGuess(state, puzzle, 4, 9, 'Dinner Party').nextState;
    state = submitBonusGuess(state, puzzle, 'Michael').nextState;

    // Without puzzle (or mismatched puzzleNumber), keeps state date and omits quote line cleanly
    const withoutPuzzle = buildShareSummary(state);
    expect(withoutPuzzle.split('\n')).toEqual([
      "That's When She Said #1 · Dec 13, 2026 ☕📎 (1/3 tries)",
      'Try 1: 📄1/6 🟩🟩',
      'Bonus (Who said it): 🗣️🟩',
      '',
      SHARE_APP_URL,
    ]);

    const mismatchedPuzzle = { ...puzzle, puzzleNumber: 99, dateKey: '2027-03-19' };
    expect(buildShareSummary(state, mismatchedPuzzle)).toBe(withoutPuzzle);

    // Invalid dateKey omits date suffix gracefully without crashing
    expect(
      buildShareSummary({ ...state, dateKey: '2026-02-30' }).split('\n')[0],
    ).toBe("That's When She Said #1 ☕📎 (1/3 tries)");

    // Single outer quotes are unwrapped rather than doubled
    const singleQuotedPuzzle: DailyPuzzle = {
      ...puzzle,
      lines: puzzle.lines.map((line) =>
        line.lineIndex === puzzle.startLineIndex
          ? { ...line, text: '“Gotta go!”' }
          : line,
      ),
    };
    expect(buildShareSummary(state, singleQuotedPuzzle).split('\n')[2]).toBe(
      '“𝘎𝘰𝘵𝘵𝘢 𝘨𝘰!”',
    );

    // Multiple separate quoted phrases preserve inner quotation marks
    const multiQuotedPuzzle: DailyPuzzle = {
      ...puzzle,
      lines: puzzle.lines.map((line) =>
        line.lineIndex === puzzle.startLineIndex
          ? { ...line, text: '"Hi" and "Bye"' }
          : line,
      ),
    };
    expect(buildShareSummary(state, multiQuotedPuzzle).split('\n')[2]).toBe(
      '“"𝘏𝘪" 𝘢𝘯𝘥 "𝘉𝘺𝘦"”',
    );
  });
});
