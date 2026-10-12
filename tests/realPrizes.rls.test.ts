// Real prizes on a real Postgres (PGlite) running the real migration: who can read a prize
// claim (it holds a WhatsApp number and a verified name), the free-entry rule, and the public list.
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import BASE from './sql/share_base.sql?raw';
import PRIZES from '../supabase/migrations/20261020000000_real_prizes.sql?raw';

// What the migration builds on (the real tables carry more columns).
const BEFORE = `
create table public.admins (user_id uuid primary key);
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;
create table public.tournaments (
  id uuid primary key, code text not null, name text not null, host uuid not null references public.profiles (id),
  mode text not null default '1v1', size int not null default 8, buy_in int not null default 0, prize bigint not null default 0,
  pot bigint not null default 0, starts_at timestamptz, seeding text not null default 'random', phase text not null default 'lobby',
  visibility text not null default 'private', official boolean not null default false, featured boolean not null default false,
  description text, created_at timestamptz not null default now());
create table public.tournament_entries (
  id uuid primary key default gen_random_uuid(), tournament_id uuid not null references public.tournaments (id),
  player1 uuid not null references public.profiles (id), player2 uuid references public.profiles (id));
alter table public.tournaments enable row level security;
create function public.public_tournaments(p_featured_only boolean default false) returns setof uuid language sql as $$ select null::uuid $$;`;

const U = {
  ana: '00000000-0000-4000-8000-000000000001', beto: '00000000-0000-4000-8000-000000000002',
  admin: '00000000-0000-4000-8000-000000000003', host: '00000000-0000-4000-8000-000000000004',
};
const T = '30000000-0000-4000-8000-000000000001';
const C = { ana: '50000000-0000-4000-8000-000000000001', beto: '50000000-0000-4000-8000-000000000002' };

let db: PGlite;
function as<T>(uid: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' })]);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });
}
const claimsSeen = (uid: string) => as(uid, async (tx) => (await tx.query<{ id: string }>('select id from public.prize_claims order by id')).rows.map((r) => r.id));

beforeAll(async () => {
  db = new PGlite();
  for (const sql of [BASE, BEFORE, PRIZES]) await db.exec(sql);
  for (const [id, name] of [[U.ana, 'Ana'], [U.beto, 'Beto'], [U.admin, 'Admin'], [U.host, 'Capicúa']]) {
    await db.query('insert into auth.users (id) values ($1)', [id]);
    await db.query('insert into public.profiles (id, display_name) values ($1, $2)', [id, name]);
  }
  await db.query('insert into public.admins (user_id) values ($1)', [U.admin]);
  await db.query(`insert into public.tournaments (id, code, name, host, official, visibility, featured, starts_at, real_prize, real_prize_second)
    values ($1, 'PREMI', 'Copa Colmado', $2, true, 'public', true, now() + interval '1 day', 'RD$5,000', 'Recarga RD$500')`, [T, U.host]);
  await db.query(`insert into public.prize_claims (id, tournament_id, user_id, place, prize, claim_by, phone, verified_name, status)
    values ($1, $3, $4, 1, 'RD$5,000', now() + interval '30 days', '8095551234', 'Ana Pérez', 'verified'),
           ($2, $3, $5, 2, 'Recarga RD$500', now() + interval '30 days', null, null, 'pending')`, [C.ana, C.beto, T, U.ana, U.beto]);
});

describe('real prizes', () => {
  it('each winner reads only their own claim; the admin reads them all', async () => {
    expect(await claimsSeen(U.ana)).toEqual([C.ana]);
    expect(await claimsSeen(U.beto)).toEqual([C.beto]);
    expect(await claimsSeen(U.admin)).toEqual([C.ana, C.beto]);
    expect(await claimsSeen(U.host)).toEqual([]);
  });

  it('players can never write a claim or a consent themselves', async () => {
    // No write rules: an update touches nothing, an insert is refused.
    const touched = await as(U.ana, async (tx) => (await tx.query(`update public.prize_claims set status = 'paid' where id = $1`, [C.ana])).affectedRows);
    expect(touched ?? 0).toBe(0);
    expect((await db.query<{ status: string }>('select status from public.prize_claims where id = $1', [C.ana])).rows[0].status).toBe('verified');
    await expect(as(U.ana, (tx) => tx.query(`insert into public.prize_claims (tournament_id, user_id, place, prize, claim_by)
      values ($1, $2, 1, 'Todo', now())`, [T, U.ana]))).rejects.toThrow();
    await expect(as(U.beto, (tx) => tx.query(`insert into public.tournament_prize_consents (tournament_id, user_id) values ($1, $2)`, [T, U.beto]))).rejects.toThrow();
  });

  it('a real prize only on an official tournament with free entry, and a 2nd only after a 1st', async () => {
    await expect(db.query(`insert into public.tournaments (id, code, name, host, official, buy_in, real_prize)
      values (gen_random_uuid(), 'BADD1', 'Con entrada', $1, true, 500, 'RD$1,000')`, [U.host])).rejects.toThrow(/real_prize_free/);
    await expect(db.query(`insert into public.tournaments (id, code, name, host, official, real_prize)
      values (gen_random_uuid(), 'BADD2', 'De un jugador', $1, false, 'RD$1,000')`, [U.host])).rejects.toThrow(/real_prize_free/);
    await expect(db.query(`insert into public.tournaments (id, code, name, host, official, real_prize_second)
      values (gen_random_uuid(), 'BADD3', 'Sin primero', $1, true, 'Recarga')`, [U.host])).rejects.toThrow(/real_prize_order/);
  });

  it('the public list shows the real prize, even signed out', async () => {
    const rows = await as(null, async (tx) => (await tx.query<{ name: string; real_prize: string }>('select name, real_prize from public.public_tournaments(true)')).rows);
    expect(rows).toEqual([{ name: 'Copa Colmado', real_prize: 'RD$5,000' }]);
  });
});
