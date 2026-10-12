-- Real prizes (the owner's call, 2026-10-12): official tournaments may carry a real prize for the
-- champion (and optionally the runner-up) — cash by transfer, top-ups, products — in the admin's
-- words. Entry is always free (no buy-in, never chips), so playing for it is never a bet.
--   * Only Google accounts sign up, after accepting the prize rules (18+, one account per person,
--     an ID check to collect) — tournament_prize_consents.
--   * When the final is decided, each winning player gets a prize_claims row. They claim it within
--     30 days: their WhatsApp, then an identity check with Didit (cédula + selfie). The server
--     confirms 18+ and that one person doesn't claim twice in a tournament (doc_hash).
--   * The admin pays outside the app and marks it paid. Only the last 4 digits of the document and
--     the verified name are kept — enough to match the ID at payout.
-- Every change goes through the `game` function; players read only their own claims.

alter table public.tournaments
  add column real_prize text check (char_length(real_prize) between 1 and 120),
  add column real_prize_second text check (char_length(real_prize_second) between 1 and 120),
  add constraint tournaments_real_prize_free check (real_prize is null or (official and buy_in = 0)),
  add constraint tournaments_real_prize_order check (real_prize_second is null or real_prize is not null);

create table public.tournament_prize_consents (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  accepted_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
alter table public.tournament_prize_consents enable row level security;
create policy "own consents" on public.tournament_prize_consents for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create table public.prize_claims (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  place smallint not null check (place in (1, 2)),
  -- The prize as it was announced when the tournament ended.
  prize text not null,
  -- pending → verifying (Didit) → verified → paid; rejected (can try again); expired (30 days).
  status text not null default 'pending' check (status in ('pending', 'verifying', 'verified', 'rejected', 'paid', 'expired')),
  reject_reason text check (reject_reason in ('declined', 'under_18', 'same_person', 'no_birth_date')),
  phone text check (char_length(phone) between 10 and 15),
  didit_session_id text,
  didit_url text,
  didit_status text,
  verified_name text,
  doc_last4 text check (char_length(doc_last4) <= 4),
  -- sha256(pepper + document number): the same person can't claim twice in one tournament.
  doc_hash text,
  expired_override boolean not null default false,
  verified_at timestamptz,
  claim_by timestamptz not null,
  paid_at timestamptz,
  paid_note text check (char_length(paid_note) <= 200),
  created_at timestamptz not null default now(),
  unique (tournament_id, user_id)
);
create index prize_claims_status on public.prize_claims (status, created_at);
alter table public.prize_claims enable row level security;
create policy "own claims" on public.prize_claims for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- The public list shows the real prize too (a new column: the function is recreated).
drop function public.public_tournaments(boolean);
create function public.public_tournaments(p_featured_only boolean default false)
returns table (
  id uuid, code text, name text, mode text, size int, buy_in int, prize bigint, pot bigint,
  starts_at timestamptz, seeding text, official boolean, featured boolean, host text,
  description text, people int, capacity int, member boolean, real_prize text
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.code, t.name, t.mode, t.size, t.buy_in, t.prize, t.pot,
    t.starts_at, t.seeding, t.official, t.featured,
    case when t.official then 'Capicúa' else h.display_name end,
    t.description,
    coalesce((select sum(case when e.player2 is null then 1 else 2 end)::int
              from public.tournament_entries e where e.tournament_id = t.id), 0),
    t.size * case when t.mode = '2v2' then 2 else 1 end,
    auth.uid() is not null and (t.host = auth.uid() or exists (
      select 1 from public.tournament_entries e where e.tournament_id = t.id and auth.uid() in (e.player1, e.player2))),
    t.real_prize
  from public.tournaments t
  join public.profiles h on h.id = t.host
  where t.visibility = 'public' and t.phase = 'lobby'
    and (t.starts_at is null or t.starts_at > now())
    and (t.featured or not p_featured_only)
  order by t.official desc, t.featured desc, t.starts_at nulls last, t.created_at
  limit 30;
$$;
revoke all on function public.public_tournaments(boolean) from public;
grant execute on function public.public_tournaments(boolean) to anon, authenticated;
