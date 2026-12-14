import {
  Archive,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import {
  EPOCH_DATE_KEY,
  addCalendarDays,
  diffCalendarDays,
  formatShortDate,
  getPuzzleNumberForDate,
} from '../lib/dateUtils';

interface ArchiveNavBarProps {
  selectedDateKey: string;
  todayDateKey: string;
  puzzleNumber: number | null;
  onSelectDate: (dateKey: string) => void;
  onOpenArchive: () => void;
}

export function ArchiveNavBar({
  selectedDateKey,
  todayDateKey,
  puzzleNumber,
  onSelectDate,
  onOpenArchive,
}: ArchiveNavBarProps) {
  const canGoOlder = diffCalendarDays(EPOCH_DATE_KEY, selectedDateKey) > 0;
  const canGoNewer = diffCalendarDays(selectedDateKey, todayDateKey) > 0;
  const isViewingArchive = selectedDateKey !== todayDateKey;
  const displayNumber = puzzleNumber ?? getPuzzleNumberForDate(selectedDateKey);

  return (
    <nav
      aria-label="Puzzle archive"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 shadow-xs ${
        isViewingArchive
          ? 'border-[#c88a18] bg-[#fae27a]/45 text-[#1e1d1a]'
          : 'border-[#c8bfaa] bg-[#fcfbf7] text-[#1e1d1a]'
      }`}
    >
      <button
        type="button"
        disabled={!canGoOlder}
        onClick={() => onSelectDate(addCalendarDays(selectedDateKey, -1))}
        className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md border border-[#162642]/25 bg-white px-2.5 py-1.5 text-xs font-bold text-[#162642] transition hover:bg-[#f4efe3] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span>Previous Memo</span>
      </button>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onOpenArchive}
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-[#162642]/20 bg-white/90 px-3 py-1.5 text-xs font-bold text-[#162642] transition hover:border-[#162642] hover:bg-white"
        >
          <Archive className="h-3.5 w-3.5 text-[#c88a18]" aria-hidden="true" />
          <span>
            Memo #{String(displayNumber).padStart(3, '0')} ·{' '}
            {formatShortDate(selectedDateKey)}
          </span>
          {isViewingArchive ? (
            <span className="rounded bg-[#162642] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#fae27a] uppercase">
              Archive
            </span>
          ) : (
            <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#166534] uppercase">
              Today
            </span>
          )}
        </button>

        {isViewingArchive && (
          <button
            type="button"
            onClick={() => onSelectDate(todayDateKey)}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md bg-[#162642] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#243b63]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#fae27a]" aria-hidden="true" />
            <span>Back to Today</span>
          </button>
        )}
      </div>

      <button
        type="button"
        disabled={!canGoNewer}
        onClick={() => onSelectDate(addCalendarDays(selectedDateKey, 1))}
        className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md border border-[#162642]/25 bg-white px-2.5 py-1.5 text-xs font-bold text-[#162642] transition hover:bg-[#f4efe3] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <span>Next Memo</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
