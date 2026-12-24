import { createHash, timingSafeEqual } from 'crypto';

export const MIN_KEY_LENGTH = 24;

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Checks the `Authorization: Bearer <key>` header against STORE_API_KEY. The API stays shut until a long enough key is set. */
export function checkApiKey(header: string | null): 'ok' | 'not-set-up' | 'denied' {
  const key = (process.env.STORE_API_KEY || '').trim();
  if (key.length < MIN_KEY_LENGTH) return 'not-set-up';
  const sent = /^Bearer\s+(.+)$/i.exec(header || '')?.[1]?.trim();
  // Compare digests so the time taken says nothing about the key
  return sent && timingSafeEqual(digest(sent), digest(key)) ? 'ok' : 'denied';
}
