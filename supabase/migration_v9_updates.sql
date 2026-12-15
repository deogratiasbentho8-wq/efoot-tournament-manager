-- ============================================================================
-- AUREO CAMPUS (eFootball) - Migration V9 :
--   1. Correction sauvegarde/saisie des informations joueur (profiles + RLS)
--   2. Saisons multi-catégories : 'university' | 'inter_state' | 'open' (Général)
--   3. Assouplissement inscription & RLS season_players pour les saisons 'open'
-- Script additif, idempotent et non destructif : ne supprime aucune donnée.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PROFILES : colonnes garanties + correction politique RLS UPDATE/INSERT
-- ----------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'deogratiasbentho8@gmail.com';
$$;

alter table public.profiles
  add column if not exists city text,
  add column if not exists university text,
  add column if not exists country text,
  add column if not exists is_banned boolean not null default false,
  add column if not exists banned_reason text,
  add column if not exists banned_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

update public.profiles
set is_banned = false
where is_banned is null;

create or replace function public.is_user_banned(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_banned from public.profiles where id = p_uid), false);
$$;

create index if not exists idx_profiles_country
  on public.profiles(country)
  where country is not null;

grant select on public.profiles to anon;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists "Lecture publique des profils" on public.profiles;
create policy "Lecture publique des profils"
  on public.profiles for select
  using (true);

drop policy if exists "Insertion de son propre profil" on public.profiles;
create policy "Insertion de son propre profil"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id or public.is_super_admin());

drop policy if exists "Mise à jour de son propre profil" on public.profiles;
drop policy if exists "Modification du profil par l'utilisateur" on public.profiles;
drop policy if exists "Modification du profil par l'utilisateur ou super admin" on public.profiles;
create policy "Modification du profil par l'utilisateur ou super admin"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_super_admin())
  with check (
    public.is_super_admin()
    or (
      auth.uid() = id
      and coalesce(is_banned, false) = public.is_user_banned(auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 2. SEASONS : autoriser 'university', 'inter_state' ET 'open' (Général / Ouvert)
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.seasons') is not null then
    alter table public.seasons
      add column if not exists competition_category text not null default 'open';

    alter table public.seasons
      alter column competition_category set default 'open';

    alter table public.seasons
      drop constraint if exists seasons_competition_category_check;

    alter table public.seasons
      add constraint seasons_competition_category_check
      check (competition_category in ('university', 'inter_state', 'open'));

    create or replace function public.enforce_season_admin_rules()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_caller uuid := auth.uid();
    begin
      if pg_trigger_depth() > 1 then
        return new;
      end if;

      if v_caller is null then
        if current_user in ('postgres', 'supabase_admin', 'service_role') then
          return new;
        end if;
        raise exception 'Authentification requise pour gérer une saison.';
      end if;

      if not public.is_super_admin() then
        raise exception 'Seul le super administrateur peut créer ou classer une saison.';
      end if;

      if new.competition_category is null then
        new.competition_category := 'open';
      end if;

      if new.competition_category not in ('university', 'inter_state', 'open') then
        raise exception 'Catégorie de saison invalide (university, inter_state ou open requis).';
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
-- 3. SEASON_PLAYERS : support complet de la catégorie 'open' sans bloquer
--    sur université/pays, tout en gardant la vérification pour 'university' et 'inter_state'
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
      if pg_trigger_depth() > 1 then
        return new;
      end if;

      if v_caller is null and current_user in ('postgres', 'supabase_admin', 'service_role') then
        return new;
      end if;

      select competition_category into v_cat
      from public.seasons
      where id = new.season_id;

      if v_cat is null then
        v_cat := 'open';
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
        else
          -- Catégorie 'open' : ouverte à tous sans restriction
          if length(new.city) = 0 and length(trim(coalesce(v_prof_city, ''))) > 0 then
            new.city := trim(v_prof_city);
          end if;
          if length(new.university) = 0 and length(trim(coalesce(v_prof_uni, ''))) > 0 then
            new.university := trim(v_prof_uni);
          end if;
          if new.country is null and length(trim(coalesce(v_prof_country, ''))) > 0 then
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

    -- Garantir que la politique RLS INSERT n'exige plus ville/université pour les saisons 'open'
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
