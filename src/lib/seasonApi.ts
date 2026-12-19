import { DEFAULT_GAME, getRecordGame, type GameId } from './games';
import { supabase } from './supabase';
import type { Season, SeasonCategory, SeasonMatch, SeasonPlayer } from '../types/database';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase non configuré.');
  }
  return supabase;
}

export interface SeasonBundle {
  seasons: Season[];
  season: Season | null;
  players: SeasonPlayer[];
  matches: SeasonMatch[];
  setupMissing: boolean;
}

export async function fetchSeasonBundle(
  seasonNumber?: number,
  gameFilter?: GameId
): Promise<SeasonBundle> {
  if (!supabase) {
    return { seasons: [], season: null, players: [], matches: [], setupMissing: false };
  }

  const { data: seasonsData, error: seasonErr } = await supabase
    .from('seasons')
    .select('*')
    .order('season_number', { ascending: true });

  if (seasonErr) {
    if (
      seasonErr.code === '42P01' ||
      seasonErr.code === 'PGRST205' ||
      seasonErr.message.includes('seasons')
    ) {
      return { seasons: [], season: null, players: [], matches: [], setupMissing: true };
    }
    throw seasonErr;
  }

  const allSeasons = (seasonsData ?? []) as Season[];
  const seasons = gameFilter
    ? allSeasons.filter((s) => getRecordGame(s) === gameFilter)
    : allSeasons;

  if (seasons.length === 0) {
    return { seasons: [], season: null, players: [], matches: [], setupMissing: false };
  }

  const selectedSeason =
    (seasonNumber !== undefined
      ? seasons.find((s) => s.season_number === seasonNumber)
      : undefined) ??
    seasons.find((s) => s.status !== 'finished') ??
    seasons[seasons.length - 1] ??
    seasons[0];

  const [{ data: playersData, error: pErr }, { data: matchesData, error: mErr }] =
    await Promise.all([
      supabase
        .from('season_players')
        .select('*')
        .eq('season_id', selectedSeason.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('season_matches')
        .select('*')
        .eq('season_id', selectedSeason.id)
        .order('round', { ascending: true })
        .order('match_order', { ascending: true }),
    ]);

  if (pErr) throw pErr;
  if (mErr) throw mErr;

  return {
    seasons,
    season: selectedSeason,
    players: (playersData ?? []) as SeasonPlayer[],
    matches: (matchesData ?? []) as SeasonMatch[],
    setupMissing: false,
  };
}

export async function fetchSeasonOneBundle(): Promise<SeasonBundle> {
  return fetchSeasonBundle(1);
}

export async function createSeason(input: {
  season_number: number;
  title: string;
  game?: GameId;
  competition_category: SeasonCategory;
  min_players: number;
  max_players: number;
  reward_text?: string | null;
  rules_text?: string | null;
  created_by: string;
}): Promise<Season> {
  const client = requireSupabase();
  const game: GameId = input.game ?? DEFAULT_GAME;
  const slug =
    game === 'efootball'
      ? `saison-${input.season_number}`
      : `${game}-saison-${input.season_number}`;
  const { data, error } = await client
    .from('seasons')
    .insert({
      slug,
      season_number: input.season_number,
      title: input.title.trim(),
      game,
      competition_category: input.competition_category,
      min_players: input.min_players,
      max_players: input.max_players,
      reward_text: input.reward_text?.trim() || null,
      rules_text: input.rules_text?.trim() || null,
      status: 'registration',
      created_by: input.created_by,
    })
    .select()
    .single();

  if (error) throw error;
  return data as Season;
}

export async function updateSeasonCategory(
  seasonId: string,
  category: SeasonCategory
): Promise<Season> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('seasons')
    .update({ competition_category: category })
    .eq('id', seasonId)
    .select()
    .single();

  if (error) throw error;
  return data as Season;
}

export async function registerForSeason(input: {
  seasonId: string;
  userId: string | null;
  pseudo: string;
  team_name: string;
  city?: string;
  university?: string;
  country?: string | null;
}): Promise<SeasonPlayer> {
  const client = requireSupabase();
  const payload: Record<string, unknown> = {
    season_id: input.seasonId,
    user_id: input.userId,
    pseudo: input.pseudo.trim(),
    team_name: input.team_name.trim(),
    city: (input.city ?? '').trim(),
    university: (input.university ?? '').trim(),
    registration_status: 'approved',
  };
  if (input.country !== undefined) {
    payload.country = input.country ? input.country.trim() : null;
  }

  const { data, error } = await client
    .from('season_players')
    .insert(payload)
    .select()
    .single();

  if (error) throw error;
  return data as SeasonPlayer;
}

export async function removeSeasonPlayer(playerId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('season_players').delete().eq('id', playerId);
  if (error) throw error;
}

export async function launchSeason(
  season: Season,
  approvedPlayers: SeasonPlayer[]
): Promise<void> {
  const client = requireSupabase();
  if (approvedPlayers.length < season.min_players || approvedPlayers.length > season.max_players) {
    throw new Error(
      `Cette saison nécessite entre ${season.min_players} et ${season.max_players} joueurs validés.`
    );
  }

  // Algorithme de Berger (tous contre tous en aller simple)
  const list: (SeasonPlayer | null)[] = [...approvedPlayers];
  if (list.length % 2 === 1) {
    list.push(null);
  }
  const n = list.length;
  const totalRounds = n - 1;
  const matchesToInsert: Array<{
    season_id: string;
    round: number;
    match_order: number;
    player1_id: string;
    player2_id: string;
    status: 'scheduled';
  }> = [];

  for (let round = 1; round <= totalRounds; round += 1) {
    let order = 1;
    for (let i = 0; i < n / 2; i += 1) {
      const p1 = list[i];
      const p2 = list[n - 1 - i];
      if (p1 && p2) {
        const swap = (round + i) % 2 === 1;
        matchesToInsert.push({
          season_id: season.id,
          round,
          match_order: order,
          player1_id: swap ? p2.id : p1.id,
          player2_id: swap ? p1.id : p2.id,
          status: 'scheduled',
        });
        order += 1;
      }
    }
    const fixed = list[0];
    const rest = list.slice(1);
    const last = rest.pop()!;
    list.splice(0, list.length, fixed, last, ...rest);
  }

  const { error: delErr } = await client
    .from('season_matches')
    .delete()
    .eq('season_id', season.id);
  if (delErr) throw delErr;

  if (matchesToInsert.length > 0) {
    const { error: insErr } = await client.from('season_matches').insert(matchesToInsert);
    if (insErr) throw insErr;
  }

  const { error: updErr } = await client
    .from('seasons')
    .update({ status: 'ongoing', started_at: new Date().toISOString() })
    .eq('id', season.id);
  if (updErr) throw updErr;
}

export async function uploadSeasonMatchProof(
  seasonId: string,
  matchId: string,
  file: File,
  slot: 'p1' | 'p2'
): Promise<string> {
  const client = requireSupabase();
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `season-${seasonId}/${matchId}-${slot}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await client.storage
    .from('match-proofs')
    .upload(filePath, file, { upsert: true });

  if (uploadErr) throw uploadErr;

  const { data } = client.storage.from('match-proofs').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function submitSeasonPlayerScore(input: {
  match: SeasonMatch;
  slot: 'p1' | 'p2';
  score1: number;
  score2: number;
  proofFile?: File | null;
  userId: string;
}): Promise<'pending_confirmation' | 'finished' | 'disputed'> {
  const client = requireSupabase();
  const { match, slot, score1, score2, proofFile, userId } = input;
  const proofUrl = proofFile
    ? await uploadSeasonMatchProof(match.season_id, match.id, proofFile, slot)
    : null;
  const nowIso = new Date().toISOString();

  const otherSubmitted =
    slot === 'p1' ? Boolean(match.p2_submitted_at) : Boolean(match.p1_submitted_at);
  const otherScore1 = slot === 'p1' ? match.p2_score1 : match.p1_score1;
  const otherScore2 = slot === 'p1' ? match.p2_score2 : match.p1_score2;

  const slotPatch =
    slot === 'p1'
      ? {
          p1_score1: score1,
          p1_score2: score2,
          p1_proof_url: proofUrl,
          p1_submitted_at: nowIso,
        }
      : {
          p2_score1: score1,
          p2_score2: score2,
          p2_proof_url: proofUrl,
          p2_submitted_at: nowIso,
        };

  let nextStatus: 'pending_confirmation' | 'finished' | 'disputed' = 'pending_confirmation';
  let officialPatch: Record<string, unknown> = {
    score1,
    score2,
    submitted_by: userId,
    status: 'pending_confirmation',
  };

  if (otherSubmitted) {
    const scoresMatch = otherScore1 === score1 && otherScore2 === score2;
    if (scoresMatch) {
      nextStatus = 'finished';
      officialPatch = {
        score1,
        score2,
        confirmed_by: userId,
        status: 'finished',
      };
    } else {
      nextStatus = 'disputed';
      officialPatch = {
        status: 'disputed',
        disputed_by: userId,
        dispute_reason: `Différence de scores (${otherScore1}-${otherScore2} vs ${score1}-${score2})`,
      };
    }
  }

  const { error } = await client
    .from('season_matches')
    .update({
      ...slotPatch,
      ...officialPatch,
    })
    .eq('id', match.id);

  if (error) throw error;
  return nextStatus;
}

export async function openSeasonDispute(input: {
  matchId: string;
  userId: string;
  reason: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('season_matches')
    .update({
      status: 'disputed',
      disputed_by: input.userId,
      dispute_reason: input.reason.trim(),
    })
    .eq('id', input.matchId);
  if (error) throw error;
}

export async function adminResolveSeasonMatch(input: {
  matchId: string;
  score1: number;
  score2: number;
  note?: string;
  adminUserId: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('season_matches')
    .update({
      score1: input.score1,
      score2: input.score2,
      status: 'finished',
      confirmed_by: input.adminUserId,
      admin_resolution_note: input.note?.trim() || null,
      admin_decided_at: new Date().toISOString(),
    })
    .eq('id', input.matchId);
  if (error) throw error;
}

export const launchSeasonOne = launchSeason;

export async function finishSeason(input: {
  seasonId: string;
  championPlayerId: string | null;
  runnerUpPlayerId: string | null;
  thirdPlayerId: string | null;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('seasons')
    .update({
      status: 'finished',
      champion_player_id: input.championPlayerId,
      runner_up_player_id: input.runnerUpPlayerId,
      third_player_id: input.thirdPlayerId,
      finished_at: new Date().toISOString(),
    })
    .eq('id', input.seasonId);
  if (error) throw error;
}

export const finishSeasonOne = finishSeason;
