import {
  CheckCircle2,
  Download,
  Share,
  Smartphone,
} from 'lucide-react';
import { ModalDialog } from './ModalDialog';

interface InstallDialogProps {
  isOpen: boolean;
  onClose: () => void;
  isStandalone: boolean;
  canPromptInstall: boolean;
  isIos: boolean;
  isBusy: boolean;
  feedbackMessage: string | null;
  feedbackTone: 'success' | 'warning' | null;
  onInstallClick: () => void;
}

export function InstallDialog({
  isOpen,
  onClose,
  isStandalone,
  canPromptInstall,
  isIos,
  isBusy,
  feedbackMessage,
  feedbackTone,
  onInstallClick,
}: InstallDialogProps) {
  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      subtitle="Scranton Branch Dispatch"
      title="Install App"
    >
      <div className="space-y-5 text-sm text-[#1e1d1a]">
        {feedbackMessage && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
              feedbackTone === 'warning'
                ? 'border-[#991b1b]/35 bg-[#fee2e2] text-[#7f1d1d]'
                : 'border-[#166534]/35 bg-[#dcfce7] text-[#166534]'
            }`}
          >
            {feedbackMessage}
          </div>
        )}

        <section
          aria-labelledby="install-app-heading"
          className="rounded-lg border border-[#c8bfaa] bg-[#f6f2e8] p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Smartphone
                className="mt-0.5 h-5 w-5 shrink-0 text-[#162642]"
                aria-hidden="true"
              />
              <div>
                <h2
                  id="install-app-heading"
                  className="font-corporate text-base font-bold text-[#162642]"
                >
                  Install to Your Device
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#5c584f]">
                  Launch <em>That&rsquo;s When She Said</em> straight from your home
                  screen or dock like a native app, with instant loading and offline
                  access to opened memos.
                </p>
              </div>
            </div>

            {isStandalone && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#166534]/35 bg-[#dcfce7] px-2.5 py-1 text-[11px] font-bold text-[#166534]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Installed</span>
              </span>
            )}
          </div>

          <div className="mt-3.5">
            {isStandalone ? (
              <p className="text-xs font-semibold text-[#166534]">
                Scranton Branch terminal is already installed on this device.
              </p>
            ) : canPromptInstall ? (
              <button
                type="button"
                onClick={onInstallClick}
                disabled={isBusy}
                className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-[#162642] bg-[#162642] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#243b63] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Download className="h-4 w-4 text-[#fae27a]" aria-hidden="true" />
                <span>Install App</span>
              </button>
            ) : isIos ? (
              <div className="rounded-md border border-[#d6cebc] bg-[#fcfbf7] p-3 text-xs text-[#1e1d1a]">
                <p className="flex items-center gap-1.5 font-bold text-[#162642]">
                  <Share className="h-3.5 w-3.5 text-[#c88a18]" aria-hidden="true" />
                  <span>How to install on iPhone or iPad:</span>
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#5c584f]">
                  <li>
                    Tap the <strong>Share</strong> button in Safari&rsquo;s toolbar.
                  </li>
                  <li>
                    Select <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-md border border-[#d6cebc] bg-[#fcfbf7] p-3 text-xs text-[#5c584f]">
                Use your browser&rsquo;s address bar install icon or menu (
                <strong>Install App</strong> / <strong>Add to Dock</strong> /{' '}
                <strong>Add to Home Screen</strong>) to install this game on your
                device.
              </div>
            )}
          </div>
        </section>
      </div>
    </ModalDialog>
  );
}
