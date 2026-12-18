import { getPuzzleNumberForDate } from './dateUtils';

export const REMINDER_PREFS_STORAGE_KEY = 'twss.reminderPrefs.v1';
export const DEFAULT_REMINDER_HOUR = 9;

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type ReminderDeliveryMode = 'push' | 'local';

export interface ReminderPreferences {
  enabled: boolean;
  mode: ReminderDeliveryMode | null;
  timeZone: string;
  preferredHour: number;
  lastLocalNotifiedDateKey: string | null;
  postGamePromptDismissed: boolean;
}

export type PushSupportStatus =
  | 'supported'
  | 'ios-install-required'
  | 'unsupported';

export interface EnableReminderResult {
  ok: boolean;
  mode?: ReminderDeliveryMode;
  reason?: 'ios-install-required' | 'denied' | 'unsupported' | 'error';
  message: string;
}

function getPushApiBaseUrl(): string {
  const configured = import.meta.env.VITE_PUSH_API_BASE_URL as string | undefined;
  return configured ? configured.replace(/\/+$/, '') : '';
}

export function getDetectedTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function createDefaultReminderPreferences(): ReminderPreferences {
  return {
    enabled: false,
    mode: null,
    timeZone: getDetectedTimeZone(),
    preferredHour: DEFAULT_REMINDER_HOUR,
    lastLocalNotifiedDateKey: null,
    postGamePromptDismissed: false,
  };
}

export function loadReminderPreferences(): ReminderPreferences {
  const base = createDefaultReminderPreferences();
  try {
    const raw = window.localStorage.getItem(REMINDER_PREFS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<ReminderPreferences>;
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      enabled: Boolean(parsed.enabled),
      mode:
        parsed.mode === 'push' || parsed.mode === 'local' ? parsed.mode : null,
      timeZone:
        typeof parsed.timeZone === 'string' && parsed.timeZone.length > 0
          ? parsed.timeZone
          : base.timeZone,
      preferredHour:
        typeof parsed.preferredHour === 'number' &&
        Number.isInteger(parsed.preferredHour) &&
        parsed.preferredHour >= 0 &&
        parsed.preferredHour <= 23
          ? parsed.preferredHour
          : DEFAULT_REMINDER_HOUR,
      lastLocalNotifiedDateKey:
        typeof parsed.lastLocalNotifiedDateKey === 'string'
          ? parsed.lastLocalNotifiedDateKey
          : null,
      postGamePromptDismissed: Boolean(parsed.postGamePromptDismissed),
    };
  } catch {
    return base;
  }
}

export function saveReminderPreferences(prefs: ReminderPreferences): void {
  try {
    window.localStorage.setItem(
      REMINDER_PREFS_STORAGE_KEY,
      JSON.stringify(prefs),
    );
  } catch {
    // Ignore private mode / storage quota errors gracefully
  }
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia('(display-mode: minimal-ui)').matches) return true;
  }
  return false;
}

export function isIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (typeof nav.standalone === 'boolean') return true;
  return /iPad|iPhone|iPod/i.test(nav.userAgent ?? '');
}

export function getPushSupportStatus(): PushSupportStatus {
  if (typeof window === 'undefined') return 'unsupported';
  const hasNotificationApi = 'Notification' in window;
  if (!hasNotificationApi) {
    if (isIosDevice() && !isRunningStandalone()) {
      return 'ios-install-required';
    }
    return 'unsupported';
  }
  if (
    isIosDevice() &&
    !isRunningStandalone() &&
    !('PushManager' in window)
  ) {
    return 'ios-install-required';
  }
  return 'supported';
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function urlBase64ToUint8Array(
  base64UrlString: string,
): Uint8Array<ArrayBuffer> {
  const normalized = base64UrlString.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const rawData = window.atob(normalized + padding);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) return existing;
    return await registerAppServiceWorker();
  } catch {
    return null;
  }
}

async function fetchVapidPublicKey(): Promise<string | null> {
  const envKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();
  const apiBase = getPushApiBaseUrl();

  try {
    const response = await fetch(`${apiBase}/api/push/vapid-public-key`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (response.ok) {
      const data = (await response.json()) as {
        configured?: boolean;
        publicKey?: string;
      };
      if (data.configured && typeof data.publicKey === 'string' && data.publicKey.trim()) {
        return data.publicKey.trim();
      }
    }
  } catch {
    // Fall back to build-time VITE_VAPID_PUBLIC_KEY if provided, or null for local mode
  }

  return envKey || null;
}

export function buildClientDailyNotificationCopy(dateKey: string): {
  title: string;
  body: string;
  tag: string;
} {
  const puzzleNumber = getPuzzleNumberForDate(dateKey);
  return {
    title: `That's When She Said · Memo #${String(puzzleNumber).padStart(3, '0')}`,
    body: "Today's daily guess is available! Can you name the episode in 3 tries?",
    tag: `twss-daily-memo-${dateKey}`,
  };
}

export async function showDailyBrowserNotification(options: {
  title: string;
  body: string;
  tag: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const registration = await getActiveServiceWorkerRegistration();
  if (registration && typeof registration.showNotification === 'function') {
    try {
      await registration.showNotification(options.title, {
        body: options.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/notification-badge-96.png',
        tag: options.tag,
        data: { url: '/' },
      });
      return true;
    } catch {
      // Fall back to window Notification constructor below
    }
  }

  try {
    new Notification(options.title, {
      body: options.body,
      icon: '/icons/icon-192.png',
      tag: options.tag,
    });
    return true;
  } catch {
    return false;
  }
}

export async function enableDailyReminder(options?: {
  completedDateKey?: string;
}): Promise<{
  result: EnableReminderResult;
  preferences: ReminderPreferences;
}> {
  const currentPrefs = loadReminderPreferences();
  const support = getPushSupportStatus();

  if (support === 'ios-install-required') {
    return {
      result: {
        ok: false,
        reason: 'ios-install-required',
        message:
          'Install this app to your Home Screen first (Share → Add to Home Screen) to unlock 9:00 AM daily notifications on iPhone and iPad.',
      },
      preferences: currentPrefs,
    };
  }

  if (support === 'unsupported' || !('Notification' in window)) {
    return {
      result: {
        ok: false,
        reason: 'unsupported',
        message: 'Browser notifications are not supported in this environment.',
      },
      preferences: currentPrefs,
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== 'granted') {
    const disabledPrefs: ReminderPreferences = {
      ...currentPrefs,
      enabled: false,
      mode: null,
    };
    saveReminderPreferences(disabledPrefs);
    return {
      result: {
        ok: false,
        reason: 'denied',
        message:
          'Notifications are blocked for this site. Allow notifications in your browser settings to get 9:00 AM daily memo reminders.',
      },
      preferences: disabledPrefs,
    };
  }

  const timeZone = getDetectedTimeZone();
  const apiBase = getPushApiBaseUrl();

  // Attempt full background Web Push subscription via Cloudflare Worker + PushManager
  if ('PushManager' in window && 'serviceWorker' in navigator) {
    const [registration, vapidPublicKey] = await Promise.all([
      getActiveServiceWorkerRegistration(),
      fetchVapidPublicKey(),
    ]);

    if (registration?.pushManager && vapidPublicKey) {
      try {
        const existingSub = await registration.pushManager.getSubscription();
        const subscription =
          existingSub ??
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          }));

        const subJson =
          typeof subscription.toJSON === 'function'
            ? subscription.toJSON()
            : (JSON.parse(JSON.stringify(subscription)) as PushSubscriptionJSON);

        const response = await fetch(`${apiBase}/api/push/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: subJson,
            timeZone,
            preferredHour: DEFAULT_REMINDER_HOUR,
            completedDateKey: options?.completedDateKey,
          }),
        });

        if (response.ok) {
          const pushPrefs: ReminderPreferences = {
            ...currentPrefs,
            enabled: true,
            mode: 'push',
            timeZone,
            preferredHour: DEFAULT_REMINDER_HOUR,
            lastLocalNotifiedDateKey:
              options?.completedDateKey ?? currentPrefs.lastLocalNotifiedDateKey,
          };
          saveReminderPreferences(pushPrefs);
          return {
            result: {
              ok: true,
              mode: 'push',
              message: `9:00 AM daily reminders enabled (${timeZone}) — notifications arrive even when the app is closed.`,
            },
            preferences: pushPrefs,
          };
        }
      } catch {
        // Fall back gracefully to local browser reminder mode if push endpoint is offline
      }
    }
  }

  // Fallback: local browser reminder mode (fires around 9 AM when browser/app is open)
  const localPrefs: ReminderPreferences = {
    ...currentPrefs,
    enabled: true,
    mode: 'local',
    timeZone,
    preferredHour: DEFAULT_REMINDER_HOUR,
    lastLocalNotifiedDateKey:
      options?.completedDateKey ?? currentPrefs.lastLocalNotifiedDateKey,
  };
  saveReminderPreferences(localPrefs);

  return {
    result: {
      ok: true,
      mode: 'local',
      message: `9:00 AM daily reminders enabled for this browser (${timeZone}).`,
    },
    preferences: localPrefs,
  };
}

export async function disableDailyReminder(): Promise<ReminderPreferences> {
  const currentPrefs = loadReminderPreferences();
  const apiBase = getPushApiBaseUrl();

  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const existingSub = await registration?.pushManager?.getSubscription();
      if (existingSub) {
        const endpoint = existingSub.endpoint;
        await Promise.allSettled([
          fetch(`${apiBase}/api/push/unsubscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          }),
          existingSub.unsubscribe(),
        ]);
      }
    } catch {
      // Ignore cleanup errors when offline
    }
  }

  const nextPrefs: ReminderPreferences = {
    ...currentPrefs,
    enabled: false,
    mode: null,
  };
  saveReminderPreferences(nextPrefs);
  return nextPrefs;
}

export async function syncReminderSubscriptionState(): Promise<ReminderPreferences> {
  const prefs = loadReminderPreferences();
  if (!prefs.enabled) return prefs;

  const permission = getNotificationPermission();
  if (permission === 'denied' || permission === 'unsupported') {
    const disabled: ReminderPreferences = {
      ...prefs,
      enabled: false,
      mode: null,
    };
    saveReminderPreferences(disabled);
    return disabled;
  }

  const currentTimeZone = getDetectedTimeZone();
  if (
    prefs.mode === 'push' &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator
  ) {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const existingSub = await registration?.pushManager?.getSubscription();
      if (!existingSub) {
        const downgraded: ReminderPreferences = {
          ...prefs,
          mode: 'local',
          timeZone: currentTimeZone,
        };
        saveReminderPreferences(downgraded);
        return downgraded;
      }
      if (currentTimeZone !== prefs.timeZone) {
        const apiBase = getPushApiBaseUrl();
        const subJson =
          typeof existingSub.toJSON === 'function'
            ? existingSub.toJSON()
            : (JSON.parse(JSON.stringify(existingSub)) as PushSubscriptionJSON);
        const res = await fetch(`${apiBase}/api/push/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: subJson,
            timeZone: currentTimeZone,
            preferredHour: prefs.preferredHour,
          }),
        });
        if (res.ok) {
          const updated: ReminderPreferences = {
            ...prefs,
            timeZone: currentTimeZone,
          };
          saveReminderPreferences(updated);
          return updated;
        }
      }
    } catch {
      // Keep existing saved timezone until next online visit
    }
  }

  return prefs;
}

export async function maybeDeliverLocalDailyReminder(options: {
  prefs: ReminderPreferences;
  now?: Date;
  todayDateKey: string;
  isTodayCompleted: boolean;
}): Promise<ReminderPreferences> {
  const { prefs, now = new Date(), todayDateKey, isTodayCompleted } = options;
  if (!prefs.enabled || prefs.mode !== 'local') return prefs;
  if (getNotificationPermission() !== 'granted') return prefs;
  if (prefs.lastLocalNotifiedDateKey === todayDateKey) return prefs;

  if (isTodayCompleted) {
    const marked: ReminderPreferences = {
      ...prefs,
      lastLocalNotifiedDateKey: todayDateKey,
    };
    saveReminderPreferences(marked);
    return marked;
  }

  if (now.getHours() < prefs.preferredHour) {
    return prefs;
  }

  const copy = buildClientDailyNotificationCopy(todayDateKey);
  const delivered = await showDailyBrowserNotification(copy);
  if (!delivered) return prefs;

  const updated: ReminderPreferences = {
    ...prefs,
    lastLocalNotifiedDateKey: todayDateKey,
  };
  saveReminderPreferences(updated);
  return updated;
}
