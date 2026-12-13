export interface EpisodeMeta {
  season: number;
  episode: number;
  title: string;
  director: string;
  writers: string[];
  airDate: string;
  imdbRating: number | null;
  lineCount: number;
}

export interface TranscriptLine {
  lineIndex: number;
  speaker: string;
  text: string;
  scene: number;
}

export interface DailyPuzzle {
  puzzleNumber: number;
  dateKey: string;
  season: number;
  episode: number;
  startLineIndex: number;
  episodeMeta: EpisodeMeta;
  lines: TranscriptLine[];
}

export interface GuessAttempt {
  attemptNumber: number;
  season: number;
  episode: number;
  episodeTitle: string;
  linesUsed: number;
  seasonCorrect: boolean;
  episodeCorrect: boolean;
}

export type GameStatus = 'playing' | 'won' | 'lost';

export interface DailyGameState {
  dateKey: string;
  puzzleNumber: number;
  beforeCount: number;
  afterCount: number;
  speakerOrder: string[];
  attempts: GuessAttempt[];
  status: GameStatus;
  bonusGuess: string | null;
  bonusCorrect: boolean | null;
  completedAt: string | null;
}

export interface CompletedGameRecord {
  puzzleNumber: number;
  won: boolean;
  attemptsUsed: number;
  linesUsed: number;
  season: number;
  episode: number;
  bonusAnswered?: boolean;
  bonusCorrect?: boolean | null;
  bonusGuess?: string | null;
}

export interface UserStats {
  gamesPlayed: number;
  gamesWon: number;
  currentStreak: number;
  maxStreak: number;
  lastCompletedDateKey: string | null;
  lastWonDateKey: string | null;
  bonusPlayed: number;
  bonusWon: number;
  characterStreak: number;
  maxCharacterStreak: number;
  lastCharacterWonDateKey: string | null;
  attemptDistribution: {
    1: number;
    2: number;
    3: number;
    missed: number;
  };
  totalLinesUsedOnWins: number;
  history: Record<string, CompletedGameRecord>;
}
