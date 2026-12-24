import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { checkApiKey, MIN_KEY_LENGTH } from '@/lib/store-api/auth';
import { changes } from '@/lib/store-api/changes';
import { ApiError } from '@/lib/store-api/data';
import { lookups } from '@/lib/store-api/lookups';
import { fingerprint, holdChange, takeChange } from '@/lib/store-api/pending';

// Private API that lets Claude run the store. See docs/store-api.md.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const has = <T extends object>(actions: T, name: unknown): name is keyof T => typeof name === 'string' && Object.hasOwn(actions, name);

function refuse(request: NextRequest) {
  const access = checkApiKey(request.headers.get('authorization'));
  if (access === 'not-set-up') return reply({ error: `STORE_API_KEY is not set (at least ${MIN_KEY_LENGTH} characters).` }, 503);
  if (access === 'denied') return reply({ error: 'Wrong or missing key.' }, 401);
  return null;
}

export async function GET(request: NextRequest) {
  const refused = refuse(request);
  if (refused) return refused;
  const help = (actions: Record<string, { help: string }>) => Object.fromEntries(Object.entries(actions).map(([name, a]) => [name, a.help]));
  return reply({
    use: 'POST {"action": name, ...fields}. A change only returns a preview and a confirm code. Show the preview to the owner, and after they say yes POST {"confirm": code}.',
    lookups: help(lookups),
    changes: help(changes),
  });
}

export async function POST(request: NextRequest) {
  const refused = refuse(request);
  if (refused) return refused;
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('Send a JSON object.');

    if ('confirm' in body) {
      const pending = await takeChange(String(body.confirm));
      if (!has(changes, pending.action)) throw new ApiError('Unknown change.');
      const { preview, save } = await planChange(pending.action, pending.input);
      if (fingerprint(preview) !== pending.seen) {
        throw new ApiError('The store changed since the preview, so nothing was saved. Preview it again and ask the owner again.');
      }
      return reply({ saved: await save() });
    }

    const { action, ...input } = body;
    if (has(lookups, action)) {
      const { schema, run } = lookups[action] as { schema: any; run: (input: any) => Promise<unknown> };
      return reply(await run(schema.parse(input)));
    }
    if (has(changes, action)) {
      const { preview } = await planChange(action, input);
      const confirm = await holdChange({ action, input, seen: fingerprint(preview) });
      return reply({ preview, confirm, note: 'Not saved yet.' });
    }
    throw new ApiError(`Unknown action. Use one of: ${[...Object.keys(lookups), ...Object.keys(changes)].join(', ')}`);
  } catch (error) {
    if (error instanceof ZodError) {
      return reply({ error: error.issues.map(i => [i.path.join('.'), i.message].filter(Boolean).join(': ')).join('; ') }, 400);
    }
    if (error instanceof ApiError) return reply({ error: error.message }, 400);
    console.error('Store API error:', error);
    return reply({ error: 'The store could not finish this. If it was a confirm, look up whether it was saved before trying again.' }, 500);
  }
}

function planChange(action: keyof typeof changes, input: unknown) {
  const { schema, plan } = changes[action] as { schema: any; plan: (input: any) => ReturnType<(typeof changes)['sell']['plan']> };
  return Promise.resolve(schema.parse(input)).then(plan);
}
