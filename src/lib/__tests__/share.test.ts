import { describe, expect, it, vi } from 'vitest';
import {
  type ShareNavigatorLike,
  isMobileShareDevice,
  shareResultsMessage,
} from '../share';

const SAMPLE_MESSAGE = [
  "That's When She Said #348 · Dec 14, 2026 ☕📎 (2/3 tries)",
  '',
  '“𝘚𝘰𝘮𝘦𝘵𝘪𝘮𝘦𝘴 𝘐 𝘸𝘪𝘭𝘭 𝘫𝘶𝘴𝘵 𝘴𝘵𝘢𝘯𝘥 𝘩𝘦𝘳𝘦 𝘢𝘯𝘥 𝘸𝘢𝘵𝘤𝘩 𝘵𝘦𝘭𝘦𝘷𝘪𝘴𝘪𝘰𝘯 𝘧𝘰𝘳 𝘩𝘰𝘶𝘳𝘴.”',
  '',
  'Try 1: 📄3/6 🟩🟥',
  'Try 2: 📄3/6 🟩🟩',
  'Bonus (Who said it): 🗣️🟩',
  '',
  'https://thatswhenshesaid.netlify.app',
].join('\n');

describe('share utilities', () => {
  it('accurately distinguishes mobile/tablet devices from desktop browsers', () => {
    // iPhone Safari
    expect(
      isMobileShareDevice({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
        maxTouchPoints: 5,
      }),
    ).toBe(true);

    // Android phone via User-Agent Client Hints
    expect(
      isMobileShareDevice({
        userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36',
        userAgentData: { mobile: true },
      }),
    ).toBe(true);

    // Android tablet (userAgentData.mobile may be false on tablets)
    expect(
      isMobileShareDevice({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        userAgentData: { mobile: false },
        maxTouchPoints: 5,
      }),
    ).toBe(true);

    // iPadOS 13+ desktop-class Safari UA with multi-touch hardware
    expect(
      isMobileShareDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
        maxTouchPoints: 5,
      }),
    ).toBe(true);

    // macOS desktop Safari (even if navigator.share exists)
    expect(
      isMobileShareDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
        maxTouchPoints: 0,
      }),
    ).toBe(false);

    // Windows desktop with touchscreen monitor
    expect(
      isMobileShareDevice({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        userAgentData: { mobile: false },
        maxTouchPoints: 10,
      }),
    ).toBe(false);
  });

  it('uses Web Share API on mobile devices without duplicating url or writing to clipboard', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);

    const mobileNav: ShareNavigatorLike = {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
      share: shareMock,
      canShare: canShareMock,
      clipboard: { writeText: writeTextMock },
    };

    const outcome = await shareResultsMessage(SAMPLE_MESSAGE, mobileNav);

    expect(outcome).toBe('shared');
    expect(canShareMock).toHaveBeenCalledWith({ text: SAMPLE_MESSAGE });
    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(shareMock).toHaveBeenCalledWith({ text: SAMPLE_MESSAGE });
    expect(writeTextMock).not.toHaveBeenCalled();
  });

  it('treats mobile share-sheet dismissal (AbortError) as cancelled without copying to clipboard', async () => {
    const shareMock = vi
      .fn()
      .mockRejectedValue(new DOMException('Share canceled', 'AbortError'));
    const writeTextMock = vi.fn().mockResolvedValue(undefined);

    const mobileNav: ShareNavigatorLike = {
      userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari/537.36',
      userAgentData: { mobile: true },
      share: shareMock,
      clipboard: { writeText: writeTextMock },
    };

    const outcome = await shareResultsMessage(SAMPLE_MESSAGE, mobileNav);

    expect(outcome).toBe('cancelled');
    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock).not.toHaveBeenCalled();
  });

  it('falls back to clipboard on mobile when canShare returns false or share rejects with a non-abort error', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);

    // Case 1: canShare returns false
    const unsupportedShareMock = vi.fn();
    const restrictedMobileNav: ShareNavigatorLike = {
      userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile',
      share: unsupportedShareMock,
      canShare: () => false,
      clipboard: { writeText: writeTextMock },
    };

    expect(await shareResultsMessage(SAMPLE_MESSAGE, restrictedMobileNav)).toBe(
      'copied',
    );
    expect(unsupportedShareMock).not.toHaveBeenCalled();
    expect(writeTextMock).toHaveBeenCalledTimes(1);

    // Case 2: navigator.share rejects with NotAllowedError
    const failingShareMock = vi
      .fn()
      .mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    const webViewMobileNav: ShareNavigatorLike = {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Mobile',
      share: failingShareMock,
      clipboard: { writeText: writeTextMock },
    };

    expect(await shareResultsMessage(SAMPLE_MESSAGE, webViewMobileNav)).toBe(
      'copied',
    );
    expect(failingShareMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock).toHaveBeenCalledTimes(2);
  });

  it('skips Web Share API on desktop browsers even when navigator.share is defined', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);

    const desktopSafariNav: ShareNavigatorLike = {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
      maxTouchPoints: 0,
      share: shareMock,
      clipboard: { writeText: writeTextMock },
    };

    const outcome = await shareResultsMessage(SAMPLE_MESSAGE, desktopSafariNav);

    expect(outcome).toBe('copied');
    expect(shareMock).not.toHaveBeenCalled();
    expect(writeTextMock).toHaveBeenCalledWith(SAMPLE_MESSAGE);
  });

  it('falls back to execCommand copy and restores active element focus when Async Clipboard rejects', async () => {
    const triggerButton = document.createElement('button');
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    expect(document.activeElement).toBe(triggerButton);

    const execCommandMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', {
      value: execCommandMock,
      configurable: true,
    });

    const failingClipboardNav: ShareNavigatorLike = {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      maxTouchPoints: 0,
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error('Clipboard blocked')),
      },
    };

    expect(
      await shareResultsMessage(SAMPLE_MESSAGE, failingClipboardNav, document),
    ).toBe('copied');
    expect(execCommandMock).toHaveBeenCalledWith('copy');
    expect(document.activeElement).toBe(triggerButton);

    execCommandMock.mockReturnValueOnce(false);
    expect(
      await shareResultsMessage(SAMPLE_MESSAGE, failingClipboardNav, document),
    ).toBe('failed');

    triggerButton.remove();
  });
});
