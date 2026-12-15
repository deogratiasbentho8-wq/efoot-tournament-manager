-- ============================================================================
-- ARENA PUGILUM (eFootball) - Migration V10 :
--   1. Captures d'écran OPTIONNELLES : deux scores identiques valident le match
--      immédiatement (Tournois, Saisons et Ligue Amicale), même sans capture.
--      Les captures restent acceptées et affichées comme preuves en cas de litige.
--   2. Espace de discussion intégré (Tournois & Matchs) avec blocage strict
--      côté base de tout numéro de téléphone, lien ou contact externe.
-- Script additif, idempotent et non destructif : ne supprime aucune donnée.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TOURNOIS (public.matches) : enforce_match_update_rules()
--    Conserve 100% des règles anti-triche V4, mais rend p1_proof_url et
--    p2_proof_url optionnels lors de la déclaration du score.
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

  if v_caller = v_admin_id or public.is_super_admin() then
    return new;
  end if;

  if public.is_user_banned(v_caller) then
    raise exception 'Votre compte est suspendu. Action impossible.';
  end if;

  select user_id into v_p1_user from public.players where id = old.player1_id;
  select user_id into v_p2_user from public.players where id = old.player2_id;

  v_is_p1 := (v_p1_user is not null and v_caller = v_p1_user);
  v_is_p2 := (v_p2_user is not null and v_caller = v_p2_user);

  if not v_is_p1 and not v_is_p2 then
    raise exception 'Seuls les deux participants de ce match ou l''administrateur peuvent le modifier.';
  end if;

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
      raise exception 'Le premier score déclaré doit passer le match en attente de confirmation.';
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
         or (new.p1_pen2 is not null and new.p1_pen2 < 0) then
        raise exception 'Score valide obligatoire pour déclarer le match.';
      end if;
      new.p1_proof_url := nullif(trim(coalesce(new.p1_proof_url, '')), '');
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
         or (new.p2_pen2 is not null and new.p2_pen2 < 0) then
        raise exception 'Score valide obligatoire pour déclarer le match.';
      end if;
      new.p2_proof_url := nullif(trim(coalesce(new.p2_proof_url, '')), '');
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
         or (new.p1_pen2 is not null and new.p1_pen2 < 0) then
        raise exception 'Score valide obligatoire pour la déclaration du joueur 1.';
      end if;
      new.p1_proof_url := nullif(trim(coalesce(new.p1_proof_url, '')), '');
    else
      if new.p2_score1 is null or new.p2_score2 is null
         or new.p2_score1 < 0 or new.p2_score2 < 0
         or (new.p2_pen1 is not null and new.p2_pen1 < 0)
         or (new.p2_pen2 is not null and new.p2_pen2 < 0) then
        raise exception 'Score valide obligatoire pour la déclaration du joueur 2.';
      end if;
      new.p2_proof_url := nullif(trim(coalesce(new.p2_proof_url, '')), '');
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

-- ----------------------------------------------------------------------------
-- 2. SAISONS (public.season_matches) : capture optionnelle
--    Deux scores concordants valident immédiatement même sans capture.
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.season_matches') is not null then
    create or replace function public.enforce_season_match_update_rules()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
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

      if pg_trigger_depth() > 1 then
        return new;
      end if;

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
        or new.p1_proof_url is distinct from old.p1_proof_url
        or new.p1_submitted_at is distinct from old.p1_submitted_at
        or new.p2_score1 is distinct from old.p2_score1
        or new.p2_score2 is distinct from old.p2_score2
        or new.p2_proof_url is distinct from old.p2_proof_url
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

        raise exception 'Déclaration de score invalide.';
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
    $fn$;

    drop trigger if exists trg_enforce_season_match_update_rules on public.season_matches;
    create trigger trg_enforce_season_match_update_rules
      before update on public.season_matches
      for each row execute function public.enforce_season_match_update_rules();
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 3. LIGUE AMICALE (public.friendly_league_matches) : capture optionnelle
--    Conserve 100% des règles Elo V8 (K=32, plancher 800, 3/jour, anti-triche),
--    tout en rendant p1_proof_url et p2_proof_url optionnels.
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.friendly_league_matches') is not null then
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

        select count(*) into v_pending_pair
        from public.friendly_league_matches m
        where least(m.challenger_id, m.challenged_id) = least(new.challenger_id, new.challenged_id)
          and greatest(m.challenger_id, m.challenged_id) = greatest(new.challenger_id, new.challenged_id)
          and m.status = 'pending_acceptance';

        if v_pending_pair > 0 then
          raise exception 'Un défi est déjà en attente entre vous et ce joueur.';
        end if;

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

      if not old.elo_applied and new.status = 'finished' then
        if new.score1 is null or new.score2 is null or new.score1 < 0 or new.score2 < 0 then
          raise exception 'Score final invalide pour le calcul Elo.';
        end if;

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
    $fn$;

    drop trigger if exists trg_enforce_friendly_league_match_rules on public.friendly_league_matches;
    create trigger trg_enforce_friendly_league_match_rules
      before insert or update on public.friendly_league_matches
      for each row execute function public.enforce_friendly_league_match_rules();
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4. MESSAGERIE INTÉGRÉE TOURNOIS & MATCHS (public.platform_messages)
--    Anti-numéro / anti-contact strict côté base + RLS
-- ----------------------------------------------------------------------------
create table if not exists public.platform_messages (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('tournament', 'match', 'season_match', 'friendly_match')),
  tournament_id uuid references public.tournaments(id) on delete cascade,
  match_id uuid references public.matches(id) on delete cascade,
  season_match_id uuid,
  friendly_match_id uuid,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint platform_messages_scope_fk_check check (
    (scope = 'tournament' and tournament_id is not null and match_id is null and season_match_id is null and friendly_match_id is null)
    or (scope = 'match' and match_id is not null and tournament_id is null and season_match_id is null and friendly_match_id is null)
    or (scope = 'season_match' and season_match_id is not null and tournament_id is null and match_id is null and friendly_match_id is null)
    or (scope = 'friendly_match' and friendly_match_id is not null and tournament_id is null and match_id is null and season_match_id is null)
  )
);

do $$
begin
  if to_regclass('public.season_matches') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'platform_messages_season_match_fkey'
     ) then
    alter table public.platform_messages
      add constraint platform_messages_season_match_fkey
      foreign key (season_match_id) references public.season_matches(id) on delete cascade;
  end if;

  if to_regclass('public.friendly_league_matches') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'platform_messages_friendly_match_fkey'
     ) then
    alter table public.platform_messages
      add constraint platform_messages_friendly_match_fkey
      foreign key (friendly_match_id) references public.friendly_league_matches(id) on delete cascade;
  end if;
end $$;

create index if not exists idx_platform_messages_tournament
  on public.platform_messages(tournament_id, created_at)
  where tournament_id is not null;

create index if not exists idx_platform_messages_match
  on public.platform_messages(match_id, created_at)
  where match_id is not null;

create index if not exists idx_platform_messages_season_match
  on public.platform_messages(season_match_id, created_at)
  where season_match_id is not null;

create index if not exists idx_platform_messages_friendly_match
  on public.platform_messages(friendly_match_id, created_at)
  where friendly_match_id is not null;

-- Détecteur SQL anti-numéro / anti-contact (autorise les scores 2-1 et heures 20h30)
create or replace function public.contains_forbidden_contact_info(p_text text)
returns boolean
language plpgsql
immutable
as $$
declare
  v_clean text;
begin
  v_clean := lower(
    translate(
      coalesce(p_text, ''),
      chr(8203) || chr(8204) || chr(8205) || chr(65279),
      ''
    )
  );

  -- 1. Adresse e-mail ou @identifiant social
  if v_clean ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    return true;
  end if;

  if v_clean ~ '(^|[^a-z0-9_])@[a-z0-9_.-]{2,}' then
    return true;
  end if;

  -- 2. Liens externes / domaines de messagerie
  if v_clean ~ '(https?://|www\.|wa\.me|t\.me|discord\.gg|discord\.com|instagram\.com|facebook\.com|fb\.com|tiktok\.com|snapchat\.com|youtu\.be|bit\.ly)' then
    return true;
  end if;

  if v_clean ~ '\m[a-z0-9-]{2,}\.(com|fr|net|org|io|me|gg|ly|bj|ci|sn|cm|tg|bf|ml|ne|gn|co|uk|de|app|xyz)\M' then
    return true;
  end if;

  -- 3. Numéros de téléphone (7+ chiffres même séparés, ou + / 00 suivi de 5+ chiffres)
  if v_clean ~ '(\+|00)?[0-9]([[:space:]._()/ -]*[0-9]){6,}' then
    return true;
  end if;

  if v_clean ~ '(\+|00)[[:space:]._-]*[0-9]([[:space:]._()/ -]*[0-9]){4,}' then
    return true;
  end if;

  -- 4. Mots-clés incitant au partage de numéro ou de messagerie externe
  if v_clean ~ '\m(whatsapp|watsap|wathsapp|whatsap|telegram|télégram|téléphone|telephone|numéro|numero|phone|contact|contacte|contactez|snapchat|snap|instagram|insta|facebook|messenger|discord|signal|viber|imo|wechat|tiktok|inbox)\M' then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.can_access_platform_chat(
  p_scope text,
  p_tournament_id uuid,
  p_match_id uuid,
  p_season_match_id uuid,
  p_friendly_match_id uuid,
  p_uid uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ok boolean := false;
begin
  if p_scope = 'tournament' then
    return exists (select 1 from public.tournaments t where t.id = p_tournament_id);
  end if;

  if p_uid is null then
    return false;
  end if;

  if public.is_super_admin() then
    return true;
  end if;

  if p_scope = 'match' then
    select exists (
      select 1
      from public.matches m
      join public.tournaments t on t.id = m.tournament_id
      left join public.players p1 on p1.id = m.player1_id
      left join public.players p2 on p2.id = m.player2_id
      where m.id = p_match_id
        and (
          t.created_by = p_uid
          or p1.user_id = p_uid
          or p2.user_id = p_uid
        )
    ) into v_ok;
    return v_ok;
  end if;

  if p_scope = 'season_match' and to_regclass('public.season_matches') is not null then
    execute $q$
      select exists (
        select 1
        from public.season_matches m
        left join public.season_players p1 on p1.id = m.player1_id
        left join public.season_players p2 on p2.id = m.player2_id
        where m.id = $1
          and (p1.user_id = $2 or p2.user_id = $2)
      )
    $q$
    into v_ok
    using p_season_match_id, p_uid;
    return v_ok;
  end if;

  if p_scope = 'friendly_match' and to_regclass('public.friendly_league_matches') is not null then
    execute $q$
      select exists (
        select 1
        from public.friendly_league_matches m
        where m.id = $1
          and (m.challenger_id = $2 or m.challenged_id = $2)
      )
    $q$
    into v_ok
    using p_friendly_match_id, p_uid;
    return v_ok;
  end if;

  return false;
end;
$$;

create or replace function public.enforce_platform_message_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if tg_op = 'UPDATE' then
    raise exception 'Les messages ne peuvent pas être modifiés après envoi.';
  end if;

  if v_caller is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then
      return new;
    end if;
    raise exception 'Connexion requise pour envoyer un message.';
  end if;

  if not public.is_super_admin() and public.is_user_banned(v_caller) then
    raise exception 'Votre compte est suspendu. Envoi de message impossible.';
  end if;

  new.sender_id := v_caller;
  new.content := trim(coalesce(new.content, ''));

  if char_length(new.content) < 1 or char_length(new.content) > 500 then
    raise exception 'Le message doit contenir entre 1 et 500 caractères.';
  end if;

  if public.contains_forbidden_contact_info(new.content) then
    raise exception 'Envoi bloqué : il est interdit de partager un numéro de téléphone, un lien ou un contact externe.';
  end if;

  if not public.can_access_platform_chat(
    new.scope,
    new.tournament_id,
    new.match_id,
    new.season_match_id,
    new.friendly_match_id,
    v_caller
  ) then
    raise exception 'Vous n''avez pas accès à cet espace de discussion.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_platform_message_rules on public.platform_messages;
create trigger trg_enforce_platform_message_rules
  before insert or update on public.platform_messages
  for each row execute function public.enforce_platform_message_rules();

alter table public.platform_messages enable row level security;

grant select on public.platform_messages to anon;
grant select, insert, delete on public.platform_messages to authenticated;

drop policy if exists "Lecture messages autorisés" on public.platform_messages;
create policy "Lecture messages autorisés"
  on public.platform_messages for select
  using (
    public.can_access_platform_chat(
      scope,
      tournament_id,
      match_id,
      season_match_id,
      friendly_match_id,
      auth.uid()
    )
  );

drop policy if exists "Envoi messages autorisés" on public.platform_messages;
create policy "Envoi messages autorisés"
  on public.platform_messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and (public.is_super_admin() or not public.is_user_banned(auth.uid()))
    and public.can_access_platform_chat(
      scope,
      tournament_id,
      match_id,
      season_match_id,
      friendly_match_id,
      auth.uid()
    )
  );

drop policy if exists "Suppression message auteur ou admin" on public.platform_messages;
create policy "Suppression message auteur ou admin"
  on public.platform_messages for delete
  to authenticated
  using (
    sender_id = auth.uid()
    or public.is_super_admin()
    or (
      scope = 'tournament'
      and exists (
        select 1 from public.tournaments t
        where t.id = tournament_id and t.created_by = auth.uid()
      )
    )
    or (
      scope = 'match'
      and exists (
        select 1
        from public.matches m
        join public.tournaments t on t.id = m.tournament_id
        where m.id = match_id and t.created_by = auth.uid()
      )
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.platform_messages;
    exception when duplicate_object then
      null;
    end;
  end if;
end $$;
