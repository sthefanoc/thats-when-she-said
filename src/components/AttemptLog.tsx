import { Check, FileStack, X } from 'lucide-react';
import type { GuessAttempt } from '../types/game';
import { MAX_ATTEMPTS } from '../lib/gameEngine';

interface AttemptLogProps {
  attempts: GuessAttempt[];
  isPlaying: boolean;
}

export function AttemptLog({ attempts, isPlaying }: AttemptLogProps) {
  const slots = Array.from({ length: MAX_ATTEMPTS }, (_, idx) => attempts[idx] ?? null);

  return (
    <section className="rounded-lg border border-[#c8bfaa] bg-[#fcfbf7] p-5 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-2 border-b border-[#d6cebc] pb-3">
        <h2
          id="attempt-log-heading"
          className="font-corporate text-base font-bold text-[#162642] sm:text-lg"
        >
          Attempt Log
        </h2>
        <span className="text-xs font-semibold text-[#5c584f]">
          {attempts.length} of {MAX_ATTEMPTS} attempts filed
        </span>
      </div>

      <ol role="list" className="mt-4 space-y-3">
        {slots.map((attempt, idx) => {
          const slotNum = idx + 1;

          if (!attempt) {
            return (
              <li
                key={slotNum}
                className="flex items-center justify-between rounded-md border border-dashed border-[#c8bfaa] bg-[#f6f2e8]/70 px-4 py-3 text-xs text-[#7a7365]"
              >
                <span className="font-bold tracking-wider uppercase">
                  Attempt {slotNum}
                </span>
                <span>{isPlaying ? 'Awaiting guess…' : 'Unused'}</span>
              </li>
            );
          }

          return (
            <li
              key={attempt.attemptNumber}
              className="rounded-md border border-[#c8bfaa] bg-white p-3.5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eee8da] pb-2">
                <span className="text-xs font-extrabold tracking-wider text-[#162642] uppercase">
                  Attempt {attempt.attemptNumber}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c8bfaa] bg-[#f4efe3] px-2.5 py-0.5 text-xs font-bold text-[#1e1d1a]">
                  <FileStack className="h-3.5 w-3.5 text-[#162642]" aria-hidden="true" />
                  <span>
                    {attempt.linesUsed}{' '}
                    {attempt.linesUsed === 1 ? 'sentence' : 'sentences'} used
                  </span>
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {/* Season check badge */}
                <div
                  className={`flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs font-bold ${
                    attempt.seasonCorrect
                      ? 'border-[#166534]/35 bg-[#dcfce7] text-[#166534]'
                      : 'border-[#991b1b]/30 bg-[#fee2e2] text-[#991b1b]'
                  }`}
                >
                  <span>Season {attempt.season}</span>
                  <span className="inline-flex items-center gap-1 uppercase">
                    {attempt.seasonCorrect ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Correct Season</span>
                      </>
                    ) : (
                      <>
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Wrong Season</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Episode check badge */}
                <div
                  className={`flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs font-bold ${
                    attempt.episodeCorrect
                      ? 'border-[#166534]/35 bg-[#dcfce7] text-[#166534]'
                      : 'border-[#991b1b]/30 bg-[#fee2e2] text-[#991b1b]'
                  }`}
                >
                  <span className="truncate" title={`Ep. ${attempt.episode}: ${attempt.episodeTitle}`}>
                    Ep. {attempt.episode}: {attempt.episodeTitle}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 uppercase">
                    {attempt.episodeCorrect ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Correct Ep.</span>
                      </>
                    ) : (
                      <>
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Wrong Ep.</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
