-- ============================================================================
-- eFoot Tournament Manager - Migration V2 Complète (Étapes A à F)
-- Script additif, idempotent et non destructif : conserve toutes les données existantes.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. FONCTION SUPER ADMIN (prérequis pour les politiques RLS et triggers)
-- ----------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'deogratiasbentho8@gmail.com';
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES : bannissement et modération
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_banned boolean not null default false,
  add column if not exists banned_reason text,
  add column if not exists banned_at timestamptz;

create or replace function public.is_user_banned(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_banned from public.profiles where id = p_uid), false);
$$;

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
      and is_banned = public.is_user_banned(auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 2. TOURNAMENTS : informations enrichies et mode d'inscription (Étape A)
-- ----------------------------------------------------------------------------
alter table public.tournaments
  add column if not exists start_date timestamptz,
  add column if not exists rules_text text,
  add column if not exists reward_text text,
  add column if not exists registration_mode text not null default 'automatic';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tournaments_registration_mode_check'
  ) then
    alter table public.tournaments
      add constraint tournaments_registration_mode_check
      check (registration_mode in ('automatic', 'on_request'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 3. PLAYERS : statut d'inscription (Étape A) & parrainage (Étape E)
-- ----------------------------------------------------------------------------
alter table public.players
  add column if not exists registration_status text not null default 'approved',
  add column if not exists referred_by uuid references public.profiles(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'players_registration_status_check'
  ) then
    alter table public.players
      add constraint players_registration_status_check
      check (registration_status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

create index if not exists idx_players_tournament_status
  on public.players(tournament_id, registration_status);

create index if not exists idx_players_referred_by
  on public.players(referred_by)
  where referred_by is not null;

create unique index if not exists idx_players_tournament_user_unique
  on public.players(tournament_id, user_id)
  where user_id is not null;

create or replace function public.check_player_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_players integer;
  v_approved_count integer;
begin
  if new.registration_status = 'approved'
     and (tg_op = 'INSERT' or old.registration_status is distinct from 'approved') then
    select max_players into v_max_players
    from public.tournaments
    where id = new.tournament_id;

    select count(*) into v_approved_count
    from public.players
    where tournament_id = new.tournament_id
      and registration_status = 'approved'
      and id <> new.id;

    if v_approved_count >= v_max_players then
      raise exception 'Le tournoi est complet (% places maximum).', v_max_players;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_check_player_capacity on public.players;
create trigger trg_check_player_capacity
  before insert or update of registration_status on public.players
  for each row execute function public.check_player_capacity();

-- ----------------------------------------------------------------------------
-- 4. TOURNAMENT_ROUND_DEADLINES : calendrier avec dates limites par tour (Étape B)
-- ----------------------------------------------------------------------------
create table if not exists public.tournament_round_deadlines (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round integer not null,
  group_label text not null default '',
  deadline_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_round_deadlines_unique
  on public.tournament_round_deadlines(tournament_id, round, group_label);

alter table public.tournament_round_deadlines enable row level security;

drop policy if exists "Lecture publique des dates limites" on public.tournament_round_deadlines;
create policy "Lecture publique des dates limites"
  on public.tournament_round_deadlines for select
  using (true);

drop policy if exists "Gestion des dates limites par l'admin" on public.tournament_round_deadlines;
create policy "Gestion des dates limites par l'admin"
  on public.tournament_round_deadlines for all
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

-- ----------------------------------------------------------------------------
-- 5. MATCHES : délais, demandes, double saisie avec preuve, litiges & recours (Étapes B & C)
-- ----------------------------------------------------------------------------
alter table public.matches
  drop constraint if exists matches_status_check;

alter table public.matches
  add constraint matches_status_check
  check (status in ('scheduled', 'pending_confirmation', 'disputed', 'finished', 'cancelled'));

alter table public.matches
  add column if not exists deadline_at timestamptz,
  add column if not exists ready_claimed_by uuid references auth.users(id) on delete set null,
  add column if not exists ready_claimed_at timestamptz,
  add column if not exists extension_requested_by uuid references auth.users(id) on delete set null,
  add column if not exists extension_status text not null default 'none',
  add column if not exists cancel_requested_by uuid references auth.users(id) on delete set null,
  add column if not exists cancel_status text not null default 'none',
  add column if not exists is_forfeit boolean not null default false,
  add column if not exists forfeit_winner_player_id uuid references public.players(id) on delete set null,
  add column if not exists p1_score1 integer,
  add column if not exists p1_score2 integer,
  add column if not exists p1_pen1 integer,
  add column if not exists p1_pen2 integer,
  add column if not exists p1_proof_url text,
  add column if not exists p1_submitted_at timestamptz,
  add column if not exists p2_score1 integer,
  add column if not exists p2_score2 integer,
  add column if not exists p2_pen1 integer,
  add column if not exists p2_pen2 integer,
  add column if not exists p2_proof_url text,
  add column if not exists p2_submitted_at timestamptz,
  add column if not exists admin_decided_at timestamptz,
  add column if not exists appeal_used boolean not null default false,
  add column if not exists appeal_requested_by uuid references auth.users(id) on delete set null,
  add column if not exists appeal_reason text,
  add column if not exists appeal_proof_url text,
  add column if not exists appeal_requested_at timestamptz,
  add column if not exists appeal_status text not null default 'none',
  add column if not exists proofs_cleaned_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'matches_extension_status_check'
  ) then
    alter table public.matches
      add constraint matches_extension_status_check
      check (extension_status in ('none', 'pending', 'accepted', 'rejected'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'matches_cancel_status_check'
  ) then
    alter table public.matches
      add constraint matches_cancel_status_check
      check (cancel_status in ('none', 'pending', 'accepted', 'rejected'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'matches_appeal_status_check'
  ) then
    alter table public.matches
      add constraint matches_appeal_status_check
      check (appeal_status in ('none', 'pending', 'resolved'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Règles strictes d'intégrité sur la table MATCHES (Étape B & C)
-- ----------------------------------------------------------------------------
create or replace function public.enforce_match_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid;
  v_caller uuid := auth.uid();
  v_p1_user uuid;
  v_p2_user uuid;
  v_is_p1 boolean := false;
  v_is_p2 boolean := false;
  v_score_or_decl_changed boolean := false;
  v_appeal_changed boolean := false;
  v_declarations_match boolean := false;
begin
  new.updated_at := now();

  -- Autoriser uniquement les mises à jour internes déclenchées par advance_bracket_winner
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if v_caller is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then
      return new;
    end if;
    raise exception 'Authentification requise pour modifier un match.';
  end if;

  select created_by into v_admin_id
  from public.tournaments
  where id = old.tournament_id;

  -- L'admin du tournoi ou le super admin a tous les droits
  if v_caller = v_admin_id or public.is_super_admin() then
    return new;
  end if;

  -- Un joueur banni ne peut effectuer aucune action sur un match
  if public.is_user_banned(v_caller) then
    raise exception 'Votre compte est suspendu. Action impossible.';
  end if;

  -- Vérifier l'appartenance aux slots P1 / P2
  select user_id into v_p1_user from public.players where id = old.player1_id;
  select user_id into v_p2_user from public.players where id = old.player2_id;

  v_is_p1 := (v_p1_user is not null and v_caller = v_p1_user);
  v_is_p2 := (v_p2_user is not null and v_caller = v_p2_user);

  if not v_is_p1 and not v_is_p2 then
    raise exception 'Seuls les deux participants de ce match ou l''administrateur peuvent le modifier.';
  end if;

  -- Les joueurs ne peuvent pas modifier la structure du match ni les champs d'arbitrage admin
  if new.tournament_id <> old.tournament_id
     or new.round <> old.round
     or new.group_label is distinct from old.group_label
     or new.match_order <> old.match_order
     or new.player1_id is distinct from old.player1_id
     or new.player2_id is distinct from old.player2_id
     or new.next_match_id is distinct from old.next_match_id
     or new.next_slot is distinct from old.next_slot
     or new.is_forfeit is distinct from old.is_forfeit
     or new.forfeit_winner_player_id is distinct from old.forfeit_winner_player_id
     or new.admin_decided_at is distinct from old.admin_decided_at
     or new.proofs_cleaned_at is distinct from old.proofs_cleaned_at
     or new.created_at is distinct from old.created_at then
    raise exception 'Seul l''administrateur du tournoi peut modifier la structure ou les décisions officielles du match.';
  end if;

  -- Propriété des slots P1 / P2 et verrouillage après soumission
  if not v_is_p1 then
    if new.p1_score1 is distinct from old.p1_score1
       or new.p1_score2 is distinct from old.p1_score2
       or new.p1_pen1 is distinct from old.p1_pen1
       or new.p1_pen2 is distinct from old.p1_pen2
       or new.p1_proof_url is distinct from old.p1_proof_url
       or new.p1_submitted_at is distinct from old.p1_submitted_at then
      raise exception 'Vous ne pouvez pas modifier la déclaration du joueur 1.';
    end if;
  elsif old.p1_submitted_at is not null then
    if new.p1_score1 is distinct from old.p1_score1
       or new.p1_score2 is distinct from old.p1_score2
       or new.p1_pen1 is distinct from old.p1_pen1
       or new.p1_pen2 is distinct from old.p1_pen2
       or new.p1_proof_url is distinct from old.p1_proof_url
       or new.p1_submitted_at is distinct from old.p1_submitted_at then
      raise exception 'Votre déclaration (joueur 1) est déjà enregistrée et ne peut plus être modifiée.';
    end if;
  end if;

  if not v_is_p2 then
    if new.p2_score1 is distinct from old.p2_score1
       or new.p2_score2 is distinct from old.p2_score2
       or new.p2_pen1 is distinct from old.p2_pen1
       or new.p2_pen2 is distinct from old.p2_pen2
       or new.p2_proof_url is distinct from old.p2_proof_url
       or new.p2_submitted_at is distinct from old.p2_submitted_at then
      raise exception 'Vous ne pouvez pas modifier la déclaration du joueur 2.';
    end if;
  elsif old.p2_submitted_at is not null then
    if new.p2_score1 is distinct from old.p2_score1
       or new.p2_score2 is distinct from old.p2_score2
       or new.p2_pen1 is distinct from old.p2_pen1
       or new.p2_pen2 is distinct from old.p2_pen2
       or new.p2_proof_url is distinct from old.p2_proof_url
       or new.p2_submitted_at is distinct from old.p2_submitted_at then
      raise exception 'Votre déclaration (joueur 2) est déjà enregistrée et ne peut plus être modifiée.';
    end if;
  end if;

  v_score_or_decl_changed := (
    new.score1 is distinct from old.score1
    or new.score2 is distinct from old.score2
    or new.penalties1 is distinct from old.penalties1
    or new.penalties2 is distinct from old.penalties2
    or new.proof_image_url is distinct from old.proof_image_url
    or new.submitted_by is distinct from old.submitted_by
    or new.confirmed_by is distinct from old.confirmed_by
    or new.p1_score1 is distinct from old.p1_score1
    or new.p1_score2 is distinct from old.p1_score2
    or new.p1_pen1 is distinct from old.p1_pen1
    or new.p1_pen2 is distinct from old.p1_pen2
    or new.p1_proof_url is distinct from old.p1_proof_url
    or new.p1_submitted_at is distinct from old.p1_submitted_at
    or new.p2_score1 is distinct from old.p2_score1
    or new.p2_score2 is distinct from old.p2_score2
    or new.p2_pen1 is distinct from old.p2_pen1
    or new.p2_pen2 is distinct from old.p2_pen2
    or new.p2_proof_url is distinct from old.p2_proof_url
    or new.p2_submitted_at is distinct from old.p2_submitted_at
  );

  v_appeal_changed := (
    new.appeal_used is distinct from old.appeal_used
    or new.appeal_status is distinct from old.appeal_status
    or new.appeal_requested_by is distinct from old.appeal_requested_by
    or new.appeal_reason is distinct from old.appeal_reason
    or new.appeal_proof_url is distinct from old.appeal_proof_url
    or new.appeal_requested_at is distinct from old.appeal_requested_at
  );

  if new.ready_claimed_by is distinct from old.ready_claimed_by
     or new.ready_claimed_at is distinct from old.ready_claimed_at then
    if old.status not in ('scheduled', 'pending_confirmation')
       or new.ready_claimed_by is distinct from v_caller then
      raise exception 'Seul votre propre identifiant peut être enregistré pour la disponibilité.';
    end if;
  end if;

  if new.extension_requested_by is distinct from old.extension_requested_by then
    if old.status not in ('scheduled', 'pending_confirmation')
       or (old.extension_status is not null and old.extension_status <> 'rejected')
       or new.extension_requested_by is distinct from v_caller
       or new.extension_status <> 'pending' then
      raise exception 'Demande de prolongation invalide.';
    end if;
  end if;

  if new.extension_status is distinct from old.extension_status then
    if new.extension_status = 'pending' then
      if old.status not in ('scheduled', 'pending_confirmation')
         or (old.extension_status is not null and old.extension_status <> 'rejected')
         or new.extension_requested_by is distinct from v_caller then
        raise exception 'Demande de prolongation invalide.';
      end if;
    elsif new.extension_status in ('accepted', 'rejected') then
      if old.status not in ('scheduled', 'pending_confirmation')
         or old.extension_status <> 'pending'
         or old.extension_requested_by is null
         or old.extension_requested_by = v_caller then
        raise exception 'Seul l''adversaire peut accepter ou refuser une prolongation.';
      end if;
    else
      raise exception 'Statut de prolongation invalide.';
    end if;
  end if;

  if new.deadline_at is distinct from old.deadline_at then
    if not (
      old.status in ('scheduled', 'pending_confirmation')
      and old.extension_status = 'pending'
      and old.extension_requested_by is not null
      and old.extension_requested_by <> v_caller
      and new.extension_status = 'accepted'
      and new.deadline_at is not null
      and new.deadline_at > coalesce(old.deadline_at, now())
    ) then
      raise exception 'Seule l''acceptation d''une prolongation par l''adversaire ou l''admin peut modifier la date limite.';
    end if;
  end if;

  if new.cancel_requested_by is distinct from old.cancel_requested_by then
    if old.status <> 'scheduled'
       or (old.cancel_status is not null and old.cancel_status <> 'rejected')
       or new.cancel_requested_by is distinct from v_caller
       or new.cancel_status <> 'pending' then
      raise exception 'Demande d''annulation invalide.';
    end if;
  end if;

  if new.cancel_status is distinct from old.cancel_status then
    if new.cancel_status = 'pending' then
      if old.status <> 'scheduled'
         or (old.cancel_status is not null and old.cancel_status <> 'rejected')
         or new.cancel_requested_by is distinct from v_caller then
        raise exception 'Demande d''annulation invalide.';
      end if;
    elsif new.cancel_status in ('accepted', 'rejected') then
      if old.status <> 'scheduled'
         or old.cancel_status <> 'pending'
         or old.cancel_requested_by is null
         or old.cancel_requested_by = v_caller then
        raise exception 'Seul l''adversaire peut accepter ou refuser une annulation.';
      end if;
    else
      raise exception 'Statut d''annulation invalide.';
    end if;
  end if;

  -- Recours unique autorisé dans les 48 h après décision admin sur un match terminé
  if old.status = 'finished' then
    if old.appeal_used = false
       and old.admin_decided_at is not null
       and now() <= old.admin_decided_at + interval '48 hours'
       and new.status = 'disputed'
       and new.appeal_used = true
       and new.appeal_status = 'pending'
       and new.appeal_requested_by = v_caller
       and length(trim(coalesce(new.appeal_reason, ''))) > 0
       and not v_score_or_decl_changed then
      return new;
    end if;
    raise exception 'Ce match est verrouillé. Seul l''administrateur du tournoi peut le modifier.';
  end if;

  if v_appeal_changed then
    raise exception 'Un recours ne peut être déposé que dans les 48 heures suivant une décision administrative.';
  end if;

  if old.status in ('disputed', 'cancelled') then
    raise exception 'Ce match est verrouillé. Seul l''administrateur du tournoi peut le modifier.';
  end if;

  -- Annulation directe autorisée uniquement si l'autre joueur accepte une demande d'annulation
  if old.status = 'scheduled' and new.status = 'cancelled' then
    if old.cancel_status = 'pending'
       and old.cancel_requested_by is not null
       and old.cancel_requested_by <> v_caller
       and new.cancel_status = 'accepted'
       and not v_score_or_decl_changed then
      return new;
    end if;
    raise exception 'L''annulation nécessite l''accord des deux joueurs ou de l''administrateur.';
  end if;

  if old.status = 'scheduled' then
    if new.status = 'scheduled' then
      if v_score_or_decl_changed then
        raise exception 'Impossible de modifier les scores ou déclarations tant que le match reste programmé.';
      end if;
      return new;
    end if;

    if new.status <> 'pending_confirmation' then
      raise exception 'Le score doit d''abord passer par la déclaration des deux joueurs ou l''admin.';
    end if;

    if old.player1_id is null or old.player2_id is null then
      raise exception 'Les deux joueurs doivent être assignés au match avant toute déclaration de score.';
    end if;

    if v_p1_user = v_p2_user then
      raise exception 'Un même utilisateur ne peut pas occuper les deux places du match.';
    end if;

    if old.submitted_by is not null or new.submitted_by is distinct from v_caller then
      raise exception 'submitted_by doit correspondre exactement à votre propre identifiant utilisateur.';
    end if;

    if new.confirmed_by is not null then
      raise exception 'confirmed_by ne peut pas être renseigné lors de la première déclaration.';
    end if;

    if v_is_p1 and new.p1_submitted_at is not null and old.p1_submitted_at is null then
      if new.p2_submitted_at is distinct from old.p2_submitted_at then
        raise exception 'Impossible de modifier la déclaration de l''adversaire.';
      end if;
      if new.p1_score1 is null or new.p1_score2 is null
         or new.p1_score1 < 0 or new.p1_score2 < 0
         or (new.p1_pen1 is not null and new.p1_pen1 < 0)
         or (new.p1_pen2 is not null and new.p1_pen2 < 0)
         or length(trim(coalesce(new.p1_proof_url, ''))) = 0 then
        raise exception 'Score valide et capture de preuve obligatoires pour déclarer le match.';
      end if;
      if new.score1 is distinct from new.p1_score1
         or new.score2 is distinct from new.p1_score2
         or new.penalties1 is distinct from new.p1_pen1
         or new.penalties2 is distinct from new.p1_pen2 then
        raise exception 'Le score affiché doit correspondre exactement à votre déclaration.';
      end if;
      return new;
    elsif v_is_p2 and new.p2_submitted_at is not null and old.p2_submitted_at is null then
      if new.p1_submitted_at is distinct from old.p1_submitted_at then
        raise exception 'Impossible de modifier la déclaration de l''adversaire.';
      end if;
      if new.p2_score1 is null or new.p2_score2 is null
         or new.p2_score1 < 0 or new.p2_score2 < 0
         or (new.p2_pen1 is not null and new.p2_pen1 < 0)
         or (new.p2_pen2 is not null and new.p2_pen2 < 0)
         or length(trim(coalesce(new.p2_proof_url, ''))) = 0 then
        raise exception 'Score valide et capture de preuve obligatoires pour déclarer le match.';
      end if;
      if new.score1 is distinct from new.p2_score1
         or new.score2 is distinct from new.p2_score2
         or new.penalties1 is distinct from new.p2_pen1
         or new.penalties2 is distinct from new.p2_pen2 then
        raise exception 'Le score affiché doit correspondre exactement à votre déclaration.';
      end if;
      return new;
    else
      raise exception 'Vous devez enregistrer votre propre déclaration (p1 ou p2) pour soumettre un score.';
    end if;
  end if;

  if old.status = 'pending_confirmation' then
    if new.status = 'pending_confirmation' then
      if v_score_or_decl_changed then
        raise exception 'Impossible de modifier un score, submitted_by ou une déclaration déjà enregistrée.';
      end if;
      return new;
    end if;

    if new.status not in ('finished', 'disputed') then
      raise exception 'Transition de statut non autorisée pour un match en attente de confirmation.';
    end if;

    if old.submitted_by is null or old.submitted_by = v_caller then
      raise exception 'Vous ne pouvez pas confirmer ou modifier votre propre déclaration de score.';
    end if;

    if new.submitted_by is distinct from old.submitted_by then
      raise exception 'submitted_by ne peut pas être modifié après la première déclaration.';
    end if;

    if not (
      (v_is_p1 and old.p1_submitted_at is null and new.p1_submitted_at is not null and old.p2_submitted_at is not null)
      or
      (v_is_p2 and old.p2_submitted_at is null and new.p2_submitted_at is not null and old.p1_submitted_at is not null)
    ) then
      raise exception 'Les déclarations des deux joueurs sont obligatoires avant toute validation ou mise en litige.';
    end if;

    if v_is_p1 then
      if new.p1_score1 is null or new.p1_score2 is null
         or new.p1_score1 < 0 or new.p1_score2 < 0
         or (new.p1_pen1 is not null and new.p1_pen1 < 0)
         or (new.p1_pen2 is not null and new.p1_pen2 < 0)
         or length(trim(coalesce(new.p1_proof_url, ''))) = 0 then
        raise exception 'Score valide et capture de preuve obligatoires pour la déclaration du joueur 1.';
      end if;
    else
      if new.p2_score1 is null or new.p2_score2 is null
         or new.p2_score1 < 0 or new.p2_score2 < 0
         or (new.p2_pen1 is not null and new.p2_pen1 < 0)
         or (new.p2_pen2 is not null and new.p2_pen2 < 0)
         or length(trim(coalesce(new.p2_proof_url, ''))) = 0 then
        raise exception 'Score valide et capture de preuve obligatoires pour la déclaration du joueur 2.';
      end if;
    end if;

    v_declarations_match := (
      new.p1_score1 is not null
      and new.p1_score2 is not null
      and new.p2_score1 is not null
      and new.p2_score2 is not null
      and new.p1_score1 = new.p2_score1
      and new.p1_score2 = new.p2_score2
      and new.p1_pen1 is not distinct from new.p2_pen1
      and new.p1_pen2 is not distinct from new.p2_pen2
    );

    if new.status = 'finished' then
      if not v_declarations_match then
        raise exception 'Les déclarations des deux joueurs ne correspondent pas : le match doit passer en litige.';
      end if;
      if new.score1 is distinct from new.p1_score1
         or new.score2 is distinct from new.p1_score2
         or new.penalties1 is distinct from new.p1_pen1
         or new.penalties2 is distinct from new.p1_pen2 then
        raise exception 'Le score officiel doit correspondre exactement aux déclarations concordantes des deux joueurs.';
      end if;
      if new.confirmed_by is distinct from v_caller then
        raise exception 'confirmed_by doit correspondre à l''identifiant du joueur qui confirme.';
      end if;
      return new;
    end if;

    if v_declarations_match then
      raise exception 'Les deux déclarations sont identiques : le match doit être validé et non mis en litige.';
    end if;
    if new.confirmed_by is not null then
      raise exception 'confirmed_by doit rester vide lors d''un passage en litige.';
    end if;
    if new.score1 is distinct from old.score1
       or new.score2 is distinct from old.score2
       or new.penalties1 is distinct from old.penalties1
       or new.penalties2 is distinct from old.penalties2
       or new.proof_image_url is distinct from old.proof_image_url then
      raise exception 'Le score officiel ne peut pas être modifié lors d''un passage en litige.';
    end if;

    return new;
  end if;

  raise exception 'Transition non autorisée sur ce match.';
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
    if new.is_forfeit = true and new.forfeit_winner_player_id is not null then
      v_winner_id := new.forfeit_winner_player_id;
    elsif new.player1_id is not null and new.player2_id is null then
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
  after insert or update of status, score1, score2, penalties1, penalties2, player1_id, player2_id, is_forfeit, forfeit_winner_player_id
  on public.matches
  for each row execute function public.advance_bracket_winner();

-- ----------------------------------------------------------------------------
-- 7. STANDINGS_VIEW : inclut uniquement les joueurs approuvés et matchs finished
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
  where p.registration_status = 'approved'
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
where p.registration_status = 'approved'
group by p.tournament_id, pg.group_label, p.id, p.user_id, p.pseudo, p.team_name, p.photo_url
order by p.tournament_id, pg.group_label nulls first, pts desc, db desc, bp desc, p.pseudo asc;

-- ----------------------------------------------------------------------------
-- 8. Règles RLS sur PLAYERS (auto-inscription, parrainage, blocage utilisateurs bannis)
-- ----------------------------------------------------------------------------
drop policy if exists "Ajout de joueur par l'admin du tournoi" on public.players;
drop policy if exists "Ajout de joueur par admin ou inscription joueur" on public.players;
create policy "Ajout de joueur par admin ou inscription joueur"
  on public.players for insert
  to authenticated
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
    or (
      user_id = auth.uid()
      and not public.is_user_banned(auth.uid())
      and (referred_by is null or referred_by <> auth.uid())
      and exists (
        select 1 from public.tournaments t
        where t.id = tournament_id
          and t.status = 'draft'
          and (
            (t.registration_mode = 'automatic' and registration_status = 'approved')
            or (t.registration_mode = 'on_request' and registration_status = 'pending')
          )
      )
    )
  );

drop policy if exists "Suppression de joueur par l'admin du tournoi" on public.players;
drop policy if exists "Suppression de joueur par admin ou désinscription joueur" on public.players;
create policy "Suppression de joueur par admin ou désinscription joueur"
  on public.players for delete
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.created_by = auth.uid()
    )
    or (
      user_id = auth.uid()
      and exists (
        select 1 from public.tournaments t
        where t.id = tournament_id and t.status = 'draft'
      )
    )
  );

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
-- 9. Fonction de nettoyage des captures après 30 jours (Étape C)
-- Planifiable via pg_cron ou appelée avec le script /supabase/cleanup_proofs.mjs
-- ----------------------------------------------------------------------------
create or replace function public.cleanup_expired_match_proofs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.matches
  set
    proof_image_url = null,
    p1_proof_url = null,
    p2_proof_url = null,
    appeal_proof_url = null,
    proofs_cleaned_at = now()
  where status in ('finished', 'cancelled')
    and proofs_cleaned_at is null
    and updated_at < now() - interval '30 days'
    and (
      proof_image_url is not null
      or p1_proof_url is not null
      or p2_proof_url is not null
      or appeal_proof_url is not null
    );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
