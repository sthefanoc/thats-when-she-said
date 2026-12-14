import { EPOCH_DATE_KEY, formatShortDate } from '../lib/dateUtils';
import { ModalDialog } from './ModalDialog';

interface HowToPlayDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HowToPlayDialog({ isOpen, onClose }: HowToPlayDialogProps) {
  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      subtitle="Dunder Mifflin Orientation Memo"
      title="How to Play"
    >
      <div className="space-y-4 text-sm text-[#1e1d1a]">
        <p className="font-medium text-[#5c584f]">
          Every day, a fresh line of dialogue from <em>The Office (US)</em> lands on
          your desk. Identify both the <strong>Season</strong> and{' '}
          <strong>Episode</strong> in <strong>3 attempts</strong>, then tackle the{' '}
          <strong>Bonus Round</strong>!
        </p>

        <ol className="list-decimal space-y-2.5 pl-5">
          <li>
            <strong>Read the starting quote:</strong> Speaker names are masked as{' '}
            <span className="rounded bg-[#162642] px-1.5 py-0.5 text-[11px] font-bold text-white">
              SPEAKER A
            </span>
            ,{' '}
            <span className="rounded bg-[#7c2d12] px-1.5 py-0.5 text-[11px] font-bold text-white">
              SPEAKER B
            </span>
            , etc. so character names don&rsquo;t immediately spoil the season or
            bonus round.
          </li>
          <li>
            <strong>Expand surrounding context:</strong> Need a clue? Add the{' '}
            <strong>previous line</strong> or <strong>next line</strong> from the
            transcript — up to <strong>5 extra lines</strong> (6 sentences total).
          </li>
          <li>
            <strong>Check Season &amp; Episode on each try:</strong> You have{' '}
            <strong>3 attempts</strong>. Every filed attempt records how many
            sentences you used and stamps whether your <strong>Season</strong> and{' '}
            <strong>Episode</strong> are correct.
          </li>
          <li>
            <strong>Bonus Round — Guess who said that line:</strong> Whether you
            solve the episode or run out of tries, use the character autocomplete to
            identify who spoke the first line displayed!
          </li>
          <li>
            <strong>Track dual streaks &amp; share:</strong> Your{' '}
            <strong>Episode Streak</strong> and <strong>Character Streak</strong> are
            tracked independently, and both appear in your shareable daily report.
          </li>
          <li>
            <strong>Solve previous puzzles:</strong> Open the{' '}
            <strong>Archive</strong> anytime to catch up on past daily memos back to{' '}
            <strong>{formatShortDate(EPOCH_DATE_KEY)}</strong> without losing your
            progress on today&rsquo;s file.
          </li>
        </ol>

        <div className="rounded-md border border-[#d4b23c] bg-[#fae27a]/40 p-3 text-xs font-medium text-[#4a3900]">
          <strong>Regional Manager Tip:</strong> If an attempt confirms the{' '}
          <span className="font-bold text-[#166534]">✓ Correct Season</span>, the
          form automatically keeps that season selected for your remaining tries!
        </div>
      </div>
    </ModalDialog>
  );
}
