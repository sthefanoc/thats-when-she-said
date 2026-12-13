import type {
  DailyGameState,
  DailyPuzzle,
  GuessAttempt,
  TranscriptLine,
} from '../types/game';

export const MAX_EXTRA_LINES = 5;
export const MAX_ATTEMPTS = 3;

export function createInitialGameState(puzzle: DailyPuzzle): DailyGameState {
  const startLine = puzzle.lines[puzzle.startLineIndex];
  return {
    dateKey: puzzle.dateKey,
    puzzleNumber: puzzle.puzzleNumber,
    beforeCount: 0,
    afterCount: 0,
    speakerOrder: startLine ? [startLine.speaker] : [],
    attempts: [],
    status: 'playing',
    completedAt: null,
  };
}

export function getExtraLinesUsed(state: DailyGameState): number {
  return state.beforeCount + state.afterCount;
}

export function getTotalLinesRevealed(state: DailyGameState): number {
  return 1 + getExtraLinesUsed(state);
}

export function canAddPreviousLine(state: DailyGameState, puzzle: DailyPuzzle): boolean {
  return (
    state.status === 'playing' &&
    getExtraLinesUsed(state) < MAX_EXTRA_LINES &&
    puzzle.startLineIndex - state.beforeCount - 1 >= 0
  );
}

export function canAddNextLine(state: DailyGameState, puzzle: DailyPuzzle): boolean {
  return (
    state.status === 'playing' &&
    getExtraLinesUsed(state) < MAX_EXTRA_LINES &&
    puzzle.startLineIndex + state.afterCount + 1 < puzzle.lines.length
  );
}

function appendSpeakerOrder(order: string[], speaker: string): string[] {
  return order.includes(speaker) ? order : [...order, speaker];
}

export function addPreviousLine(
  state: DailyGameState,
  puzzle: DailyPuzzle,
): DailyGameState {
  if (!canAddPreviousLine(state, puzzle)) return state;
  const nextBefore = state.beforeCount + 1;
  const newLine = puzzle.lines[puzzle.startLineIndex - nextBefore];
  return {
    ...state,
    beforeCount: nextBefore,
    speakerOrder: newLine
      ? appendSpeakerOrder(state.speakerOrder, newLine.speaker)
      : state.speakerOrder,
  };
}

export function addNextLine(
  state: DailyGameState,
  puzzle: DailyPuzzle,
): DailyGameState {
  if (!canAddNextLine(state, puzzle)) return state;
  const nextAfter = state.afterCount + 1;
  const newLine = puzzle.lines[puzzle.startLineIndex + nextAfter];
  return {
    ...state,
    afterCount: nextAfter,
    speakerOrder: newLine
      ? appendSpeakerOrder(state.speakerOrder, newLine.speaker)
      : state.speakerOrder,
  };
}

export function getRevealedLines(
  state: DailyGameState,
  puzzle: DailyPuzzle,
): TranscriptLine[] {
  const start = Math.max(0, puzzle.startLineIndex - state.beforeCount);
  const end = Math.min(puzzle.lines.length - 1, puzzle.startLineIndex + state.afterCount);
  return puzzle.lines.slice(start, end + 1);
}

export function getFullContextWindow(puzzle: DailyPuzzle): TranscriptLine[] {
  const start = Math.max(0, puzzle.startLineIndex - MAX_EXTRA_LINES);
  const end = Math.min(puzzle.lines.length - 1, puzzle.startLineIndex + MAX_EXTRA_LINES);
  return puzzle.lines.slice(start, end + 1);
}

export function getAnonymizedSpeakerLabel(
  realSpeaker: string,
  speakerOrder: string[],
): string {
  const idx = speakerOrder.indexOf(realSpeaker);
  if (idx === -1) return 'Speaker ?';
  return `Speaker ${String.fromCharCode(65 + idx)}`;
}

export interface SubmitGuessResult {
  nextState: DailyGameState;
  attempt?: GuessAttempt;
  error?: string;
}

export function submitGuess(
  state: DailyGameState,
  puzzle: DailyPuzzle,
  season: number,
  episode: number,
  episodeTitle: string,
  nowIso: string = new Date().toISOString(),
): SubmitGuessResult {
  if (state.status !== 'playing') {
    return { nextState: state, error: 'Today’s daily memo has already been completed.' };
  }
  if (state.attempts.length >= MAX_ATTEMPTS) {
    return { nextState: state, error: 'All 3 attempts have been used.' };
  }
  const duplicate = state.attempts.some(
    (a) => a.season === season && a.episode === episode,
  );
  if (duplicate) {
    return {
      nextState: state,
      error: `You already guessed Season ${season}, Episode ${episode}. Pick another episode!`,
    };
  }

  const seasonCorrect = season === puzzle.season;
  const episodeCorrect = seasonCorrect && episode === puzzle.episode;
  const linesUsed = getTotalLinesRevealed(state);

  const attempt: GuessAttempt = {
    attemptNumber: state.attempts.length + 1,
    season,
    episode,
    episodeTitle,
    linesUsed,
    seasonCorrect,
    episodeCorrect,
  };

  const attempts = [...state.attempts, attempt];
  const won = seasonCorrect && episodeCorrect;
  const lost = !won && attempts.length >= MAX_ATTEMPTS;
  const status = won ? 'won' : lost ? 'lost' : 'playing';

  return {
    attempt,
    nextState: {
      ...state,
      attempts,
      status,
      completedAt: status !== 'playing' ? nowIso : null,
    },
  };
}

export function buildShareSummary(state: DailyGameState): string {
  const maxLines = 1 + MAX_EXTRA_LINES;
  const outcome =
    state.status === 'won'
      ? `${state.attempts.length}/${MAX_ATTEMPTS} tries`
      : `X/${MAX_ATTEMPTS} tries`;

  const header = `That's When She Said #${state.puzzleNumber} ☕📎 (${outcome})`;
  const rows = state.attempts.map((a) => {
    const seasonBox = a.seasonCorrect ? '🟩' : '🟥';
    const epBox = a.episodeCorrect ? '🟩' : '🟥';
    return `Try ${a.attemptNumber}: 📄${a.linesUsed}/${maxLines} ${seasonBox}${epBox}`;
  });

  return [header, ...rows].join('\n');
}
