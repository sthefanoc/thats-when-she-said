const encoder = new TextEncoder();

function base64UrlEncode(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return new Uint8Array(Buffer.from(normalized + '='.repeat(padLen), 'base64'));
}

const keyPair = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);

const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
const x = base64UrlDecode(jwk.x);
const y = base64UrlDecode(jwk.y);
const uncompressedPub = new Uint8Array(65);
uncompressedPub[0] = 0x04;
uncompressedPub.set(x, 1);
uncompressedPub.set(y, 33);

const publicKey = base64UrlEncode(uncompressedPub);
const privateKey = jwk.d;

// Sanity-check signing with generated keys
const testMsg = encoder.encode('twss-vapid-self-test');
const sig = await crypto.subtle.sign(
  { name: 'ECDSA', hash: 'SHA-256' },
  keyPair.privateKey,
  testMsg,
);
const valid = await crypto.subtle.verify(
  { name: 'ECDSA', hash: 'SHA-256' },
  keyPair.publicKey,
  sig,
  testMsg,
);
if (!valid) {
  throw new Error('VAPID keypair self-test failed.');
}

console.log('Generated P-256 VAPID keypair for Web Push:\n');
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}\n`);
console.log('Configure in Cloudflare Worker secrets:');
console.log('  npx wrangler secret put VAPID_PUBLIC_KEY');
console.log('  npx wrangler secret put VAPID_PRIVATE_KEY');
