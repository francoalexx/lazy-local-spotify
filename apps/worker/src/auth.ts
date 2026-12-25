const encoder = new TextEncoder();

export async function isAdmin(token: string, adminKey: string | undefined) {
  if (!token || !adminKey) return false;
  // Let Web Crypto compare fixed-size MACs in constant time in both runtimes.
  const key = await crypto.subtle.importKey(
    'raw',
    crypto.getRandomValues(new Uint8Array(32)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  const expected = await crypto.subtle.sign('HMAC', key, encoder.encode(adminKey));
  return crypto.subtle.verify('HMAC', key, expected, encoder.encode(token));
}

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=$/, '');
}

export async function tokenHash(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
