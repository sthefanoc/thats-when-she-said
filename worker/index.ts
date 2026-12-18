import {
  EPOCH_DATE_KEY,
  diffCalendarDays,
  getPuzzleNumberForDate,
  isValidDateKey,
} from '../src/lib/dateUtils';
import type {
  PushNotificationPayload,
  ScheduledController,
  StoredSubscriptionRecord,
  WebPushSubscription,
  WorkerEnv,
  WorkerExecutionContext,
} from './types';
import {
  base64UrlDecode,
  sendWebPushMessage,
  type VapidConfig,
} from './webPush';

const DEFAULT_REMINDER_HOUR = 9;
const DEFAULT_VAPID_SUBJECT = 'https://thatswhenshesaid.com';
const SUBSCRIPTION_PREFIX = 'sub:';
const MAX_JSON_BODY_BYTES = 16_384;
const DISPATCH_BATCH_SIZE = 16;

const TRUSTED_PUSH_HOST_SUFFIXES = [
  '.googleapis.com',
  '.google.com',
  '.push.apple.com',
  '.push.services.mozilla.com',
  '.mozaws.net',
  '.notify.windows.com',
];

export function isTrustedPushEndpoint(rawEndpoint: string): boolean {
  try {
    const parsed = new URL(rawEndpoint);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port !== '' && parsed.port !== '443') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase();
    return TRUSTED_PUSH_HOST_SUFFIXES.some(
      (suffix) => host.endsWith(suffix) && host.length > suffix.length,
    );
  } catch {
    return false;
  }
}

export function isValidIanaTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== 'string' || timeZone.length > 100) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function validatePushSubscription(
  candidate: unknown,
): WebPushSubscription | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const sub = candidate as Partial<WebPushSubscription>;
  if (typeof sub.endpoint !== 'string' || !isTrustedPushEndpoint(sub.endpoint)) {
    return null;
  }
  if (!sub.keys || typeof sub.keys !== 'object') return null;
  const { p256dh, auth } = sub.keys;
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;

  try {
    const pubBytes = base64UrlDecode(p256dh);
    const authBytes = base64UrlDecode(auth);
    if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) return null;
    if (authBytes.length !== 16) return null;
  } catch {
    return null;
  }

  return {
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
  };
}

export async function getSubscriptionStorageKey(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(endpoint),
  );
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return `${SUBSCRIPTION_PREFIX}${hex}`;
}

export function getSubscriberLocalTime(
  now: Date,
  timeZone: string,
): { dateKey: string; hour: number } {
  const safeTimeZone = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';

  const year = lookup('year');
  const month = lookup('month');
  const day = lookup('day');
  const rawHour = Number(lookup('hour'));
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;

  return {
    dateKey: `${year}-${month}-${day}`,
    hour,
  };
}

export function buildDailyNotificationPayload(
  dateKey: string,
): PushNotificationPayload {
  const puzzleNumber = getPuzzleNumberForDate(dateKey);
  return {
    title: `That's When She Said · Memo #${String(puzzleNumber).padStart(3, '0')}`,
    body: "Today's daily guess is available! Can you name the episode in 3 tries?",
    tag: `twss-daily-memo-${dateKey}`,
    url: '/',
    dateKey,
    puzzleNumber,
  };
}

function resolveVapidConfig(env: WorkerEnv): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT,
  };
}

function buildCorsHeaders(request: Request, env: WorkerEnv): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) return {};

  const requestOrigin = new URL(request.url).origin;
  const allowedList = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (origin === requestOrigin || allowedList.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
  }
  return {};
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function readBoundedJsonBody<T>(
  request: Request,
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Request payload too large.',
    };
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body.' };
  }

  if (new TextEncoder().encode(rawText).byteLength > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Request payload too large.',
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as T };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

export interface DispatchSummary {
  checked: number;
  sent: number;
  removedExpired: number;
  failed: number;
}

/**
 * Evaluates all stored Web Push subscriptions and sends the daily memo notification
 * to subscribers whose local clock is currently in their ~9:00 AM window (09:00–09:59)
 * and who have not yet received today's notification.
 */
export async function dispatchScheduledDailyNotifications(
  env: WorkerEnv,
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<DispatchSummary> {
  const summary: DispatchSummary = {
    checked: 0,
    sent: 0,
    removedExpired: 0,
    failed: 0,
  };

  const kv = env.PUSH_SUBSCRIPTIONS;
  const vapid = resolveVapidConfig(env);
  if (!kv || !vapid) {
    return summary;
  }

  let cursor: string | undefined;
  do {
    const page = await kv.list({
      prefix: SUBSCRIPTION_PREFIX,
      cursor,
    });

    for (let i = 0; i < page.keys.length; i += DISPATCH_BATCH_SIZE) {
      const batch = page.keys.slice(i, i + DISPATCH_BATCH_SIZE);
      await Promise.all(
        batch.map(async (keyEntry) => {
          summary.checked += 1;
          const rawRecord = await kv.get(keyEntry.name);
          if (!rawRecord) return;

          let record: StoredSubscriptionRecord;
          try {
            record = JSON.parse(rawRecord) as StoredSubscriptionRecord;
          } catch {
            await kv.delete(keyEntry.name);
            return;
          }

          const validSub = validatePushSubscription(record.subscription);
          if (!validSub) {
            await kv.delete(keyEntry.name);
            return;
          }

          const targetHour =
            Number.isInteger(record.preferredHour) &&
            record.preferredHour >= 0 &&
            record.preferredHour <= 23
              ? record.preferredHour
              : DEFAULT_REMINDER_HOUR;

          const { dateKey: localDateKey, hour: localHour } =
            getSubscriberLocalTime(now, record.timeZone);

          if (localHour !== targetHour) return;
          if (record.lastNotifiedDateKey === localDateKey) return;
          if (diffCalendarDays(EPOCH_DATE_KEY, localDateKey) < 0) return;

          const payload = buildDailyNotificationPayload(localDateKey);

          try {
            const result = await sendWebPushMessage(
              validSub,
              JSON.stringify(payload),
              vapid,
              fetchImpl,
            );

            if (result.expired) {
              await kv.delete(keyEntry.name);
              summary.removedExpired += 1;
            } else if (result.ok) {
              const updatedRecord: StoredSubscriptionRecord = {
                ...record,
                subscription: validSub,
                lastNotifiedDateKey: localDateKey,
                updatedAt: now.toISOString(),
              };
              await kv.put(keyEntry.name, JSON.stringify(updatedRecord));
              summary.sent += 1;
            } else {
              summary.failed += 1;
            }
          } catch {
            summary.failed += 1;
          }
        }),
      );
    }

    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

  return summary;
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv,
): Promise<Response> {
  const url = new URL(request.url);

  if (!url.pathname.startsWith('/api/push/')) {
    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      const acceptHeader = request.headers.get('Accept') ?? '';
      if (
        assetResponse.status === 404 &&
        request.method === 'GET' &&
        acceptHeader.includes('text/html')
      ) {
        return env.ASSETS.fetch(
          new Request(new URL('/index.html', request.url).toString(), {
            method: 'GET',
            headers: request.headers,
          }),
        );
      }
      return assetResponse;
    }
    return new Response('Not Found', { status: 404 });
  }

  const corsHeaders = buildCorsHeaders(request, env);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  const vapid = resolveVapidConfig(env);
  const kv = env.PUSH_SUBSCRIPTIONS;

  if (url.pathname === '/api/push/vapid-public-key' && request.method === 'GET') {
    if (!vapid || !kv) {
      return jsonResponse(
        {
          configured: false,
          error: 'Web Push worker secrets or KV namespace are not configured yet.',
        },
        503,
        corsHeaders,
      );
    }

    return jsonResponse(
      {
        configured: true,
        publicKey: vapid.publicKey,
      },
      200,
      corsHeaders,
    );
  }

  if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
    if (!vapid || !kv) {
      return jsonResponse(
        { error: 'Web Push storage is not configured on this environment.' },
        503,
        corsHeaders,
      );
    }

    const parsedBody = await readBoundedJsonBody<{
      subscription?: unknown;
      timeZone?: unknown;
      preferredHour?: unknown;
      completedDateKey?: unknown;
    }>(request);
    if (!parsedBody.ok) {
      return jsonResponse(
        { error: parsedBody.error },
        parsedBody.status,
        corsHeaders,
      );
    }
    const body = parsedBody.data;

    const subscription = validatePushSubscription(body.subscription);
    if (!subscription) {
      return jsonResponse(
        { error: 'Invalid or untrusted Web Push subscription payload.' },
        400,
        corsHeaders,
      );
    }

    const timeZone =
      typeof body.timeZone === 'string' && isValidIanaTimeZone(body.timeZone)
        ? body.timeZone
        : 'UTC';

    const preferredHour =
      typeof body.preferredHour === 'number' &&
      Number.isInteger(body.preferredHour) &&
      body.preferredHour >= 0 &&
      body.preferredHour <= 23
        ? body.preferredHour
        : DEFAULT_REMINDER_HOUR;

    const storageKey = await getSubscriptionStorageKey(subscription.endpoint);
    let existingLastNotified: string | null = null;

    const existingRaw = await kv.get(storageKey);
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw) as Partial<StoredSubscriptionRecord>;
        if (typeof existing.lastNotifiedDateKey === 'string') {
          existingLastNotified = existing.lastNotifiedDateKey;
        }
      } catch {
        // Overwrite malformed record
      }
    }

    const completedDateKey =
      typeof body.completedDateKey === 'string' && isValidDateKey(body.completedDateKey)
        ? body.completedDateKey
        : null;

    const lastNotifiedDateKey =
      completedDateKey &&
      (!existingLastNotified ||
        diffCalendarDays(existingLastNotified, completedDateKey) > 0)
        ? completedDateKey
        : existingLastNotified;

    const record: StoredSubscriptionRecord = {
      subscription,
      timeZone,
      preferredHour,
      lastNotifiedDateKey,
      updatedAt: new Date().toISOString(),
    };

    await kv.put(storageKey, JSON.stringify(record));

    return jsonResponse(
      {
        ok: true,
        timeZone,
        preferredHour,
      },
      200,
      corsHeaders,
    );
  }

  if (url.pathname === '/api/push/unsubscribe' && request.method === 'POST') {
    if (!kv) {
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    const parsedBody = await readBoundedJsonBody<{ endpoint?: unknown }>(request);
    if (!parsedBody.ok) {
      return jsonResponse(
        { error: parsedBody.error },
        parsedBody.status,
        corsHeaders,
      );
    }
    const body = parsedBody.data;

    if (typeof body.endpoint !== 'string' || !isTrustedPushEndpoint(body.endpoint)) {
      return jsonResponse({ error: 'Invalid subscription endpoint.' }, 400, corsHeaders);
    }

    const storageKey = await getSubscriptionStorageKey(body.endpoint);
    await kv.delete(storageKey);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  return jsonResponse({ error: 'Route not found.' }, 404, corsHeaders);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleWorkerRequest(request, env);
  },

  async scheduled(
    controller: ScheduledController,
    env: WorkerEnv,
    ctx: WorkerExecutionContext,
  ): Promise<void> {
    const now = new Date(controller.scheduledTime || Date.now());
    ctx.waitUntil(dispatchScheduledDailyNotifications(env, now));
  },
};
