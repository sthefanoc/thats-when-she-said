import type { WebPushSubscription } from './types';

const encoder = new TextEncoder();

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  expired: boolean;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(input: string): Uint8Array {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error('Invalid base64url string.');
  }
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}

async function hkdfDeriveBytes(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  byteLength: number,
): Promise<Uint8Array> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(ikm),
    'HKDF',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(info),
    },
    baseKey,
    byteLength * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Generates a P-256 VAPID keypair encoded as URL-safe Base64 (65-byte uncompressed public key, 32-byte private scalar).
 */
export async function generateVapidKeyPair(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  if (!jwk.x || !jwk.y || !jwk.d) {
    throw new Error('Failed to export VAPID JWK components.');
  }
  const xBytes = base64UrlDecode(jwk.x);
  const yBytes = base64UrlDecode(jwk.y);
  const uncompressedPublic = concatBytes(new Uint8Array([0x04]), xBytes, yBytes);
  return {
    publicKey: base64UrlEncode(uncompressedPublic),
    privateKey: jwk.d,
  };
}

/**
 * Creates an RFC 8292 VAPID Authorization header (`vapid t=<jwt>, k=<publicKey>`).
 */
export async function createVapidAuthHeader(
  endpoint: string,
  vapid: VapidConfig,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const pubBytes = base64UrlDecode(vapid.publicKey);
  const privBytes = base64UrlDecode(vapid.privateKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('VAPID public key must be a 65-byte uncompressed P-256 point.');
  }
  if (privBytes.length !== 32) {
    throw new Error('VAPID private key must be a 32-byte P-256 scalar.');
  }

  const x = base64UrlEncode(pubBytes.subarray(1, 33));
  const y = base64UrlEncode(pubBytes.subarray(33, 65));
  const d = base64UrlEncode(privBytes);

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
      key_ops: ['sign'],
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );

  const audience = new URL(endpoint).origin;
  const headerB64 = base64UrlEncode(
    encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const payloadB64 = base64UrlEncode(
    encoder.encode(
      JSON.stringify({
        aud: audience,
        exp: nowSec + 12 * 3600,
        sub: vapid.subject,
      }),
    ),
  );

  const unsignedToken = `${headerB64}.${payloadB64}`;
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    toArrayBuffer(encoder.encode(unsignedToken)),
  );
  const signatureB64 = base64UrlEncode(new Uint8Array(signatureBuffer));

  return `vapid t=${unsignedToken}.${signatureB64}, k=${base64UrlEncode(pubBytes)}`;
}

/**
 * Encrypts a UTF-8 push payload according to RFC 8291 (`aes128gcm` content encoding).
 */
export async function encryptWebPushPayload(
  plaintext: string,
  subscription: WebPushSubscription,
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(subscription.keys.p256dh);
  const authSecret = base64UrlDecode(subscription.keys.auth);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscriber p256dh public key.');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscriber auth secret.');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );

  const asPublicBuffer = await crypto.subtle.exportKey('raw', asKeyPair.publicKey);
  const asPublicBytes = new Uint8Array(asPublicBuffer);

  const ecdhBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256,
  );
  const ecdhSecret = new Uint8Array(ecdhBits);

  const keyInfo = concatBytes(
    encoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes,
  );
  const ikm = await hkdfDeriveBytes(ecdhSecret, authSecret, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cekInfo = encoder.encode('Content-Encoding: aes128gcm\0');
  const nonceInfo = encoder.encode('Content-Encoding: nonce\0');

  const cekBytes = await hkdfDeriveBytes(ikm, salt, cekInfo, 16);
  const nonceBytes = await hkdfDeriveBytes(ikm, salt, nonceInfo, 12);

  const aesKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(cekBytes),
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );

  // Single final record delimiter (0x02) per RFC 8188 Section 2
  const paddedPlaintext = concatBytes(
    encoder.encode(plaintext),
    new Uint8Array([0x02]),
  );

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(nonceBytes),
    },
    aesKey,
    toArrayBuffer(paddedPlaintext),
  );

  // 86-byte aes128gcm header: salt (16) || rs=4096 uint32BE (4) || idlen=65 (1) || keyid (65)
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096, false);
  const idLen = new Uint8Array([asPublicBytes.length]);

  return concatBytes(
    salt,
    recordSize,
    idLen,
    asPublicBytes,
    new Uint8Array(ciphertextBuffer),
  );
}

/**
 * Encrypts and delivers a Web Push message to a browser push service endpoint.
 */
export async function sendWebPushMessage(
  subscription: WebPushSubscription,
  payloadJson: string,
  vapid: VapidConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<WebPushSendResult> {
  const [authorization, encryptedBody] = await Promise.all([
    createVapidAuthHeader(subscription.endpoint, vapid),
    encryptWebPushPayload(payloadJson, subscription),
  ]);

  const response = await fetchImpl(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '43200',
      Urgency: 'normal',
    },
    body: toArrayBuffer(encryptedBody),
  });

  return {
    ok: response.ok,
    status: response.status,
    expired: response.status === 404 || response.status === 410,
  };
}
