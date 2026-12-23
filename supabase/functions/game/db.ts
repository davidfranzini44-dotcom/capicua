// Database connection for the edge functions.
//
// Every running copy of a function used to open its own direct Postgres
// connection and keep it until the copy was recycled, so one busy table filled
// all 60 database slots ("remaining connection slots are reserved…"). Going
// through Supabase's transaction pooler lets every copy share a small pool of
// real connections; the direct address is only a fallback.

//
// THE RULE THAT COMES WITH THE POOLER — every statement outside a transaction
// (`sql.begin`) carries at least one ${value}:
//
//     await sql`select value from app_secrets where key = ${'net_pepper'}`   // yes
//     await sql`select value from app_secrets where key = 'net_pepper'`      // NO
//
// Why: a statement with no values is sent in one piece, and postgres.js then
// sends the next waiting statement right behind it without waiting for the
// answer. The pooler gives the database connection back at the first answer,
// so the second statement's reply never arrives: that request hangs until the
// 20 s deadline, the connection is dropped and every request on this copy
// fails. It happened whenever the game was opened on a copy that had just
// started (three requests at once, one of them reading 'net_pepper'): found
// 2026-12-22. A statement WITH a value waits for its answer before anything
// else is sent, and inside a transaction the pooler keeps the connection, so
// both are safe. tests/dbStatements.test.ts fails if a statement breaks this.

import postgres from 'npm:postgres@3.4.5';

const DIRECT = Deno.env.get('SUPABASE_DB_URL')!;
/** Where the database lives (picks the pooler host) — not where the function runs. */
const DB_REGION = 'us-east-1';
const OPTIONS = { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 5 };

/**
 * Transaction-pooler addresses for this project. The shared pooler runs on one
 * of two clusters; capicua is on aws-0 (checked 2026-09-25), so it goes first —
 * almost every request starts a fresh copy of the function, and each wrong
 * guess costs a round trip.
 */
function poolerUrls(direct: string): string[] {
  const m = direct.match(/^(postgres(?:ql)?:\/\/)[^:@/]+:([^@]*)@db\.([a-z0-9]+)\.supabase\.co(?::\d+)?(\/.*)?$/);
  if (!m) return [];
  const [, scheme, password, ref, rest = '/postgres'] = m;
  return ['aws-0', 'aws-1'].map((cluster) => `${scheme}postgres.${ref}:${password}@${cluster}-${DB_REGION}.pooler.supabase.com:6543${rest}`);
}

// Only ever log the host: the URLs carry the database password.
const hostOf = (url: string) => url.replace(/^.*@/, '').replace(/[:/].*$/, '');

async function connect(): Promise<postgres.Sql> {
  for (const url of [...poolerUrls(DIRECT), DIRECT]) {
    const sql = postgres(url, OPTIONS);
    try {
      await sql`select ${1}::int`;
      console.log('db connected via', hostOf(url));
      return sql;
    } catch (e) {
      console.warn('db connect failed via', hostOf(url), (e as Error).message);
      await sql.end({ timeout: 0 });
    }
  }
  throw new Error('db_unavailable');
}

let pending: Promise<postgres.Sql> | null = null;

/**
 * Throw this copy's connection away (a request got stuck on it): the next request opens a fresh one.
 * Whatever the stuck one was doing is rolled back by the database when it closes.
 */
export function resetDb() {
  const old = pending;
  pending = null;
  old?.then((sql) => sql.end({ timeout: 0 })).catch(() => {});
}

/** The connection closed under a statement (dropped by resetDb, or by the pooler): the request can simply be tried again. */
export function connectionLost(e: unknown): boolean {
  const code = String((e as { code?: unknown } | null)?.code ?? '');
  return ['CONNECTION_DESTROYED', 'CONNECTION_ENDED', 'CONNECTION_CLOSED', 'CONNECT_TIMEOUT'].includes(code);
}

/** This copy's shared connection, opened on first use. */
export function db(): Promise<postgres.Sql> {
  pending ??= connect().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}
