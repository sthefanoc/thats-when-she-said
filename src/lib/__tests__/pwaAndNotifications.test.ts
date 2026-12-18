import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildClientDailyNotificationCopy,
  disableDailyReminder,
  enableDailyReminder,
  getPushSupportStatus,
  loadReminderPreferences,
  maybeDeliverLocalDailyReminder,
} from '../pwaAndNotifications';

describe('PWA manifest, assets, and client notification service', () => {
  const originalNotification = globalThis.Notification;
  const originalServiceWorker = navigator.serviceWorker;
  const originalPushManager = (window as Window & { PushManager?: unknown })
    .PushManager;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'Notification', {
      value: originalNotification,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: originalServiceWorker,
      configurable: true,
    });
    Object.defineProperty(window, 'PushManager', {
      value: originalPushManager,
      configurable: true,
      writable: true,
    });
    globalThis.fetch = originalFetch;
  });

  it('ships a valid installable web app manifest, service worker, and all required raster/vector icons', () => {
    const publicDir = resolve(process.cwd(), 'public');
    const manifestRaw = readFileSync(
      resolve(publicDir, 'manifest.webmanifest'),
      'utf-8',
    );
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string; purpose: string }>;
    };

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);

    for (const icon of manifest.icons) {
      const filePath = resolve(publicDir, icon.src.replace(/^\//, ''));
      expect(existsSync(filePath)).toBe(true);
    }
    expect(existsSync(resolve(publicDir, 'icons/apple-touch-icon.png'))).toBe(
      true,
    );
    expect(
      existsSync(resolve(publicDir, 'icons/notification-badge-96.png')),
    ).toBe(true);
    expect(existsSync(resolve(publicDir, 'sw.js'))).toBe(true);
  });

  it('subscribes via Web Push when the Cloudflare Worker VAPID endpoint is configured and unsubscribes cleanly', async () => {
    const unsubscribeMock = vi.fn().mockResolvedValue(true);
    const mockPushSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/mock-token',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/mock-token',
        keys: {
          p256dh:
            'BHCS9OOzrXMcor_iI8x-kBrx13vvrxjX9hoK5yGWWUQeZ-O4bYuUKZ3Xai1p20axsw-86Rm5Gs2axHl_ABUqtX4',
          auth: 'c2VjcmV0MTZieXRlc2tleQ',
        },
      }),
      unsubscribe: unsubscribeMock,
    };

    const subscribeMock = vi.fn().mockResolvedValue(mockPushSub);
    const getSubscriptionMock = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(mockPushSub);

    const mockRegistration = {
      pushManager: {
        getSubscription: getSubscriptionMock,
        subscribe: subscribeMock,
      },
      showNotification: vi.fn().mockResolvedValue(undefined),
    };

    Object.defineProperty(globalThis, 'Notification', {
      value: {
        permission: 'default',
        requestPermission: vi.fn().mockImplementation(async () => {
          (
            globalThis.Notification as unknown as { permission: string }
          ).permission = 'granted';
          return 'granted';
        }),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'PushManager', {
      value: function PushManager() {},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue(mockRegistration),
        getRegistration: vi.fn().mockResolvedValue(mockRegistration),
      },
      configurable: true,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/push/vapid-public-key')) {
        return new Response(
          JSON.stringify({
            configured: true,
            publicKey:
              'BHCS9OOzrXMcor_iI8x-kBrx13vvrxjX9hoK5yGWWUQeZ-O4bYuUKZ3Xai1p20axsw-86Rm5Gs2axHl_ABUqtX4',
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/push/subscribe')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.endsWith('/api/push/unsubscribe')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const { result, preferences } = await enableDailyReminder({
      completedDateKey: '2026-12-18',
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe('push');
    expect(preferences.enabled).toBe(true);
    expect(preferences.mode).toBe('push');
    expect(subscribeMock).toHaveBeenCalledTimes(1);

    const subscribePostCall = fetchMock.mock.calls.find(([u]) =>
      String(u).endsWith('/api/push/subscribe'),
    );
    expect(subscribePostCall).toBeDefined();

    const afterDisable = await disableDailyReminder();
    expect(afterDisable.enabled).toBe(false);
    expect(afterDisable.mode).toBeNull();
    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
    expect(
      fetchMock.mock.calls.some(([u]) =>
        String(u).endsWith('/api/push/unsubscribe'),
      ),
    ).toBe(true);
  });

  it('falls back to local browser 9:00 AM reminders when push server is unavailable and fires once at/after 9 AM', async () => {
    const showNotificationMock = vi.fn().mockResolvedValue(undefined);
    const mockRegistration = {
      showNotification: showNotificationMock,
    };

    Object.defineProperty(globalThis, 'Notification', {
      value: {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted'),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue(mockRegistration),
        getRegistration: vi.fn().mockResolvedValue(mockRegistration),
      },
      configurable: true,
    });
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 503 })) as unknown as typeof fetch;

    const { result } = await enableDailyReminder();
    expect(result.ok).toBe(true);
    expect(result.mode).toBe('local');

    const prefs = loadReminderPreferences();

    // At 08:30 local time -> should NOT notify yet
    const at830 = await maybeDeliverLocalDailyReminder({
      prefs,
      now: new Date(2026, 11, 18, 8, 30, 0),
      todayDateKey: '2026-12-18',
      isTodayCompleted: false,
    });
    expect(showNotificationMock).not.toHaveBeenCalled();
    expect(at830.lastLocalNotifiedDateKey).toBeNull();

    // At 09:05 local time -> delivers daily guess notification once!
    const at905 = await maybeDeliverLocalDailyReminder({
      prefs: at830,
      now: new Date(2026, 11, 18, 9, 5, 0),
      todayDateKey: '2026-12-18',
      isTodayCompleted: false,
    });
    expect(showNotificationMock).toHaveBeenCalledTimes(1);
    const expectedCopy = buildClientDailyNotificationCopy('2026-12-18');
    expect(showNotificationMock).toHaveBeenCalledWith(
      expectedCopy.title,
      expect.objectContaining({
        body: "Today's daily guess is available! Can you name the episode in 3 tries?",
        tag: 'twss-daily-memo-2026-12-18',
      }),
    );
    expect(at905.lastLocalNotifiedDateKey).toBe('2026-12-18');

    // Second check on same day does not re-notify
    await maybeDeliverLocalDailyReminder({
      prefs: at905,
      now: new Date(2026, 11, 18, 9, 45, 0),
      todayDateKey: '2026-12-18',
      isTodayCompleted: false,
    });
    expect(showNotificationMock).toHaveBeenCalledTimes(1);
  });

  it('detects when iOS Safari requires Home Screen installation before notifications can be enabled', () => {
    const originalStandalone = (
      navigator as Navigator & { standalone?: boolean }
    ).standalone;
    Object.defineProperty(globalThis, 'Notification', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    delete (globalThis as { Notification?: unknown }).Notification;
    Object.defineProperty(navigator, 'standalone', {
      value: false,
      configurable: true,
    });

    try {
      expect(getPushSupportStatus()).toBe('ios-install-required');
    } finally {
      if (originalStandalone === undefined) {
        delete (navigator as Navigator & { standalone?: boolean }).standalone;
      } else {
        Object.defineProperty(navigator, 'standalone', {
          value: originalStandalone,
          configurable: true,
        });
      }
    }
  });
});
