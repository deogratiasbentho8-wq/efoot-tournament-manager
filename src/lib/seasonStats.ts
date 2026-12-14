import type { FormResult, Season, SeasonMatch, SeasonPlayer } from '../types/database';

export interface SeasonPlayerStanding {
  rank: number;
  player: SeasonPlayer;
  mj: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
  form: FormResult[];
}

export interface SeasonGroupStanding {
  rank: number;
  name: string;
  playersCount: number;
  mj: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
}

export interface SeasonPalmares {
  champion: SeasonPlayerStanding | null;
  runnerUp: SeasonPlayerStanding | null;
  third: SeasonPlayerStanding | null;
  bestCity: SeasonGroupStanding | null;
  bestUniversity: SeasonGroupStanding | null;
  bestCountry: SeasonGroupStanding | null;
}

export function computeSeasonPlayerStandings(
  players: SeasonPlayer[],
  matches: SeasonMatch[]
): SeasonPlayerStanding[] {
  const approved = players.filter((p) => p.registration_status === 'approved');
  const map = new Map<
    string,
    {
      player: SeasonPlayer;
      mj: number;
      wins: number;
      draws: number;
      losses: number;
      gf: number;
      ga: number;
      pts: number;
      form: FormResult[];
    }
  >();

  approved.forEach((p) => {
    map.set(p.id, {
      player: p,
      mj: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gf: 0,
      ga: 0,
      pts: 0,
      form: [],
    });
  });

  const finishedMatches = matches
    .filter(
      (m) => m.status === 'finished' && m.score1 !== null && m.score2 !== null
    )
    .sort((a, b) => a.round - b.round || a.match_order - b.match_order);

  finishedMatches.forEach((m) => {
    const s1 = map.get(m.player1_id);
    const s2 = map.get(m.player2_id);
    if (!s1 || !s2) return;

    const g1 = m.score1!;
    const g2 = m.score2!;

    s1.mj += 1;
    s2.mj += 1;
    s1.gf += g1;
    s1.ga += g2;
    s2.gf += g2;
    s2.ga += g1;

    if (g1 > g2) {
      s1.wins += 1;
      s1.pts += 3;
      s1.form.push('V');
      s2.losses += 1;
      s2.form.push('D');
    } else if (g2 > g1) {
      s2.wins += 1;
      s2.pts += 3;
      s2.form.push('V');
      s1.losses += 1;
      s1.form.push('D');
    } else {
      s1.draws += 1;
      s2.draws += 1;
      s1.pts += 1;
      s2.pts += 1;
      s1.form.push('N');
      s2.form.push('N');
    }
  });

  const list = Array.from(map.values()).map((entry) => ({
    rank: 0,
    player: entry.player,
    mj: entry.mj,
    wins: entry.wins,
    draws: entry.draws,
    losses: entry.losses,
    gf: entry.gf,
    ga: entry.ga,
    gd: entry.gf - entry.ga,
    pts: entry.pts,
    form: entry.form.slice(-5),
  }));

  list.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.player.pseudo.localeCompare(b.player.pseudo);
  });

  return list.map((row, idx) => ({ ...row, rank: idx + 1 }));
}

export function computeGroupRankings(
  standings: SeasonPlayerStanding[],
  field: 'city' | 'university' | 'country'
): SeasonGroupStanding[] {
  const groups = new Map<
    string,
    {
      name: string;
      playersCount: number;
      mj: number;
      wins: number;
      draws: number;
      losses: number;
      gf: number;
      ga: number;
      pts: number;
    }
  >();

  standings.forEach((row) => {
    const raw = (
      field === 'city'
        ? row.player.city
        : field === 'university'
        ? row.player.university
        : row.player.country ?? ''
    ).trim();
    if (!raw) return;
    const key = field === 'country' ? raw.toUpperCase() : raw.toLowerCase();
    const existing = groups.get(key) ?? {
      name: raw,
      playersCount: 0,
      mj: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gf: 0,
      ga: 0,
      pts: 0,
    };
    existing.playersCount += 1;
    existing.mj += row.mj;
    existing.wins += row.wins;
    existing.draws += row.draws;
    existing.losses += row.losses;
    existing.gf += row.gf;
    existing.ga += row.ga;
    existing.pts += row.pts;
    groups.set(key, existing);
  });

  const sorted = Array.from(groups.values()).map((g) => ({
    rank: 0,
    ...g,
    gd: g.gf - g.ga,
  }));

  sorted.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    if (b.playersCount !== a.playersCount) return b.playersCount - a.playersCount;
    return a.name.localeCompare(b.name);
  });

  return sorted.map((g, idx) => ({ ...g, rank: idx + 1 }));
}

export function resolveSeasonPalmares(
  season: Season | null,
  standings: SeasonPlayerStanding[],
  cityRankings: SeasonGroupStanding[],
  universityRankings: SeasonGroupStanding[],
  countryRankings: SeasonGroupStanding[] = []
): SeasonPalmares {
  const byId = new Map(standings.map((s) => [s.player.id, s]));

  const champion =
    (season?.champion_player_id ? byId.get(season.champion_player_id) : undefined) ??
    standings[0] ??
    null;
  const runnerUp =
    (season?.runner_up_player_id ? byId.get(season.runner_up_player_id) : undefined) ??
    standings[1] ??
    null;
  const third =
    (season?.third_player_id ? byId.get(season.third_player_id) : undefined) ??
    standings[2] ??
    null;

  return {
    champion,
    runnerUp,
    third,
    bestCity: cityRankings[0] ?? null,
    bestUniversity: universityRankings[0] ?? null,
    bestCountry: countryRankings[0] ?? null,
  };
}
