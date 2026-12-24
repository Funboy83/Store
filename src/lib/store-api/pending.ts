import { createHash, randomBytes } from 'crypto';
import { doc, runTransaction, setDoc, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ApiError, dataDoc } from './data';

// A previewed change waits here until it is confirmed. Each one can be used once, so a repeated
// confirm can never record the same payment or sale twice.

const COLLECTION = 'api_pending';
const MINUTES = 30;

export type Pending = { action: string; input: unknown; seen: string };

/** Fingerprint of a preview, to notice when the store changed between the preview and the confirm. */
export const fingerprint = (preview: unknown) => createHash('sha256').update(JSON.stringify(preview)).digest('hex');

export async function holdChange(change: Pending): Promise<string> {
  const id = randomBytes(6).toString('hex');
  await setDoc(doc(dataDoc(), `${COLLECTION}/${id}`), {
    action: change.action,
    input: JSON.stringify(change.input),
    seen: change.seen,
    expiresAt: Timestamp.fromMillis(Date.now() + MINUTES * 60_000),
  });
  return id;
}

export async function takeChange(id: string): Promise<Pending> {
  if (!/^[0-9a-f]{12}$/.test(id)) throw new ApiError('Unknown confirm code.');
  const ref = doc(dataDoc(), `${COLLECTION}/${id}`);
  const data = await runTransaction(db, async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return null;
    transaction.delete(ref);
    return snap.data();
  });
  if (!data) throw new ApiError('This confirm code was already used or never existed. Check whether the change was saved before previewing it again.');
  if (data.expiresAt.toMillis() < Date.now()) throw new ApiError('This preview is too old. Preview the change again.');
  return { action: data.action, input: JSON.parse(data.input), seen: data.seen };
}
