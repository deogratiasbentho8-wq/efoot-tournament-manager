-- ============================================================================
-- eFoot Manager - Migration V3 (Étapes 4 & 5 : Actualités eFootball + Saison 1)
-- Script additif, idempotent et non destructif : conserve toutes les données existantes.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PROFILES : Ville & Université (pour la Saison 1)
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists city text,
  add column if not exists university text;

-- ----------------------------------------------------------------------------
-- 1. EFOOTBALL_NEWS : Actualités Steam + Gemini (FR / EN), dédupliquées par gid
-- ----------------------------------------------------------------------------
create table if not exists public.efootball_news (
  id uuid primary key default gen_random_uuid(),
  gid text not null unique,
  title_fr text not null,
  title_en text not null,
  summary_fr text not null,
  summary_en text not null,
  category text not null check (category in ('update', 'new_players', 'event', 'maintenance')),
  source_url text,
  published_at timestamptz not null,
  is_hidden boolean not null default false,
  is_manual boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_efootball_news_published
  on public.efootball_news(published_at desc);

alter table public.efootball_news enable row level security;

drop policy if exists "Lecture publique des actualités visibles" on public.efootball_news;
create policy "Lecture publique des actualités visibles"
  on public.efootball_news for select
  using (not is_hidden or public.is_super_admin());

drop policy if exists "Gestion des actualités par le super admin" on public.efootball_news;
create policy "Gestion des actualités par le super admin"
  on public.efootball_news for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Planification automatique toutes les 6 heures via pg_cron + pg_net (si activés)
-- 1. Dans Supabase Dashboard -> Database -> Extensions, activez pg_cron et pg_net.
-- 2. Déployez la Edge Function sync-efootball-news et ajoutez le secret GEMINI_API_KEY.
-- 3. Remplacez VOTRE_PROJECT_REF et VOTRE_SERVICE_ROLE_KEY ci-dessous avant d'exécuter (ou ré-exécutez ce bloc après).
do $$
declare
  v_function_url text := 'https://VOTRE_PROJECT_REF.supabase.co/functions/v1/sync-efootball-news';
  v_service_role_key text := 'VOTRE_SERVICE_ROLE_KEY';
begin
  if v_function_url not like '%VOTRE_PROJECT_REF%'
     and v_service_role_key <> 'VOTRE_SERVICE_ROLE_KEY'
     and exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    if exists (select 1 from cron.job where jobname = 'sync_efootball_news_6h') then
      perform cron.unschedule('sync_efootball_news_6h');
    end if;

    perform cron.schedule(
      'sync_efootball_news_6h',
      '0 */6 * * *',
      format(
        $cron$
        select net.http_post(
          url := %L,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', %L
          ),
          body := '{}'::jsonb
        );
        $cron$,
        v_function_url,
        'Bearer ' || v_service_role_key
      )
    );
  end if;
exception
  when others then
    -- Ignorer proprement si pg_cron/pg_net ne sont pas encore activés sur le projet
    null;
end $$;

-- ----------------------------------------------------------------------------
-- 2. SEASONS : Saison 1 (16 à 32 joueurs, calendrier, classement, litiges, palmarès)
-- ----------------------------------------------------------------------------
create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  season_number integer not null unique,
  title text not null,
  status text not null default 'registration' check (status in ('registration', 'ongoing', 'finished')),
  min_players integer not null default 16,
  max_players integer not null default 32,
  rules_text text,
  reward_text text,
  champion_player_id uuid,
  runner_up_player_id uuid,
  third_player_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.seasons enable row level security;

drop policy if exists "Lecture publique des saisons" on public.seasons;
create policy "Lecture publique des saisons"
  on public.seasons for select
  using (true);

drop policy if exists "Gestion des saisons par le super admin" on public.seasons;
create policy "Gestion des saisons par le super admin"
  on public.seasons for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Graine idempotente pour la Saison 1
insert into public.seasons (slug, season_number, title, status, min_players, max_players, reward_text)
values ('saison-1', 1, 'Saison 1', 'registration', 16, 32, 'Titre Champion Saison 1')
on conflict (slug) do nothing;

-- ----------------------------------------------------------------------------
-- 3. SEASON_PLAYERS : Inscrits Saison 1 avec ville & université obligatoires
-- ----------------------------------------------------------------------------
create table if not exists public.season_players (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  pseudo text not null,
  team_name text not null,
  city text not null,
  university text not null,
  registration_status text not null default 'approved' check (registration_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create unique index if not exists idx_season_players_season_pseudo_unique
  on public.season_players(season_id, lower(pseudo));

create unique index if not exists idx_season_players_season_user_unique
  on public.season_players(season_id, user_id)
  where user_id is not null;

create index if not exists idx_season_players_season
  on public.season_players(season_id);

-- Vérification de la capacité maximale (32 joueurs max)
create or replace function public.check_season_player_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max integer;
  v_count integer;
begin
  if new.registration_status = 'approved'
     and (tg_op = 'INSERT' or old.registration_status is distinct from 'approved') then
    select max_players into v_max from public.seasons where id = new.season_id;
    select count(*) into v_count
    from public.season_players
    where season_id = new.season_id
      and registration_status = 'approved'
      and id <> new.id;

    if v_count >= coalesce(v_max, 32) then
      raise exception 'La saison est complète (% joueurs maximum).', coalesce(v_max, 32);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_season_player_capacity on public.season_players;
create trigger trg_check_season_player_capacity
  before insert or update of registration_status on public.season_players
  for each row execute function public.check_season_player_capacity();

alter table public.season_players enable row level security;

drop policy if exists "Lecture publique des joueurs de saison" on public.season_players;
create policy "Lecture publique des joueurs de saison"
  on public.season_players for select
  using (true);

drop policy if exists "Inscription joueur ou ajout admin en saison" on public.season_players;
create policy "Inscription joueur ou ajout admin en saison"
  on public.season_players for insert
  to authenticated
  with check (
    public.is_super_admin()
    or (
      user_id = auth.uid()
      and not public.is_user_banned(auth.uid())
      and registration_status = 'approved'
      and length(trim(city)) > 0
      and length(trim(university)) > 0
      and exists (
        select 1 from public.seasons s
        where s.id = season_id and s.status = 'registration'
      )
    )
  );

drop policy if exists "Modification joueurs de saison par admin" on public.season_players;
create policy "Modification joueurs de saison par admin"
  on public.season_players for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Désinscription joueur ou suppression admin en saison" on public.season_players;
create policy "Désinscription joueur ou suppression admin en saison"
  on public.season_players for delete
  to authenticated
  using (
    public.is_super_admin()
    or (
      user_id = auth.uid()
      and exists (
        select 1 from public.seasons s
        where s.id = season_id and s.status = 'registration'
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 4. SEASON_MATCHES : Calendrier, saisie de scores, litiges et arbitrage admin
-- ----------------------------------------------------------------------------
create table if not exists public.season_matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  round integer not null,
  match_order integer not null,
  player1_id uuid not null references public.season_players(id) on delete cascade,
  player2_id uuid not null references public.season_players(id) on delete cascade,
  score1 integer,
  score2 integer,
  status text not null default 'scheduled' check (status in ('scheduled', 'pending_confirmation', 'disputed', 'finished', 'cancelled')),
  p1_score1 integer,
  p1_score2 integer,
  p1_proof_url text,
  p1_submitted_at timestamptz,
  p2_score1 integer,
  p2_score2 integer,
  p2_proof_url text,
  p2_submitted_at timestamptz,
  dispute_reason text,
  disputed_by uuid references auth.users(id) on delete set null,
  submitted_by uuid references auth.users(id) on delete set null,
  confirmed_by uuid references auth.users(id) on delete set null,
  admin_resolution_note text,
  admin_decided_at timestamptz,
  deadline_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_season_matches_season_round
  on public.season_matches(season_id, round, match_order);

create or replace function public.enforce_season_match_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_p1_user uuid;
  v_p2_user uuid;
  v_is_p1 boolean := false;
  v_is_p2 boolean := false;
  v_score_or_decl_changed boolean := false;
  v_declarations_match boolean := false;
begin
  new.updated_at := now();

  if v_caller is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then
      return new;
    end if;
    raise exception 'Authentification requise.';
  end if;

  if public.is_super_admin() then
    return new;
  end if;

  if public.is_user_banned(v_caller) then
    raise exception 'Votre compte est suspendu. Action impossible.';
  end if;

  if new.season_id <> old.season_id
     or new.round <> old.round
     or new.match_order <> old.match_order
     or new.player1_id <> old.player1_id
     or new.player2_id <> old.player2_id
     or new.admin_resolution_note is distinct from old.admin_resolution_note
     or new.admin_decided_at is distinct from old.admin_decided_at
     or new.deadline_at is distinct from old.deadline_at
     or new.created_at is distinct from old.created_at then
    raise exception 'Seul l''administrateur peut modifier la structure ou l''arbitrage officiel.';
  end if;

  select user_id into v_p1_user from public.season_players where id = old.player1_id;
  select user_id into v_p2_user from public.season_players where id = old.player2_id;

  v_is_p1 := (v_p1_user is not null and v_caller = v_p1_user);
  v_is_p2 := (v_p2_user is not null and v_caller = v_p2_user);

  if not v_is_p1 and not v_is_p2 then
    raise exception 'Seuls les deux participants de ce match ou l''admin peuvent le modifier.';
  end if;

  if old.status in ('finished', 'cancelled', 'disputed') then
    raise exception 'Ce match est déjà clôturé ou en litige.';
  end if;

  if not v_is_p1 then
    if new.p1_score1 is distinct from old.p1_score1
       or new.p1_score2 is distinct from old.p1_score2
       or new.p1_proof_url is distinct from old.p1_proof_url
       or new.p1_submitted_at is distinct from old.p1_submitted_at then
      raise exception 'Vous ne pouvez pas modifier la déclaration du joueur 1.';
    end if;
  elsif old.p1_submitted_at is not null then
    if new.p1_score1 is distinct from old.p1_score1
       or new.p1_score2 is distinct from old.p1_score2
       or new.p1_proof_url is distinct from old.p1_proof_url
       or new.p1_submitted_at is distinct from old.p1_submitted_at then
      raise exception 'Votre déclaration (joueur 1) est déjà enregistrée et verrouillée.';
    end if;
  end if;

  if not v_is_p2 then
    if new.p2_score1 is distinct from old.p2_score1
       or new.p2_score2 is distinct from old.p2_score2
       or new.p2_proof_url is distinct from old.p2_proof_url
       or new.p2_submitted_at is distinct from old.p2_submitted_at then
      raise exception 'Vous ne pouvez pas modifier la déclaration du joueur 2.';
    end if;
  elsif old.p2_submitted_at is not null then
    if new.p2_score1 is distinct from old.p2_score1
       or new.p2_score2 is distinct from old.p2_score2
       or new.p2_proof_url is distinct from old.p2_proof_url
       or new.p2_submitted_at is distinct from old.p2_submitted_at then
      raise exception 'Votre déclaration (joueur 2) est déjà enregistrée et verrouillée.';
    end if;
  end if;

  v_score_or_decl_changed := (
    new.score1 is distinct from old.score1
    or new.score2 is distinct from old.score2
    or new.submitted_by is distinct from old.submitted_by
    or new.confirmed_by is distinct from old.confirmed_by
    or new.p1_score1 is distinct from old.p1_score1
    or new.p1_score2 is distinct from old.p1_score2
    or new.p1_submitted_at is distinct from old.p1_submitted_at
    or new.p2_score1 is distinct from old.p2_score1
    or new.p2_score2 is distinct from old.p2_score2
    or new.p2_submitted_at is distinct from old.p2_submitted_at
  );

  if new.status = 'disputed' and not v_score_or_decl_changed then
    if new.disputed_by is distinct from v_caller
       or length(trim(coalesce(new.dispute_reason, ''))) = 0 then
      raise exception 'Motif et identifiant de l''auteur obligatoires pour ouvrir un litige.';
    end if;
    return new;
  end if;

  if old.status = 'scheduled' then
    if new.status <> 'pending_confirmation' then
      raise exception 'La première déclaration doit passer le match en attente de confirmation.';
    end if;
    if v_p1_user = v_p2_user then
      raise exception 'Un même utilisateur ne peut pas occuper les deux places du match.';
    end if;
    if old.submitted_by is not null or new.submitted_by is distinct from v_caller then
      raise exception 'submitted_by doit correspondre exactement à votre identifiant.';
    end if;
    if new.confirmed_by is not null then
      raise exception 'confirmed_by ne peut pas être défini lors de la première déclaration.';
    end if;

    if v_is_p1 and new.p1_submitted_at is not null and old.p1_submitted_at is null then
      if new.p1_score1 is null or new.p1_score2 is null or new.p1_score1 < 0 or new.p1_score2 < 0 then
        raise exception 'Scores valides obligatoires.';
      end if;
      if new.score1 is distinct from new.p1_score1 or new.score2 is distinct from new.p1_score2 then
        raise exception 'Le score affiché doit correspondre à votre déclaration.';
      end if;
      return new;
    elsif v_is_p2 and new.p2_submitted_at is not null and old.p2_submitted_at is null then
      if new.p2_score1 is null or new.p2_score2 is null or new.p2_score1 < 0 or new.p2_score2 < 0 then
        raise exception 'Scores valides obligatoires.';
      end if;
      if new.score1 is distinct from new.p2_score1 or new.score2 is distinct from new.p2_score2 then
        raise exception 'Le score affiché doit correspondre à votre déclaration.';
      end if;
      return new;
    end if;

    raise exception 'Déclaration joueur obligatoire.';
  end if;

  if old.status = 'pending_confirmation' then
    if new.status not in ('finished', 'disputed') then
      raise exception 'Transition non autorisée.';
    end if;
    if old.submitted_by is null or old.submitted_by = v_caller then
      raise exception 'Vous ne pouvez pas confirmer ou modifier votre propre déclaration.';
    end if;
    if new.submitted_by is distinct from old.submitted_by then
      raise exception 'submitted_by est immuable.';
    end if;

    if not (
      (v_is_p1 and old.p1_submitted_at is null and new.p1_submitted_at is not null and old.p2_submitted_at is not null)
      or
      (v_is_p2 and old.p2_submitted_at is null and new.p2_submitted_at is not null and old.p1_submitted_at is not null)
    ) then
      raise exception 'Les déclarations des deux joueurs sont obligatoires.';
    end if;

    if (v_is_p1 and (new.p1_score1 is null or new.p1_score2 is null or new.p1_score1 < 0 or new.p1_score2 < 0))
       or (v_is_p2 and (new.p2_score1 is null or new.p2_score2 is null or new.p2_score1 < 0 or new.p2_score2 < 0)) then
      raise exception 'Scores valides obligatoires.';
    end if;

    v_declarations_match := (
      new.p1_score1 = new.p2_score1 and new.p1_score2 = new.p2_score2
    );

    if new.status = 'finished' then
      if not v_declarations_match then
        raise exception 'Les scores déclarés divergent : le match doit passer en litige.';
      end if;
      if new.score1 is distinct from new.p1_score1 or new.score2 is distinct from new.p1_score2 then
        raise exception 'Le score officiel doit correspondre aux deux déclarations concordantes.';
      end if;
      if new.confirmed_by is distinct from v_caller then
        raise exception 'confirmed_by doit correspondre à votre identifiant.';
      end if;
      return new;
    end if;

    if v_declarations_match then
      raise exception 'Les deux déclarations sont identiques.';
    end if;
    if new.confirmed_by is not null then
      raise exception 'confirmed_by doit rester vide en cas de litige.';
    end if;
    if new.score1 is distinct from old.score1 or new.score2 is distinct from old.score2 then
      raise exception 'Le score officiel ne peut pas être modifié lors d''un litige.';
    end if;
    if new.disputed_by is distinct from v_caller then
      raise exception 'disputed_by doit correspondre à votre identifiant.';
    end if;
    return new;
  end if;

  raise exception 'Transition non autorisée sur ce match.';
end;
$$;

drop trigger if exists trg_enforce_season_match_update_rules on public.season_matches;
create trigger trg_enforce_season_match_update_rules
  before update on public.season_matches
  for each row execute function public.enforce_season_match_update_rules();

alter table public.season_matches enable row level security;

drop policy if exists "Lecture publique des matchs de saison" on public.season_matches;
create policy "Lecture publique des matchs de saison"
  on public.season_matches for select
  using (true);

drop policy if exists "Création des matchs de saison par admin" on public.season_matches;
create policy "Création des matchs de saison par admin"
  on public.season_matches for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Suppression des matchs de saison par admin" on public.season_matches;
create policy "Suppression des matchs de saison par admin"
  on public.season_matches for delete
  to authenticated
  using (public.is_super_admin());

drop policy if exists "Mise à jour match de saison par admin ou participants" on public.season_matches;
create policy "Mise à jour match de saison par admin ou participants"
  on public.season_matches for update
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.season_players sp
      where sp.id in (player1_id, player2_id) and sp.user_id = auth.uid()
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.season_players sp
      where sp.id in (player1_id, player2_id) and sp.user_id = auth.uid()
    )
  );
