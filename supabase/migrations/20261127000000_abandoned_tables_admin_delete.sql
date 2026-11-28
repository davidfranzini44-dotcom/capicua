-- 1) Abandoned tables. When everybody closes the app in the middle of a game, nobody is left to
--    run the turn clock (the seated players' browsers do that), so the game stayed "playing"
--    forever. Its players kept being sent back to it, and any invite they accepted warned them
--    they'd forfeit a game that no longer existed. Every 5 minutes, tables are closed when their
--    game hasn't moved in 20 minutes (with anyone still there it moves at least every turn), or
--    when a lobby has sat untouched for 6 hours. Stakes and side bets go back to their owners,
--    exactly like when an admin closes a table. Tournament matches are left to the tournament clock.
--
-- 2) Admin actions log: who deleted (or emptied) which account, and when. Only the server reads it.

create or replace function public.close_abandoned_tables()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  st record;
  n int := 0;
begin
  for r in
    select rm.id, rm.current_game, rm.phase
    from rooms rm
    left join games g on g.id = rm.current_game
    where rm.tournament_id is null
      and (
        (rm.phase = 'playing' and coalesce(g.last_move_at, rm.updated_at) < now() - interval '20 minutes')
        or (rm.phase in ('lobby', 'ready', 'countdown') and rm.updated_at < now() - interval '6 hours')
      )
    for update of rm skip locked
  loop
    if r.phase = 'playing' and r.current_game is not null then
      for st in
        select user_id, -delta as amount from chip_ledger where game_id = r.current_game and reason = 'stake'
      loop
        update profiles set chips = chips + st.amount where id = st.user_id;
        insert into chip_ledger (user_id, delta, reason, game_id, note)
        values (st.user_id, st.amount, 'refund', r.current_game, 'mesa abandonada');
      end loop;
    end if;
    for st in
      update side_bets set status = 'refunded' where room_id = r.id and status = 'open' returning user_id, amount
    loop
      update profiles set chips = chips + st.amount where id = st.user_id;
      insert into chip_ledger (user_id, delta, reason, note) values (st.user_id, st.amount, 'refund', 'mesa abandonada');
    end loop;
    delete from rooms where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.close_abandoned_tables() from public, anon, authenticated;

select cron.schedule('close-abandoned-tables', '*/5 * * * *', $$select public.close_abandoned_tables()$$);

create table if not exists public.admin_actions (
  id bigserial primary key,
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_id uuid,
  target_name text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_actions enable row level security;
-- No policies: players can't read or write it; the game server (database owner) can.
