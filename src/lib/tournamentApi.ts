import { DEFAULT_GAME, type GameId } from './games';
import { supabase } from './supabase';
import {
  computeKnockoutAssignmentsFromGroups,
  generateTournamentMatches,
} from './tournamentGenerator';
import type {
  CompetitionCategory,
  Match,
  Player,
  Profile,
  RegistrationMode,
  RegistrationStatus,
  Season,
  SeasonMatch,
  SeasonPlayer,
  StandingRow,
  Tournament,
  TournamentFormat,
  TournamentRoundDeadline,
} from '../types/database';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase n’est pas encore configuré.');
  }
  return supabase;
}

export async function fetchTournaments(): Promise<Tournament[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('tournaments')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as Tournament[];
}

export async function fetchProfiles(): Promise<Profile[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .order('pseudo', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function updateMyProfile(
  userId: string,
  pseudo: string,
  extra?: {
    city?: string;
    university?: string;
    country?: string;
    pseudo_efootball?: string;
    pseudo_dls?: string;
    pseudo_fc_mobile?: string;
  }
): Promise<Profile> {
  const client = requireClient();
  const cleanPseudo = pseudo.trim();
  if (cleanPseudo.length < 2) {
    throw new Error('Le pseudo doit contenir au moins 2 caractères.');
  }

  const patch: Record<string, unknown> = {
    pseudo: cleanPseudo,
  };
  if (extra && extra.city !== undefined) {
    patch.city = extra.city.trim() || null;
  }
  if (extra && extra.university !== undefined) {
    patch.university = extra.university.trim() || null;
  }
  if (extra && extra.country !== undefined) {
    patch.country = extra.country.trim() || null;
  }
  if (extra && extra.pseudo_efootball !== undefined) {
    patch.pseudo_efootball = extra.pseudo_efootball.trim() || null;
  }
  if (extra && extra.pseudo_dls !== undefined) {
    patch.pseudo_dls = extra.pseudo_dls.trim() || null;
  }
  if (extra && extra.pseudo_fc_mobile !== undefined) {
    patch.pseudo_fc_mobile = extra.pseudo_fc_mobile.trim() || null;
  }

  const writeFields = async (fields: Record<string, unknown>): Promise<Profile> => {
    const { data: updated, error: updateErr } = await client
      .from('profiles')
      .update(fields)
      .eq('id', userId)
      .select()
      .maybeSingle();

    if (updateErr) throw updateErr;
    if (updated) return updated as Profile;

    const { data: inserted, error: insertErr } = await client
      .from('profiles')
      .insert({ id: userId, ...fields })
      .select()
      .single();

    if (insertErr) throw insertErr;
    return inserted as Profile;
  };

  try {
    return await writeFields(patch);
  } catch (err) {
    const msg =
      err && typeof err === 'object' && 'message' in err ? String(err.message) : '';
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    const isMissingColumn =
      code === 'PGRST204' ||
      code === '42703' ||
      /column .* of 'profiles'|does not exist/i.test(msg);

    if (isMissingColumn) {
      const reduced = { ...patch };
      if (/country/i.test(msg)) delete reduced.country;
      if (/city/i.test(msg)) delete reduced.city;
      if (/university/i.test(msg)) delete reduced.university;
      if (/pseudo_efootball|pseudo_dls|pseudo_fc_mobile/i.test(msg)) {
        delete reduced.pseudo_efootball;
        delete reduced.pseudo_dls;
        delete reduced.pseudo_fc_mobile;
      }
      if (Object.keys(reduced).length < Object.keys(patch).length) {
        return await writeFields(reduced);
      }
      return await writeFields({ pseudo: cleanPseudo });
    }
    throw err;
  }
}

export async function banUserProfile(profileId: string, reason: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('profiles')
    .update({
      is_banned: true,
      banned_reason: reason.trim() || 'Capture truquée ou comportement anti-fair-play',
      banned_at: new Date().toISOString(),
    })
    .eq('id', profileId);

  if (error) throw error;
}

export async function unbanUserProfile(profileId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('profiles')
    .update({
      is_banned: false,
      banned_reason: null,
      banned_at: null,
    })
    .eq('id', profileId);

  if (error) throw error;
}

export interface TournamentBundle {
  tournament: Tournament;
  players: Player[];
  matches: Match[];
  standings: StandingRow[];
  roundDeadlines: TournamentRoundDeadline[];
}

export async function fetchTournamentDetail(tournamentId: string): Promise<TournamentBundle> {
  const client = requireClient();

  const [tRes, pRes, mRes, sRes, dRes] = await Promise.all([
    client.from('tournaments').select('*').eq('id', tournamentId).single(),
    client
      .from('players')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('created_at', { ascending: true }),
    client
      .from('matches')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('round', { ascending: true })
      .order('match_order', { ascending: true }),
    client.from('standings_view').select('*').eq('tournament_id', tournamentId),
    client
      .from('tournament_round_deadlines')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('round', { ascending: true }),
  ]);

  if (tRes.error) throw tRes.error;
  if (pRes.error) throw pRes.error;
  if (mRes.error) throw mRes.error;
  if (sRes.error) throw sRes.error;

  // Tolère l'absence éventuelle de la table si migration_v2 n'est pas encore exécutée
  const roundDeadlines = dRes.error ? [] : ((dRes.data ?? []) as TournamentRoundDeadline[]);

  return {
    tournament: tRes.data as Tournament,
    players: (pRes.data ?? []) as Player[],
    matches: (mRes.data ?? []) as Match[],
    standings: (sRes.data ?? []) as StandingRow[],
    roundDeadlines,
  };
}

export async function createTournament(input: {
  name: string;
  format: TournamentFormat;
  max_players: number;
  created_by: string;
  game?: GameId;
  registration_mode?: RegistrationMode;
  start_date?: string | null;
  reward_text?: string | null;
  rules_text?: string | null;
  competition_category?: CompetitionCategory;
  is_official?: boolean;
}): Promise<Tournament> {
  const client = requireClient();
  const category: CompetitionCategory = input.competition_category ?? 'friendly';
  const game: GameId = input.game ?? DEFAULT_GAME;
  const payload: Record<string, unknown> = {
    name: input.name.trim(),
    format: input.format,
    max_players: input.max_players,
    created_by: input.created_by,
    game,
    status: 'draft',
    registration_mode: input.registration_mode ?? 'automatic',
    start_date: input.start_date ?? null,
    reward_text: input.reward_text ?? null,
    rules_text: input.rules_text ?? null,
    competition_category: category,
    is_official: category !== 'friendly',
  };

  const { data, error } = await client
    .from('tournaments')
    .insert(payload)
    .select()
    .single();

  if (error) {
    const msg = error.message ?? '';
    const isMissingGameCol =
      (error.code === 'PGRST204' || error.code === '42703' || /column .*game/i.test(msg)) &&
      game === 'efootball';
    if (isMissingGameCol) {
      const legacyPayload = { ...payload };
      delete legacyPayload.game;
      const { data: legacyData, error: legacyErr } = await client
        .from('tournaments')
        .insert(legacyPayload)
        .select()
        .single();
      if (legacyErr) throw legacyErr;
      return legacyData as Tournament;
    }
    throw error;
  }
  return data as Tournament;
}

export async function setTournamentCategory(
  tournamentId: string,
  category: CompetitionCategory
): Promise<Tournament> {
  const client = requireClient();
  const { data, error } = await client
    .from('tournaments')
    .update({
      competition_category: category,
      is_official: category !== 'friendly',
    })
    .eq('id', tournamentId)
    .select()
    .single();

  if (error) throw error;
  return data as Tournament;
}

export async function setTournamentOfficialStatus(
  tournamentId: string,
  isOfficial: boolean
): Promise<Tournament> {
  return setTournamentCategory(tournamentId, isOfficial ? 'university' : 'friendly');
}

export async function updateTournamentInfo(
  tournamentId: string,
  updates: {
    start_date?: string | null;
    reward_text?: string | null;
    rules_text?: string | null;
    registration_mode?: RegistrationMode;
  }
): Promise<Tournament> {
  const client = requireClient();
  const { data, error } = await client
    .from('tournaments')
    .update(updates)
    .eq('id', tournamentId)
    .select()
    .single();

  if (error) throw error;
  return data as Tournament;
}

export async function addPlayerToTournament(input: {
  tournament_id: string;
  pseudo: string;
  team_name: string;
  user_id: string | null;
  photo_url?: string | null;
  registration_status?: RegistrationStatus;
  referred_by?: string | null;
}): Promise<Player> {
  const client = requireClient();
  const payload: Record<string, unknown> = {
    tournament_id: input.tournament_id,
    pseudo: input.pseudo.trim(),
    team_name: input.team_name.trim(),
    user_id: input.user_id || null,
    photo_url: input.photo_url || null,
    registration_status: input.registration_status ?? 'approved',
  };

  if (input.referred_by && input.referred_by !== input.user_id) {
    payload.referred_by = input.referred_by;
  }

  const { data, error } = await client
    .from('players')
    .insert(payload)
    .select()
    .single();

  if (error) throw error;
  return data as Player;
}

export async function registerForTournament(input: {
  tournament: Tournament;
  userId: string;
  pseudo: string;
  team_name: string;
  referredBy?: string | null;
}): Promise<Player> {
  const status: RegistrationStatus =
    input.tournament.registration_mode === 'on_request' ? 'pending' : 'approved';

  return addPlayerToTournament({
    tournament_id: input.tournament.id,
    pseudo: input.pseudo,
    team_name: input.team_name,
    user_id: input.userId,
    registration_status: status,
    referred_by: input.referredBy && input.referredBy !== input.userId ? input.referredBy : null,
  });
}

export async function updatePlayerRegistrationStatus(
  playerId: string,
  registration_status: RegistrationStatus
): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('players')
    .update({ registration_status })
    .eq('id', playerId);
  if (error) throw error;
}

export async function removePlayerFromTournament(playerId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('players').delete().eq('id', playerId);
  if (error) throw error;
}

export async function launchTournament(
  tournament: Tournament,
  players: Player[]
): Promise<void> {
  const client = requireClient();
  const approvedPlayers = players.filter(
    (p) => !p.registration_status || p.registration_status === 'approved'
  );
  const generated = generateTournamentMatches(
    tournament.id,
    tournament.format,
    approvedPlayers
  );

  // Insérer par round décroissant afin que chaque next_match_id existe déjà en base
  const roundsDesc = Array.from(new Set(generated.map((m) => m.round))).sort((a, b) => b - a);

  for (const r of roundsDesc) {
    const batch = generated.filter((m) => m.round === r);
    const { error } = await client.from('matches').insert(batch);
    if (error) throw error;
  }

  const { error: updateErr } = await client
    .from('tournaments')
    .update({ status: 'ongoing' })
    .eq('id', tournament.id);

  if (updateErr) throw updateErr;
}

// ============================================================================
// ÉTAPE B : Dates limites par tour, disponibilité, prolongation 48h, annulation, forfait
// ============================================================================

export async function setRoundDeadline(input: {
  tournamentId: string;
  round: number;
  groupLabel: string;
  deadlineAt: string;
}): Promise<void> {
  const client = requireClient();
  const isoDeadline = new Date(input.deadlineAt).toISOString();

  const { error: upsertErr } = await client.from('tournament_round_deadlines').upsert(
    {
      tournament_id: input.tournamentId,
      round: input.round,
      group_label: input.groupLabel,
      deadline_at: isoDeadline,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tournament_id,round,group_label' }
  );
  if (upsertErr) throw upsertErr;

  let query = client
    .from('matches')
    .update({ deadline_at: isoDeadline })
    .eq('tournament_id', input.tournamentId)
    .eq('round', input.round)
    .in('status', ['scheduled', 'pending_confirmation', 'disputed']);

  if (input.groupLabel) {
    query = query.eq('group_label', input.groupLabel);
  } else {
    query = query.is('group_label', null);
  }

  const { error: matchErr } = await query;
  if (matchErr) throw matchErr;
}

export async function claimOpponentReady(matchId: string, userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('matches')
    .update({
      ready_claimed_by: userId,
      ready_claimed_at: new Date().toISOString(),
    })
    .eq('id', matchId);

  if (error) throw error;
}

export async function requestMatchExtension(matchId: string, userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('matches')
    .update({
      extension_requested_by: userId,
      extension_status: 'pending',
    })
    .eq('id', matchId);

  if (error) throw error;
}

export async function respondMatchExtension(input: {
  match: Match;
  accept: boolean;
}): Promise<void> {
  const client = requireClient();

  if (!input.accept) {
    const { error } = await client
      .from('matches')
      .update({ extension_status: 'rejected' })
      .eq('id', input.match.id);
    if (error) throw error;
    return;
  }

  const baseMs = Math.max(
    Date.now(),
    input.match.deadline_at ? new Date(input.match.deadline_at).getTime() : Date.now()
  );
  const extendedIso = new Date(baseMs + 48 * 60 * 60 * 1000).toISOString();

  const { error } = await client
    .from('matches')
    .update({
      deadline_at: extendedIso,
      extension_status: 'accepted',
    })
    .eq('id', input.match.id);

  if (error) throw error;
}

export async function requestMatchCancel(matchId: string, userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('matches')
    .update({
      cancel_requested_by: userId,
      cancel_status: 'pending',
    })
    .eq('id', matchId);

  if (error) throw error;
}

export async function respondMatchCancel(input: {
  matchId: string;
  accept: boolean;
}): Promise<void> {
  const client = requireClient();
  const updates = input.accept
    ? { cancel_status: 'accepted', status: 'cancelled' }
    : { cancel_status: 'rejected' };

  const { error } = await client
    .from('matches')
    .update(updates)
    .eq('id', input.matchId);

  if (error) throw error;
}

export async function declareMatchForfeit(input: {
  match: Match;
  tournament: Tournament;
  winnerSlot: 'p1' | 'p2';
  adminUserId: string;
}): Promise<void> {
  const client = requireClient();
  const winnerPlayerId =
    input.winnerSlot === 'p1' ? input.match.player1_id : input.match.player2_id;
  if (!winnerPlayerId) {
    throw new Error('Le joueur gagnant par forfait doit être défini.');
  }

  const score1 = input.winnerSlot === 'p1' ? 3 : 0;
  const score2 = input.winnerSlot === 'p2' ? 3 : 0;

  const { error } = await client
    .from('matches')
    .update({
      score1,
      score2,
      penalties1: null,
      penalties2: null,
      status: 'finished',
      is_forfeit: true,
      forfeit_winner_player_id: winnerPlayerId,
      submitted_by: input.match.submitted_by ?? input.adminUserId,
      confirmed_by: input.adminUserId,
      admin_decided_at: new Date().toISOString(),
    })
    .eq('id', input.match.id);

  if (error) throw error;

  if (input.tournament.format === 'groups_knockout' && input.match.group_label) {
    await tryPopulateKnockoutStage(input.tournament.id);
  }
}

// ============================================================================
// ÉTAPE C : Captures obligatoires, double déclaration & litiges, recours 48h
// ============================================================================

export async function uploadMatchProof(
  tournamentId: string,
  matchId: string,
  file: File,
  tag = 'proof'
): Promise<string> {
  const client = requireClient();
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${tournamentId}/${matchId}-${tag}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await client.storage
    .from('match-proofs')
    .upload(filePath, file, { upsert: true });

  if (uploadErr) throw uploadErr;

  const { data } = client.storage.from('match-proofs').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function submitPlayerMatchScore(input: {
  match: Match;
  tournament: Tournament;
  slot: 'p1' | 'p2';
  score1: number;
  score2: number;
  penalties1: number | null;
  penalties2: number | null;
  proofFile?: File | null;
  userId: string;
}): Promise<'pending_confirmation' | 'finished' | 'disputed'> {
  const client = requireClient();
  const proofUrl = input.proofFile
    ? await uploadMatchProof(
        input.tournament.id,
        input.match.id,
        input.proofFile,
        input.slot
      )
    : null;
  const nowIso = new Date().toISOString();

  const slotPayload =
    input.slot === 'p1'
      ? {
          p1_score1: input.score1,
          p1_score2: input.score2,
          p1_pen1: input.penalties1,
          p1_pen2: input.penalties2,
          p1_proof_url: proofUrl,
          p1_submitted_at: nowIso,
        }
      : {
          p2_score1: input.score1,
          p2_score2: input.score2,
          p2_pen1: input.penalties1,
          p2_pen2: input.penalties2,
          p2_proof_url: proofUrl,
          p2_submitted_at: nowIso,
        };

  const otherSubmitted =
    input.slot === 'p1'
      ? Boolean(input.match.p2_submitted_at)
      : Boolean(input.match.p1_submitted_at);

  let nextStatus: 'pending_confirmation' | 'finished' | 'disputed' = 'pending_confirmation';
  let updatePayload: Record<string, unknown> = {
    ...slotPayload,
  };

  if (!otherSubmitted && input.match.submitted_by === null) {
    // Premier joueur à déclarer
    updatePayload = {
      ...updatePayload,
      score1: input.score1,
      score2: input.score2,
      penalties1: input.penalties1,
      penalties2: input.penalties2,
      proof_image_url: proofUrl,
      submitted_by: input.userId,
      confirmed_by: null,
      status: 'pending_confirmation',
    };
    nextStatus = 'pending_confirmation';
  } else {
    // Le deuxième joueur vient de déclarer (ou répond à une déclaration existante)
    const otherS1 =
      input.slot === 'p1' ? input.match.p2_score1 ?? input.match.score1 : input.match.p1_score1 ?? input.match.score1;
    const otherS2 =
      input.slot === 'p1' ? input.match.p2_score2 ?? input.match.score2 : input.match.p1_score2 ?? input.match.score2;
    const otherP1 =
      input.slot === 'p1' ? input.match.p2_pen1 ?? input.match.penalties1 : input.match.p1_pen1 ?? input.match.penalties1;
    const otherP2 =
      input.slot === 'p1' ? input.match.p2_pen2 ?? input.match.penalties2 : input.match.p1_pen2 ?? input.match.penalties2;

    const scoresMatch =
      otherS1 === input.score1 &&
      otherS2 === input.score2 &&
      (otherP1 ?? null) === (input.penalties1 ?? null) &&
      (otherP2 ?? null) === (input.penalties2 ?? null);

    if (scoresMatch) {
      nextStatus = 'finished';
      updatePayload = {
        ...updatePayload,
        score1: input.score1,
        score2: input.score2,
        penalties1: input.penalties1,
        penalties2: input.penalties2,
        confirmed_by: input.userId,
        status: 'finished',
      };
    } else {
      nextStatus = 'disputed';
      updatePayload = {
        ...updatePayload,
        status: 'disputed',
      };
    }
  }

  const { error } = await client
    .from('matches')
    .update(updatePayload)
    .eq('id', input.match.id);

  if (error) throw error;

  if (
    nextStatus === 'finished' &&
    input.tournament.format === 'groups_knockout' &&
    input.match.group_label
  ) {
    await tryPopulateKnockoutStage(input.tournament.id);
  }

  return nextStatus;
}

export async function submitMatchScore(input: {
  matchId: string;
  tournamentId: string;
  score1: number;
  score2: number;
  penalties1: number | null;
  penalties2: number | null;
  proofFile?: File | null;
  existingProofUrl?: string | null;
  userId: string;
}): Promise<void> {
  const client = requireClient();
  let proofUrl = input.existingProofUrl ?? null;

  if (input.proofFile) {
    proofUrl = await uploadMatchProof(input.tournamentId, input.matchId, input.proofFile);
  }

  const { error } = await client
    .from('matches')
    .update({
      score1: input.score1,
      score2: input.score2,
      penalties1: input.penalties1,
      penalties2: input.penalties2,
      proof_image_url: proofUrl,
      status: 'pending_confirmation',
      submitted_by: input.userId,
      confirmed_by: null,
    })
    .eq('id', input.matchId);

  if (error) throw error;
}

export async function confirmMatchScore(input: {
  match: Match;
  tournament: Tournament;
  userId: string;
}): Promise<void> {
  const client = requireClient();

  const { error } = await client
    .from('matches')
    .update({
      status: 'finished',
      confirmed_by: input.userId,
    })
    .eq('id', input.match.id);

  if (error) throw error;

  if (input.tournament.format === 'groups_knockout' && input.match.group_label) {
    await tryPopulateKnockoutStage(input.tournament.id);
  }
}

export async function disputeMatchScore(matchId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('matches')
    .update({ status: 'disputed' })
    .eq('id', matchId);

  if (error) throw error;
}

export async function requestMatchAppeal(input: {
  match: Match;
  tournamentId: string;
  userId: string;
  reason: string;
  proofFile?: File | null;
}): Promise<void> {
  const client = requireClient();
  let appealProofUrl: string | null = null;
  if (input.proofFile) {
    appealProofUrl = await uploadMatchProof(
      input.tournamentId,
      input.match.id,
      input.proofFile,
      'appeal'
    );
  }

  const { error } = await client
    .from('matches')
    .update({
      appeal_used: true,
      appeal_status: 'pending',
      appeal_requested_by: input.userId,
      appeal_reason: input.reason.trim(),
      appeal_proof_url: appealProofUrl,
      appeal_requested_at: new Date().toISOString(),
      status: 'disputed',
    })
    .eq('id', input.match.id);

  if (error) throw error;
}

export async function adminResolveOrEditMatchScore(input: {
  match: Match;
  tournament: Tournament;
  score1: number;
  score2: number;
  penalties1: number | null;
  penalties2: number | null;
  proofFile?: File | null;
  existingProofUrl?: string | null;
  adminUserId: string;
}): Promise<void> {
  const client = requireClient();
  let proofUrl = input.existingProofUrl ?? null;

  if (input.proofFile) {
    proofUrl = await uploadMatchProof(input.tournament.id, input.match.id, input.proofFile);
  }

  const updatePayload: Record<string, unknown> = {
    score1: input.score1,
    score2: input.score2,
    penalties1: input.penalties1,
    penalties2: input.penalties2,
    proof_image_url: proofUrl,
    status: 'finished',
    is_forfeit: false,
    forfeit_winner_player_id: null,
    submitted_by: input.match.submitted_by ?? input.adminUserId,
    confirmed_by: input.adminUserId,
    admin_decided_at: new Date().toISOString(),
  };

  if (input.match.appeal_status === 'pending') {
    updatePayload.appeal_status = 'resolved';
  }

  const { error } = await client
    .from('matches')
    .update(updatePayload)
    .eq('id', input.match.id);

  if (error) throw error;

  if (input.tournament.format === 'groups_knockout' && input.match.group_label) {
    await tryPopulateKnockoutStage(input.tournament.id);
  }
}

export async function tryPopulateKnockoutStage(tournamentId: string): Promise<boolean> {
  const client = requireClient();
  const [mRes, sRes] = await Promise.all([
    client.from('matches').select('*').eq('tournament_id', tournamentId),
    client.from('standings_view').select('*').eq('tournament_id', tournamentId),
  ]);

  if (mRes.error || sRes.error) return false;
  const matches = (mRes.data ?? []) as Match[];
  const standings = (sRes.data ?? []) as StandingRow[];

  const groupMatches = matches.filter((m) => Boolean(m.group_label));
  if (groupMatches.length === 0) return false;

  const allGroupsFinished = groupMatches.every(
    (m) => m.status === 'finished' || m.status === 'cancelled'
  );
  if (!allGroupsFinished) return false;

  const knockoutMatches = matches
    .filter((m) => !m.group_label)
    .sort((a, b) => a.round - b.round || a.match_order - b.match_order);
  if (knockoutMatches.length === 0) return false;

  const firstKoRound = knockoutMatches[0].round;
  const firstRoundAlreadySeeded = knockoutMatches
    .filter((m) => m.round === firstKoRound)
    .some((m) => m.player1_id !== null || m.player2_id !== null);

  if (firstRoundAlreadySeeded) return false;

  const assignments = computeKnockoutAssignmentsFromGroups(matches, standings);
  for (const a of assignments) {
    const { error } = await client
      .from('matches')
      .update({
        player1_id: a.player1_id,
        player2_id: a.player2_id,
        status: a.status,
      })
      .eq('id', a.matchId);
    if (error) throw error;
  }

  return true;
}

export async function finishTournament(tournamentId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('tournaments')
    .update({ status: 'finished' })
    .eq('id', tournamentId);
  if (error) throw error;
}

export interface UserMatchItem {
  match: Match;
  tournament: Tournament;
  player1: Player | null;
  player2: Player | null;
}

export async function fetchMyMatches(userId: string): Promise<UserMatchItem[]> {
  const client = requireClient();

  const { data: myPlayers, error: pErr } = await client
    .from('players')
    .select('id, tournament_id')
    .eq('user_id', userId);

  if (pErr) throw pErr;
  if (!myPlayers || myPlayers.length === 0) return [];

  const playerIds = myPlayers.map((p) => p.id as string);
  const tournamentIds = Array.from(new Set(myPlayers.map((p) => p.tournament_id as string)));

  const [mRes, tRes, allPlayersRes] = await Promise.all([
    client
      .from('matches')
      .select('*')
      .in('tournament_id', tournamentIds)
      .or(`player1_id.in.(${playerIds.join(',')}),player2_id.in.(${playerIds.join(',')})`)
      .order('updated_at', { ascending: false }),
    client.from('tournaments').select('*').in('id', tournamentIds),
    client.from('players').select('*').in('tournament_id', tournamentIds),
  ]);

  if (mRes.error) throw mRes.error;
  if (tRes.error) throw tRes.error;
  if (allPlayersRes.error) throw allPlayersRes.error;

  const tMap = new Map<string, Tournament>();
  (tRes.data ?? []).forEach((t) => tMap.set(t.id, t as Tournament));

  const pMap = new Map<string, Player>();
  (allPlayersRes.data ?? []).forEach((p) => pMap.set(p.id, p as Player));

  return ((mRes.data ?? []) as Match[])
    .filter((m) => tMap.has(m.tournament_id))
    .map((m) => ({
      match: m,
      tournament: tMap.get(m.tournament_id)!,
      player1: m.player1_id ? pMap.get(m.player1_id) ?? null : null,
      player2: m.player2_id ? pMap.get(m.player2_id) ?? null : null,
    }));
}

export interface AdminDashboardData {
  tournaments: Tournament[];
  players: Player[];
  matches: Match[];
  profiles: Profile[];
  seasons?: Season[];
  seasonPlayers?: SeasonPlayer[];
  seasonMatches?: SeasonMatch[];
}

function isMissingRelationError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === '42P01' || err.code === 'PGRST205';
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardData> {
  const client = requireClient();

  const [tRes, pRes, mRes, profRes, sRes, spRes, smRes] = await Promise.all([
    client.from('tournaments').select('*').order('created_at', { ascending: false }),
    client.from('players').select('*').order('created_at', { ascending: false }),
    client.from('matches').select('*').order('updated_at', { ascending: false }),
    client.from('profiles').select('*').order('pseudo', { ascending: true }),
    client.from('seasons').select('*').order('season_number', { ascending: true }),
    client.from('season_players').select('*').order('created_at', { ascending: true }),
    client
      .from('season_matches')
      .select('*')
      .order('round', { ascending: true })
      .order('match_order', { ascending: true }),
  ]);

  if (tRes.error) throw tRes.error;
  if (pRes.error) throw pRes.error;
  if (mRes.error) throw mRes.error;
  if (profRes.error) throw profRes.error;

  const seasons = sRes.error && isMissingRelationError(sRes.error) ? [] : ((sRes.data ?? []) as Season[]);
  const seasonPlayers =
    spRes.error && isMissingRelationError(spRes.error) ? [] : ((spRes.data ?? []) as SeasonPlayer[]);
  const seasonMatches =
    smRes.error && isMissingRelationError(smRes.error) ? [] : ((smRes.data ?? []) as SeasonMatch[]);

  return {
    tournaments: (tRes.data ?? []) as Tournament[],
    players: (pRes.data ?? []) as Player[],
    matches: (mRes.data ?? []) as Match[],
    profiles: (profRes.data ?? []) as Profile[],
    seasons,
    seasonPlayers,
    seasonMatches,
  };
}

export const fetchLeaderboardBundle = fetchAdminDashboardData;

export async function deleteTournament(tournamentId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('tournaments').delete().eq('id', tournamentId);
  if (error) throw error;
}

export async function reopenTournament(tournamentId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('tournaments')
    .update({ status: 'ongoing' })
    .eq('id', tournamentId);
  if (error) throw error;
}
