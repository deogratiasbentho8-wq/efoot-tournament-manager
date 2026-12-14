-- ============================================================================
-- eFoot Manager - Migration V6 : Catégories (Universitaire / Inter-États / Amicaux),
-- Pays sur les profils & Multi-Saisons
-- Script additif, idempotent et non destructif : ne supprime aucune donnée.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase (après migration_v3, v4, v5).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PROFILES : ajout du champ pays (country), conservation de ville & université
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists country text;

create index if not exists idx_profiles_country
  on public.profiles(country)
  where country is not null;

-- ----------------------------------------------------------------------------
-- 2. TOURNAMENTS : catégories ('university', 'inter_state', 'friendly')
--    - Tous les tournois existants deviennent 'friendly' (Amicaux) sans rien supprimer.
--    - Seul le super admin peut créer ou classer un tournoi en Universitaire ou Inter-États.
--    - is_official est synchronisé automatiquement : true pour university/inter_state, false pour friendly.
-- ----------------------------------------------------------------------------
alter table public.tournaments
  add column if not exists is_official boolean not null default false;

do $$
declare
  v_col_existed boolean;
begin
  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tournaments'
      and column_name = 'competition_category'
  ) into v_col_existed;

  if not v_col_existed then
    alter table public.tournaments
      add column competition_category text not null default 'friendly';

    -- Tous les tournois existants deviennent Amicaux (0 point au classement général)
    update public.tournaments
    set competition_category = 'friendly',
        is_official = false;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tournaments_competition_category_check'
  ) then
    alter table public.tournaments
      add constraint tournaments_competition_category_check
      check (competition_category in ('university', 'inter_state', 'friendly'));
  end if;
end $$;

create index if not exists idx_tournaments_official
  on public.tournaments(is_official);

create index if not exists idx_tournaments_competition_category
  on public.tournaments(competition_category);

create or replace function public.enforce_tournament_official_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.competition_category is null then
    new.competition_category := 'friendly';
  end if;

  if new.competition_category not in ('university', 'inter_state', 'friendly') then
    raise exception 'Catégorie de compétition invalide : %', new.competition_category;
  end if;

  -- Maintenance SQL Editor / service_role sans JWT ; refuser tout appel anonyme
  if v_caller is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then
      new.is_official := (new.competition_category in ('university', 'inter_state'));
      return new;
    end if;
    raise exception 'Authentification requise pour classer un tournoi.';
  end if;

  if tg_op = 'INSERT' then
    if (new.competition_category in ('university', 'inter_state') or coalesce(new.is_official, false) = true)
       and not public.is_super_admin() then
      raise exception 'Seul le super administrateur peut classer un tournoi en Universitaire ou Inter-États.';
    end if;

    if not public.is_super_admin() then
      new.competition_category := 'friendly';
      new.is_official := false;
    else
      if new.competition_category = 'friendly' and coalesce(new.is_official, false) = true then
        -- Si un appel legacy envoie seulement is_official=true sans catégorie, refuser l'ambiguïté
        raise exception 'Choisissez la catégorie Universitaire ou Inter-États pour un tournoi officiel.';
      end if;
      new.is_official := (new.competition_category in ('university', 'inter_state'));
    end if;

  elsif tg_op = 'UPDATE' then
    if (new.competition_category is distinct from old.competition_category
        or new.is_official is distinct from old.is_official)
       and not public.is_super_admin() then
      raise exception 'Seul le super administrateur peut modifier la catégorie ou le statut officiel d''un tournoi.';
    end if;

    if new.competition_category is distinct from old.competition_category then
      new.is_official := (new.competition_category in ('university', 'inter_state'));
    elsif new.is_official is distinct from old.is_official then
      if new.is_official = false then
        new.competition_category := 'friendly';
      elsif new.competition_category = 'friendly' then
        raise exception 'Choisissez la catégorie Universitaire ou Inter-États pour un tournoi officiel.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_tournament_official_flag on public.tournaments;
create trigger trg_enforce_tournament_official_flag
  before insert or update on public.tournaments
  for each row execute function public.enforce_tournament_official_flag();

-- ----------------------------------------------------------------------------
-- 3. PLAYERS : vérification d'éligibilité en base lors de l'inscription à un tournoi
--    - Universitaire : profil.university obligatoire
--    - Inter-États  : profil.country obligatoire
-- ----------------------------------------------------------------------------
create or replace function public.enforce_player_registration_eligibility()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_cat text;
  v_uni text;
  v_country text;
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if v_caller is null and current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;

  select competition_category into v_cat
  from public.tournaments
  where id = new.tournament_id;

  if v_cat is null then
    v_cat := 'friendly';
  end if;

  if v_cat = 'university' then
    if new.user_id is null then
      if not public.is_super_admin() then
        raise exception 'Un compte joueur avec université renseignée est obligatoire pour une compétition universitaire.';
      end if;
    else
      select university into v_uni
      from public.profiles
      where id = new.user_id;

      if length(trim(coalesce(v_uni, ''))) = 0 then
        raise exception 'Une université doit être renseignée dans votre profil pour vous inscrire à une compétition universitaire.';
      end if;
    end if;
  elsif v_cat = 'inter_state' then
    if new.user_id is null then
      if not public.is_super_admin() then
        raise exception 'Un compte joueur avec pays renseigné est obligatoire pour une compétition inter-États.';
      end if;
    else
      select country into v_country
      from public.profiles
      where id = new.user_id;

      if length(trim(coalesce(v_country, ''))) = 0 then
        raise exception 'Un pays doit être renseigné dans votre profil pour vous inscrire à une compétition inter-États.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_player_registration_eligibility on public.players;
create trigger trg_enforce_player_registration_eligibility
  before insert or update of tournament_id, user_id, registration_status
  on public.players
  for each row execute function public.enforce_player_registration_eligibility();

-- ----------------------------------------------------------------------------
-- 4. SEASONS : catégorie ('university' | 'inter_state') & contrôle super admin
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.seasons') is not null then
    if not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'seasons'
        and column_name = 'competition_category'
    ) then
      alter table public.seasons
        add column competition_category text not null default 'university';

      update public.seasons
      set competition_category = 'university'
      where competition_category is null or season_number = 1;
    end if;

    if not exists (
      select 1 from pg_constraint where conname = 'seasons_competition_category_check'
    ) then
      alter table public.seasons
        add constraint seasons_competition_category_check
        check (competition_category in ('university', 'inter_state'));
    end if;

    create or replace function public.enforce_season_admin_rules()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_caller uuid := auth.uid();
    begin
      if v_caller is null then
        if current_user in ('postgres', 'supabase_admin', 'service_role') then
          return new;
        end if;
        raise exception 'Authentification requise pour gérer une saison.';
      end if;

      if not public.is_super_admin() then
        raise exception 'Seul le super administrateur peut créer ou classer une saison.';
      end if;

      if new.competition_category not in ('university', 'inter_state') then
        raise exception 'Catégorie de saison invalide (university ou inter_state requis).';
      end if;

      return new;
    end;
    $fn$;

    drop trigger if exists trg_enforce_season_admin_rules on public.seasons;
    create trigger trg_enforce_season_admin_rules
      before insert or update on public.seasons
      for each row execute function public.enforce_season_admin_rules();
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. SEASON_PLAYERS : champ country, assouplissement NOT NULL pour Inter-États,
--    et vérification d'éligibilité (profil.university / profil.country) en base
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.season_players') is not null then
    alter table public.season_players
      add column if not exists country text;

    alter table public.season_players
      alter column city drop not null,
      alter column university drop not null;

    alter table public.season_players
      alter column city set default '',
      alter column university set default '';

    update public.season_players
    set city = coalesce(city, ''),
        university = coalesce(university, '')
    where city is null or university is null;

    create or replace function public.enforce_season_player_eligibility()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_caller uuid := auth.uid();
      v_cat text;
      v_prof_uni text;
      v_prof_country text;
      v_prof_city text;
    begin
      if v_caller is null and current_user in ('postgres', 'supabase_admin', 'service_role') then
        return new;
      end if;

      select competition_category into v_cat
      from public.seasons
      where id = new.season_id;

      if v_cat is null then
        v_cat := 'university';
      end if;

      new.city := coalesce(trim(new.city), '');
      new.university := coalesce(trim(new.university), '');
      new.country := nullif(trim(coalesce(new.country, '')), '');

      if new.user_id is not null then
        select university, country, city
        into v_prof_uni, v_prof_country, v_prof_city
        from public.profiles
        where id = new.user_id;

        if v_cat = 'university' then
          if length(trim(coalesce(v_prof_uni, ''))) = 0 then
            raise exception 'Une université doit être renseignée dans votre profil pour vous inscrire à une saison universitaire.';
          end if;
          if length(new.university) = 0 then
            new.university := trim(v_prof_uni);
          end if;
          if length(new.city) = 0 and length(trim(coalesce(v_prof_city, ''))) > 0 then
            new.city := trim(v_prof_city);
          end if;
          if length(new.city) = 0 then
            raise exception 'Renseignez votre ville pour vous inscrire à une saison universitaire.';
          end if;
        elsif v_cat = 'inter_state' then
          if length(trim(coalesce(v_prof_country, ''))) = 0 then
            raise exception 'Un pays doit être renseigné dans votre profil pour vous inscrire à une saison inter-États.';
          end if;
          if new.country is null then
            new.country := trim(v_prof_country);
          end if;
        end if;
      else
        if not public.is_super_admin() then
          raise exception 'Un compte joueur valide est requis pour participer à une saison officielle.';
        end if;
        if v_cat = 'university' and (length(new.university) = 0 or length(new.city) = 0) then
          raise exception 'Ville et université obligatoires pour une saison universitaire.';
        end if;
        if v_cat = 'inter_state' and new.country is null then
          raise exception 'Pays obligatoire pour une saison inter-États.';
        end if;
      end if;

      return new;
    end;
    $fn$;

    drop trigger if exists trg_enforce_season_player_eligibility on public.season_players;
    create trigger trg_enforce_season_player_eligibility
      before insert or update of season_id, user_id, city, university, country
      on public.season_players
      for each row execute function public.enforce_season_player_eligibility();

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
          and exists (
            select 1 from public.seasons s
            where s.id = season_id and s.status = 'registration'
          )
        )
      );
  end if;
end $$;
