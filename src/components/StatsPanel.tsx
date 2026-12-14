import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Clapperboard,
  Flame,
  Share2,
  UserCheck,
} from 'lucide-react';
import type { DailyGameState, DailyPuzzle, UserStats } from '../types/game';
import { getCountdownToLocalMidnight } from '../lib/dateUtils';
import { buildShareSummary, isGameFullyCompleted } from '../lib/gameEngine';
import { shareResultsMessage } from '../lib/share';
import {
  getEffectiveCharacterStreak,
  getEffectiveEpisodeStreak,
} from '../lib/storage';

interface StatsPanelProps {
  stats: UserStats;
  todayDateKey: string;
  gameState: DailyGameState | null;
  puzzle?: DailyPuzzle | null;
}

export function StatsPanel({
  stats,
  todayDateKey,
  gameState,
  puzzle = null,
}: StatsPanelProps) {
  const [countdown, setCountdown] = useState(() => getCountdownToLocalMidnight());
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const [statusMessage, setStatusMessage] = useState('');
  const feedbackResetTimerRef = useRef<number | null>(null);
  const lastStatusMessageRef = useRef('');
  const shareInFlightRef = useRef(false);
  const isMountedRef = useRef(true);

  const isEpisodeCompletedToday =
    gameState !== null && gameState.status !== 'playing';
  const isShareReadyToday =
    gameState !== null && isGameFullyCompleted(gameState);

  useEffect(() => {
    isMountedRef.current = true;
    const timer = window.setInterval(() => {
      setCountdown(getCountdownToLocalMidnight());
    }, 1000);
    return () => {
      isMountedRef.current = false;
      window.clearInterval(timer);
      if (feedbackResetTimerRef.current !== null) {
        window.clearTimeout(feedbackResetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (feedbackResetTimerRef.current !== null) {
      window.clearTimeout(feedbackResetTimerRef.current);
      feedbackResetTimerRef.current = null;
    }
    setShareFeedback('idle');
    setStatusMessage('');
  }, [gameState?.dateKey]);

  const episodeWinPercent =
    stats.gamesPlayed > 0
      ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100)
      : 0;

  const characterWinPercent =
    stats.bonusPlayed > 0
      ? Math.round((stats.bonusWon / stats.bonusPlayed) * 100)
      : 0;

  const activeEpisodeStreak = getEffectiveEpisodeStreak(stats, todayDateKey);
  const activeCharacterStreak = getEffectiveCharacterStreak(stats, todayDateKey);

  const avgSentences =
    stats.gamesWon > 0
      ? (stats.totalLinesUsedOnWins / stats.gamesWon).toFixed(1)
      : '—';

  const maxBucket = Math.max(
    1,
    stats.attemptDistribution[1],
    stats.attemptDistribution[2],
    stats.attemptDistribution[3],
    stats.attemptDistribution.missed,
  );

  const todayBucket: '1' | '2' | '3' | 'missed' | null = !isEpisodeCompletedToday
    ? null
    : gameState.status === 'won'
      ? (String(gameState.attempts.length) as '1' | '2' | '3')
      : 'missed';

  const clearFeedback = () => {
    if (feedbackResetTimerRef.current !== null) {
      window.clearTimeout(feedbackResetTimerRef.current);
      feedbackResetTimerRef.current = null;
    }
    setShareFeedback('idle');
    setStatusMessage('');
  };

  const showFeedback = (nextState: 'copied' | 'failed', baseMessage: string) => {
    if (feedbackResetTimerRef.current !== null) {
      window.clearTimeout(feedbackResetTimerRef.current);
    }
    // Append a non-breaking space when repeating an identical live-region string so VoiceOver re-announces it
    const nextMessage =
      baseMessage === lastStatusMessageRef.current
        ? `${baseMessage}\u00A0`
        : baseMessage;
    lastStatusMessageRef.current = nextMessage;

    setShareFeedback(nextState);
    setStatusMessage(nextMessage);
    feedbackResetTimerRef.current = window.setTimeout(() => {
      feedbackResetTimerRef.current = null;
      setShareFeedback('idle');
      setStatusMessage('');
    }, 2500);
  };

  const handleShare = async () => {
    if (!gameState || !isGameFullyCompleted(gameState) || shareInFlightRef.current) {
      return;
    }
    const summary = buildShareSummary(gameState, puzzle);
    shareInFlightRef.current = true;
    try {
      const outcome = await shareResultsMessage(summary);
      if (!isMountedRef.current) return;

      if (outcome === 'copied') {
        showFeedback('copied', 'Daily game results copied to clipboard.');
      } else if (outcome === 'failed') {
        showFeedback('failed', 'Unable to copy daily game results.');
      } else {
        clearFeedback();
      }
    } finally {
      shareInFlightRef.current = false;
    }
  };

  const distributionRows: Array<{
    key: '1' | '2' | '3' | 'missed';
    label: string;
    count: number;
  }> = [
    { key: '1', label: '1st Try', count: stats.attemptDistribution[1] },
    { key: '2', label: '2nd Try', count: stats.attemptDistribution[2] },
    { key: '3', label: '3rd Try', count: stats.attemptDistribution[3] },
    { key: 'missed', label: 'Missed', count: stats.attemptDistribution.missed },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Tiles */}
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Played
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {stats.gamesPlayed}
          </dd>
        </div>

        <div className="rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Episode Win %
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {episodeWinPercent}%
          </dd>
        </div>

        <div className="rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Character Win %
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {characterWinPercent}%
          </dd>
        </div>

        <div className="rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Avg Lines
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {avgSentences}
          </dd>
        </div>
      </dl>

      {/* Separate Episode & Character Streak Fields */}
      <div>
        <h3 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-[#162642] uppercase">
          <Flame className="h-3.5 w-3.5 text-[#c88a18]" aria-hidden="true" />
          <span>Streaks</span>
        </h3>
        <dl className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-md border border-[#c8bfaa] bg-[#f6f2e8] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#162642] text-[#fae27a]"
                aria-hidden="true"
              >
                <Clapperboard className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <dt className="text-xs font-extrabold tracking-wide text-[#162642] uppercase">
                  Episode Streak
                </dt>
                <dd className="text-[11px] font-semibold text-[#5c584f]">
                  Best: {stats.maxStreak}
                </dd>
              </div>
            </div>
            <dd
              data-testid="episode-streak-value"
              className="text-2xl font-extrabold text-[#162642]"
            >
              {activeEpisodeStreak}
            </dd>
          </div>

          <div className="flex items-center justify-between rounded-md border border-[#c8bfaa] bg-[#f6f2e8] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#c88a18] text-white"
                aria-hidden="true"
              >
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <dt className="text-xs font-extrabold tracking-wide text-[#162642] uppercase">
                  Character Streak
                </dt>
                <dd className="text-[11px] font-semibold text-[#5c584f]">
                  Best: {stats.maxCharacterStreak}
                </dd>
              </div>
            </div>
            <dd
              data-testid="character-streak-value"
              className="text-2xl font-extrabold text-[#162642]"
            >
              {activeCharacterStreak}
            </dd>
          </div>
        </dl>
      </div>

      {/* Attempt Distribution */}
      <div>
        <h3 className="text-xs font-extrabold tracking-wider text-[#162642] uppercase">
          Attempt Distribution
        </h3>
        <div className="mt-2.5 space-y-2">
          {distributionRows.map((row) => {
            const widthPct = Math.max(8, Math.round((row.count / maxBucket) * 100));
            const isToday = todayBucket === row.key;
            const barColor =
              row.key === 'missed'
                ? isToday
                  ? 'bg-[#991b1b] text-white'
                  : 'bg-[#d6cebc] text-[#1e1d1a]'
                : isToday
                  ? 'bg-[#166534] text-white'
                  : 'bg-[#162642] text-white';

            return (
              <div key={row.key} className="flex items-center gap-3 text-xs">
                <span className="w-14 shrink-0 font-bold text-[#5c584f]">
                  {row.label}
                </span>
                <div className="flex-1 rounded bg-[#ebe5d6] p-0.5">
                  <div
                    style={{ width: `${widthPct}%` }}
                    className={`flex min-w-7 items-center justify-end rounded px-2 py-1 font-bold transition-all ${barColor}`}
                  >
                    {row.count}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Countdown & Share Action */}
      <div className="flex flex-col items-stretch justify-between gap-3 border-t border-[#d6cebc] pt-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2 text-xs text-[#5c584f]">
          <Clock className="h-4 w-4 text-[#162642]" aria-hidden="true" />
          <span>Next daily quote in:</span>
          <strong className="font-script text-sm font-bold text-[#162642]">
            {countdown}
          </strong>
        </div>

        {isShareReadyToday && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md px-4 py-2.5 text-xs font-bold tracking-wide text-white uppercase shadow-xs transition sm:w-auto ${
                shareFeedback === 'failed'
                  ? 'bg-[#991b1b] hover:bg-[#7f1d1d]'
                  : 'bg-[#166534] hover:bg-[#14532d]'
              }`}
            >
              {shareFeedback === 'copied' ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Copied Report!</span>
                </>
              ) : shareFeedback === 'failed' ? (
                <>
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Copy Failed</span>
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Share Results</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      <div role="status" aria-live="polite" className="visually-hidden">
        {statusMessage}
      </div>
    </div>
  );
}
