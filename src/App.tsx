import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { DailyGameState, DailyPuzzle, UserStats } from './types/game';
import { getLocalDateKey } from './lib/dateUtils';
import {
  addNextLine,
  addPreviousLine,
  createInitialGameState,
  submitBonusGuess,
  submitGuess,
} from './lib/gameEngine';
import { fetchDailyPuzzle } from './lib/puzzleLoader';
import {
  getEffectiveCharacterStreak,
  getEffectiveEpisodeStreak,
  loadDailyState,
  loadUserStats,
  recordCompletedGame,
  saveDailyState,
  saveUserStats,
} from './lib/storage';
import { AttemptLog } from './components/AttemptLog';
import { BonusRoundForm } from './components/BonusRoundForm';
import { EpisodeDossier } from './components/EpisodeDossier';
import { GuessForm } from './components/GuessForm';
import { Header } from './components/Header';
import { HowToPlayDialog } from './components/HowToPlayDialog';
import { ModalDialog } from './components/ModalDialog';
import { StatsPanel } from './components/StatsPanel';
import { TranscriptMemo } from './components/TranscriptMemo';

export function App() {
  const [todayDateKey, setTodayDateKey] = useState(() => getLocalDateKey());
  const [puzzle, setPuzzle] = useState<DailyPuzzle | null>(null);
  const [gameState, setGameState] = useState<DailyGameState | null>(null);
  const [stats, setStats] = useState<UserStats>(() => loadUserStats());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [guessError, setGuessError] = useState<string | null>(null);
  const [bonusError, setBonusError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);

  // Detect local midnight rollover if the tab remains open across days
  useEffect(() => {
    const checkDateRollover = () => {
      const currentKey = getLocalDateKey();
      setTodayDateKey((prev) => (prev !== currentKey ? currentKey : prev));
    };

    const interval = window.setInterval(checkDateRollover, 15_000);
    window.addEventListener('focus', checkDateRollover);
    document.addEventListener('visibilitychange', checkDateRollover);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDateRollover);
      document.removeEventListener('visibilitychange', checkDateRollover);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const loadedPuzzle = await fetchDailyPuzzle(todayDateKey);
        if (cancelled) return;

        const savedState = loadDailyState(todayDateKey);
        const initialState =
          savedState && savedState.puzzleNumber === loadedPuzzle.puzzleNumber
            ? savedState
            : createInitialGameState(loadedPuzzle);

        saveDailyState(initialState);
        setPuzzle(loadedPuzzle);
        setGameState(initialState);

        if (initialState.status !== 'playing') {
          setStats((prev) => {
            const updated = recordCompletedGame(prev, initialState, loadedPuzzle);
            saveUserStats(updated);
            return updated;
          });
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to retrieve today’s Dunder Mifflin transcript.',
          );
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [todayDateKey]);

  const handleAddPrevious = () => {
    if (!puzzle || !gameState) return;
    setGuessError(null);
    const next = addPreviousLine(gameState, puzzle);
    setGameState(next);
    saveDailyState(next);
  };

  const handleAddNext = () => {
    if (!puzzle || !gameState) return;
    setGuessError(null);
    const next = addNextLine(gameState, puzzle);
    setGameState(next);
    saveDailyState(next);
  };

  const handleSubmitGuess = (
    season: number,
    episode: number,
    episodeTitle: string,
  ) => {
    if (!puzzle || !gameState) return;
    const { nextState, error } = submitGuess(
      gameState,
      puzzle,
      season,
      episode,
      episodeTitle,
    );

    if (error) {
      setGuessError(error);
      return;
    }

    setGuessError(null);
    setBonusError(null);
    setGameState(nextState);
    saveDailyState(nextState);

    if (nextState.status !== 'playing') {
      const updatedStats = recordCompletedGame(stats, nextState, puzzle);
      setStats(updatedStats);
      saveUserStats(updatedStats);
    }
  };

  const handleSubmitBonusGuess = (characterGuess: string) => {
    if (!puzzle || !gameState) return;
    const { nextState, error } = submitBonusGuess(
      gameState,
      puzzle,
      characterGuess,
    );

    if (error) {
      setBonusError(error);
      return;
    }

    setBonusError(null);
    setGameState(nextState);
    saveDailyState(nextState);

    const updatedStats = recordCompletedGame(stats, nextState, puzzle);
    setStats(updatedStats);
    saveUserStats(updatedStats);
  };

  const activeEpisodeStreak = getEffectiveEpisodeStreak(stats, todayDateKey);
  const activeCharacterStreak = getEffectiveCharacterStreak(stats, todayDateKey);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#daily-memo" className="skip-link visually-hidden">
        Skip to daily quote
      </a>

      <Header
        puzzleNumber={puzzle?.puzzleNumber ?? null}
        activeEpisodeStreak={activeEpisodeStreak}
        activeCharacterStreak={activeCharacterStreak}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenStats={() => setStatsOpen(true)}
      />

      <main
        id="daily-memo"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8"
      >
        {loadError ? (
          <div
            role="alert"
            className="rounded-lg border-2 border-[#991b1b] bg-[#fee2e2] p-6 text-[#7f1d1d]"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="font-corporate text-lg font-bold">
                  Scranton Server Room Outage
                </h2>
                <p className="mt-1 text-sm">{loadError}</p>
              </div>
            </div>
          </div>
        ) : !puzzle || !gameState ? (
          <div className="paper-sheet flex flex-col items-center justify-center gap-3 rounded-lg border border-[#c8bfaa] py-16 text-[#5c584f]">
            <Loader2 className="h-7 w-7 animate-spin text-[#162642]" aria-hidden="true" />
            <p className="font-script text-sm font-bold">
              Pulling today&rsquo;s file from Dunder Mifflin archives…
            </p>
          </div>
        ) : (
          <>
            <TranscriptMemo
              key={`memo-${puzzle.dateKey}`}
              puzzle={puzzle}
              gameState={gameState}
              onAddPrevious={handleAddPrevious}
              onAddNext={handleAddNext}
            />

            <GuessForm
              key={`form-${puzzle.dateKey}`}
              gameState={gameState}
              errorMessage={guessError}
              onClearError={() => setGuessError(null)}
              onSubmitGuess={handleSubmitGuess}
            />

            <BonusRoundForm
              key={`bonus-${puzzle.dateKey}`}
              puzzle={puzzle}
              gameState={gameState}
              errorMessage={bonusError}
              onClearError={() => setBonusError(null)}
              onSubmitBonusGuess={handleSubmitBonusGuess}
            />

            <EpisodeDossier
              puzzle={puzzle}
              gameState={gameState}
              stats={stats}
            />

            <AttemptLog
              attempts={gameState.attempts}
              isPlaying={gameState.status === 'playing'}
            />
          </>
        )}
      </main>

      <footer className="border-t border-[#c8bfaa] bg-[#e2dac7]/70 py-4 text-center text-xs text-[#5c584f]">
        <div className="mx-auto max-w-3xl px-4">
          <p className="font-semibold text-[#162642]">
            That&rsquo;s When She Said · Daily <em>The Office</em> Transcript Game
          </p>
          <p className="mt-0.5">
            One new quote every day at midnight · Progress &amp; stats saved locally in
            your browser
          </p>
        </div>
      </footer>

      <HowToPlayDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} />

      <ModalDialog
        isOpen={statsOpen}
        onClose={() => setStatsOpen(false)}
        subtitle="Employee Performance Review"
        title="Your Scranton Branch Stats"
      >
        <StatsPanel
          stats={stats}
          todayDateKey={todayDateKey}
          gameState={gameState}
          puzzle={puzzle}
        />
      </ModalDialog>
    </div>
  );
}
export default App;
