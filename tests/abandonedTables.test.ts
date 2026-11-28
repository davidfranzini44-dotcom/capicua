// Abandoned tables on a real Postgres (PGlite) running the real migration: a game nobody has
// touched in 20 minutes is closed and its stakes and side bets go back; a live game, a fresh
// lobby and a tournament match are left alone.
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import BASE from './sql/share_base.sql?raw';
import CLEANUP from '../supabase/migrations/20261127000000_abandoned_tables_admin_delete.sql?raw';

// What the migration builds on that the shared test schema doesn't carry.
const BEFORE = `
alter table public.games add column last_move_at timestamptz not null default now();
alter table public.side_bets add column status text not null default 'open';
create table public.chip_ledger (
  id bigserial primary key, user_id uuid not null references public.profiles (id) on delete cascade, delta bigint not null,
  reason text not null, game_id uuid, note text, created_at timestamptz not null default now());
create schema cron;
create table cron.jobs (name text primary key, schedule text, command text);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.jobs values (p_name, p_schedule, p_command) on conflict (name) do update set schedule = excluded.schedule returning 1::bigint $$;`;

const U = { ana: '00000000-0000-4000-8000-000000000001', beto: '00000000-0000-4000-8000-000000000002', cris: '00000000-0000-4000-8000-000000000003' };
const R = {
  dead: '10000000-0000-4000-8000-000000000001', live: '10000000-0000-4000-8000-000000000002',
  oldLobby: '10000000-0000-4000-8000-000000000003', newLobby: '10000000-0000-4000-8000-000000000004',
  tour: '10000000-0000-4000-8000-000000000005',
};
const G = { dead: '20000000-0000-4000-8000-000000000001', live: '20000000-0000-4000-8000-000000000002', tour: '20000000-0000-4000-8000-000000000005' };

let db: PGlite;
const chips = async (id: string) => Number((await db.query<{ chips: string }>('select chips from public.profiles where id = $1', [id])).rows[0].chips);
const rooms = async () => (await db.query<{ id: string }>('select id from public.rooms order by id')).rows.map((r) => r.id);

beforeAll(async () => {
  db = new PGlite();
  for (const sql of [BASE, BEFORE, CLEANUP]) await db.exec(sql);
  for (const [id, name] of [[U.ana, 'Ana'], [U.beto, 'Beto'], [U.cris, 'Cris']]) {
    await db.query('insert into auth.users (id) values ($1)', [id]);
    await db.query('insert into public.profiles (id, display_name, chips) values ($1, $2, 4500)', [id, name]);
  }
  // A 500-chip game everyone walked away from 3 hours ago (Ana and Beto staked; Ana also bet on the side).
  await db.query(`insert into public.rooms (id, code, phase, stake, updated_at) values ($1, 'DEAD', 'playing', 500, now() - interval '3 hours')`, [R.dead]);
  await db.query(`insert into public.games (id, room_id, stake, last_move_at) values ($1, $2, 500, now() - interval '3 hours')`, [G.dead, R.dead]);
  await db.query('update public.rooms set current_game = $1 where id = $2', [G.dead, R.dead]);
  await db.query(`insert into public.room_seats (room_id, seat, user_id, name) values ($1, 0, $2, 'Ana'), ($1, 1, $3, 'Beto')`, [R.dead, U.ana, U.beto]);
  await db.query(`insert into public.chip_ledger (user_id, delta, reason, game_id) values ($1, -500, 'stake', $3), ($2, -500, 'stake', $3)`, [U.ana, U.beto, G.dead]);
  await db.query(`insert into public.side_bets (room_id, game_id, user_id, kind, amount) values ($1, $2, $3, 'cap1', 200)`, [R.dead, G.dead, U.ana]);
  // A game that moved a minute ago.
  await db.query(`insert into public.rooms (id, code, phase) values ($1, 'LIVE', 'playing')`, [R.live]);
  await db.query(`insert into public.games (id, room_id, last_move_at) values ($1, $2, now() - interval '1 minute')`, [G.live, R.live]);
  await db.query('update public.rooms set current_game = $1 where id = $2', [G.live, R.live]);
  await db.query(`insert into public.room_seats (room_id, seat, user_id, name) values ($1, 0, $2, 'Cris')`, [R.live, U.cris]);
  // Lobbies: one left open since yesterday, one opened an hour ago.
  await db.query(`insert into public.rooms (id, code, phase, updated_at) values ($1, 'OLDL', 'lobby', now() - interval '1 day'), ($2, 'NEWL', 'lobby', now() - interval '1 hour')`, [R.oldLobby, R.newLobby]);
  // A tournament match that's been quiet: the tournament clock deals with it, not this.
  await db.query(`insert into public.rooms (id, code, phase, tournament_id) values ($1, 'TOUR', 'playing', gen_random_uuid())`, [R.tour]);
  await db.query(`insert into public.games (id, room_id, last_move_at) values ($1, $2, now() - interval '2 hours')`, [G.tour, R.tour]);
  await db.query('update public.rooms set current_game = $1 where id = $2', [G.tour, R.tour]);
});

describe('abandoned tables', () => {
  it('are closed every 5 minutes', async () => {
    const job = await db.query<{ schedule: string; command: string }>(`select schedule, command from cron.jobs where name = 'close-abandoned-tables'`);
    expect(job.rows[0]).toEqual({ schedule: '*/5 * * * *', command: 'select public.close_abandoned_tables()' });
  });

  it('closes the dead game and the day-old lobby, leaves the rest', async () => {
    const closed = (await db.query<{ n: number }>('select public.close_abandoned_tables() as n')).rows[0].n;
    expect(closed).toBe(2);
    expect(await rooms()).toEqual([R.live, R.newLobby, R.tour].sort());
  });

  it('gives the stakes and the side bet back', async () => {
    expect(await chips(U.ana)).toBe(4500 + 500 + 200);
    expect(await chips(U.beto)).toBe(4500 + 500);
    expect(await chips(U.cris)).toBe(4500);
    const refunds = await db.query<{ user_id: string; delta: string; note: string }>(`select user_id, delta, note from public.chip_ledger where reason = 'refund' order by delta`);
    expect(refunds.rows.map((r) => [r.user_id, Number(r.delta), r.note])).toEqual([
      [U.ana, 200, 'mesa abandonada'], [U.ana, 500, 'mesa abandonada'], [U.beto, 500, 'mesa abandonada'],
    ].sort((a, b) => Number(a[1]) - Number(b[1])));
  });

  it('frees the players: nobody is seated at a closed table any more', async () => {
    const seated = await db.query<{ user_id: string }>('select user_id from public.room_seats order by user_id');
    expect(seated.rows.map((r) => r.user_id)).toEqual([U.cris]);
  });

  it('does nothing the second time round', async () => {
    expect((await db.query<{ n: number }>('select public.close_abandoned_tables() as n')).rows[0].n).toBe(0);
  });
});
