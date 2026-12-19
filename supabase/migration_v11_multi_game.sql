-- ============================================================================
-- ARENA PUGILUM - Migration V11 : Support Multi-Jeux
--   Jeux supportés : 'efootball' (défaut) | 'dls' | 'fc_mobile'
--   1. Colonne immuable "game" sur tournaments, seasons, friendly_league_matches, efootball_news
--   2. seasons : unicité par (game, season_number)
--   3. friendly_league_players : clé composite (user_id, game), Elo/stats par jeu,
--      ville & université partagées et verrouillées après le 1er match quel que soit le jeu
--   4. friendly_league_matches : vérification même jeu, plafond 3 matchs/jour/jeu, calcul Elo V8 par jeu
--   5. profiles : pseudos facultatifs par jeu (pseudo_efootball, pseudo_dls, pseudo_fc_mobile)
--
-- Script additif, idempotent et non destructif : conserve toutes les données et règles V2-V10.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. HELPER : validation stricte de l'identifiant de jeu
-- ----------------------------------------------------------------------------
create or replace function public.is_valid_game_id(p_game text)
returns boolean
language sql
immutable
as $$
  select p_game in ('efootball', 'dls', 'fc_mobile');
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES : pseudos facultatifs par jeu
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists pseudo_efootball text,
  add column if not exists pseudo_dls text,
  add column if not exists pseudo_fc_mobile text;

-- ----------------------------------------------------------------------------
-- 2. TOURNAMENTS : colonne "game" indépendante de competition_category & immuable
-- ----------------------------------------------------------------------------
alter table public.tournaments
  add column if not exists game text not null default 'efootball';

update public.tournaments
set game = 'efootball'
where game is null or trim(game) = '' or not public.is_valid_game_id(game);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tournaments_game_check'
  ) then
    alter table public.tournaments
      add constraint tournaments_game_check
      check (game in ('efootball', 'dls', 'fc_mobile'));
  end if;
end $$;

create index if not exists idx_tournaments_game
  on public.tournaments(game);

create or replace function public.enforce_tournament_official_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if new.game is null or trim(new.game) = '' then
    new.game := 'efootball';
  else
    new.game := trim(new.game);
  end if;

  if not public.is_valid_game_id(new.game) then
    raise exception 'Jeu invalide : % (attendu : efootball, dls ou fc_mobile).', new.game;
  end if;

  if tg_op = 'UPDATE' and new.game is distinct from old.game then
    raise exception 'Le jeu d''un tournoi ne peut pas être modifié après création.';
  end if;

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
-- 3. SEASONS : colonne immuable "game" & unicité (game, season_number)
-- ----------------------------------------------------------------------------
do $$
declare
  v_conname text;
begin
  if to_regclass('public.seasons') is not null then
    alter table public.seasons
      add column if not exists game text not null default 'efootball';

    update public.seasons
    set game = 'efootball'
    where game is null or trim(game) = '' or not public.is_valid_game_id(game);

    if not exists (
      select 1 from pg_constraint where conname = 'seasons_game_check'
    ) then
      alter table public.seasons
        add constraint seasons_game_check
        check (game in ('efootball', 'dls', 'fc_mobile'));
    end if;

    -- Supprimer toute contrainte unique globale portant uniquement sur season_number
    for v_conname in
      select c.conname
      from pg_constraint c
      join pg_attribute a
        on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.conrelid = 'public.seasons'::regclass
        and c.contype = 'u'
        and array_length(c.conkey, 1) = 1
        and a.attname = 'season_number'
    loop
      execute format('alter table public.seasons drop constraint if exists %I', v_conname);
    end loop;

    drop index if exists seasons_season_number_key;

    create unique index if not exists idx_seasons_game_season_number_unique
      on public.seasons(game, season_number);

    create index if not exists idx_seasons_game
      on public.seasons(game, season_number desc);

    create or replace function public.enforce_season_admin_rules()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_caller uuid := auth.uid();
    begin
      if new.game is null or trim(new.game) = '' then
        new.game := 'efootball';
      else
        new.game := trim(new.game);
      end if;

      if not public.is_valid_game_id(new.game) then
        raise exception 'Jeu de saison invalide : % (attendu : efootball, dls ou fc_mobile).', new.game;
      end if;

      if tg_op = 'UPDATE' and new.game is distinct from old.game then
        raise exception 'Le jeu d''une saison ne peut pas être modifié après création.';
      end if;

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
-- 4. LIGUE AMICALE JOUEURS (public.friendly_league_players) :
--    - Clé primaire composite (user_id, game)
--    - Lignes existantes migrées vers game = 'efootball'
--    - Elo & stats séparés par jeu ; ville & université communes & verrouillées
--      dès qu'un match a été joué dans N'IMPORTE QUEL jeu
-- ----------------------------------------------------------------------------
do $$
declare
  v_pk_name text;
  v_pk_cols text[];
begin
  if to_regclass('public.friendly_league_players') is not null then
    alter table public.friendly_league_players
      add column if not exists game text not null default 'efootball';

    update public.friendly_league_players
    set game = 'efootball'
    where game is null or trim(game) = '' or not public.is_valid_game_id(game);

    if not exists (
      select 1 from pg_constraint where conname = 'friendly_league_players_game_check'
    ) then
      alter table public.friendly_league_players
        add constraint friendly_league_players_game_check
        check (game in ('efootball', 'dls', 'fc_mobile'));
    end if;

    -- Migrer la clé primaire vers (user_id, game) de façon idempotente
    select
      c.conname,
      array_agg(a.attname::text order by k.ord)
    into v_pk_name, v_pk_cols
    from pg_constraint c
    cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.conrelid = 'public.friendly_league_players'::regclass
      and c.contype = 'p'
    group by c.conname;

    if v_pk_name is null or v_pk_cols is distinct from array['user_id', 'game'] then
      if v_pk_name is not null then
        execute format('alter table public.friendly_league_players drop constraint %I', v_pk_name);
      end if;
      alter table public.friendly_league_players
        add primary key (user_id, game);
    end if;

    drop index if exists idx_fl_players_elo;
    create index if not exists idx_fl_players_elo
      on public.friendly_league_players(game, elo_rating desc, wins desc, matches_played desc);

    create index if not exists idx_fl_players_user_id
      on public.friendly_league_players(user_id);

    create or replace function public.enforce_friendly_league_player_rules()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_caller uuid := auth.uid();
      v_is_admin boolean := false;
      v_has_played_any boolean := false;
      v_locked_city text;
      v_locked_uni text;
    begin
      new.updated_at := now();

      if new.game is null or trim(new.game) = '' then
        new.game := 'efootball';
      else
        new.game := trim(new.game);
      end if;

      if not public.is_valid_game_id(new.game) then
        raise exception 'Jeu invalide pour la Ligue Amicale : %.', new.game;
      end if;

      if tg_op = 'UPDATE' and new.game is distinct from old.game then
        raise exception 'Le jeu d''une inscription Ligue Amicale ne peut pas être modifié.';
      end if;

      -- Mise à jour interne (calcul Elo ou synchronisation ville/université entre jeux)
      if pg_trigger_depth() > 1 then
        return new;
      end if;

      if v_caller is null then
        if current_user in ('postgres', 'supabase_admin', 'service_role') then
          return new;
        end if;
        raise exception 'Authentification requise.';
      end if;

      v_is_admin := public.is_super_admin();

      if not v_is_admin and public.is_user_banned(v_caller) then
        raise exception 'Votre compte est suspendu. Action impossible.';
      end if;

      if not v_is_admin and v_caller <> new.user_id then
        raise exception 'Vous ne pouvez modifier que votre propre profil Ligue Amicale.';
      end if;

      if not public.is_valid_friendly_city(coalesce(new.city, '')) then
        raise exception 'Veuillez choisir une ville valide dans la liste proposée.';
      end if;

      if not public.is_valid_friendly_university(coalesce(new.university, '')) then
        raise exception 'Veuillez choisir une université valide dans la liste proposée.';
      end if;

      if tg_op = 'INSERT' then
        if not v_is_admin then
          -- Vérifier si le joueur a déjà joué au moins 1 match sur un autre jeu :
          -- ville et université sont communes et verrouillées entre les jeux.
          select city, university
          into v_locked_city, v_locked_uni
          from public.friendly_league_players
          where user_id = new.user_id
            and matches_played > 0
          order by updated_at desc
          limit 1;

          if found then
            if new.city is distinct from v_locked_city
               or new.university is distinct from v_locked_uni then
              raise exception 'Après votre premier match classé, seul le super administrateur peut modifier votre ville ou votre université.';
            end if;
          end if;

          new.elo_rating := 1000;
          new.matches_played := 0;
          new.wins := 0;
          new.draws := 0;
          new.losses := 0;
        else
          new.elo_rating := greatest(800, coalesce(new.elo_rating, 1000));
        end if;
        return new;
      end if;

      -- tg_op = 'UPDATE'
      if new.user_id <> old.user_id or new.created_at is distinct from old.created_at then
        raise exception 'Identifiant joueur immuable.';
      end if;

      if not v_is_admin then
        if new.elo_rating is distinct from old.elo_rating
           or new.matches_played is distinct from old.matches_played
           or new.wins is distinct from old.wins
           or new.draws is distinct from old.draws
           or new.losses is distinct from old.losses then
          raise exception 'Les points Elo et statistiques sont calculés uniquement côté serveur.';
        end if;

        select exists(
          select 1
          from public.friendly_league_players
          where user_id = new.user_id
            and matches_played > 0
        ) into v_has_played_any;

        if v_has_played_any
           and (new.city is distinct from old.city or new.university is distinct from old.university) then
          raise exception 'Après votre premier match classé, seul le super administrateur peut modifier votre ville ou votre université.';
        end if;
      end if;

      return new;
    end;
    $fn$;

    drop trigger if exists trg_enforce_friendly_league_player_rules on public.friendly_league_players;
    create trigger trg_enforce_friendly_league_player_rules
      before insert or update on public.friendly_league_players
      for each row execute function public.enforce_friendly_league_player_rules();

    -- Synchroniser automatiquement ville & université sur tous les jeux du même joueur
    create or replace function public.sync_friendly_league_shared_location()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    begin
      if pg_trigger_depth() > 1 then
        return null;
      end if;

      update public.friendly_league_players
      set
        city = new.city,
        university = new.university,
        updated_at = now()
      where user_id = new.user_id
        and game <> new.game
        and (city is distinct from new.city or university is distinct from new.university);

      return null;
    end;
    $fn$;

    drop trigger if exists trg_sync_friendly_league_shared_location on public.friendly_league_players;
    create trigger trg_sync_friendly_league_shared_location
      after insert or update of city, university on public.friendly_league_players
      for each row execute function public.sync_friendly_league_shared_location();
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. LIGUE AMICALE MATCHS (public.friendly_league_matches) :
--    - Colonne immuable "game"
--    - Les deux joueurs doivent être inscrits au même jeu
--    - Plafond 3 matchs/jour par jeu + calcul Elo V8 (1000, K=32, plancher 800) par jeu
--    - Conserve les captures optionnelles de la V10
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.friendly_league_matches') is not null then
    alter table public.friendly_league_matches
      add column if not exists game text not null default 'efootball';

    update public.friendly_league_matches
    set game = 'efootball'
    where game is null or trim(game) = '' or not public.is_valid_game_id(game);

    if not exists (
      select 1 from pg_constraint where conname = 'friendly_league_matches_game_check'
    ) then
      alter table public.friendly_league_matches
        add constraint friendly_league_matches_game_check
        check (game in ('efootball', 'dls', 'fc_mobile'));
    end if;

    create index if not exists idx_fl_matches_game_status
      on public.friendly_league_matches(game, status, created_at desc);

    create index if not exists idx_fl_matches_pair_day_game
      on public.friendly_league_matches (
        game,
        least(challenger_id, challenged_id),
        greatest(challenger_id, challenged_id),
        match_day
      );

    create or replace function public.enforce_friendly_league_match_rules()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_caller uuid := auth.uid();
      v_is_admin boolean := false;
      v_today date := (timezone('Africa/Porto-Novo', now()))::date;
      v_finished_today integer := 0;
      v_active_pair integer := 0;
      v_pending_pair integer := 0;
      v_p1_exists boolean := false;
      v_p2_exists boolean := false;
      v_is_p1 boolean := false;
      v_is_p2 boolean := false;
      v_declarations_match boolean := false;
      v_score_or_decl_changed boolean := false;
      v_r1 integer;
      v_r2 integer;
      v_e1 numeric;
      v_e2 numeric;
      v_s1 numeric;
      v_s2 numeric;
      v_after1 integer;
      v_after2 integer;
      v_delta1 integer;
      v_delta2 integer;
      v_first_uid uuid;
      v_second_uid uuid;
    begin
      new.updated_at := now();

      if new.game is null or trim(new.game) = '' then
        new.game := 'efootball';
      else
        new.game := trim(new.game);
      end if;

      if not public.is_valid_game_id(new.game) then
        raise exception 'Jeu invalide pour ce match : %.', new.game;
      end if;

      if tg_op = 'UPDATE' and new.game is distinct from old.game then
        raise exception 'Le jeu d''un match ne peut pas être modifié après création.';
      end if;

      if pg_trigger_depth() > 1 then
        return new;
      end if;

      if v_caller is null then
        if current_user in ('postgres', 'supabase_admin', 'service_role') then
          return new;
        end if;
        raise exception 'Authentification requise.';
      end if;

      v_is_admin := public.is_super_admin();

      if new.challenger_id = new.challenged_id then
        raise exception 'Vous ne pouvez pas vous défier vous-même.';
      end if;

      if not v_is_admin and public.is_user_banned(v_caller) then
        raise exception 'Votre compte est suspendu. Action impossible.';
      end if;

      if tg_op = 'INSERT' then
        if not v_is_admin and v_caller <> new.challenger_id then
          raise exception 'Vous devez envoyer le défi depuis votre propre compte.';
        end if;

        if public.is_user_banned(new.challenged_id) then
          raise exception 'Ce joueur est actuellement suspendu et ne peut pas recevoir de défi.';
        end if;

        select exists(
          select 1 from public.friendly_league_players
          where user_id = new.challenger_id and game = new.game
        ) into v_p1_exists;

        select exists(
          select 1 from public.friendly_league_players
          where user_id = new.challenged_id and game = new.game
        ) into v_p2_exists;

        if not v_p1_exists then
          raise exception 'Configurez d''abord votre ville et votre université en Ligue Amicale pour ce jeu avant de défier un joueur.';
        end if;

        if not v_p2_exists then
          raise exception 'Ce joueur n''est pas encore inscrit sur ce jeu en Ligue Amicale.';
        end if;

        select count(*) into v_pending_pair
        from public.friendly_league_matches m
        where m.game = new.game
          and least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
          and m.status = 'pending_acceptance';

        if v_pending_pair > 0 then
          raise exception 'Un défi est déjà en attente entre vous et ce joueur sur ce jeu.';
        end if;

        select count(*) into v_finished_today
        from public.friendly_league_matches m
        where m.game = new.game
          and least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
          and m.status = 'finished'
          and (timezone('Africa/Porto-Novo', coalesce(m.finished_at, m.updated_at, m.created_at)))::date = v_today;

        select count(*) into v_active_pair
        from public.friendly_league_matches m
        where m.game = new.game
          and least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
          and m.status in ('accepted', 'pending_confirmation', 'disputed');

        if v_finished_today + v_active_pair >= 3 then
          raise exception 'Limite atteinte : maximum 3 matchs classés par jour entre les deux mêmes joueurs sur ce jeu.';
        end if;

        new.status := 'pending_acceptance';
        new.score1 := null;
        new.score2 := null;
        new.p1_score1 := null;
        new.p1_score2 := null;
        new.p1_proof_url := null;
        new.p1_submitted_at := null;
        new.p2_score1 := null;
        new.p2_score2 := null;
        new.p2_proof_url := null;
        new.p2_submitted_at := null;
        new.submitted_by := null;
        new.confirmed_by := null;
        new.disputed_by := null;
        new.dispute_reason := null;
        new.admin_resolution_note := null;
        new.admin_decided_at := null;
        new.p1_elo_before := null;
        new.p1_elo_after := null;
        new.p1_elo_delta := null;
        new.p2_elo_before := null;
        new.p2_elo_after := null;
        new.p2_elo_delta := null;
        new.elo_applied := false;
        new.match_day := v_today;
        new.accepted_at := null;
        new.finished_at := null;

        return new;
      end if;

      if new.challenger_id <> old.challenger_id
         or new.challenged_id <> old.challenged_id
         or new.created_at is distinct from old.created_at then
        raise exception 'Les participants et la date de création du défi sont immuables.';
      end if;

      if old.elo_applied then
        raise exception 'Ce match est déjà clôturé et ses points Elo ont déjà été attribués.';
      end if;

      if old.status in ('declined', 'cancelled', 'finished') and not v_is_admin then
        raise exception 'Ce match est déjà clôturé.';
      end if;

      if new.elo_applied is distinct from old.elo_applied
         or new.p1_elo_before is distinct from old.p1_elo_before
         or new.p1_elo_after is distinct from old.p1_elo_after
         or new.p1_elo_delta is distinct from old.p1_elo_delta
         or new.p2_elo_before is distinct from old.p2_elo_before
         or new.p2_elo_after is distinct from old.p2_elo_after
         or new.p2_elo_delta is distinct from old.p2_elo_delta then
        raise exception 'Les points Elo sont calculés exclusivement par la base de données.';
      end if;

      v_is_p1 := (v_caller = old.challenger_id);
      v_is_p2 := (v_caller = old.challenged_id);

      if v_is_admin then
        if new.status = 'finished' then
          if new.score1 is null or new.score2 is null or new.score1 < 0 or new.score2 < 0 then
            raise exception 'Scores officiels valides obligatoires pour trancher le match.';
          end if;
          new.admin_decided_at := coalesce(new.admin_decided_at, now());
          new.confirmed_by := coalesce(new.confirmed_by, v_caller);
        elsif new.status not in ('pending_acceptance', 'declined', 'cancelled', 'accepted', 'pending_confirmation', 'disputed') then
          raise exception 'Statut invalide.';
        end if;
      else
        if not v_is_p1 and not v_is_p2 then
          raise exception 'Seuls les deux participants ou le super administrateur peuvent modifier ce match.';
        end if;

        if new.admin_resolution_note is distinct from old.admin_resolution_note
           or new.admin_decided_at is distinct from old.admin_decided_at
           or new.finished_at is distinct from old.finished_at
           or new.accepted_at is distinct from old.accepted_at
           or new.match_day is distinct from old.match_day then
          raise exception 'Seul le super administrateur ou le système peut modifier ces champs officiels.';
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
            raise exception 'Votre déclaration (joueur 1) est déjà verrouillée.';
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
            raise exception 'Votre déclaration (joueur 2) est déjà verrouillée.';
          end if;
        end if;

        v_score_or_decl_changed := (
          new.score1 is distinct from old.score1
          or new.score2 is distinct from old.score2
          or new.submitted_by is distinct from old.submitted_by
          or new.confirmed_by is distinct from old.confirmed_by
          or new.p1_score1 is distinct from old.p1_score1
          or new.p1_score2 is distinct from old.p1_score2
          or new.p1_proof_url is distinct from old.p1_proof_url
          or new.p1_submitted_at is distinct from old.p1_submitted_at
          or new.p2_score1 is distinct from old.p2_score1
          or new.p2_score2 is distinct from old.p2_score2
          or new.p2_proof_url is distinct from old.p2_proof_url
          or new.p2_submitted_at is distinct from old.p2_submitted_at
        );

        if old.status = 'pending_acceptance' then
          if v_score_or_decl_changed then
            raise exception 'Impossible de déclarer un score avant l''acceptation du défi.';
          end if;

          if new.status = 'accepted' then
            if not v_is_p2 then
              raise exception 'Seul le joueur défié peut accepter ce défi.';
            end if;
            select count(*) into v_finished_today
            from public.friendly_league_matches m
            where m.id <> old.id
              and m.game = old.game
              and least(m.challenger_id, m.challenged_id) = least(old.challenger_id, old.challenged_id)
              and greatest(m.challenger_id, m.challenged_id) = greatest(old.challenger_id, old.challenged_id)
              and m.status = 'finished'
              and (timezone('Africa/Porto-Novo', coalesce(m.finished_at, m.updated_at, m.created_at)))::date = v_today;

            select count(*) into v_active_pair
            from public.friendly_league_matches m
            where m.id <> old.id
              and m.game = old.game
              and least(m.challenger_id, m.challenged_id) = least(old.challenger_id, old.challenged_id)
              and greatest(m.challenger_id, m.challenged_id) = greatest(old.challenger_id, old.challenged_id)
              and m.status in ('accepted', 'pending_confirmation', 'disputed');

            if v_finished_today + v_active_pair >= 3 then
              raise exception 'Limite atteinte : maximum 3 matchs classés par jour entre les deux mêmes joueurs sur ce jeu.';
            end if;

            new.accepted_at := now();
            return new;
          elsif new.status = 'declined' then
            if not v_is_p2 then
              raise exception 'Seul le joueur défié peut refuser ce défi.';
            end if;
            return new;
          elsif new.status = 'cancelled' then
            if not v_is_p1 then
              raise exception 'Seul l''auteur du défi peut l''annuler avant acceptation.';
            end if;
            return new;
          else
            raise exception 'Transition non autorisée depuis un défi en attente.';
          end if;
        end if;

        if old.status = 'disputed' then
          raise exception 'Ce match est en litige. Seul le super administrateur peut le trancher.';
        end if;

        if new.status = 'disputed' and not v_score_or_decl_changed then
          if new.disputed_by is distinct from v_caller
             or length(trim(coalesce(new.dispute_reason, ''))) = 0 then
            raise exception 'Motif et identifiant obligatoires pour ouvrir un litige.';
          end if;
          return new;
        end if;

        if old.status = 'accepted' then
          if new.status <> 'pending_confirmation' then
            raise exception 'La première déclaration doit passer le match en attente de confirmation.';
          end if;
          if old.submitted_by is not null or new.submitted_by is distinct from v_caller then
            raise exception 'submitted_by doit correspondre à votre propre identifiant.';
          end if;
          if new.confirmed_by is not null then
            raise exception 'confirmed_by ne peut pas être défini lors de la première déclaration.';
          end if;

          if v_is_p1 and new.p1_submitted_at is not null and old.p1_submitted_at is null then
            if new.p1_score1 is null or new.p1_score2 is null
               or new.p1_score1 < 0 or new.p1_score2 < 0 then
              raise exception 'Score valide obligatoire pour déclarer le match.';
            end if;
            new.p1_proof_url := nullif(trim(coalesce(new.p1_proof_url, '')), '');
            if new.score1 is distinct from new.p1_score1 or new.score2 is distinct from new.p1_score2 then
              raise exception 'Le score affiché doit correspondre à votre déclaration.';
            end if;
            return new;
          elsif v_is_p2 and new.p2_submitted_at is not null and old.p2_submitted_at is null then
            if new.p2_score1 is null or new.p2_score2 is null
               or new.p2_score1 < 0 or new.p2_score2 < 0 then
              raise exception 'Score valide obligatoire pour déclarer le match.';
            end if;
            new.p2_proof_url := nullif(trim(coalesce(new.p2_proof_url, '')), '');
            if new.score1 is distinct from new.p2_score1 or new.score2 is distinct from new.p2_score2 then
              raise exception 'Le score affiché doit correspondre à votre déclaration.';
            end if;
            return new;
          end if;

          raise exception 'Score valide obligatoire pour déclarer le match.';
        end if;

        if old.status = 'pending_confirmation' then
          if new.status not in ('finished', 'disputed') then
            raise exception 'Transition non autorisée pour ce match.';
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
            raise exception 'Score valide obligatoire pour déclarer le match.';
          end if;

          if v_is_p1 then
            new.p1_proof_url := nullif(trim(coalesce(new.p1_proof_url, '')), '');
          else
            new.p2_proof_url := nullif(trim(coalesce(new.p2_proof_url, '')), '');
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
          else
            if v_declarations_match then
              raise exception 'Les deux déclarations sont identiques : le match doit être validé.';
            end if;
            if new.confirmed_by is not null then
              raise exception 'confirmed_by doit rester vide en cas de litige.';
            end if;
            if new.score1 is distinct from old.score1 or new.score2 is distinct from old.score2 then
              raise exception 'Le score officiel ne peut pas être modifié lors d''un passage en litige.';
            end if;
            if new.disputed_by is distinct from v_caller then
              raise exception 'disputed_by doit correspondre à votre identifiant.';
            end if;
            return new;
          end if;
        else
          raise exception 'Transition non autorisée sur ce match.';
        end if;
      end if;

      -- ----------------------------------------------------------------------
      -- CALCUL ELO SERVEUR UNIQUE PAR JEU (K = 32, départ 1000, plancher 800)
      -- ----------------------------------------------------------------------
      if not old.elo_applied and new.status = 'finished' then
        if new.score1 is null or new.score2 is null or new.score1 < 0 or new.score2 < 0 then
          raise exception 'Score final invalide pour le calcul Elo.';
        end if;

        select count(*) into v_finished_today
        from public.friendly_league_matches m
        where m.id <> old.id
          and m.game = old.game
          and least(m.challenger_id, m.challenged_id) = least(old.challenger_id, old.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(old.challenger_id, old.challenged_id)
          and m.status = 'finished'
          and (timezone('Africa/Porto-Novo', coalesce(m.finished_at, m.updated_at, m.created_at)))::date = v_today;

        if v_finished_today >= 3 then
          raise exception 'Limite quotidienne atteinte : 3 matchs classés déjà validés aujourd''hui entre ces deux joueurs sur ce jeu.';
        end if;

        v_first_uid := least(old.challenger_id, old.challenged_id);
        v_second_uid := greatest(old.challenger_id, old.challenged_id);

        perform 1 from public.friendly_league_players
        where user_id = v_first_uid and game = old.game
        for update;

        perform 1 from public.friendly_league_players
        where user_id = v_second_uid and game = old.game
        for update;

        select elo_rating into v_r1
        from public.friendly_league_players
        where user_id = old.challenger_id and game = old.game;

        select elo_rating into v_r2
        from public.friendly_league_players
        where user_id = old.challenged_id and game = old.game;

        if v_r1 is null or v_r2 is null then
          raise exception 'Les deux joueurs doivent être inscrits sur ce jeu en Ligue Amicale.';
        end if;

        v_e1 := 1.0 / (1.0 + power(10.0, ((v_r2 - v_r1)::numeric / 400.0)));
        v_e2 := 1.0 - v_e1;

        if new.score1 > new.score2 then
          v_s1 := 1.0;
          v_s2 := 0.0;
        elsif new.score1 < new.score2 then
          v_s1 := 0.0;
          v_s2 := 1.0;
        else
          v_s1 := 0.5;
          v_s2 := 0.5;
        end if;

        v_after1 := greatest(800, v_r1 + round(32.0 * (v_s1 - v_e1))::integer);
        v_after2 := greatest(800, v_r2 + round(32.0 * (v_s2 - v_e2))::integer);

        v_delta1 := v_after1 - v_r1;
        v_delta2 := v_after2 - v_r2;

        new.p1_elo_before := v_r1;
        new.p1_elo_after := v_after1;
        new.p1_elo_delta := v_delta1;
        new.p2_elo_before := v_r2;
        new.p2_elo_after := v_after2;
        new.p2_elo_delta := v_delta2;
        new.elo_applied := true;
        new.finished_at := coalesce(new.finished_at, now());
        new.match_day := v_today;

        update public.friendly_league_players
        set
          elo_rating = v_after1,
          matches_played = matches_played + 1,
          wins = wins + case when new.score1 > new.score2 then 1 else 0 end,
          draws = draws + case when new.score1 = new.score2 then 1 else 0 end,
          losses = losses + case when new.score1 < new.score2 then 1 else 0 end,
          updated_at = now()
        where user_id = old.challenger_id
          and game = old.game;

        update public.friendly_league_players
        set
          elo_rating = v_after2,
          matches_played = matches_played + 1,
          wins = wins + case when new.score2 > new.score1 then 1 else 0 end,
          draws = draws + case when new.score2 = new.score1 then 1 else 0 end,
          losses = losses + case when new.score2 < new.score1 then 1 else 0 end,
          updated_at = now()
        where user_id = old.challenged_id
          and game = old.game;
      end if;

      return new;
    end;
    $fn$;

    drop trigger if exists trg_enforce_friendly_league_match_rules on public.friendly_league_matches;
    create trigger trg_enforce_friendly_league_match_rules
      before insert or update on public.friendly_league_matches
      for each row execute function public.enforce_friendly_league_match_rules();
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. ACTUALITÉS (public.efootball_news) : colonne "game"
--    - eFootball : flux Steam + Gemini conservé
--    - DLS & FC Mobile : publication manuelle par le super admin avec lien source
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.efootball_news') is not null then
    alter table public.efootball_news
      add column if not exists game text not null default 'efootball';

    update public.efootball_news
    set game = 'efootball'
    where game is null or trim(game) = '' or not public.is_valid_game_id(game);

    if not exists (
      select 1 from pg_constraint where conname = 'efootball_news_game_check'
    ) then
      alter table public.efootball_news
        add constraint efootball_news_game_check
        check (game in ('efootball', 'dls', 'fc_mobile'));
    end if;

    create index if not exists idx_efootball_news_game_published
      on public.efootball_news(game, published_at desc);
  end if;
end $$;
