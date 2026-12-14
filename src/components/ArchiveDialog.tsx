import {
  CheckCircle2,
  Clock,
  FileQuestion,
  FolderOpen,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { DailyGameState, UserStats } from '../types/game';
import {
  formatShortDate,
  getAvailablePuzzleDates,
  type ArchiveDateEntry,
} from '../lib/dateUtils';
import { MAX_ATTEMPTS } from '../lib/gameEngine';
import {
  getArchivePuzzleStatus,
  type ArchivePuzzleStatus,
} from '../lib/storage';
import { ModalDialog } from './ModalDialog';

interface ArchiveDialogProps {
  isOpen: boolean;
  onClose: () => void;
  todayDateKey: string;
  selectedDateKey: string;
  stats: UserStats;
  allPuzzleStates: Record<string, DailyGameState>;
  onSelectDate: (dateKey: string) => void;
}

interface EnrichedArchiveItem extends ArchiveDateEntry {
  status: ArchivePuzzleStatus;
  attemptsUsed: number | null;
  bonusCorrect: boolean | null;
}

export function ArchiveDialog({
  isOpen,
  onClose,
  todayDateKey,
  selectedDateKey,
  stats,
  allPuzzleStates,
  onSelectDate,
}: ArchiveDialogProps) {
  if (!isOpen) {
    return (
      <ModalDialog
        isOpen={false}
        onClose={onClose}
        subtitle="Scranton Branch Filing Cabinet"
        title="Puzzle Archive"
      >
        {null}
      </ModalDialog>
    );
  }

  const entries = getAvailablePuzzleDates(todayDateKey);

  const items: EnrichedArchiveItem[] = entries.map((entry) => {
    const status = getArchivePuzzleStatus(
      entry.dateKey,
      entry.puzzleNumber,
      stats,
      allPuzzleStates,
    );
    const savedState = allPuzzleStates[entry.dateKey];
    const matchingSaved =
      savedState && savedState.puzzleNumber === entry.puzzleNumber
        ? savedState
        : null;
    const historyRecord = stats.history[entry.dateKey];
    const matchingHistory =
      historyRecord && historyRecord.puzzleNumber === entry.puzzleNumber
        ? historyRecord
        : null;

    const attemptsUsed =
      matchingSaved && matchingSaved.attempts.length > 0
        ? matchingSaved.attempts.length
        : (matchingHistory?.attemptsUsed ?? null);

    const bonusCorrect =
      matchingSaved?.bonusCorrect ?? matchingHistory?.bonusCorrect ?? null;

    return {
      ...entry,
      status,
      attemptsUsed,
      bonusCorrect,
    };
  });

  const completedCount = items.filter(
    (item) => item.status === 'won' || item.status === 'lost',
  ).length;
  const nextUnfinished = items.find(
    (item) =>
      item.dateKey !== selectedDateKey &&
      item.status !== 'won' &&
      item.status !== 'lost',
  );

  const completionPct =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const handlePick = (dateKey: string) => {
    onSelectDate(dateKey);
    onClose();
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      subtitle="Scranton Branch Filing Cabinet"
      title="Puzzle Archive"
    >
      <div className="space-y-4">
        {/* Summary & Quick Jump */}
        <div className="rounded-lg border border-[#c8bfaa] bg-[#f6f2e8] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold tracking-wider text-[#162642] uppercase">
                Archive Progress
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[#5c584f]">
                {completedCount} of {items.length} memos completed ({completionPct}%)
              </p>
            </div>

            {nextUnfinished && (
              <button
                type="button"
                onClick={() => handlePick(nextUnfinished.dateKey)}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[#162642] px-3 py-1.5 text-xs font-bold text-[#fae27a] transition hover:bg-[#243b63]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Play Memo #{String(nextUnfinished.puzzleNumber).padStart(3, '0')}
                </span>
              </button>
            )}
          </div>

          <div
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#dfd8c8]"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-[#166534] transition-all"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        {/* Playable Memo List (Newest to Jan 01) */}
        <ol
          role="list"
          aria-label="Available daily memos"
          className="space-y-2"
        >
          {items.map((item, idx) => {
            const isSelected = item.dateKey === selectedDateKey;
            const paddedNum = String(item.puzzleNumber).padStart(3, '0');
            const shortDate = formatShortDate(item.dateKey);

            return (
              <li
                key={item.dateKey}
                className={idx >= 12 ? 'archive-item-deferred' : undefined}
              >
                <button
                  type="button"
                  onClick={() => handlePick(item.dateKey)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`flex min-h-13 w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition ${
                    isSelected
                      ? 'border-2 border-[#162642] bg-[#fae27a]/35 shadow-xs'
                      : 'border-[#d6cebc] bg-white hover:border-[#162642]/50 hover:bg-[#f6f2e8]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#162642] px-2 py-0.5 font-script text-xs font-bold text-white">
                      #{paddedNum}
                    </span>
                    <span className="text-sm font-bold text-[#1e1d1a]">
                      {shortDate}
                    </span>
                    {item.isToday && (
                      <span className="rounded border border-[#c88a18]/50 bg-[#fae27a] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#4a3900] uppercase">
                        Today
                      </span>
                    )}
                    {isSelected && (
                      <span className="rounded bg-[#162642]/10 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#162642] uppercase">
                        Viewing
                      </span>
                    )}
                  </div>

                  <StatusBadge
                    status={item.status}
                    attemptsUsed={item.attemptsUsed}
                    bonusCorrect={item.bonusCorrect}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </ModalDialog>
  );
}

function StatusBadge({
  status,
  attemptsUsed,
  bonusCorrect,
}: {
  status: ArchivePuzzleStatus;
  attemptsUsed: number | null;
  bonusCorrect: boolean | null;
}) {
  const bonusLabel =
    bonusCorrect === true
      ? ' · Bonus ✓'
      : bonusCorrect === false
        ? ' · Bonus ✗'
        : '';

  if (status === 'won') {
    const triesText =
      attemptsUsed !== null ? ` (${attemptsUsed}/${MAX_ATTEMPTS})` : '';
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#166534]/30 bg-[#dcfce7] px-2.5 py-0.5 text-[11px] font-bold text-[#166534]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Solved{triesText}
          {bonusLabel}
        </span>
      </span>
    );
  }

  if (status === 'lost') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#991b1b]/30 bg-[#fee2e2] px-2.5 py-0.5 text-[11px] font-bold text-[#991b1b]">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Missed (X/{MAX_ATTEMPTS}){bonusLabel}</span>
      </span>
    );
  }

  if (status === 'bonus_pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#c88a18]/50 bg-[#fae27a]/60 px-2.5 py-0.5 text-[11px] font-bold text-[#4a3900]">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Bonus Pending</span>
      </span>
    );
  }

  if (status === 'in_progress') {
    const triesText =
      attemptsUsed !== null && attemptsUsed > 0
        ? ` (${attemptsUsed}/${MAX_ATTEMPTS})`
        : '';
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#162642]/25 bg-[#162642]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#162642]">
        <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>In Progress{triesText}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#c8bfaa] bg-[#f4efe3] px-2.5 py-0.5 text-[11px] font-semibold text-[#5c584f]">
      <FileQuestion className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Unsolved</span>
    </span>
  );
}
