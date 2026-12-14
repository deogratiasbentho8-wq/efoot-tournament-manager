-- ============================================================================
-- eFoot Manager - Migration V4 : Durcissement sécurité anti-triche (SQL)
-- Script additif, idempotent et non destructif : ne modifie ni ne supprime aucune donnée.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. MATCHES (Tournois) : enforce_match_update_rules()
-- Garantit côté base :
--   * authentification obligatoire (hors maintenance SQL Editor / trigger interne)
--   * seuls P1, P2 ou l'admin du tournoi / super admin peuvent modifier le match
--   * submitted_by = auth.uid() lors de la 1re déclaration, puis immuable
--   * confirmed_by = auth.uid() lors de la validation finale (et ≠ submitted_by)
--   * p1_* et p2_* réservés à leur titulaire et verrouillés dès soumission
--   * impossible de valider ou modifier son propre score
--   * score officiel (score1, score2, penalties1, penalties2) autorisé uniquement
--     en cohérence stricte avec les déclarations concordantes des deux joueurs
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

  -- 1. Autoriser uniquement les mises à jour internes (ex. advance_bracket_winner)
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  -- 2. Maintenance SQL Editor / service_role sans JWT ; refuser tout appel anonyme
  if v_caller is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then
      return new;
    end if;
    raise exception 'Authentification requise pour modifier un match.';
  end if;

  select created_by into v_admin_id
  from public.tournaments
  where id = old.tournament_id;

  -- 3. L'admin du tournoi ou le super admin dispose de tous les droits d'arbitrage
  if v_caller = v_admin_id or public.is_super_admin() then
    return new;
  end if;

  -- 4. Un joueur suspendu ne peut effectuer aucune action sur un match
  if public.is_user_banned(v_caller) then
    raise exception 'Votre compte est suspendu. Action impossible.';
  end if;

  -- 5. Vérifier que l'appelant appartient au match (P1 ou P2)
  select user_id into v_p1_user from public.players where id = old.player1_id;
  select user_id into v_p2_user from public.players where id = old.player2_id;

  v_is_p1 := (v_p1_user is not null and v_caller = v_p1_user);
  v_is_p2 := (v_p2_user is not null and v_caller = v_p2_user);

  if not v_is_p1 and not v_is_p2 then
    raise exception 'Seuls les deux participants de ce match ou l''administrateur peuvent le modifier.';
  end if;

  -- 6. Colonnes structurelles et décisions officielles réservées à l'admin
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

  -- 7. Propriété stricte des déclarations P1 / P2 et verrouillage après soumission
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

  -- 8. Intégrité des champs de disponibilité, prolongation et annulation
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

  -- 9. Match terminé : recours unique dans les 48 h après décision admin uniquement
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

  -- 10. Aucun champ de recours modifiable en dehors d'un match finished admissible
  if v_appeal_changed then
    raise exception 'Un recours ne peut être déposé que dans les 48 heures suivant une décision administrative.';
  end if;

  if old.status in ('disputed', 'cancelled') then
    raise exception 'Ce match est verrouillé. Seul l''administrateur du tournoi peut le modifier.';
  end if;

  -- 11. Annulation mutuelle depuis scheduled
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

  -- 12. Règles depuis old.status = 'scheduled'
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

  -- 13. Règles depuis old.status = 'pending_confirmation'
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

    -- Un joueur ne peut jamais valider ou modifier sa propre déclaration
    if old.submitted_by is null or old.submitted_by = v_caller then
      raise exception 'Vous ne pouvez pas confirmer ou modifier votre propre déclaration de score.';
    end if;

    -- submitted_by ne peut jamais être réécrit après la 1re déclaration
    if new.submitted_by is distinct from old.submitted_by then
      raise exception 'submitted_by ne peut pas être modifié après la première déclaration.';
    end if;

    -- L'autre joueur doit déjà avoir déclaré, et l'appelant doit soumettre sa propre déclaration maintenant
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

    -- new.status = 'disputed'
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
-- 2. SEASON_MATCHES (Saison 1) : alignement des mêmes garanties anti-triche
--    (exécuté uniquement si la table public.season_matches existe déjà)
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

      -- Litige ouvert explicitement par un participant sans altérer les scores officiels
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

        -- new.status = 'disputed'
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
