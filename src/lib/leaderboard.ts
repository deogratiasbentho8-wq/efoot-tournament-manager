import type { Match, Player, Profile, Tournament } from '../types/database';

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
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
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
  goalsFor: number;
  goalsAgainst: number;
  referralsCount: number;
  history: PlayerTournamentHistoryItem[];
}

function getMatchOutcomeForPlayer(
  match: Match,
  playerId: string
): { outcome: 'V' | 'N' | 'D'; gf: number; ga: number } | null {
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

  const gf = isP1 ? match.score1 : match.score2;
  const ga = isP1 ? match.score2 : match.score1;

  if (gf > ga) return { outcome: 'V', gf, ga };
  if (gf < ga) return { outcome: 'D', gf, ga };

  if (match.penalties1 !== null && match.penalties2 !== null) {
    const pf = isP1 ? match.penalties1 : match.penalties2;
    const pa = isP1 ? match.penalties2 : match.penalties1;
    if (pf > pa) return { outcome: 'V', gf, ga };
    if (pf < pa) return { outcome: 'D', gf, ga };
  }

  return { outcome: 'N', gf, ga };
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

export function computeGlobalLeaderboard(input: {
  profiles: Profile[];
  tournaments: Tournament[];
  players: Player[];
  matches: Match[];
}): GlobalPlayerStats[] {
  const { profiles, tournaments, players, matches } = input;

  const tournamentsMap = new Map<string, Tournament>();
  tournaments.forEach((t) => tournamentsMap.set(t.id, t));

  const podiumsByTournament = new Map<string, Map<string, 1 | 2 | 3>>();
  tournaments.forEach((t) => {
    if (t.status === 'finished') {
      podiumsByTournament.set(t.id, computeTournamentPodium(t, players, matches));
    }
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

      tMatches.forEach((m) => {
        const res = getMatchOutcomeForPlayer(m, playerRow.id);
        if (!res) return;
        tPlayed++;
        goalsFor += res.gf;
        goalsAgainst += res.ga;
        if (res.outcome === 'V') tWins++;
        else if (res.outcome === 'D') tLosses++;
        else tDraws++;
      });

      totalMatches += tPlayed;
      totalWins += tWins;
      totalDraws += tDraws;
      totalLosses += tLosses;

      const podium = podiumsByTournament.get(tournament.id);
      const placement = podium?.get(playerRow.id) ?? null;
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

      history.push({
        tournament,
        player: playerRow,
        placement,
        pointsEarned,
        matchesPlayed: tPlayed,
        wins: tWins,
        draws: tDraws,
        losses: tLosses,
      });
    });

    history.sort(
      (a, b) =>
        new Date(b.tournament.created_at).getTime() - new Date(a.tournament.created_at).getTime()
    );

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
      goalsFor,
      goalsAgainst,
      referralsCount: referralsByUser.get(profile.id) ?? 0,
      history,
    };
  });

  list.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.titles !== a.titles) return b.titles - a.titles;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.profile.pseudo.localeCompare(b.profile.pseudo);
  });

  list.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return list;
}
