-- Three things that bring people back to the table (the owner's call, 2026-12-28: the game had
-- plenty of features and very few people at the same time).
--
--   1. «Fulano abrió una mesa»: a player who opens a private table can let their friends' phones
--      know. Rare on purpose — the same friend is told about the same player at most once every
--      3 hours, and nobody gets more than 4 of these a day — and each player can switch them off.
--   2. Noche de dominó: a table with a day and an hour. Whoever opens the link says «Me apunto»
--      or «No puedo»; the phone reminds everyone who is coming 15 minutes before and at the hour.
--      The table itself is opened by the first person who walks in (a normal private table).
--   3. Weekly official tournaments: when one starts (or is called off because nobody came), the
--      server puts the same tournament on the board for the week after.
--
-- The game function does the writing; players only read their own switch (profiles) and call
-- set_friend_table_notices(). The new tables have no policies: only the server touches them.

-- ---------- 1. a friend opened a table ----------

-- On unless the player turns it off (Perfil → Ajustes).
alter table public.profiles add column friend_table_notices boolean not null default true;

create function public.set_friend_table_notices(p_on boolean) returns void
language sql volatile security definer set search_path = public as $$
  update profiles set friend_table_notices = coalesce(p_on, true) where id = auth.uid();
$$;
revoke all on function public.set_friend_table_notices(boolean) from public, anon;
grant execute on function public.set_friend_table_notices(boolean) to authenticated;

-- Who was told about whose table, and when. One row per pair: the newest notice replaces the last.
create table public.friend_table_notices (
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (from_user, to_user)
);
create index friend_table_notices_to on public.friend_table_notices (to_user, sent_at desc);
alter table public.friend_table_notices enable row level security;

-- ---------- 2. noche de dominó ----------

create table public.game_nights (
  id uuid primary key default gen_random_uuid(),
  -- Six letters (tables are 4, tournaments 5): the link is /?noche=CODE.
  code text not null unique check (code ~ '^[A-Z]{6}$'),
  host uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 30),
  mode text not null check (mode in ('1v1', '2v2', 'ffa')),
  starts_at timestamptz not null,
  -- The table of the night, once somebody has opened it (a full or finished one is replaced).
  room_id uuid references public.rooms (id) on delete set null,
  -- Reminders sent: 1 = "in 15 minutes", 2 = "it's time".
  reminded smallint not null default 0,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index game_nights_host on public.game_nights (host, starts_at);
create index game_nights_due on public.game_nights (starts_at) where cancelled_at is null and reminded < 2;
alter table public.game_nights enable row level security;

-- Who answered. The host is on the list from the start.
create table public.game_night_guests (
  night_id uuid not null references public.game_nights (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  going boolean not null,
  answered_at timestamptz not null default now(),
  primary key (night_id, user_id)
);
create index game_night_guests_user on public.game_night_guests (user_id);
alter table public.game_night_guests enable row level security;

-- The two reminders, to everyone who said they are coming. Run by the server clock below.
create function public.game_night_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare
  n record;
begin
  for n in
    update game_nights set reminded = 1
    where reminded = 0 and cancelled_at is null
      and starts_at <= now() + interval '15 minutes' and starts_at > now() + interval '90 seconds'
    returning id, code, name, host, starts_at
  loop
    perform notify_push(g.user_id, jsonb_build_object(
      'kind', 'night_soon', 'name', n.name, 'code', n.code,
      'host', (select display_name from profiles where id = n.host),
      'minutes', greatest(1, round(extract(epoch from n.starts_at - now()) / 60))::int))
    from game_night_guests g where g.night_id = n.id and g.going;
  end loop;

  for n in
    update game_nights set reminded = 2
    where reminded < 2 and cancelled_at is null
      and starts_at <= now() and starts_at > now() - interval '20 minutes'
    returning id, code, name, host
  loop
    perform notify_push(g.user_id, jsonb_build_object(
      'kind', 'night_now', 'name', n.name, 'code', n.code,
      'host', (select display_name from profiles where id = n.host)))
    from game_night_guests g where g.night_id = n.id and g.going;
  end loop;
end;
$$;
revoke all on function public.game_night_reminders() from public, anon, authenticated;

-- ---------- 3. weekly official tournaments ----------

alter table public.tournaments add column weekly boolean not null default false;
-- The same tournament a week later, once the server has made it.
alter table public.tournaments add column next_id uuid references public.tournaments (id) on delete set null;
alter table public.tournaments add constraint tournaments_weekly_official check (not weekly or official);

-- ---------- the clock ----------

-- Every 30 seconds: the reminders that live in the database first (each on its own, so one
-- failing never stops the others), then the game function for tournaments that need a push.
create or replace function public.tournament_cron() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_url text := (select value from app_secrets where key = 'game_url');
  v_key text := coalesce(
    (select value from app_secrets where key = 'anon_jwt'),
    (select value from app_secrets where key = 'anon_key' and value like 'eyJ%'));
begin
  begin
    perform tournament_soon_reminders();
  exception when others then
    raise warning 'tournament_soon_reminders failed: %', sqlerrm;
  end;
  begin
    perform game_night_reminders();
  exception when others then
    raise warning 'game_night_reminders failed: %', sqlerrm;
  end;
  if v_url is null or v_key is null then return; end if;
  if not exists (
    select 1 from tournaments
    where phase = 'playing' or (phase = 'lobby' and starts_at < now() + interval '16 minutes')
  ) then return; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('action', 'cron'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key,
      'x-cron-hook', (select value from app_secrets where key = 'cron_hook')),
    timeout_milliseconds := 25000
  );
exception when others then
  raise warning 'tournament_cron failed: %', sqlerrm;
end;
$$;
revoke all on function public.tournament_cron() from public, anon, authenticated;
