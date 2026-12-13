import { useEffect, useState } from 'react';
import { Check, Clock, Share2 } from 'lucide-react';
import type { DailyGameState, UserStats } from '../types/game';
import { getCountdownToLocalMidnight } from '../lib/dateUtils';
import { buildShareSummary } from '../lib/gameEngine';
import { getEffectiveCurrentStreak } from '../lib/storage';

interface StatsPanelProps {
  stats: UserStats;
  todayDateKey: string;
  gameState: DailyGameState | null;
}

export function StatsPanel({ stats, todayDateKey, gameState }: StatsPanelProps) {
  const [countdown, setCountdown] = useState(() => getCountdownToLocalMidnight());
  const [copied, setCopied] = useState(false);

  const isCompletedToday =
    gameState !== null && gameState.status !== 'playing';

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getCountdownToLocalMidnight());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const winPercent =
    stats.gamesPlayed > 0
      ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100)
      : 0;

  const activeStreak = getEffectiveCurrentStreak(stats, todayDateKey);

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

  const todayBucket: '1' | '2' | '3' | 'missed' | null = !isCompletedToday
    ? null
    : gameState.status === 'won'
      ? (String(gameState.attempts.length) as '1' | '2' | '3')
      : 'missed';

  const handleShare = async () => {
    if (!gameState || gameState.status === 'playing') return;
    const summary = buildShareSummary(gameState);
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback for restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = summary;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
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
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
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
            Win %
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {winPercent}%
          </dd>
        </div>

        <div className="rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Streak
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {activeStreak}
          </dd>
        </div>

        <div className="rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Max Streak
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {stats.maxStreak}
          </dd>
        </div>

        <div className="col-span-2 rounded-md border border-[#d6cebc] bg-[#f6f2e8] p-3 text-center sm:col-span-1">
          <dt className="text-[11px] font-bold tracking-wider text-[#5c584f] uppercase">
            Avg Lines
          </dt>
          <dd className="mt-0.5 text-2xl font-extrabold text-[#162642]">
            {avgSentences}
          </dd>
        </div>
      </dl>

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

        {isCompletedToday && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#166534] px-4 py-2.5 text-xs font-bold tracking-wide text-white uppercase shadow-xs transition hover:bg-[#14532d] sm:w-auto"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Copied Report!</span>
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
        {copied ? 'Daily game results copied to clipboard.' : ''}
      </div>
    </div>
  );
}
