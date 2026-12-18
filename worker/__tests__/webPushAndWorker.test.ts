import { describe, expect, it, vi } from 'vitest';
import {
  buildDailyNotificationPayload,
  dispatchScheduledDailyNotifications,
  handleWorkerRequest,
  isTrustedPushEndpoint,
} from '../index';
import type { PushKvNamespace, WebPushSubscription, WorkerEnv } from '../types';
import {
  base64UrlDecode,
  base64UrlEncode,
  createVapidAuthHeader,
  encryptWebPushPayload,
  generateVapidKeyPair,
} from '../webPush';

function createInMemoryKv(): PushKvNamespace & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
    async list(options) {
      const prefix = options?.prefix ?? '';
      const keys = Array.from(store.keys())
        .filter((name) => name.startsWith(prefix))
        .map((name) => ({ name }));
      return {
        keys,
        list_complete: true,
      };
    },
  };
}

async function createMockSubscriber(endpoint: string): Promise<{
  subscription: WebPushSubscription;
  privateKey: CryptoKey;
  publicKeyBytes: Uint8Array;
  authSecret: Uint8Array;
}> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const rawPub = new Uint8Array(
    await crypto.subtle.exportKey('raw', keyPair.publicKey),
  );
  const authSecret = crypto.getRandomValues(new Uint8Array(16));

  return {
    subscription: {
      endpoint,
      keys: {
        p256dh: base64UrlEncode(rawPub),
        auth: base64UrlEncode(authSecret),
      },
    },
    privateKey: keyPair.privateKey,
    publicKeyBytes: rawPub,
    authSecret,
  };
}

describe('Cloudflare Worker Web Push cryptography & ~9:00 AM cron scheduler', () => {
  it('signs valid RFC 8292 ES256 VAPID Authorization headers verifiable by the VAPID public key', async () => {
    const vapid = await generateVapidKeyPair();
    const header = await createVapidAuthHeader(
      'https://fcm.googleapis.com/fcm/send/device-token-123',
      {
        ...vapid,
        subject: 'https://thatswhenshesaid.com',
      },
      1_800_000_000,
    );

    expect(header.startsWith('vapid t=')).toBe(true);
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();

    const jwt = match![1]!;
    const kParam = match![2]!;
    expect(kParam).toBe(vapid.publicKey);

    const [hB64, pB64, sB64] = jwt.split('.');
    const decodedHeader = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(hB64!)),
    ) as { typ: string; alg: string };
    const decodedPayload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(pB64!)),
    ) as { aud: string; exp: number; sub: string };

    expect(decodedHeader).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(decodedPayload).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_800_000_000 + 12 * 3600,
      sub: 'https://thatswhenshesaid.com',
    });

    const verifyKey = await crypto.subtle.importKey(
      'raw',
      base64UrlDecode(vapid.publicKey).slice().buffer,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifyKey,
      base64UrlDecode(sB64!).slice().buffer,
      new TextEncoder().encode(`${hB64}.${pB64}`).slice().buffer,
    );
    expect(valid).toBe(true);
  });

  it('encrypts push payloads per RFC 8291 aes128gcm so a subscriber can decrypt the exact JSON message', async () => {
    const subscriber = await createMockSubscriber(
      'https://web.push.apple.com/Q12345',
    );
    const payload = JSON.stringify(buildDailyNotificationPayload('2026-12-18'));

    const encrypted = await encryptWebPushPayload(
      payload,
      subscriber.subscription,
    );

    // Parse 86-byte aes128gcm binary header
    const salt = encrypted.subarray(0, 16);
    const rs = new DataView(
      encrypted.buffer,
      encrypted.byteOffset + 16,
      4,
    ).getUint32(0, false);
    const idLen = encrypted[20];
    expect(rs).toBe(4096);
    expect(idLen).toBe(65);

    const asPublicBytes = encrypted.subarray(21, 86);
    const ciphertext = encrypted.subarray(86);

    // Subscriber-side RFC 8291 decryption
    const asPublicKey = await crypto.subtle.importKey(
      'raw',
      asPublicBytes.slice().buffer,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const sharedSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: asPublicKey },
        subscriber.privateKey,
        256,
      ),
    );

    const encoder = new TextEncoder();
    const keyInfo = new Uint8Array(14 + 65 + 65);
    keyInfo.set(encoder.encode('WebPush: info\0'), 0);
    keyInfo.set(subscriber.publicKeyBytes, 14);
    keyInfo.set(asPublicBytes, 79);

    const hkdfShared = await crypto.subtle.importKey(
      'raw',
      sharedSecret.slice().buffer,
      'HKDF',
      false,
      ['deriveBits'],
    );
    const ikm = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: subscriber.authSecret.slice().buffer,
          info: keyInfo.slice().buffer,
        },
        hkdfShared,
        256,
      ),
    );

    const hkdfIkm = await crypto.subtle.importKey(
      'raw',
      ikm.slice().buffer,
      'HKDF',
      false,
      ['deriveBits'],
    );
    const cek = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: salt.slice().buffer,
          info: encoder.encode('Content-Encoding: aes128gcm\0').slice().buffer,
        },
        hkdfIkm,
        128,
      ),
    );
    const nonce = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: salt.slice().buffer,
          info: encoder.encode('Content-Encoding: nonce\0').slice().buffer,
        },
        hkdfIkm,
        96,
      ),
    );

    const aesKey = await crypto.subtle.importKey(
      'raw',
      cek.slice().buffer,
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    );
    const decryptedPadded = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce.slice().buffer },
        aesKey,
        ciphertext.slice().buffer,
      ),
    );

    // Strip final record padding delimiter 0x02
    expect(decryptedPadded[decryptedPadded.length - 1]).toBe(0x02);
    const plaintext = new TextDecoder().decode(
      decryptedPadded.subarray(0, decryptedPadded.length - 1),
    );
    expect(JSON.parse(plaintext)).toEqual({
      title: "That's When She Said · Memo #352",
      body: "Today's daily guess is available! Can you name the episode in 3 tries?",
      tag: 'twss-daily-memo-2026-12-18',
      url: '/',
      dateKey: '2026-12-18',
      puzzleNumber: 352,
    });
  });

  it('strictly allowlists trusted browser push service domains to prevent SSRF', () => {
    expect(
      isTrustedPushEndpoint('https://fcm.googleapis.com/fcm/send/token-1'),
    ).toBe(true);
    expect(
      isTrustedPushEndpoint('https://web.push.apple.com/Qabcd1234'),
    ).toBe(true);
    expect(
      isTrustedPushEndpoint(
        'https://updates.push.services.mozilla.com/wpush/v2/abc',
      ),
    ).toBe(true);
    expect(
      isTrustedPushEndpoint('https://wns2-bn3p.notify.windows.com/w/?token=1'),
    ).toBe(true);

    expect(
      isTrustedPushEndpoint('http://fcm.googleapis.com/fcm/send/token-1'),
    ).toBe(false);
    expect(
      isTrustedPushEndpoint('https://fcm.googleapis.com:8443/fcm/send/token-1'),
    ).toBe(false);
    expect(isTrustedPushEndpoint('https://localhost/push')).toBe(false);
    expect(isTrustedPushEndpoint('https://attacker.example.com/hook')).toBe(
      false,
    );
  });

  it('dispatches ~9:00 AM notifications per subscriber timezone, deduplicates per day, respects completedDateKey, and prunes 410 Gone endpoints', async () => {
    const vapid = await generateVapidKeyPair();
    const kv = createInMemoryKv();
    const env: WorkerEnv = {
      PUSH_SUBSCRIPTIONS: kv,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: 'https://thatswhenshesaid.com',
    };

    const saoPauloSub = await createMockSubscriber(
      'https://fcm.googleapis.com/fcm/send/sao-paulo-user',
    );
    const newYorkSub = await createMockSubscriber(
      'https://web.push.apple.com/new-york-user',
    );
    const alreadyPlayedSub = await createMockSubscriber(
      'https://fcm.googleapis.com/fcm/send/already-played-today',
    );
    const expiredSub = await createMockSubscriber(
      'https://updates.push.services.mozilla.com/wpush/v2/expired-user',
    );

    // Verify public key route
    const keyRes = await handleWorkerRequest(
      new Request('https://thatswhenshesaid.com/api/push/vapid-public-key'),
      env,
    );
    expect(keyRes.status).toBe(200);
    expect(await keyRes.json()).toEqual({
      configured: true,
      publicKey: vapid.publicKey,
    });

    // Subscribe all 4 users via HTTP API
    for (const entry of [
      { sub: saoPauloSub.subscription, timeZone: 'America/Sao_Paulo' },
      { sub: newYorkSub.subscription, timeZone: 'America/New_York' },
      {
        sub: alreadyPlayedSub.subscription,
        timeZone: 'America/Sao_Paulo',
        completedDateKey: '2026-12-18',
      },
      { sub: expiredSub.subscription, timeZone: 'America/Sao_Paulo' },
    ]) {
      const res = await handleWorkerRequest(
        new Request('https://thatswhenshesaid.com/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: entry.sub,
            timeZone: entry.timeZone,
            completedDateKey: entry.completedDateKey,
          }),
        }),
        env,
      );
      expect(res.status).toBe(200);
    }
    expect(kv.store.size).toBe(4);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('expired-user')) {
        return new Response('Gone', { status: 410 });
      }
      return new Response(null, { status: 201 });
    });

    // Tick 1: 2026-12-18T12:05:00Z -> 09:05 in Sao Paulo (UTC-3), 07:05 in New York (UTC-5)
    const tick1 = await dispatchScheduledDailyNotifications(
      env,
      new Date('2026-12-18T12:05:00Z'),
      fetchMock as unknown as typeof fetch,
    );
    // saoPauloSub sent (1), expiredSub pruned (1), alreadyPlayedSub skipped, newYorkSub not 9 AM yet
    expect(tick1).toEqual({
      checked: 4,
      sent: 1,
      removedExpired: 1,
      failed: 0,
    });
    expect(kv.store.size).toBe(3);

    // Tick 2: 2026-12-18T12:35:00Z -> still 09:35 in Sao Paulo, must NOT duplicate
    const tick2 = await dispatchScheduledDailyNotifications(
      env,
      new Date('2026-12-18T12:35:00Z'),
      fetchMock as unknown as typeof fetch,
    );
    expect(tick2).toEqual({
      checked: 3,
      sent: 0,
      removedExpired: 0,
      failed: 0,
    });

    // Tick 3: 2026-12-18T14:05:00Z -> 09:05 in New York (EST UTC-5) -> sends to newYorkSub!
    const tick3 = await dispatchScheduledDailyNotifications(
      env,
      new Date('2026-12-18T14:05:00Z'),
      fetchMock as unknown as typeof fetch,
    );
    expect(tick3).toEqual({
      checked: 3,
      sent: 1,
      removedExpired: 0,
      failed: 0,
    });

    // Unsubscribe removes the record immediately from KV
    const unsubRes = await handleWorkerRequest(
      new Request('https://thatswhenshesaid.com/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: saoPauloSub.subscription.endpoint }),
      }),
      env,
    );
    expect(unsubRes.status).toBe(200);
    expect(kv.store.size).toBe(2);

    // Rejects oversized JSON payloads (> 16 KB) with 413
    const oversizedRes = await handleWorkerRequest(
      new Request('https://thatswhenshesaid.com/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ padding: 'x'.repeat(20_000) }),
      }),
      env,
    );
    expect(oversizedRes.status).toBe(413);
  });

  it('delegates static asset requests to ASSETS binding with SPA index.html fallback for HTML navigations', async () => {
    const assetsFetch = vi.fn(async (req: Request) => {
      const pathname = new URL(req.url).pathname;
      if (pathname === '/index.html') {
        return new Response('<!doctype html><title>TWSS</title>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response('Not Found', { status: 404 });
    });

    const res = await handleWorkerRequest(
      new Request('https://thatswhenshesaid.com/archive', {
        method: 'GET',
        headers: { Accept: 'text/html,application/xhtml+xml' },
      }),
      { ASSETS: { fetch: assetsFetch } },
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('TWSS');
    expect(assetsFetch).toHaveBeenCalledTimes(2);
  });
});
