export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

interface NavigatorUADataLike {
  mobile?: boolean;
}

export interface ShareNavigatorLike {
  userAgent?: string;
  maxTouchPoints?: number;
  userAgentData?: NavigatorUADataLike;
  share?: (data?: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
  clipboard?: {
    writeText?: (data: string) => Promise<void>;
  };
}

const MOBILE_UA_PATTERN =
  /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i;

export function isMobileShareDevice(
  nav: ShareNavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as ShareNavigatorLike)
    : undefined,
): boolean {
  if (!nav) return false;
  if (nav.userAgentData?.mobile === true) {
    return true;
  }
  const ua = nav.userAgent ?? '';
  if (MOBILE_UA_PATTERN.test(ua)) {
    return true;
  }
  // iPadOS 13+ requests desktop sites with a Macintosh UA while reporting multi-touch hardware
  if (/Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1) {
    return true;
  }
  return false;
}

function canUseNativeWebShare(
  nav: ShareNavigatorLike,
  shareData: ShareData,
): nav is ShareNavigatorLike & { share: (data?: ShareData) => Promise<void> } {
  if (!isMobileShareDevice(nav) || typeof nav.share !== 'function') {
    return false;
  }
  if (typeof nav.canShare === 'function') {
    try {
      return nav.canShare(shareData);
    } catch {
      return false;
    }
  }
  return true;
}

function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function legacyCopyText(text: string, doc: Document | undefined): boolean {
  if (!doc || typeof doc.execCommand !== 'function' || !doc.body) {
    return false;
  }
  const previousFocus =
    doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
  const textarea = doc.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.insetBlockStart = '0';
  textarea.style.opacity = '0';
  doc.body.appendChild(textarea);
  textarea.select();
  try {
    return doc.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export async function copyTextToClipboard(
  text: string,
  nav: ShareNavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as ShareNavigatorLike)
    : undefined,
  doc: Document | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): Promise<boolean> {
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand('copy') fallback
    }
  }
  return legacyCopyText(text, doc);
}

export async function shareResultsMessage(
  text: string,
  nav: ShareNavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as ShareNavigatorLike)
    : undefined,
  doc: Document | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): Promise<ShareOutcome> {
  if (!text) return 'failed';

  const shareData: ShareData = { text };
  if (nav && canUseNativeWebShare(nav, shareData)) {
    try {
      await nav.share(shareData);
      return 'shared';
    } catch (err) {
      if (isAbortError(err)) {
        return 'cancelled';
      }
      // Non-abort share error (e.g. unsupported WebView or denied share): fall back to clipboard
    }
  }

  const copied = await copyTextToClipboard(text, nav, doc);
  return copied ? 'copied' : 'failed';
}
