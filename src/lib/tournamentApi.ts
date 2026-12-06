import { supabase } from './supabase';
import {
  computeKnockoutAssignmentsFromGroups,
  generateTournamentMatches,
} from './tournamentGenerator';
import type {
  Match,
  Player,
  Profile,
  StandingRow,
  Tournament,
  TournamentFormat,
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

export async function updateMyProfile(userId: string, pseudo: string): Promise<Profile> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .upsert({ id: userId, pseudo: pseudo.trim() }, { onConflict: 'id' })
    .select()
    .single();

  if (error) throw error;
  return data as Profile;
}

export interface TournamentBundle {
  tournament: Tournament;
  players: Player[];
  matches: Match[];
  standings: StandingRow[];
}

export async function fetchTournamentDetail(tournamentId: string): Promise<TournamentBundle> {
  const client = requireClient();

  const [tRes, pRes, mRes, sRes] = await Promise.all([
    client.from('tournaments').select('*').eq('id', tournamentId).single(),
    client.from('players').select('*').eq('tournament_id', tournamentId).order('created_at', { ascending: true }),
    client
      .from('matches')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('round', { ascending: true })
      .order('match_order', { ascending: true }),
    client.from('standings_view').select('*').eq('tournament_id', tournamentId),
  ]);

  if (tRes.error) throw tRes.error;
  if (pRes.error) throw pRes.error;
  if (mRes.error) throw mRes.error;
  if (sRes.error) throw sRes.error;

  return {
    tournament: tRes.data as Tournament,
    players: (pRes.data ?? []) as Player[],
    matches: (mRes.data ?? []) as Match[],
    standings: (sRes.data ?? []) as StandingRow[],
  };
}

export async function createTournament(input: {
  name: string;
  format: TournamentFormat;
  max_players: number;
  created_by: string;
}): Promise<Tournament> {
  const client = requireClient();
  const { data, error } = await client
    .from('tournaments')
    .insert({
      name: input.name.trim(),
      format: input.format,
      max_players: input.max_players,
      created_by: input.created_by,
      status: 'draft',
    })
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
}): Promise<Player> {
  const client = requireClient();
  const { data, error } = await client
    .from('players')
    .insert({
      tournament_id: input.tournament_id,
      pseudo: input.pseudo.trim(),
      team_name: input.team_name.trim(),
      user_id: input.user_id || null,
      photo_url: input.photo_url || null,
    })
    .select()
    .single();

  if (error) throw error;
  return data as Player;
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
  const generated = generateTournamentMatches(tournament.id, tournament.format, players);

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

export async function uploadMatchProof(
  tournamentId: string,
  matchId: string,
  file: File
): Promise<string> {
  const client = requireClient();
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${tournamentId}/${matchId}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await client.storage
    .from('match-proofs')
    .upload(filePath, file, { upsert: true });

  if (uploadErr) throw uploadErr;

  const { data } = client.storage.from('match-proofs').getPublicUrl(filePath);
  return data.publicUrl;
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

  // Vérifier si la phase de groupes vient de se terminer pour alimenter la phase finale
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

  const { error } = await client
    .from('matches')
    .update({
      score1: input.score1,
      score2: input.score2,
      penalties1: input.penalties1,
      penalties2: input.penalties2,
      proof_image_url: proofUrl,
      status: 'finished',
      submitted_by: input.match.submitted_by ?? input.adminUserId,
      confirmed_by: input.adminUserId,
    })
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

  const allGroupsFinished = groupMatches.every((m) => m.status === 'finished');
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

  // Trouver tous les enregistrements players liés à cet utilisateur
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
