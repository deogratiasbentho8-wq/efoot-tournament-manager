-- ============================================================================
-- eFoot Manager - Migration V5 : Tournois officiels & captures Saison 1
-- Script additif, idempotent et non destructif : ne supprime aucune donnée.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase (après migration_v3 & v4).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TOURNAMENTS : colonne is_official + verrouillage super admin en base
--    Seul le super admin peut créer un tournoi officiel ou modifier ce statut.
-- ----------------------------------------------------------------------------
alter table public.tournaments
  add column if not exists is_official boolean not null default false;

create index if not exists idx_tournaments_official
  on public.tournaments(is_official);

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

  -- Maintenance SQL Editor / service_role sans JWT ; refuser tout appel anonyme
  if v_caller is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then
      return new;
    end if;
    raise exception 'Authentification requise pour modifier le statut officiel d''un tournoi.';
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.is_official, false) = true and not public.is_super_admin() then
      raise exception 'Seul le super administrateur peut créer un tournoi officiel.';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.is_official is distinct from old.is_official and not public.is_super_admin() then
      raise exception 'Seul le super administrateur peut modifier le statut officiel d''un tournoi.';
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
-- 2. SEASON_MATCHES (Saison 1) : capture d'écran obligatoire côté base
--    Met à jour enforce_season_match_update_rules() pour exiger p1_proof_url
--    et p2_proof_url lors de toute déclaration de score par un joueur.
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
        or new.p1_proof_url is distinct from old.p1_proof_url
        or new.p1_submitted_at is distinct from old.p1_submitted_at
        or new.p2_score1 is distinct from old.p2_score1
        or new.p2_score2 is distinct from old.p2_score2
        or new.p2_proof_url is distinct from old.p2_proof_url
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

        raise exception 'Déclaration joueur avec capture obligatoire.';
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
