-- The house's players: characters that take the empty chairs at free tables and the empty spots
-- of free tournaments, so nobody waits alone. They are not accounts: they never sign in, hold no
-- chips, are in no ranking and nobody can add them as a friend. Their card says what they are.
--
-- Rules kept by the server (supabase/functions/game):
--  · never in a tournament with a buy-in or a real prize, never against chips;
--  · a tournament still needs two real people to run;
--  · a prize a house player would have won goes to the best-placed real person.
--
-- The list itself (names, pictures, levels) is data, not code: it is loaded into this table by
-- hand and is deliberately not part of the repository. With the table empty the server falls back
-- to the six bots it always had.

create table public.house_players (
  id smallint generated always as identity primary key,
  name text not null check (char_length(name) between 2 and 12),
  name_key text generated always as (public.name_key(name)) stored,
  -- A site path ("/caras/07.jpg") or nothing (the initial, like anyone without a picture).
  avatar text,
  level int not null default 1 check (level between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index house_players_name on public.house_players (name_key);

-- Only the server reads it.
alter table public.house_players enable row level security;
revoke all on table public.house_players from anon, authenticated;

-- Nobody can take a house player's name (the same confusion the six bot names were reserved for).
create or replace function public.name_reserved(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_key = any (array['jugador', 'capicua', 'admin', 'administrador', 'soporte', 'moderador', 'sistema', 'bot',
    'chelo', 'yuly', 'papo', 'nando', 'kirsy', 'tono'])
    or exists (select 1 from public.house_players h where h.name_key = p_key)
$$;

-- A house player's chair shows its picture like anyone else's.
alter table public.room_seats add column avatar text;

-- A bracket entry may now be a house player, a house pair, or a person whose partner is one
-- (2v2, nobody left to pair with). bot1/bot2: {"name", "avatar", "level"} as they sat down.
alter table public.tournament_entries
  alter column player1 drop not null,
  add column bot1 jsonb,
  add column bot2 jsonb,
  add constraint tournament_entries_someone check (player1 is not null or bot1 is not null);

-- A match between two house entries has no table: the clock settles it at this time.
alter table public.tournament_matches add column auto_at timestamptz;

-- A player's tournaments: a house partner or a house champion is named too.
create or replace function public.tournament_history(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or not (p_user = auth.uid() or public.can_see_profiles()) then '[]'::jsonb
  else coalesce((
    select jsonb_agg(item order by finished_at desc)
    from (
      select t.finished_at, jsonb_build_object(
        'id', t.id, 'name', t.name, 'mode', t.mode, 'size', t.size, 'rounds', t.rounds, 'pot', t.pot,
        'finished_at', t.finished_at, 'placement', e.placement, 'eliminated_round', e.eliminated_round,
        'entries', (select count(*) from public.tournament_entries x where x.tournament_id = t.id),
        'partner', coalesce(
          (select p.display_name from public.profiles p
           where p.id = case when e.player1 = p_user then e.player2 else e.player1 end),
          e.bot2 ->> 'name'),
        'champion', (select nullif(concat_ws(' & ',
                         (select string_agg(p.display_name, ' & ' order by p.display_name)
                          from public.profiles p where p.id in (c.player1, c.player2)),
                         c.bot1 ->> 'name', c.bot2 ->> 'name'), '')
                     from public.tournament_entries c where c.id = t.champion)) as item
      from public.tournament_entries e
      join public.tournaments t on t.id = e.tournament_id
      where p_user in (e.player1, e.player2) and t.phase = 'finished'
      order by t.finished_at desc
      limit 30) h), '[]'::jsonb)
  end;
$$;
