import { DEFAULT_GAME, getProfileGamePseudo, getRecordGame, type GameId } from './games';
import { supabase } from './supabase';
import {
  getFriendlyDivision,
  getPortoNovoDateKey,
  NO_UNIVERSITY_VALUE,
} from './friendlyLeagueData';
import type {
  FormResult,
  FriendlyLeagueMatch,
  FriendlyLeaguePlayer,
  Profile,
} from '../types/database';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase non configuré.');
  }
  return supabase;
}

function isMissingFriendlyTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    Boolean(err.message?.includes('friendly_league_'))
  );
}

export interface FriendlyLeagueBundle {
  players: FriendlyLeaguePlayer[];
  matches: FriendlyLeagueMatch[];
  profiles: Profile[];
  setupMissing: boolean;
}

export interface FriendlyStandingEntry {
  rank: number;
  player: FriendlyLeaguePlayer;
  profile: Profile | null;
  pseudo: string;
  avatarUrl: string | null;
  country: string | null;
  division: number;
  recentForm: FormResult[];
}

export async function fetchFriendlyLeagueBundle(): Promise<FriendlyLeagueBundle> {
  if (!supabase) {
    return { players: [], matches: [], profiles: [], setupMissing: false };
  }

  const [playersRes, matchesRes, profilesRes] = await Promise.all([
    supabase
      .from('friendly_league_players')
      .select('*')
      .order('elo_rating', { ascending: false })
      .order('wins', { ascending: false }),
    supabase
      .from('friendly_league_matches')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase.from('profiles').select('*').order('pseudo', { ascending: true }),
  ]);

  if (isMissingFriendlyTableError(playersRes.error) || isMissingFriendlyTableError(matchesRes.error)) {
    return {
      players: [],
      matches: [],
      profiles: (profilesRes.data ?? []) as Profile[],
      setupMissing: true,
    };
  }

  if (playersRes.error) throw playersRes.error;
  if (matchesRes.error) throw matchesRes.error;
  if (profilesRes.error) throw profilesRes.error;

  return {
    players: (playersRes.data ?? []) as FriendlyLeaguePlayer[],
    matches: (matchesRes.data ?? []) as FriendlyLeagueMatch[],
    profiles: (profilesRes.data ?? []) as Profile[],
    setupMissing: false,
  };
}

export async function saveMyFriendlyLocation(input: {
  userId: string;
  game?: GameId;
  city: string;
  university: string;
  alreadyRegistered: boolean;
}): Promise<FriendlyLeaguePlayer> {
  const client = requireSupabase();
  const game: GameId = input.game ?? DEFAULT_GAME;

  if (input.alreadyRegistered) {
    const { data, error } = await client
      .from('friendly_league_players')
      .update({
        city: input.city,
        university: input.university,
      })
      .eq('user_id', input.userId)
      .eq('game', game)
      .select()
      .maybeSingle();

    if (error) {
      const msg = error.message ?? '';
      if (
        (error.code === 'PGRST204' || error.code === '42703' || /column .*game/i.test(msg)) &&
        game === 'efootball'
      ) {
        const { data: legacyData, error: legacyErr } = await client
          .from('friendly_league_players')
          .update({ city: input.city, university: input.university })
          .eq('user_id', input.userId)
          .select()
          .single();
        if (legacyErr) throw legacyErr;
        return legacyData as FriendlyLeaguePlayer;
      }
      throw error;
    }
    if (data) return data as FriendlyLeaguePlayer;
  }

  const { data, error } = await client
    .from('friendly_league_players')
    .insert({
      user_id: input.userId,
      game,
      city: input.city,
      university: input.university,
    })
    .select()
    .single();

  if (error) {
    const msg = error.message ?? '';
    if (
      (error.code === 'PGRST204' || error.code === '42703' || /column .*game/i.test(msg)) &&
      game === 'efootball'
    ) {
      const { data: legacyData, error: legacyErr } = await client
        .from('friendly_league_players')
        .insert({
          user_id: input.userId,
          city: input.city,
          university: input.university,
        })
        .select()
        .single();
      if (legacyErr) throw legacyErr;
      return legacyData as FriendlyLeaguePlayer;
    }
    throw error;
  }
  return data as FriendlyLeaguePlayer;
}

export async function adminUpdateFriendlyLocation(input: {
  targetUserId: string;
  city: string;
  university: string;
}): Promise<FriendlyLeaguePlayer> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('friendly_league_players')
    .update({
      city: input.city,
      university: input.university,
    })
    .eq('user_id', input.targetUserId)
    .select();

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Profil Ligue Amicale introuvable pour ce joueur.');
  }
  return data[0] as FriendlyLeaguePlayer;
}

export async function createFriendlyChallenge(input: {
  challengerId: string;
  challengedId: string;
  game?: GameId;
}): Promise<FriendlyLeagueMatch> {
  const client = requireSupabase();
  const game: GameId = input.game ?? DEFAULT_GAME;

  const { data, error } = await client
    .from('friendly_league_matches')
    .insert({
      challenger_id: input.challengerId,
      challenged_id: input.challengedId,
      game,
    })
    .select()
    .single();

  if (error) {
    const msg = error.message ?? '';
    if (
      (error.code === 'PGRST204' || error.code === '42703' || /column .*game/i.test(msg)) &&
      game === 'efootball'
    ) {
      const { data: legacyData, error: legacyErr } = await client
        .from('friendly_league_matches')
        .insert({
          challenger_id: input.challengerId,
          challenged_id: input.challengedId,
        })
        .select()
        .single();
      if (legacyErr) throw legacyErr;
      return legacyData as FriendlyLeagueMatch;
    }
    throw error;
  }
  return data as FriendlyLeagueMatch;
}

export async function respondFriendlyChallenge(input: {
  matchId: string;
  action: 'accept' | 'decline' | 'cancel';
}): Promise<void> {
  const client = requireSupabase();
  const nextStatus =
    input.action === 'accept'
      ? 'accepted'
      : input.action === 'decline'
      ? 'declined'
      : 'cancelled';

  const { error } = await client
    .from('friendly_league_matches')
    .update({ status: nextStatus })
    .eq('id', input.matchId);

  if (error) throw error;
}

async function uploadFriendlyMatchProof(
  matchId: string,
  slot: 'p1' | 'p2',
  file: File
): Promise<string> {
  const client = requireSupabase();
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `friendly-league/${matchId}-${slot}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await client.storage
    .from('match-proofs')
    .upload(filePath, file, { upsert: true });

  if (uploadErr) throw uploadErr;

  const { data } = client.storage.from('match-proofs').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function submitFriendlyMatchScore(input: {
  match: FriendlyLeagueMatch;
  userId: string;
  score1: number;
  score2: number;
  proofFile?: File | null;
}): Promise<'pending_confirmation' | 'finished' | 'disputed'> {
  const client = requireSupabase();
  const isP1 = input.match.challenger_id === input.userId;
  const isP2 = input.match.challenged_id === input.userId;
  if (!isP1 && !isP2) {
    throw new Error('Seuls les deux participants de ce match peuvent déclarer le score.');
  }

  const slot: 'p1' | 'p2' = isP1 ? 'p1' : 'p2';
  const proofUrl = input.proofFile
    ? await uploadFriendlyMatchProof(input.match.id, slot, input.proofFile)
    : null;
  const nowIso = new Date().toISOString();

  const slotPayload = isP1
    ? {
        p1_score1: input.score1,
        p1_score2: input.score2,
        p1_proof_url: proofUrl,
        p1_submitted_at: nowIso,
      }
    : {
        p2_score1: input.score1,
        p2_score2: input.score2,
        p2_proof_url: proofUrl,
        p2_submitted_at: nowIso,
      };

  const otherSubmitted = isP1
    ? input.match.p2_submitted_at != null &&
      input.match.p2_score1 !== null &&
      input.match.p2_score1 !== undefined &&
      input.match.p2_score2 !== null &&
      input.match.p2_score2 !== undefined
    : input.match.p1_submitted_at != null &&
      input.match.p1_score1 !== null &&
      input.match.p1_score1 !== undefined &&
      input.match.p1_score2 !== null &&
      input.match.p1_score2 !== undefined;

  if (!otherSubmitted) {
    const { error } = await client
      .from('friendly_league_matches')
      .update({
        ...slotPayload,
        score1: input.score1,
        score2: input.score2,
        status: 'pending_confirmation',
        submitted_by: input.userId,
      })
      .eq('id', input.match.id);

    if (error) throw error;
    return 'pending_confirmation';
  }

  const otherS1 = isP1 ? input.match.p2_score1! : input.match.p1_score1!;
  const otherS2 = isP1 ? input.match.p2_score2! : input.match.p1_score2!;
  const matchesAgreed = otherS1 === input.score1 && otherS2 === input.score2;

  if (matchesAgreed) {
    const { error } = await client
      .from('friendly_league_matches')
      .update({
        ...slotPayload,
        score1: input.score1,
        score2: input.score2,
        status: 'finished',
        confirmed_by: input.userId,
      })
      .eq('id', input.match.id);

    if (error) throw error;
    return 'finished';
  }

  const { error } = await client
    .from('friendly_league_matches')
    .update({
      ...slotPayload,
      status: 'disputed',
      disputed_by: input.userId,
      dispute_reason: 'Scores déclarés divergents.',
    })
    .eq('id', input.match.id);

  if (error) throw error;
  return 'disputed';
}

export async function openFriendlyDispute(input: {
  matchId: string;
  userId: string;
  reason: string;
}): Promise<void> {
  const client = requireSupabase();
  const trimmed = input.reason.trim();
  if (!trimmed) {
    throw new Error('Veuillez préciser le motif du litige.');
  }

  const { error } = await client
    .from('friendly_league_matches')
    .update({
      status: 'disputed',
      disputed_by: input.userId,
      dispute_reason: trimmed,
    })
    .eq('id', input.matchId);

  if (error) throw error;
}

export async function adminResolveFriendlyMatch(input: {
  matchId: string;
  score1: number;
  score2: number;
  note?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('friendly_league_matches')
    .update({
      score1: input.score1,
      score2: input.score2,
      status: 'finished',
      admin_resolution_note: input.note?.trim() || null,
      admin_decided_at: new Date().toISOString(),
    })
    .eq('id', input.matchId);

  if (error) throw error;
}

export async function adminCancelFriendlyMatch(matchId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('friendly_league_matches')
    .update({ status: 'cancelled' })
    .eq('id', matchId);

  if (error) throw error;
}

export type FriendlyRankingScope = 'national' | 'city' | 'university';

export function computeFriendlyStandings(
  bundle: FriendlyLeagueBundle,
  scope: FriendlyRankingScope,
  selectedValue = 'ALL',
  gameFilter: GameId = DEFAULT_GAME
): FriendlyStandingEntry[] {
  const profilesById = new Map<string, Profile>(bundle.profiles.map((p) => [p.id, p]));

  const scopedPlayers = bundle.players.filter((p) => getRecordGame(p) === gameFilter);
  const scopedMatches = bundle.matches.filter((m) => getRecordGame(m) === gameFilter);

  // Recent form (last 5 finished matches in Friendly League for this game, chronological -> latest)
  const formByUser = new Map<string, FormResult[]>();
  const finishedSorted = scopedMatches
    .filter((m) => m.status === 'finished' && m.score1 !== null && m.score2 !== null)
    .sort(
      (a, b) =>
        new Date(a.finished_at ?? a.updated_at ?? a.created_at).getTime() -
        new Date(b.finished_at ?? b.updated_at ?? b.created_at).getTime()
    );

  finishedSorted.forEach((m) => {
    const s1 = m.score1!;
    const s2 = m.score2!;
    const r1: FormResult = s1 > s2 ? 'V' : s1 < s2 ? 'D' : 'N';
    const r2: FormResult = s2 > s1 ? 'V' : s2 < s1 ? 'D' : 'N';

    const list1 = formByUser.get(m.challenger_id) ?? [];
    list1.push(r1);
    if (list1.length > 5) list1.shift();
    formByUser.set(m.challenger_id, list1);

    const list2 = formByUser.get(m.challenged_id) ?? [];
    list2.push(r2);
    if (list2.length > 5) list2.shift();
    formByUser.set(m.challenged_id, list2);
  });

  const filteredPlayers = scopedPlayers.filter((player) => {
    const prof = profilesById.get(player.user_id);
    if (scope === 'national') {
      if (selectedValue && selectedValue !== 'ALL') {
        return (prof?.country ?? '').trim().toUpperCase() === selectedValue.trim().toUpperCase();
      }
      return true;
    }
    if (scope === 'city') {
      if (selectedValue && selectedValue !== 'ALL') {
        return player.city === selectedValue;
      }
      return true;
    }
    if (scope === 'university') {
      if (selectedValue && selectedValue !== 'ALL') {
        return player.university === selectedValue;
      }
      return player.university !== NO_UNIVERSITY_VALUE;
    }
    return true;
  });

  const sorted = [...filteredPlayers].sort((a, b) => {
    if (b.elo_rating !== a.elo_rating) return b.elo_rating - a.elo_rating;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.matches_played !== a.matches_played) return b.matches_played - a.matches_played;
    const pA = getProfileGamePseudo(profilesById.get(a.user_id), gameFilter);
    const pB = getProfileGamePseudo(profilesById.get(b.user_id), gameFilter);
    return pA.localeCompare(pB);
  });

  return sorted.map((player, index) => {
    const prof = profilesById.get(player.user_id) ?? null;
    return {
      rank: index + 1,
      player,
      profile: prof,
      pseudo: getProfileGamePseudo(prof, gameFilter) || prof?.pseudo || 'Joueur',
      avatarUrl: prof?.avatar_url ?? null,
      country: prof?.country ?? null,
      division: getFriendlyDivision(player.elo_rating),
      recentForm: formByUser.get(player.user_id) ?? [],
    };
  });
}

export function getPairDailyMatchCount(
  matches: FriendlyLeagueMatch[],
  userA: string,
  userB: string,
  todayKey: string = getPortoNovoDateKey()
): { finishedToday: number; activeInProgress: number; hasPendingAcceptance: boolean } {
  let finishedToday = 0;
  let activeInProgress = 0;
  let hasPendingAcceptance = false;

  matches.forEach((m) => {
    const isPair =
      (m.challenger_id === userA && m.challenged_id === userB) ||
      (m.challenger_id === userB && m.challenged_id === userA);
    if (!isPair) return;

    if (m.status === 'pending_acceptance') {
      hasPendingAcceptance = true;
    } else if (
      m.status === 'accepted' ||
      m.status === 'pending_confirmation' ||
      m.status === 'disputed'
    ) {
      activeInProgress++;
    } else if (m.status === 'finished') {
      const mDay = getPortoNovoDateKey(
        new Date(m.finished_at ?? m.updated_at ?? m.created_at)
      );
      if (mDay === todayKey) {
        finishedToday++;
      }
    }
  });

  return { finishedToday, activeInProgress, hasPendingAcceptance };
}
