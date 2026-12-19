import { getDictionary } from '../contexts/LanguageContext';
import type { Language } from '../i18n/types';
import { formatMatchRoundLabel } from './formatters';
import { getRecordGame, type GameId } from './games';
import {
  computeGroupRankings,
  computeSeasonPlayerStandings,
  resolveSeasonPalmares,
} from './seasonStats';
import type {
  CompetitionCategory,
  FormResult,
  Match,
  Player,
  Profile,
  Season,
  SeasonCategory,
  SeasonMatch,
  SeasonPlayer,
  Tournament,
} from '../types/database';

export function getTournamentCategory(
  tournament: Pick<Tournament, 'competition_category'>
): CompetitionCategory {
  if (
    tournament.competition_category === 'university' ||
    tournament.competition_category === 'inter_state' ||
    tournament.competition_category === 'friendly'
  ) {
    return tournament.competition_category;
  }
  return 'friendly';
}

export function getSeasonCategory(season: Pick<Season, 'competition_category'>): SeasonCategory {
  if (
    season.competition_category === 'inter_state' ||
    season.competition_category === 'university' ||
    season.competition_category === 'open'
  ) {
    return season.competition_category;
  }
  return 'university';
}

export interface OrganizationStanding {
  rank: number;
  key: string;
  name: string;
  playersCount: number;
  competitionsCount: number;
  titles: number;
  mj: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
}

export const PODIUM_POINTS = {
  FIRST: 50,
  SECOND: 30,
  THIRD: 15,
} as const;

export interface PlayerTournamentHistoryItem {
  tournament: Tournament;
  player: Player;
  placement: 1 | 2 | 3 | null;
  pointsEarned: number;
  isOfficial: boolean;
  isSeason?: boolean;
  seasonNumber?: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface PlayerMatchHistoryItem {
  match: Match;
  tournament: Tournament;
  isSeason?: boolean;
  playerTeam: string;
  opponentPseudo: string;
  opponentTeam: string;
  opponentAvatarUrl: string | null;
  opponentUserId: string | null;
  goalsFor: number;
  goalsAgainst: number;
  penaltiesFor: number | null;
  penaltiesAgainst: number | null;
  outcome: FormResult;
  roundLabel: string;
  playedAt: string;
  isForfeit: boolean;
}

export interface GlobalPlayerStats {
  profile: Profile;
  rank: number;
  points: number;
  titles: number;
  runnerUps: number;
  thirds: number;
  tournamentsPlayed: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  recentForm: FormResult[];
  referralsCount: number;
  history: PlayerTournamentHistoryItem[];
  matchHistory: PlayerMatchHistoryItem[];
}

function getMatchOutcomeForPlayer(
  match: Match,
  playerId: string
): {
  outcome: FormResult;
  gf: number;
  ga: number;
  pf: number | null;
  pa: number | null;
  opponentPlayerId: string;
} | null {
  if (
    match.status !== 'finished' ||
    match.score1 === null ||
    match.score2 === null ||
    !match.player1_id ||
    !match.player2_id
  ) {
    return null;
  }

  const isP1 = match.player1_id === playerId;
  if (!isP1 && match.player2_id !== playerId) return null;

  const opponentPlayerId = isP1 ? match.player2_id : match.player1_id;
  const gf = isP1 ? match.score1 : match.score2;
  const ga = isP1 ? match.score2 : match.score1;
  const pf =
    match.penalties1 !== null && match.penalties2 !== null
      ? isP1
        ? match.penalties1
        : match.penalties2
      : null;
  const pa =
    match.penalties1 !== null && match.penalties2 !== null
      ? isP1
        ? match.penalties2
        : match.penalties1
      : null;

  if (gf > ga) return { outcome: 'V', gf, ga, pf, pa, opponentPlayerId };
  if (gf < ga) return { outcome: 'D', gf, ga, pf, pa, opponentPlayerId };

  if (pf !== null && pa !== null) {
    if (pf > pa) return { outcome: 'V', gf, ga, pf, pa, opponentPlayerId };
    if (pf < pa) return { outcome: 'D', gf, ga, pf, pa, opponentPlayerId };
  }

  return { outcome: 'N', gf, ga, pf, pa, opponentPlayerId };
}

function getMatchWinnerAndLoser(match: Match): { winnerId: string | null; loserId: string | null } {
  if (match.status !== 'finished') return { winnerId: null, loserId: null };
  if (match.forfeit_winner_player_id) {
    const loserId =
      match.forfeit_winner_player_id === match.player1_id
        ? match.player2_id
        : match.player1_id;
    return { winnerId: match.forfeit_winner_player_id, loserId };
  }
  if (match.player1_id && !match.player2_id) return { winnerId: match.player1_id, loserId: null };
  if (match.player2_id && !match.player1_id) return { winnerId: match.player2_id, loserId: null };
  if (match.score1 === null || match.score2 === null) return { winnerId: null, loserId: null };

  if (match.score1 > match.score2) {
    return { winnerId: match.player1_id, loserId: match.player2_id };
  }
  if (match.score2 > match.score1) {
    return { winnerId: match.player2_id, loserId: match.player1_id };
  }
  if (match.penalties1 !== null && match.penalties2 !== null) {
    if (match.penalties1 > match.penalties2) {
      return { winnerId: match.player1_id, loserId: match.player2_id };
    }
    if (match.penalties2 > match.penalties1) {
      return { winnerId: match.player2_id, loserId: match.player1_id };
    }
  }
  return { winnerId: null, loserId: null };
}

export function computeTournamentPodium(
  tournament: Tournament,
  players: Player[],
  matches: Match[]
): Map<string, 1 | 2 | 3> {
  const podium = new Map<string, 1 | 2 | 3>();
  if (tournament.status !== 'finished') return podium;

  const approvedPlayers = players.filter(
    (p) => p.tournament_id === tournament.id && (!p.registration_status || p.registration_status === 'approved')
  );
  if (approvedPlayers.length === 0) return podium;

  const tMatches = matches.filter((m) => m.tournament_id === tournament.id);

  // Calcul des stats globales dans ce tournoi pour départager
  const statsMap = new Map<
    string,
    { pts: number; wins: number; db: number; bp: number; pseudo: string }
  >();
  approvedPlayers.forEach((p) => {
    statsMap.set(p.id, { pts: 0, wins: 0, db: 0, bp: 0, pseudo: p.pseudo });
  });

  tMatches.forEach((m) => {
    if (m.status !== 'finished' || m.score1 === null || m.score2 === null || !m.player1_id || !m.player2_id) {
      return;
    }
    const s1 = statsMap.get(m.player1_id);
    const s2 = statsMap.get(m.player2_id);
    if (s1) {
      s1.bp += m.score1;
      s1.db += m.score1 - m.score2;
      if (m.score1 > m.score2) {
        s1.pts += 3;
        s1.wins += 1;
      } else if (m.score1 === m.score2) {
        s1.pts += 1;
      }
    }
    if (s2) {
      s2.bp += m.score2;
      s2.db += m.score2 - m.score1;
      if (m.score2 > m.score1) {
        s2.pts += 3;
        s2.wins += 1;
      } else if (m.score1 === m.score2) {
        s2.pts += 1;
      }
    }
  });

  if (tournament.format === 'league') {
    const sorted = Array.from(statsMap.entries()).sort(([, a], [, b]) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      if (b.db !== a.db) return b.db - a.db;
      if (b.bp !== a.bp) return b.bp - a.bp;
      return a.pseudo.localeCompare(b.pseudo);
    });

    if (sorted[0]) podium.set(sorted[0][0], 1);
    if (sorted[1]) podium.set(sorted[1][0], 2);
    if (sorted[2]) podium.set(sorted[2][0], 3);
    return podium;
  }

  // Format élimination directe ou groupes + phase finale
  const koMatches = tMatches.filter((m) => !m.group_label);
  if (koMatches.length === 0) return podium;

  const maxRound = Math.max(...koMatches.map((m) => m.round));
  const finalMatch = koMatches.find((m) => m.round === maxRound);
  if (finalMatch) {
    const { winnerId, loserId } = getMatchWinnerAndLoser(finalMatch);
    if (winnerId) podium.set(winnerId, 1);
    if (loserId) podium.set(loserId, 2);
  }

  // 3e place : meilleur demi-finaliste éliminé
  const semiMatches = koMatches.filter((m) => m.round === maxRound - 1);
  const semiLosers: string[] = [];
  semiMatches.forEach((sm) => {
    const { loserId } = getMatchWinnerAndLoser(sm);
    if (loserId && !podium.has(loserId)) {
      semiLosers.push(loserId);
    }
  });

  if (semiLosers.length > 0) {
    semiLosers.sort((idA, idB) => {
      const a = statsMap.get(idA);
      const b = statsMap.get(idB);
      if (!a || !b) return 0;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.db !== a.db) return b.db - a.db;
      return b.bp - a.bp;
    });
    podium.set(semiLosers[0], 3);
  }

  return podium;
}

export function computeGlobalLeaderboard(
  input: {
    profiles: Profile[];
    tournaments: Tournament[];
    players: Player[];
    matches: Match[];
    seasons?: Season[];
    seasonPlayers?: SeasonPlayer[];
    seasonMatches?: SeasonMatch[];
  },
  lang: Language = 'fr',
  categoryFilter: 'all' | CompetitionCategory = 'all',
  gameFilter?: GameId
): GlobalPlayerStats[] {
  const {
    profiles,
    tournaments,
    players,
    matches,
    seasons = [],
    seasonPlayers = [],
    seasonMatches = [],
  } = input;
  const dict = getDictionary(lang);

  const profilesById = new Map<string, Profile>();
  profiles.forEach((prof) => profilesById.set(prof.id, prof));

  const playersById = new Map<string, Player>();
  players.forEach((p) => playersById.set(p.id, p));

  const gameScopedTournaments = gameFilter
    ? tournaments.filter((t) => getRecordGame(t) === gameFilter)
    : tournaments;

  const filteredTournaments =
    categoryFilter === 'all'
      ? gameScopedTournaments
      : gameScopedTournaments.filter((t) => getTournamentCategory(t) === categoryFilter);

  const tournamentsMap = new Map<string, Tournament>();
  const maxKoRoundByTournament = new Map<string, number>();

  filteredTournaments.forEach((t) => {
    tournamentsMap.set(t.id, t);
    const koRounds = matches
      .filter(
        (m) =>
          m.tournament_id === t.id &&
          (t.format === 'knockout' || (t.format === 'groups_knockout' && !m.group_label))
      )
      .map((m) => m.round);
    maxKoRoundByTournament.set(t.id, koRounds.length > 0 ? Math.max(...koRounds) : 1);
  });

  const podiumsByTournament = new Map<string, Map<string, 1 | 2 | 3>>();
  filteredTournaments.forEach((t) => {
    const cat = getTournamentCategory(t);
    if (t.status === 'finished' && cat !== 'friendly') {
      podiumsByTournament.set(t.id, computeTournamentPodium(t, players, matches));
    }
  });

  // Saisons officielles (toutes les éditions correspondant au jeu et au filtre)
  const gameScopedSeasons = gameFilter
    ? seasons.filter((s) => getRecordGame(s) === gameFilter)
    : seasons;
  const officialSeasons =
    categoryFilter === 'friendly'
      ? []
      : gameScopedSeasons.filter((s) => {
          if (categoryFilter === 'all') return true;
          return getSeasonCategory(s) === categoryFilter;
        });
  const seasonPlayersById = new Map<string, SeasonPlayer>();
  seasonPlayers.forEach((sp) => seasonPlayersById.set(sp.id, sp));

  const seasonMetaById = new Map<
    string,
    {
      season: Season;
      syntheticTournament: Tournament;
      podium: Map<string, 1 | 2 | 3>;
      matches: SeasonMatch[];
    }
  >();

  officialSeasons.forEach((season) => {
    const sPlayers = seasonPlayers.filter(
      (sp) => sp.season_id === season.id && sp.registration_status === 'approved'
    );
    const sMatches = seasonMatches.filter((sm) => sm.season_id === season.id);
    const podium = new Map<string, 1 | 2 | 3>();
    const sCategory = getSeasonCategory(season);

    if (season.status === 'finished') {
      const sStandings = computeSeasonPlayerStandings(sPlayers, sMatches);
      const cityRankings = computeGroupRankings(sStandings, 'city');
      const uniRankings = computeGroupRankings(sStandings, 'university');
      const countryRankings = computeGroupRankings(sStandings, 'country');
      const palmares = resolveSeasonPalmares(
        season,
        sStandings,
        cityRankings,
        uniRankings,
        countryRankings
      );
      if (palmares.champion) podium.set(palmares.champion.player.id, 1);
      if (palmares.runnerUp) podium.set(palmares.runnerUp.player.id, 2);
      if (palmares.third) podium.set(palmares.third.player.id, 3);
    }

    const syntheticTournament: Tournament = {
      id: `season-${season.id}`,
      name: season.title || `${dict.season.title} ${season.season_number}`,
      format: 'league',
      game: getRecordGame(season),
      status:
        season.status === 'finished'
          ? 'finished'
          : season.status === 'ongoing'
          ? 'ongoing'
          : 'draft',
      max_players: season.max_players,
      created_by: season.created_by ?? '',
      created_at: season.started_at || season.created_at || new Date().toISOString(),
      competition_category: sCategory === 'open' ? undefined : sCategory,
      is_official: true,
    };

    seasonMetaById.set(season.id, {
      season,
      syntheticTournament,
      podium,
      matches: sMatches,
    });
  });

  // Compter les parrainages par userId
  const referralsByUser = new Map<string, number>();
  players.forEach((p) => {
    if (p.referred_by && p.referred_by !== p.user_id) {
      referralsByUser.set(p.referred_by, (referralsByUser.get(p.referred_by) ?? 0) + 1);
    }
  });

  const list: GlobalPlayerStats[] = profiles.map((profile) => {
    const userPlayers = players.filter(
      (p) =>
        p.user_id === profile.id &&
        (!p.registration_status || p.registration_status === 'approved')
    );

    let titles = 0;
    let runnerUps = 0;
    let thirds = 0;
    let points = 0;
    let totalMatches = 0;
    let totalWins = 0;
    let totalDraws = 0;
    let totalLosses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    const history: PlayerTournamentHistoryItem[] = [];
    const matchHistory: PlayerMatchHistoryItem[] = [];

    userPlayers.forEach((playerRow) => {
      const tournament = tournamentsMap.get(playerRow.tournament_id);
      if (!tournament) return;

      const tMatches = matches.filter(
        (m) =>
          m.tournament_id === tournament.id &&
          (m.player1_id === playerRow.id || m.player2_id === playerRow.id)
      );

      let tPlayed = 0;
      let tWins = 0;
      let tDraws = 0;
      let tLosses = 0;

      const maxKoRound = maxKoRoundByTournament.get(tournament.id) ?? 1;

      tMatches.forEach((m) => {
        const res = getMatchOutcomeForPlayer(m, playerRow.id);
        if (!res) return;

        tPlayed++;
        goalsFor += res.gf;
        goalsAgainst += res.ga;
        if (res.outcome === 'V') tWins++;
        else if (res.outcome === 'D') tLosses++;
        else tDraws++;

        const oppPlayer = playersById.get(res.opponentPlayerId);
        const oppProfile = oppPlayer?.user_id ? profilesById.get(oppPlayer.user_id) : undefined;

        const roundLabel = formatMatchRoundLabel(
          tournament.format,
          m.round,
          m.group_label,
          maxKoRound,
          lang
        );

        const playedAt =
          m.admin_decided_at || m.updated_at || m.created_at || tournament.created_at;

        matchHistory.push({
          match: m,
          tournament,
          playerTeam: playerRow.team_name,
          opponentPseudo:
            oppProfile?.pseudo ?? oppPlayer?.pseudo ?? dict.players.opponentFallback,
          opponentTeam: oppPlayer?.team_name ?? '—',
          opponentAvatarUrl: oppProfile?.avatar_url ?? oppPlayer?.photo_url ?? null,
          opponentUserId: oppPlayer?.user_id ?? null,
          goalsFor: res.gf,
          goalsAgainst: res.ga,
          penaltiesFor: res.pf,
          penaltiesAgainst: res.pa,
          outcome: res.outcome,
          roundLabel,
          playedAt,
          isForfeit: Boolean(m.is_forfeit),
        });
      });

      totalMatches += tPlayed;
      totalWins += tWins;
      totalDraws += tDraws;
      totalLosses += tLosses;

      const isOfficialTournament = getTournamentCategory(tournament) !== 'friendly';
      const podium = podiumsByTournament.get(tournament.id);
      const placement = isOfficialTournament ? (podium?.get(playerRow.id) ?? null) : null;
      let pointsEarned = 0;
      if (isOfficialTournament) {
        if (placement === 1) {
          titles++;
          pointsEarned = PODIUM_POINTS.FIRST;
        } else if (placement === 2) {
          runnerUps++;
          pointsEarned = PODIUM_POINTS.SECOND;
        } else if (placement === 3) {
          thirds++;
          pointsEarned = PODIUM_POINTS.THIRD;
        }
        points += pointsEarned;
      }

      history.push({
        tournament,
        player: playerRow,
        placement,
        pointsEarned,
        isOfficial: isOfficialTournament,
        matchesPlayed: tPlayed,
        wins: tWins,
        draws: tDraws,
        losses: tLosses,
      });
    });

    // Inclure la Saison 1 officielle (points & palmarès)
    const userSeasonRows = seasonPlayers.filter(
      (sp) =>
        sp.user_id === profile.id &&
        sp.registration_status === 'approved' &&
        seasonMetaById.has(sp.season_id)
    );

    userSeasonRows.forEach((spRow) => {
      const meta = seasonMetaById.get(spRow.season_id);
      if (!meta) return;
      const { syntheticTournament, podium, matches: sMatches } = meta;

      let sPlayed = 0;
      let sWins = 0;
      let sDraws = 0;
      let sLosses = 0;

      sMatches.forEach((sm) => {
        if (sm.status !== 'finished' || sm.score1 === null || sm.score2 === null) return;
        const isP1 = sm.player1_id === spRow.id;
        const isP2 = sm.player2_id === spRow.id;
        if (!isP1 && !isP2) return;

        const gf = isP1 ? sm.score1 : sm.score2;
        const ga = isP1 ? sm.score2 : sm.score1;
        const outcome: FormResult = gf > ga ? 'V' : gf < ga ? 'D' : 'N';

        sPlayed++;
        goalsFor += gf;
        goalsAgainst += ga;
        if (outcome === 'V') sWins++;
        else if (outcome === 'D') sLosses++;
        else sDraws++;

        const oppSeasonPlayer = seasonPlayersById.get(isP1 ? sm.player2_id : sm.player1_id);
        const oppProfile = oppSeasonPlayer?.user_id
          ? profilesById.get(oppSeasonPlayer.user_id)
          : undefined;
        const playedAt =
          sm.admin_decided_at || sm.updated_at || sm.created_at || syntheticTournament.created_at;

        const adaptedMatch: Match = {
          id: `season-${sm.id}`,
          tournament_id: syntheticTournament.id,
          round: sm.round,
          group_label: null,
          match_order: sm.match_order,
          player1_id: sm.player1_id,
          player2_id: sm.player2_id,
          score1: sm.score1,
          score2: sm.score2,
          penalties1: null,
          penalties2: null,
          status: sm.status,
          next_match_id: null,
          next_slot: null,
          proof_image_url: null,
          submitted_by: sm.submitted_by ?? null,
          confirmed_by: sm.confirmed_by ?? null,
          admin_decided_at: sm.admin_decided_at ?? null,
          created_at: sm.created_at,
          updated_at: sm.updated_at,
        };

        matchHistory.push({
          match: adaptedMatch,
          tournament: syntheticTournament,
          isSeason: true,
          playerTeam: spRow.team_name,
          opponentPseudo:
            oppProfile?.pseudo ?? oppSeasonPlayer?.pseudo ?? dict.players.opponentFallback,
          opponentTeam: oppSeasonPlayer?.team_name ?? '—',
          opponentAvatarUrl: oppProfile?.avatar_url ?? null,
          opponentUserId: oppSeasonPlayer?.user_id ?? null,
          goalsFor: gf,
          goalsAgainst: ga,
          penaltiesFor: null,
          penaltiesAgainst: null,
          outcome,
          roundLabel: formatMatchRoundLabel('league', sm.round, null, 1, lang),
          playedAt,
          isForfeit: false,
        });
      });

      totalMatches += sPlayed;
      totalWins += sWins;
      totalDraws += sDraws;
      totalLosses += sLosses;

      const placement = podium.get(spRow.id) ?? null;
      let pointsEarned = 0;
      if (placement === 1) {
        titles++;
        pointsEarned = PODIUM_POINTS.FIRST;
      } else if (placement === 2) {
        runnerUps++;
        pointsEarned = PODIUM_POINTS.SECOND;
      } else if (placement === 3) {
        thirds++;
        pointsEarned = PODIUM_POINTS.THIRD;
      }
      points += pointsEarned;

      const adaptedPlayer: Player = {
        id: spRow.id,
        tournament_id: syntheticTournament.id,
        user_id: spRow.user_id,
        pseudo: spRow.pseudo,
        team_name: spRow.team_name,
        photo_url: null,
        registration_status: spRow.registration_status,
        created_at: spRow.created_at,
      };

      history.push({
        tournament: syntheticTournament,
        player: adaptedPlayer,
        placement,
        pointsEarned,
        isOfficial: true,
        isSeason: true,
        seasonNumber: meta.season.season_number,
        matchesPlayed: sPlayed,
        wins: sWins,
        draws: sDraws,
        losses: sLosses,
      });
    });

    history.sort(
      (a, b) =>
        new Date(b.tournament.created_at).getTime() - new Date(a.tournament.created_at).getTime()
    );

    // Tri chronologique ascendant pour extraire exactement les 5 derniers matchs validés
    const chronologicalMatches = [...matchHistory].sort((a, b) => {
      const ta = new Date(a.playedAt).getTime();
      const tb = new Date(b.playedAt).getTime();
      if (ta !== tb) return ta - tb;
      return a.match.round - b.match.round || a.match.match_order - b.match.match_order;
    });

    const recentForm = chronologicalMatches.slice(-5).map((item) => item.outcome);

    // Historique affiché du plus récent au plus ancien
    matchHistory.sort((a, b) => {
      const ta = new Date(a.playedAt).getTime();
      const tb = new Date(b.playedAt).getTime();
      if (ta !== tb) return tb - ta;
      return b.match.round - a.match.round || b.match.match_order - a.match.match_order;
    });

    const winRate =
      totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;

    return {
      profile,
      rank: 0,
      points,
      titles,
      runnerUps,
      thirds,
      tournamentsPlayed: history.length,
      matchesPlayed: totalMatches,
      wins: totalWins,
      draws: totalDraws,
      losses: totalLosses,
      winRate,
      goalsFor,
      goalsAgainst,
      goalDiff: goalsFor - goalsAgainst,
      recentForm,
      referralsCount: referralsByUser.get(profile.id) ?? 0,
      history,
      matchHistory,
    };
  });

  const filteredList =
    categoryFilter === 'all'
      ? list
      : list.filter((entry) => {
          if (entry.tournamentsPlayed > 0) return true;
          if (categoryFilter === 'university') return Boolean(entry.profile.university?.trim());
          if (categoryFilter === 'inter_state') return Boolean(entry.profile.country?.trim());
          return false;
        });

  filteredList.sort((a, b) => {
    if (categoryFilter !== 'friendly') {
      if (b.points !== a.points) return b.points - a.points;
      if (b.titles !== a.titles) return b.titles - a.titles;
    }
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
    if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
    return a.profile.pseudo.localeCompare(b.profile.pseudo);
  });

  filteredList.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return filteredList;
}

export function computeOrganizationRankings(
  input: {
    profiles: Profile[];
    tournaments: Tournament[];
    players: Player[];
    matches: Match[];
    seasons?: Season[];
    seasonPlayers?: SeasonPlayer[];
    seasonMatches?: SeasonMatch[];
  },
  category: 'university' | 'inter_state',
  gameFilter?: GameId
): OrganizationStanding[] {
  const {
    profiles,
    tournaments,
    players,
    matches,
    seasons = [],
    seasonPlayers = [],
    seasonMatches = [],
  } = input;

  const profilesById = new Map(profiles.map((p) => [p.id, p]));
  const playersById = new Map(players.map((p) => [p.id, p]));
  const seasonPlayersById = new Map(seasonPlayers.map((sp) => [sp.id, sp]));

  type OrgAccum = {
    key: string;
    name: string;
    playerKeys: Set<string>;
    competitionIds: Set<string>;
    titles: number;
    mj: number;
    wins: number;
    draws: number;
    losses: number;
    gf: number;
    ga: number;
    pts: number;
  };

  const orgMap = new Map<string, OrgAccum>();

  const ensureOrg = (rawName: string | null | undefined): OrgAccum | null => {
    const trimmed = rawName?.trim();
    if (!trimmed) return null;
    const key = category === 'inter_state' ? trimmed.toUpperCase() : trimmed.toLowerCase();
    let entry = orgMap.get(key);
    if (!entry) {
      entry = {
        key,
        name: category === 'inter_state' ? key : trimmed,
        playerKeys: new Set<string>(),
        competitionIds: new Set<string>(),
        titles: 0,
        mj: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        gf: 0,
        ga: 0,
        pts: 0,
      };
      orgMap.set(key, entry);
    }
    return entry;
  };

  const getPlayerOrgName = (userId: string | null, fallbackName?: string | null): string | null => {
    const prof = userId ? profilesById.get(userId) : undefined;
    if (category === 'university') {
      return prof?.university?.trim() || fallbackName?.trim() || null;
    }
    return prof?.country?.trim() || fallbackName?.trim() || null;
  };

  // 1. Tournois officiels de cette catégorie (filtrés par jeu)
  const catTournaments = tournaments.filter(
    (t) => getTournamentCategory(t) === category && (!gameFilter || getRecordGame(t) === gameFilter)
  );
  const catTournamentsById = new Map(catTournaments.map((t) => [t.id, t]));

  catTournaments.forEach((t) => {
    const tPlayers = players.filter(
      (p) => p.tournament_id === t.id && (!p.registration_status || p.registration_status === 'approved')
    );
    tPlayers.forEach((p) => {
      const org = ensureOrg(getPlayerOrgName(p.user_id));
      if (!org) return;
      org.playerKeys.add(p.user_id || p.id);
      org.competitionIds.add(t.id);
    });

    if (t.status === 'finished') {
      const podium = computeTournamentPodium(t, players, matches);
      podium.forEach((place, playerId) => {
        if (place !== 1) return;
        const p = playersById.get(playerId);
        if (!p) return;
        const org = ensureOrg(getPlayerOrgName(p.user_id));
        if (org) org.titles += 1;
      });
    }
  });

  matches.forEach((m) => {
    const t = catTournamentsById.get(m.tournament_id);
    if (!t || m.status !== 'finished' || m.score1 === null || m.score2 === null) return;
    if (!m.player1_id || !m.player2_id) return;

    const p1 = playersById.get(m.player1_id);
    const p2 = playersById.get(m.player2_id);
    const o1 = p1 ? ensureOrg(getPlayerOrgName(p1.user_id)) : null;
    const o2 = p2 ? ensureOrg(getPlayerOrgName(p2.user_id)) : null;

    if (o1) {
      o1.mj += 1;
      o1.gf += m.score1;
      o1.ga += m.score2;
      if (m.score1 > m.score2) {
        o1.wins += 1;
        o1.pts += 3;
      } else if (m.score1 === m.score2) {
        o1.draws += 1;
        o1.pts += 1;
      } else {
        o1.losses += 1;
      }
    }

    if (o2) {
      o2.mj += 1;
      o2.gf += m.score2;
      o2.ga += m.score1;
      if (m.score2 > m.score1) {
        o2.wins += 1;
        o2.pts += 3;
      } else if (m.score1 === m.score2) {
        o2.draws += 1;
        o2.pts += 1;
      } else {
        o2.losses += 1;
      }
    }
  });

  // 2. Saisons officielles de cette catégorie (filtrées par jeu)
  const catSeasons = seasons.filter(
    (s) => getSeasonCategory(s) === category && (!gameFilter || getRecordGame(s) === gameFilter)
  );
  const catSeasonsById = new Map(catSeasons.map((s) => [s.id, s]));

  catSeasons.forEach((s) => {
    const sPlayers = seasonPlayers.filter(
      (sp) => sp.season_id === s.id && sp.registration_status === 'approved'
    );
    sPlayers.forEach((sp) => {
      const fallback = category === 'university' ? sp.university : sp.country;
      const org = ensureOrg(getPlayerOrgName(sp.user_id, fallback));
      if (!org) return;
      org.playerKeys.add(sp.user_id || sp.id);
      org.competitionIds.add(`season-${s.id}`);
    });

    if (s.status === 'finished') {
      const sMatches = seasonMatches.filter((sm) => sm.season_id === s.id);
      const sStandings = computeSeasonPlayerStandings(sPlayers, sMatches);
      const champId = s.champion_player_id ?? sStandings[0]?.player.id ?? null;
      if (champId) {
        const champPlayer = seasonPlayersById.get(champId);
        if (champPlayer) {
          const fallback = category === 'university' ? champPlayer.university : champPlayer.country;
          const org = ensureOrg(getPlayerOrgName(champPlayer.user_id, fallback));
          if (org) org.titles += 1;
        }
      }
    }
  });

  seasonMatches.forEach((sm) => {
    const s = catSeasonsById.get(sm.season_id);
    if (!s || sm.status !== 'finished' || sm.score1 === null || sm.score2 === null) return;
    const sp1 = seasonPlayersById.get(sm.player1_id);
    const sp2 = seasonPlayersById.get(sm.player2_id);

    const o1 = sp1
      ? ensureOrg(
          getPlayerOrgName(sp1.user_id, category === 'university' ? sp1.university : sp1.country)
        )
      : null;
    const o2 = sp2
      ? ensureOrg(
          getPlayerOrgName(sp2.user_id, category === 'university' ? sp2.university : sp2.country)
        )
      : null;

    if (o1) {
      o1.mj += 1;
      o1.gf += sm.score1;
      o1.ga += sm.score2;
      if (sm.score1 > sm.score2) {
        o1.wins += 1;
        o1.pts += 3;
      } else if (sm.score1 === sm.score2) {
        o1.draws += 1;
        o1.pts += 1;
      } else {
        o1.losses += 1;
      }
    }

    if (o2) {
      o2.mj += 1;
      o2.gf += sm.score2;
      o2.ga += sm.score1;
      if (sm.score2 > sm.score1) {
        o2.wins += 1;
        o2.pts += 3;
      } else if (sm.score1 === sm.score2) {
        o2.draws += 1;
        o2.pts += 1;
      } else {
        o2.losses += 1;
      }
    }
  });

  const standings: OrganizationStanding[] = Array.from(orgMap.values())
    .filter((entry) => entry.mj > 0 || entry.titles > 0 || entry.playerKeys.size > 0)
    .map((entry) => ({
      rank: 0,
      key: entry.key,
      name: entry.name,
      playersCount: entry.playerKeys.size,
      competitionsCount: entry.competitionIds.size,
      titles: entry.titles,
      mj: entry.mj,
      wins: entry.wins,
      draws: entry.draws,
      losses: entry.losses,
      gf: entry.gf,
      ga: entry.ga,
      gd: entry.gf - entry.ga,
      pts: entry.pts,
    }));

  standings.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.titles !== a.titles) return b.titles - a.titles;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    if (b.playersCount !== a.playersCount) return b.playersCount - a.playersCount;
    return a.name.localeCompare(b.name);
  });

  standings.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  return standings;
}
