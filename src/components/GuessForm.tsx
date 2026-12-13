import { useEffect, useId, useState, type FormEvent } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import type { DailyGameState } from '../types/game';
import { MAX_ATTEMPTS, getTotalLinesRevealed } from '../lib/gameEngine';
import { SEASONS, getEpisodesForSeason } from '../lib/puzzleLoader';

interface GuessFormProps {
  gameState: DailyGameState;
  errorMessage: string | null;
  onClearError: () => void;
  onSubmitGuess: (season: number, episode: number, episodeTitle: string) => void;
}

export function GuessForm({
  gameState,
  errorMessage,
  onClearError,
  onSubmitGuess,
}: GuessFormProps) {
  const seasonSelectId = useId();
  const episodeSelectId = useId();
  const errorId = useId();

  // Check if a previous attempt already found the right season!
  const confirmedSeason =
    gameState.attempts.find((a) => a.seasonCorrect)?.season ?? null;

  const [selectedSeason, setSelectedSeason] = useState<number>(
    confirmedSeason ?? 1,
  );

  const episodesInSeason = getEpisodesForSeason(selectedSeason);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(
    episodesInSeason[0]?.episode ?? 1,
  );

  // Lock onto confirmed season automatically when discovered
  useEffect(() => {
    if (confirmedSeason !== null) {
      setSelectedSeason(confirmedSeason);
    }
  }, [confirmedSeason]);

  // Keep selectedEpisode valid whenever season changes, preferring an unguessed episode
  useEffect(() => {
    const eps = getEpisodesForSeason(selectedSeason);
    const firstUnguessed = eps.find(
      (ep) =>
        !gameState.attempts.some(
          (a) => a.season === selectedSeason && a.episode === ep.episode,
        ),
    );
    setSelectedEpisode(firstUnguessed?.episode ?? eps[0]?.episode ?? 1);
  }, [selectedSeason, gameState.attempts]);

  if (gameState.status !== 'playing') {
    return null;
  }

  const currentAttemptNumber = gameState.attempts.length + 1;
  const sentencesUsed = getTotalLinesRevealed(gameState);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const epMeta = episodesInSeason.find((e) => e.episode === selectedEpisode);
    if (!epMeta) return;
    onSubmitGuess(selectedSeason, selectedEpisode, epMeta.title);
  };

  return (
    <section className="rounded-lg border-2 border-[#162642] bg-[#fcfbf7] p-5 shadow-md sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6cebc] pb-3">
        <h2
          id="guess-form-heading"
          className="font-corporate text-base font-bold text-[#162642] sm:text-lg"
        >
          File Episode Identification
        </h2>
        <span className="rounded bg-[#fae27a] px-2.5 py-0.5 text-xs font-bold text-[#4a3900]">
          Attempt {currentAttemptNumber} of {MAX_ATTEMPTS} · {sentencesUsed}{' '}
          {sentencesUsed === 1 ? 'sentence' : 'sentences'}
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        aria-labelledby="guess-form-heading"
        className="mt-4 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          {/* Season Field */}
          <div className="flex flex-col gap-1.5 sm:col-span-4">
            <label
              htmlFor={seasonSelectId}
              className="flex items-center justify-between text-xs font-bold tracking-wide text-[#162642] uppercase"
            >
              <span>Season</span>
              {confirmedSeason === selectedSeason && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#166534] normal-case">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Confirmed
                </span>
              )}
            </label>
            <select
              id={seasonSelectId}
              name="season"
              value={selectedSeason}
              onChange={(e) => {
                onClearError();
                setSelectedSeason(Number(e.target.value));
              }}
              className="w-full cursor-pointer rounded-md border-2 border-[#767062] bg-white px-3 py-2.5 font-semibold text-[#1e1d1a] transition hover:border-[#162642]"
            >
              {SEASONS.map((seasonNum) => {
                const count = getEpisodesForSeason(seasonNum).length;
                const isConfirmed = confirmedSeason === seasonNum;
                const triedWrongSeason = gameState.attempts.some(
                  (a) => a.season === seasonNum && !a.seasonCorrect,
                );
                return (
                  <option key={seasonNum} value={seasonNum}>
                    Season {seasonNum} ({count} eps)
                    {isConfirmed ? ' ✓' : triedWrongSeason ? ' ✗' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Episode Field */}
          <div className="flex flex-col gap-1.5 sm:col-span-8">
            <label
              htmlFor={episodeSelectId}
              className="text-xs font-bold tracking-wide text-[#162642] uppercase"
            >
              Episode
            </label>
            <select
              id={episodeSelectId}
              name="episode"
              value={selectedEpisode}
              aria-invalid={errorMessage ? 'true' : undefined}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(e) => {
                onClearError();
                setSelectedEpisode(Number(e.target.value));
              }}
              className="w-full cursor-pointer rounded-md border-2 border-[#767062] bg-white px-3 py-2.5 font-semibold text-[#1e1d1a] transition hover:border-[#162642]"
            >
              {episodesInSeason.map((ep) => {
                const alreadyTried = gameState.attempts.some(
                  (a) => a.season === selectedSeason && a.episode === ep.episode,
                );
                return (
                  <option key={ep.episode} value={ep.episode}>
                    Ep. {ep.episode} — {ep.title}
                    {alreadyTried ? ' (Already guessed)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {errorMessage && (
          <p
            id={errorId}
            role="status"
            aria-live="polite"
            className="rounded-md border border-[#991b1b]/30 bg-[#fee2e2] px-3.5 py-2.5 text-xs font-semibold text-[#991b1b]"
          >
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#162642] px-5 py-3 text-sm font-bold tracking-wide text-white uppercase shadow-sm transition hover:bg-[#243b63]"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>
            Submit Guess ({currentAttemptNumber} / {MAX_ATTEMPTS})
          </span>
        </button>
      </form>
    </section>
  );
}
