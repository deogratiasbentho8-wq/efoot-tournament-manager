-- ============================================================================
-- eFoot Manager - Migration V8 : Ligue Amicale (Friendly League) avec Elo & Anti-triche
-- Script additif, idempotent et non destructif : ne modifie ni ne supprime aucune donnée.
-- Complètement séparé des tournois, des Saisons et du classement général.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase (après schema.sql & migrations v2–v7).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. HELPERS : listes autorisées Ville & Université (pas de texte libre)
-- ----------------------------------------------------------------------------

create or replace function public.is_valid_friendly_city(p_city text)
returns boolean
language sql
immutable
as $$
  select p_city = any (array[
    'Abomey',
    'Abomey-Calavi',
    'Allada',
    'Aplahoué',
    'Bohicon',
    'Comè',
    'Cotonou',
    'Dassa-Zoumè',
    'Djougou',
    'Dogbo',
    'Grand-Popo',
    'Kandi',
    'Kétou',
    'Kouandé',
    'Lokossa',
    'Malanville',
    'Natitingou',
    'Nikki',
    'Ouidah',
    'Parakou',
    'Pobè',
    'Porto-Novo',
    'Sakété',
    'Savalou',
    'Savè',
    'Sèmè-Podji',
    'Tchaourou',
    'Autre / Diaspora'
  ]);
$$;

create or replace function public.is_valid_friendly_university(p_university text)
returns boolean
language sql
immutable
as $$
  select p_university = any (array[
    'NONE',
    'UAC (Abomey-Calavi)',
    'UP (Parakou)',
    'UNSTIM (Abomey)',
    'UNA (Porto-Novo / Kétou)',
    'EPAC (UAC)',
    'IFRI (UAC)',
    'ENEAM (UAC)',
    'FSS (UAC)',
    'FASEG / FADESP / FASHS (UAC)',
    'INSTI / IUT Lokossa',
    'UCAO-UUB Cotonou',
    'ESGIS Bénin',
    'Pigier Bénin',
    'HECM Bénin',
    'Epitech Bénin',
    'ISM Adonaï',
    'UATM Gasa-Formation',
    'IRGIB-Africa',
    'HNAUB (Houdegbe)',
    'Autre université'
  ]);
$$;

-- ----------------------------------------------------------------------------
-- 2. TABLE : public.friendly_league_players
--    Elo départ : 1000 | Plancher : 800 | Verrou ville/université après 1er match
-- ----------------------------------------------------------------------------

create table if not exists public.friendly_league_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  city text not null,
  university text not null default 'NONE',
  elo_rating integer not null default 1000 check (elo_rating >= 800),
  matches_played integer not null default 0 check (matches_played >= 0),
  wins integer not null default 0 check (wins >= 0),
  draws integer not null default 0 check (draws >= 0),
  losses integer not null default 0 check (losses >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fl_players_elo
  on public.friendly_league_players(elo_rating desc, wins desc, matches_played desc);

create index if not exists idx_fl_players_city
  on public.friendly_league_players(city);

create index if not exists idx_fl_players_university
  on public.friendly_league_players(university);

create or replace function public.enforce_friendly_league_player_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_is_admin boolean := false;
begin
  new.updated_at := now();

  -- Mise à jour interne (ex. calcul Elo par enforce_friendly_league_match_rules)
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  -- Maintenance SQL Editor / service_role sans JWT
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
      -- Aucun joueur ne peut initialiser ou truquer ses points Elo ou ses stats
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
    -- Interdiction absolue de modifier son Elo ou ses compteurs côté client
    if new.elo_rating is distinct from old.elo_rating
       or new.matches_played is distinct from old.matches_played
       or new.wins is distinct from old.wins
       or new.draws is distinct from old.draws
       or new.losses is distinct from old.losses then
      raise exception 'Les points Elo et statistiques sont calculés uniquement côté serveur.';
    end if;

    -- Verrouillage ville / université après le 1er match classé
    if old.matches_played > 0
       and (new.city is distinct from old.city or new.university is distinct from old.university) then
      raise exception 'Après votre premier match classé, seul le super administrateur peut modifier votre ville ou votre université.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_friendly_league_player_rules on public.friendly_league_players;
create trigger trg_enforce_friendly_league_player_rules
  before insert or update on public.friendly_league_players
  for each row execute function public.enforce_friendly_league_player_rules();

-- ----------------------------------------------------------------------------
-- 3. TABLE : public.friendly_league_matches
--    Défis 1v1, double déclaration avec preuve, litiges & calcul Elo unique
-- ----------------------------------------------------------------------------

create table if not exists public.friendly_league_matches (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  challenged_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending_acceptance'
    check (status in (
      'pending_acceptance',
      'declined',
      'cancelled',
      'accepted',
      'pending_confirmation',
      'disputed',
      'finished'
    )),
  score1 integer check (score1 is null or score1 >= 0),
  score2 integer check (score2 is null or score2 >= 0),
  p1_score1 integer check (p1_score1 is null or p1_score1 >= 0),
  p1_score2 integer check (p1_score2 is null or p1_score2 >= 0),
  p1_proof_url text,
  p1_submitted_at timestamptz,
  p2_score1 integer check (p2_score1 is null or p2_score1 >= 0),
  p2_score2 integer check (p2_score2 is null or p2_score2 >= 0),
  p2_proof_url text,
  p2_submitted_at timestamptz,
  submitted_by uuid references auth.users(id) on delete set null,
  confirmed_by uuid references auth.users(id) on delete set null,
  disputed_by uuid references auth.users(id) on delete set null,
  dispute_reason text,
  admin_resolution_note text,
  admin_decided_at timestamptz,
  p1_elo_before integer,
  p1_elo_after integer,
  p1_elo_delta integer,
  p2_elo_before integer,
  p2_elo_after integer,
  p2_elo_delta integer,
  elo_applied boolean not null default false,
  match_day date not null default (timezone('Africa/Porto-Novo', now()))::date,
  accepted_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fl_matches_no_self check (challenger_id <> challenged_id)
);

create index if not exists idx_fl_matches_challenger on public.friendly_league_matches(challenger_id, created_at desc);
create index if not exists idx_fl_matches_challenged on public.friendly_league_matches(challenged_id, created_at desc);
create index if not exists idx_fl_matches_status on public.friendly_league_matches(status, created_at desc);
create index if not exists idx_fl_matches_pair_day
  on public.friendly_league_matches (
    least(challenger_id, challenged_id),
    greatest(challenger_id, challenged_id),
    match_day
  );

create or replace function public.enforce_friendly_league_match_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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

  -- --------------------------------------------------------------------------
  -- INSERT : Création d'un défi
  -- --------------------------------------------------------------------------
  if tg_op = 'INSERT' then
    if not v_is_admin and v_caller <> new.challenger_id then
      raise exception 'Vous devez envoyer le défi depuis votre propre compte.';
    end if;

    if public.is_user_banned(new.challenged_id) then
      raise exception 'Ce joueur est actuellement suspendu et ne peut pas recevoir de défi.';
    end if;

    select exists(select 1 from public.friendly_league_players where user_id = new.challenger_id)
      into v_p1_exists;
    select exists(select 1 from public.friendly_league_players where user_id = new.challenged_id)
      into v_p2_exists;

    if not v_p1_exists then
      raise exception 'Configurez d''abord votre ville et votre université en Ligue Amicale avant de défier un joueur.';
    end if;

    if not v_p2_exists then
      raise exception 'Ce joueur n''a pas encore activé son profil Ligue Amicale.';
    end if;

    -- Vérifier qu'il n'y a pas déjà un défi en attente d'acceptation entre les deux mêmes joueurs
    select count(*) into v_pending_pair
    from public.friendly_league_matches m
    where least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
      and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
      and m.status = 'pending_acceptance';

    if v_pending_pair > 0 then
      raise exception 'Un défi est déjà en attente entre vous et ce joueur.';
    end if;

    -- Vérifier la limite de 3 matchs classés par jour entre les deux mêmes joueurs
    select count(*) into v_finished_today
    from public.friendly_league_matches m
    where least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
      and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
      and m.status = 'finished'
      and (timezone('Africa/Porto-Novo', coalesce(m.finished_at, m.updated_at, m.created_at)))::date = v_today;

    select count(*) into v_active_pair
    from public.friendly_league_matches m
    where least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
      and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
      and m.status in ('accepted', 'pending_confirmation', 'disputed');

    if v_finished_today + v_active_pair >= 3 then
      raise exception 'Limite atteinte : maximum 3 matchs classés par jour entre les deux mêmes joueurs.';
    end if;

    -- Nettoyer toute tentative de pré-remplissage à la création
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

  -- --------------------------------------------------------------------------
  -- UPDATE : Cycle de vie du défi / match & calcul Elo
  -- --------------------------------------------------------------------------
  if new.challenger_id <> old.challenger_id
     or new.challenged_id <> old.challenged_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Les participants et la date de création du défi sont immuables.';
  end if;

  -- Un match déjà validé avec Elo appliqué ne peut plus jamais être recalculé
  if old.elo_applied then
    raise exception 'Ce match est déjà clôturé et ses points Elo ont déjà été attribués.';
  end if;

  if old.status in ('declined', 'cancelled', 'finished') and not v_is_admin then
    raise exception 'Ce match est déjà clôturé.';
  end if;

  -- Personne (même via API) ne peut injecter directement les colonnes Elo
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
    -- Le super administrateur peut arbitrer un litige / match en cours ou annuler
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
    -- Joueur standard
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

    -- Verrouillage des déclarations par joueur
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

    -- A. Depuis pending_acceptance : accepter / refuser (défié) ou annuler (défieur)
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
          and least(m.challenger_id, m.challenged_id) = least(old.challenger_id, old.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(old.challenger_id, old.challenged_id)
          and m.status = 'finished'
          and (timezone('Africa/Porto-Novo', coalesce(m.finished_at, m.updated_at, m.created_at)))::date = v_today;

        select count(*) into v_active_pair
        from public.friendly_league_matches m
        where m.id <> old.id
          and least(m.challenger_id, m.challenged_id) = least(old.challenger_id, old.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(old.challenger_id, old.challenged_id)
          and m.status in ('accepted', 'pending_confirmation', 'disputed');

        if v_finished_today + v_active_pair >= 3 then
          raise exception 'Limite atteinte : maximum 3 matchs classés par jour entre les deux mêmes joueurs.';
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

    -- Signalement manuel de litige depuis accepted ou pending_confirmation
    if new.status = 'disputed' and not v_score_or_decl_changed then
      if new.disputed_by is distinct from v_caller
         or length(trim(coalesce(new.dispute_reason, ''))) = 0 then
        raise exception 'Motif et identifiant obligatoires pour ouvrir un litige.';
      end if;
      return new;
    end if;

    -- B. Depuis accepted : 1re déclaration avec capture obligatoire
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
           or new.p1_score1 < 0 or new.p1_score2 < 0
           or length(trim(coalesce(new.p1_proof_url, ''))) = 0 then
          raise exception 'Score valide et capture de preuve obligatoires pour déclarer le match.';
        end if;
        if new.score1 is distinct from new.p1_score1 or new.score2 is distinct from new.p1_score2 then
          raise exception 'Le score affiché doit correspondre à votre déclaration.';
        end if;
        return new;
      elsif v_is_p2 and new.p2_submitted_at is not null and old.p2_submitted_at is null then
        if new.p2_score1 is null or new.p2_score2 is null
           or new.p2_score1 < 0 or new.p2_score2 < 0
           or length(trim(coalesce(new.p2_proof_url, ''))) = 0 then
          raise exception 'Score valide et capture de preuve obligatoires pour déclarer le match.';
        end if;
        if new.score1 is distinct from new.p2_score1 or new.score2 is distinct from new.p2_score2 then
          raise exception 'Le score affiché doit correspondre à votre déclaration.';
        end if;
        return new;
      end if;

      raise exception 'Score valide et capture de preuve obligatoires pour déclarer le match.';
    end if;

    -- C. Depuis pending_confirmation : 2e déclaration avec capture obligatoire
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

      if (v_is_p1 and (
            new.p1_score1 is null or new.p1_score2 is null
            or new.p1_score1 < 0 or new.p1_score2 < 0
            or length(trim(coalesce(new.p1_proof_url, ''))) = 0
          ))
         or (v_is_p2 and (
            new.p2_score1 is null or new.p2_score2 is null
            or new.p2_score1 < 0 or new.p2_score2 < 0
            or length(trim(coalesce(new.p2_proof_url, ''))) = 0
          )) then
        raise exception 'Score valide et capture de preuve obligatoires pour déclarer le match.';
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
        -- new.status = 'disputed'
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

  -- --------------------------------------------------------------------------
  -- CALCUL ELO SERVEUR UNIQUE (K = 32, départ 1000, plancher 800)
  -- Exécuté exclusivement lors du passage unique vers status = 'finished'
  -- --------------------------------------------------------------------------
  if not old.elo_applied and new.status = 'finished' then
    if new.score1 is null or new.score2 is null or new.score1 < 0 or new.score2 < 0 then
      raise exception 'Score final invalide pour le calcul Elo.';
    end if;

    -- Re-vérifier le plafond de 3 matchs classés terminés aujourd'hui entre ces 2 joueurs
    select count(*) into v_finished_today
    from public.friendly_league_matches m
    where m.id <> old.id
      and least(m.challenger_id, m.challenged_id) = least(old.challenger_id, old.challenged_id)
      and greatest(m.challenger_id, m.challenged_id) = greatest(old.challenger_id, old.challenged_id)
      and m.status = 'finished'
      and (timezone('Africa/Porto-Novo', coalesce(m.finished_at, m.updated_at, m.created_at)))::date = v_today;

    if v_finished_today >= 3 then
      raise exception 'Limite quotidienne atteinte : 3 matchs classés déjà validés aujourd''hui entre ces deux joueurs.';
    end if;

    -- Verrouiller les deux profils Ligue Amicale dans un ordre déterministe pour éviter tout deadlock
    v_first_uid := least(old.challenger_id, old.challenged_id);
    v_second_uid := greatest(old.challenger_id, old.challenged_id);

    perform 1 from public.friendly_league_players
    where user_id = v_first_uid
    for update;

    perform 1 from public.friendly_league_players
    where user_id = v_second_uid
    for update;

    select elo_rating into v_r1
    from public.friendly_league_players
    where user_id = old.challenger_id;

    select elo_rating into v_r2
    from public.friendly_league_players
    where user_id = old.challenged_id;

    if v_r1 is null or v_r2 is null then
      raise exception 'Les deux joueurs doivent avoir configuré leur profil Ligue Amicale.';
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
    where user_id = old.challenger_id;

    update public.friendly_league_players
    set
      elo_rating = v_after2,
      matches_played = matches_played + 1,
      wins = wins + case when new.score2 > new.score1 then 1 else 0 end,
      draws = draws + case when new.score2 = new.score1 then 1 else 0 end,
      losses = losses + case when new.score2 < new.score1 then 1 else 0 end,
      updated_at = now()
    where user_id = old.challenged_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_friendly_league_match_rules on public.friendly_league_matches;
create trigger trg_enforce_friendly_league_match_rules
  before insert or update on public.friendly_league_matches
  for each row execute function public.enforce_friendly_league_match_rules();

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.friendly_league_players enable row level security;
alter table public.friendly_league_matches enable row level security;

-- friendly_league_players
drop policy if exists "Lecture publique joueurs Ligue Amicale" on public.friendly_league_players;
create policy "Lecture publique joueurs Ligue Amicale"
  on public.friendly_league_players for select
  using (true);

drop policy if exists "Inscription propre profil Ligue Amicale" on public.friendly_league_players;
create policy "Inscription propre profil Ligue Amicale"
  on public.friendly_league_players for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_super_admin());

drop policy if exists "Mise a jour profil Ligue Amicale" on public.friendly_league_players;
create policy "Mise a jour profil Ligue Amicale"
  on public.friendly_league_players for update
  to authenticated
  using (auth.uid() = user_id or public.is_super_admin())
  with check (auth.uid() = user_id or public.is_super_admin());

-- friendly_league_matches
drop policy if exists "Lecture publique matchs Ligue Amicale" on public.friendly_league_matches;
create policy "Lecture publique matchs Ligue Amicale"
  on public.friendly_league_matches for select
  using (true);

drop policy if exists "Creation defi Ligue Amicale" on public.friendly_league_matches;
create policy "Creation defi Ligue Amicale"
  on public.friendly_league_matches for insert
  to authenticated
  with check (auth.uid() = challenger_id or public.is_super_admin());

drop policy if exists "Mise a jour match Ligue Amicale" on public.friendly_league_matches;
create policy "Mise a jour match Ligue Amicale"
  on public.friendly_league_matches for update
  to authenticated
  using (
    auth.uid() = challenger_id
    or auth.uid() = challenged_id
    or public.is_super_admin()
  )
  with check (
    auth.uid() = challenger_id
    or auth.uid() = challenged_id
    or public.is_super_admin()
  );

drop policy if exists "Suppression match Ligue Amicale par super admin" on public.friendly_league_matches;
create policy "Suppression match Ligue Amicale par super admin"
  on public.friendly_league_matches for delete
  to authenticated
  using (public.is_super_admin());
