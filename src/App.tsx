import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { DailyGameState, DailyPuzzle, UserStats } from './types/game';
import { clampPuzzleDateKey, getLocalDateKey, getSharedPuzzleDate } from './lib/dateUtils';
import {
  addNextLine,
  addPreviousLine,
  createInitialGameState,
  submitBonusGuess,
  submitGuess,
} from './lib/gameEngine';
import { fetchDailyPuzzle } from './lib/puzzleLoader';
import {
  isIosDevice,
  isRunningStandalone,
  type BeforeInstallPromptEvent,
} from './lib/pwa';
import {
  getEffectiveCharacterStreak,
  getEffectiveEpisodeStreak,
  loadDailyState,
  reconcileScheduleMigration,
  recordCompletedGame,
  saveDailyState,
  saveUserStats,
} from './lib/storage';
import { KOFI_URL, TIP_JAR_COPY } from './lib/tipJar';
import { InstallDialog } from './components/InstallDialog';
import { ArchiveDialog } from './components/ArchiveDialog';
import { ArchiveNavBar } from './components/ArchiveNavBar';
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
  const [initialStorage] = useState(() => reconcileScheduleMigration());
  const [todayDateKey, setTodayDateKey] = useState(() => getLocalDateKey());
  const [selectedDateKey, setSelectedDateKey] = useState(() =>
    getSharedPuzzleDate(new URLSearchParams(window.location.search).get('puzzle'), todayDateKey),
  );
  const [loadedDateKey, setLoadedDateKey] = useState<string | null>(null);
  const [puzzle, setPuzzle] = useState<DailyPuzzle | null>(null);
  const [gameState, setGameState] = useState<DailyGameState | null>(null);
  const [allPuzzleStates, setAllPuzzleStates] = useState<
    Record<string, DailyGameState>
  >(() => initialStorage.states);
  const [stats, setStats] = useState<UserStats>(() => initialStorage.stats);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [guessError, setGuessError] = useState<string | null>(null);
  const [bonusError, setBonusError] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(() => isRunningStandalone());
  const [installBusy, setInstallBusy] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<{
    message: string;
    tone: 'success' | 'warning';
  } | null>(null);

  // Listen for browser PWA install readiness and standalone display-mode changes
  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandalone(true);
      setInstallFeedback({
        message: 'App installed on your device!',
        tone: 'success',
      });
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const handleDisplayModeChange = () => {
      setIsStandalone(isRunningStandalone());
    };
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  // Detect local midnight rollover if the tab remains open across days
  useEffect(() => {
    const checkDateRollover = () => {
      const currentKey = getLocalDateKey();
      if (currentKey !== todayDateKey) {
        setTodayDateKey(currentKey);
        setSelectedDateKey((prevSelected) =>
          prevSelected === todayDateKey ? currentKey : prevSelected,
        );
      }
    };

    const interval = window.setInterval(checkDateRollover, 15_000);
    window.addEventListener('focus', checkDateRollover);
    document.addEventListener('visibilitychange', checkDateRollover);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDateRollover);
      document.removeEventListener('visibilitychange', checkDateRollover);
    };
  }, [todayDateKey]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const loadedPuzzle = await fetchDailyPuzzle(selectedDateKey);
        if (cancelled) return;

        const savedState = loadDailyState(selectedDateKey);
        const initialState =
          savedState && savedState.puzzleNumber === loadedPuzzle.puzzleNumber
            ? savedState
            : createInitialGameState(loadedPuzzle);

        saveDailyState(initialState);
        setLoadError(null);
        setPuzzle(loadedPuzzle);
        setGameState(initialState);
        setLoadedDateKey(selectedDateKey);
        setAllPuzzleStates((prev) => ({
          ...prev,
          [initialState.dateKey]: initialState,
        }));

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
              : 'Unable to retrieve Dunder Mifflin transcript from archives.',
          );
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [selectedDateKey]);

  const isPuzzleReady =
    puzzle !== null &&
    gameState !== null &&
    loadedDateKey === selectedDateKey;

  const persistGameState = (nextState: DailyGameState) => {
    setGameState(nextState);
    saveDailyState(nextState);
    setAllPuzzleStates((prev) => ({
      ...prev,
      [nextState.dateKey]: nextState,
    }));
  };

  const handleSelectDate = (nextDateKey: string) => {
    const clamped = clampPuzzleDateKey(nextDateKey, todayDateKey);
    if (clamped === selectedDateKey) return;
    setGuessError(null);
    setBonusError(null);
    setLoadError(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('puzzle')) {
      url.searchParams.delete('puzzle');
      window.history.replaceState(window.history.state, '', url);
    }
    setSelectedDateKey(clamped);
  };

  const handleAddPrevious = () => {
    if (!isPuzzleReady || !puzzle || !gameState) return;
    setGuessError(null);
    const next = addPreviousLine(gameState, puzzle);
    persistGameState(next);
  };

  const handleAddNext = () => {
    if (!isPuzzleReady || !puzzle || !gameState) return;
    setGuessError(null);
    const next = addNextLine(gameState, puzzle);
    persistGameState(next);
  };

  const handleSubmitGuess = (
    season: number,
    episode: number,
    episodeTitle: string,
  ) => {
    if (!isPuzzleReady || !puzzle || !gameState) return;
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
    persistGameState(nextState);

    if (nextState.status !== 'playing') {
      const updatedStats = recordCompletedGame(stats, nextState, puzzle);
      setStats(updatedStats);
      saveUserStats(updatedStats);
    }
  };

  const handleSubmitBonusGuess = (characterGuess: string) => {
    if (!isPuzzleReady || !puzzle || !gameState) return;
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
    persistGameState(nextState);

    const updatedStats = recordCompletedGame(stats, nextState, puzzle);
    setStats(updatedStats);
    saveUserStats(updatedStats);
  };

  const handleInstallApp = async () => {
    if (!deferredInstallPrompt) {
      setInstallOpen(true);
      return;
    }

    setInstallBusy(true);
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      setDeferredInstallPrompt(null);
      if (choice.outcome === 'accepted') {
        setIsStandalone(true);
        setInstallFeedback({
          message: 'App installation accepted!',
          tone: 'success',
        });
      }
    } catch {
      setDeferredInstallPrompt(null);
    } finally {
      setInstallBusy(false);
    }
  };

  const activeEpisodeStreak = getEffectiveEpisodeStreak(stats, todayDateKey);
  const activeCharacterStreak = getEffectiveCharacterStreak(stats, todayDateKey);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#daily-memo" className="skip-link visually-hidden">
        Skip to daily quote
      </a>

      <Header
        puzzleNumber={isPuzzleReady ? puzzle.puzzleNumber : null}
        activeEpisodeStreak={activeEpisodeStreak}
        activeCharacterStreak={activeCharacterStreak}
        onOpenArchive={() => setArchiveOpen(true)}
        onOpenInstall={() => {
          setInstallFeedback(null);
          setInstallOpen(true);
        }}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenStats={() => setStatsOpen(true)}
      />

      <main
        id="daily-memo"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8"
      >
        <ArchiveNavBar
          selectedDateKey={selectedDateKey}
          todayDateKey={todayDateKey}
          puzzleNumber={isPuzzleReady ? puzzle.puzzleNumber : null}
          onSelectDate={handleSelectDate}
          onOpenArchive={() => setArchiveOpen(true)}
        />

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
        ) : !isPuzzleReady ? (
          <div className="paper-sheet flex flex-col items-center justify-center gap-3 rounded-lg border border-[#c8bfaa] py-16 text-[#5c584f]">
            <Loader2 className="h-7 w-7 animate-spin text-[#162642]" aria-hidden="true" />
            <p className="font-script text-sm font-bold">
              {selectedDateKey === todayDateKey
                ? 'Pulling today’s file from Dunder Mifflin archives…'
                : 'Pulling archived file from Dunder Mifflin filing cabinet…'}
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
              todayDateKey={todayDateKey}
              onOpenArchive={() => setArchiveOpen(true)}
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
          <p className="mt-1.5" data-testid="footer-tip-jar">
            {TIP_JAR_COPY.footerPrefix}{' '}
            <a
              href={KOFI_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="leading-6 py-0.5 font-semibold text-[#162642] underline decoration-[#162642]/40 underline-offset-2 transition hover:decoration-[#c88a18]"
            >
              {TIP_JAR_COPY.footerLinkLabel}
            </a>&nbsp;
            <span aria-hidden="true">☕</span>
          </p>
        </div>
      </footer>

      <ArchiveDialog
        isOpen={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        todayDateKey={todayDateKey}
        selectedDateKey={selectedDateKey}
        stats={stats}
        allPuzzleStates={allPuzzleStates}
        onSelectDate={handleSelectDate}
      />

      <InstallDialog
        isOpen={installOpen}
        onClose={() => setInstallOpen(false)}
        isStandalone={isStandalone}
        canPromptInstall={deferredInstallPrompt !== null}
        isIos={isIosDevice()}
        isBusy={installBusy}
        feedbackMessage={installFeedback?.message ?? null}
        feedbackTone={installFeedback?.tone ?? null}
        onInstallClick={() => void handleInstallApp()}
      />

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
          gameState={isPuzzleReady ? gameState : null}
          puzzle={isPuzzleReady ? puzzle : null}
        />
      </ModalDialog>
    </div>
  );
}
export default App;
