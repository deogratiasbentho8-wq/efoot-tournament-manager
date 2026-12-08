-- ============================================================================
-- eFoot Tournament Manager - Schéma Supabase (PostgreSQL + RLS + Storage)
-- Exécutez ce script dans l'éditeur SQL de votre projet Supabase.
-- ============================================================================

-- Extension pour UUID
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  pseudo text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  format text not null check (format in ('league', 'knockout', 'groups_knockout')),
  status text not null default 'draft' check (status in ('draft', 'ongoing', 'finished')),
  max_players integer not null check (max_players between 4 and 32),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  pseudo text not null check (char_length(trim(pseudo)) >= 1),
  team_name text not null check (char_length(trim(team_name)) >= 1),
  photo_url text,
  created_at timestamptz not null default now(),
  constraint players_tournament_pseudo_unique unique (tournament_id, pseudo)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round integer not null default 1 check (round >= 1),
  group_label text,
  match_order integer not null default 0,
  player1_id uuid references public.players(id) on delete set null,
  player2_id uuid references public.players(id) on delete set null,
  score1 integer check (score1 is null or score1 >= 0),
  score2 integer check (score2 is null or score2 >= 0),
  penalties1 integer check (penalties1 is null or penalties1 >= 0),
  penalties2 integer check (penalties2 is null or penalties2 >= 0),
  status text not null default 'scheduled' check (status in ('scheduled', 'pending_confirmation', 'disputed', 'finished')),
  next_match_id uuid references public.matches(id) on delete set null,
  next_slot text check (next_slot is null or next_slot in ('p1', 'p2')),
  proof_image_url text,
  submitted_by uuid references auth.users(id) on delete set null,
  confirmed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index utiles pour les requêtes fréquentes
create index if not exists idx_tournaments_status on public.tournaments(status);
create index if not exists idx_players_tournament on public.players(tournament_id);
create index if not exists idx_players_user on public.players(user_id);
create index if not exists idx_matches_tournament_round on public.matches(tournament_id, round, match_order);
create index if not exists idx_matches_players on public.matches(player1_id, player2_id);

-- ----------------------------------------------------------------------------
-- 2. TRIGGER PROFIL AUTOMATIQUE À L'INSCRIPTION
-- ----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  default_pseudo text;
begin
  default_pseudo := coalesce(
    nullif(trim(new.raw_user_meta_data->>'pseudo'), ''),
    split_part(coalesce(new.email, 'joueur'), '@', 1)
  );

  insert into public.profiles (id, pseudo, avatar_url)
  values (
    new.id,
    default_pseudo,
    nullif(trim(new.raw_user_meta_data->>'avatar_url'), '')
  )
  on conflict (id) do update
    set pseudo = excluded.pseudo,
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. RÈGLES MÉTIER, SUPER ADMIN ET PROPAGATION AUTOMATIQUE DU BRACKET
-- ----------------------------------------------------------------------------

create or replace function public.is_super_admin()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'deogratiasbentho8@gmail.com';
$$;

create or replace function public.enforce_match_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid;
  v_caller uuid := auth.uid();
begin
  new.updated_at := now();

  -- Si appelé depuis SQL Editor / maintenance sans auth.uid(), laisser passer
  if v_caller is null then
    return new;
  end if;

  select created_by into v_admin_id
  from public.tournaments
  where id = old.tournament_id;

  -- L'admin du tournoi ou le super admin a tous les droits
  if v_caller = v_admin_id or public.is_super_admin() then
    return new;
  end if;

  -- Les joueurs ne peuvent pas modifier la structure du match
  if new.tournament_id <> old.tournament_id
     or new.round <> old.round
     or new.group_label is distinct from old.group_label
     or new.player1_id is distinct from old.player1_id
     or new.player2_id is distinct from old.player2_id
     or new.next_match_id is distinct from old.next_match_id
     or new.next_slot is distinct from old.next_slot then
    raise exception 'Seul l''administrateur du tournoi peut modifier la structure du match.';
  end if;

  -- Un match en litige ou déjà terminé ne peut être modifié que par l'admin
  if old.status in ('disputed', 'finished') then
    raise exception 'Ce match est verrouillé. Seul l''administrateur du tournoi peut le modifier.';
  end if;

  -- Un joueur ne peut pas confirmer sa propre saisie
  if new.status = 'finished' and old.status = 'pending_confirmation' and old.submitted_by = v_caller then
    raise exception 'Vous ne pouvez pas confirmer votre propre score. L''adversaire ou l''admin doit valider.';
  end if;

  -- Un joueur ne peut pas passer directement de scheduled à finished sans double validation
  if old.status = 'scheduled' and new.status = 'finished' then
    raise exception 'Le score doit d''abord passer par une confirmation de l''adversaire.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_match_update_rules on public.matches;
create trigger trg_enforce_match_update_rules
  before update on public.matches
  for each row execute function public.enforce_match_update_rules();

create or replace function public.advance_bracket_winner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_winner_id uuid;
begin
  if new.next_match_id is null or new.next_slot is null then
    return new;
  end if;

  if new.status = 'finished' then
    if new.player1_id is not null and new.player2_id is null then
      v_winner_id := new.player1_id;
    elsif new.player2_id is not null and new.player1_id is null then
      v_winner_id := new.player2_id;
    elsif new.score1 is not null and new.score2 is not null then
      if new.score1 > new.score2 then
        v_winner_id := new.player1_id;
      elsif new.score2 > new.score1 then
        v_winner_id := new.player2_id;
      elsif new.penalties1 is not null and new.penalties2 is not null then
        if new.penalties1 > new.penalties2 then
          v_winner_id := new.player1_id;
        elsif new.penalties2 > new.penalties1 then
          v_winner_id := new.player2_id;
        end if;
      end if;
    end if;

    if v_winner_id is not null then
      if new.next_slot = 'p1' then
        update public.matches
        set player1_id = v_winner_id, updated_at = now()
        where id = new.next_match_id;
      elsif new.next_slot = 'p2' then
        update public.matches
        set player2_id = v_winner_id, updated_at = now()
        where id = new.next_match_id;
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_advance_bracket_winner on public.matches;
create trigger trg_advance_bracket_winner
  after insert or update of status, score1, score2, penalties1, penalties2, player1_id, player2_id
  on public.matches
  for each row execute function public.advance_bracket_winner();

-- ----------------------------------------------------------------------------
-- 4. VUE CLASSEMENT : standings_view
-- Colonnes : MJ, G, N, P, BP, BC, DB, Pts (3 pts victoire, 1 pt nul)
-- Triée par Pts DESC, DB DESC, BP DESC
-- ----------------------------------------------------------------------------

create or replace view public.standings_view
with (security_invoker = true) as
with player_groups as (
  select
    p.id as player_id,
    p.tournament_id,
    max(m.group_label) as group_label
  from public.players p
  left join public.matches m
    on m.tournament_id = p.tournament_id
    and m.group_label is not null
    and (m.player1_id = p.id or m.player2_id = p.id)
  group by p.id, p.tournament_id
),
match_rows as (
  select
    m.tournament_id,
    m.group_label,
    m.player1_id as player_id,
    m.score1 as gf,
    m.score2 as ga
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  where m.status = 'finished'
    and m.score1 is not null
    and m.score2 is not null
    and m.player1_id is not null
    and m.player2_id is not null
    and (t.format = 'league' or (t.format = 'groups_knockout' and m.group_label is not null))

  union all

  select
    m.tournament_id,
    m.group_label,
    m.player2_id as player_id,
    m.score2 as gf,
    m.score1 as ga
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  where m.status = 'finished'
    and m.score1 is not null
    and m.score2 is not null
    and m.player1_id is not null
    and m.player2_id is not null
    and (t.format = 'league' or (t.format = 'groups_knockout' and m.group_label is not null))
)
select
  p.tournament_id,
  pg.group_label,
  p.id as player_id,
  p.user_id,
  p.pseudo,
  p.team_name,
  p.photo_url,
  count(mr.player_id)::integer as mj,
  coalesce(sum(case when mr.gf > mr.ga then 1 else 0 end), 0)::integer as g,
  coalesce(sum(case when mr.gf = mr.ga then 1 else 0 end), 0)::integer as n,
  coalesce(sum(case when mr.gf < mr.ga then 1 else 0 end), 0)::integer as p,
  coalesce(sum(mr.gf), 0)::integer as bp,
  coalesce(sum(mr.ga), 0)::integer as bc,
  coalesce(sum(mr.gf - mr.ga), 0)::integer as db,
  coalesce(sum(case when mr.gf > mr.ga then 3 when mr.gf = mr.ga then 1 else 0 end), 0)::integer as pts
from public.players p
left join player_groups pg on pg.player_id = p.id
left join match_rows mr on mr.player_id = p.id
group by p.tournament_id, pg.group_label, p.id, p.user_id, p.pseudo, p.team_name, p.photo_url
order by p.tournament_id, pg.group_label nulls first, pts desc, db desc, bp desc, p.pseudo asc;

-- ----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (RLS)
-- Lecture publique ; écriture réservée à l'admin du tournoi et aux deux joueurs du match
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.tournaments enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;

-- PROFILES
drop policy if exists "Lecture publique des profils" on public.profiles;
create policy "Lecture publique des profils"
  on public.profiles for select
  using (true);

drop policy if exists "Insertion de son propre profil" on public.profiles;
create policy "Insertion de son propre profil"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Mise à jour de son propre profil" on public.profiles;
create policy "Mise à jour de son propre profil"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- TOURNAMENTS
drop policy if exists "Lecture publique des tournois" on public.tournaments;
create policy "Lecture publique des tournois"
  on public.tournaments for select
  using (true);

drop policy if exists "Création de tournoi par utilisateur authentifié" on public.tournaments;
create policy "Création de tournoi par utilisateur authentifié"
  on public.tournaments for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "Modification du tournoi par son admin" on public.tournaments;
create policy "Modification du tournoi par son admin"
  on public.tournaments for update
  to authenticated
  using (auth.uid() = created_by or public.is_super_admin())
  with check (auth.uid() = created_by or public.is_super_admin());

drop policy if exists "Suppression du tournoi par son admin" on public.tournaments;
create policy "Suppression du tournoi par son admin"
  on public.tournaments for delete
  to authenticated
  using (auth.uid() = created_by or public.is_super_admin());

-- PLAYERS
drop policy if exists "Lecture publique des joueurs" on public.players;
create policy "Lecture publique des joueurs"
  on public.players for select
  using (true);

drop policy if exists "Ajout de joueur par l'admin du tournoi" on public.players;
create policy "Ajout de joueur par l'admin du tournoi"
  on public.players for insert
  to authenticated
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
  );

drop policy if exists "Modification de joueur par l'admin du tournoi" on public.players;
create policy "Modification de joueur par l'admin du tournoi"
  on public.players for update
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
  );

drop policy if exists "Suppression de joueur par l'admin du tournoi" on public.players;
create policy "Suppression de joueur par l'admin du tournoi"
  on public.players for delete
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
  );

-- MATCHES
drop policy if exists "Lecture publique des matchs" on public.matches;
create policy "Lecture publique des matchs"
  on public.matches for select
  using (true);

drop policy if exists "Création de matchs par l'admin du tournoi" on public.matches;
create policy "Création de matchs par l'admin du tournoi"
  on public.matches for insert
  to authenticated
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
  );

drop policy if exists "Suppression de matchs par l'admin du tournoi" on public.matches;
create policy "Suppression de matchs par l'admin du tournoi"
  on public.matches for delete
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
  );

drop policy if exists "Mise à jour de match par admin ou joueurs du match" on public.matches;
create policy "Mise à jour de match par admin ou joueurs du match"
  on public.matches for update
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
    or exists (
      select 1 from public.players p
      where p.id in (player1_id, player2_id) and p.user_id = auth.uid()
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
    or exists (
      select 1 from public.players p
      where p.id in (player1_id, player2_id) and p.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 6. STORAGE BUCKET : match-proofs
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'match-proofs',
  'match-proofs',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  drop policy if exists "Lecture publique des preuves de match" on storage.objects;
  create policy "Lecture publique des preuves de match"
    on storage.objects for select
    using (bucket_id = 'match-proofs');

  drop policy if exists "Upload de preuve par utilisateur authentifié" on storage.objects;
  create policy "Upload de preuve par utilisateur authentifié"
    on storage.objects for insert
    to authenticated
    with check (bucket_id = 'match-proofs');

  drop policy if exists "Suppression de ses propres preuves" on storage.objects;
  create policy "Suppression de ses propres preuves"
    on storage.objects for delete
    to authenticated
    using (bucket_id = 'match-proofs' and owner = auth.uid());
exception
  when insufficient_privilege then
    raise notice 'Configurez les règles RLS du bucket match-proofs depuis Storage -> Policies dans le dashboard Supabase.';
end $$;
