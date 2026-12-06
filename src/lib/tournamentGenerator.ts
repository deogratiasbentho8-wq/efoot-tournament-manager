import type { Match, NextSlot, Player, StandingRow, TournamentFormat } from '../types/database';

export interface GeneratedMatchInsert {
  id: string;
  tournament_id: string;
  round: number;
  group_label: string | null;
  match_order: number;
  player1_id: string | null;
  player2_id: string | null;
  score1: number | null;
  score2: number | null;
  penalties1: number | null;
  penalties2: number | null;
  status: 'scheduled' | 'finished';
  next_match_id: string | null;
  next_slot: NextSlot | null;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function nextPowerOf2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * Génère un calendrier round-robin (méthode du cercle / Berger)
 */
export function generateRoundRobinMatches(
  tournamentId: string,
  players: Player[],
  groupLabel: string | null = null,
  startingRound = 1
): GeneratedMatchInsert[] {
  const list: (Player | null)[] = shuffle(players);
  if (list.length % 2 !== 0) {
    list.push(null); // Bye
  }

  const m = list.length;
  const totalRounds = m - 1;
  const half = m / 2;
  const result: GeneratedMatchInsert[] = [];
  const working = [...list];

  for (let r = 0; r < totalRounds; r++) {
    let order = 0;
    for (let i = 0; i < half; i++) {
      const home = working[i];
      const away = working[m - 1 - i];

      if (home && away) {
        const swap = r % 2 === 1 && i === 0;
        result.push({
          id: crypto.randomUUID(),
          tournament_id: tournamentId,
          round: startingRound + r,
          group_label: groupLabel,
          match_order: order++,
          player1_id: swap ? away.id : home.id,
          player2_id: swap ? home.id : away.id,
          score1: null,
          score2: null,
          penalties1: null,
          penalties2: null,
          status: 'scheduled',
          next_match_id: null,
          next_slot: null,
        });
      }
    }

    // Rotation horaire en gardant working[0] fixe
    const last = working.pop()!;
    working.splice(1, 0, last);
  }

  return result;
}

/**
 * Génère un arbre à élimination directe avec gestion automatique des byes
 * et liens next_match_id / next_slot.
 */
export function generateKnockoutBracket(
  tournamentId: string,
  playerIds: (string | null)[],
  startingRound = 1
): GeneratedMatchInsert[] {
  const count = playerIds.length;
  const bracketSize = Math.max(2, nextPowerOf2(count));
  const totalRounds = Math.log2(bracketSize);

  // Construire les tours du tableau vide avec leurs IDs et pointeurs next_match_id
  const roundsMatrix: GeneratedMatchInsert[][] = [];

  for (let r = 0; r < totalRounds; r++) {
    const matchCount = bracketSize / Math.pow(2, r + 1);
    const roundMatches: GeneratedMatchInsert[] = [];
    for (let i = 0; i < matchCount; i++) {
      roundMatches.push({
        id: crypto.randomUUID(),
        tournament_id: tournamentId,
        round: startingRound + r,
        group_label: null,
        match_order: i,
        player1_id: null,
        player2_id: null,
        score1: null,
        score2: null,
        penalties1: null,
        penalties2: null,
        status: 'scheduled',
        next_match_id: null,
        next_slot: null,
      });
    }
    roundsMatrix.push(roundMatches);
  }

  // Lier chaque match au match suivant
  for (let r = 0; r < totalRounds - 1; r++) {
    const currentRound = roundsMatrix[r];
    const nextRound = roundsMatrix[r + 1];
    for (let i = 0; i < currentRound.length; i++) {
      currentRound[i].next_match_id = nextRound[Math.floor(i / 2)].id;
      currentRound[i].next_slot = i % 2 === 0 ? 'p1' : 'p2';
    }
  }

  // Placer les joueurs dans le 1er tour en répartissant équitablement les byes
  const firstRound = roundsMatrix[0];
  const matchesInR1 = firstRound.length;
  const realIds = playerIds.filter((id): id is string => Boolean(id));
  const byeCount = Math.max(0, bracketSize - realIds.length);

  // Répartir les byes uniformément sur les indices de matchs du tour 1
  const byeMatchIndices = new Set<number>();
  if (byeCount > 0 && matchesInR1 > 0) {
    for (let b = 0; b < byeCount; b++) {
      const idx = Math.floor((b * matchesInR1) / byeCount);
      // Trouver le prochain index libre si collision
      let candidate = idx;
      while (byeMatchIndices.has(candidate)) {
        candidate = (candidate + 1) % matchesInR1;
      }
      byeMatchIndices.add(candidate);
    }
  }

  let cursor = 0;
  for (let i = 0; i < matchesInR1; i++) {
    const match = firstRound[i];
    if (byeMatchIndices.has(i)) {
      const p1 = realIds[cursor++] ?? null;
      match.player1_id = p1;
      match.player2_id = null;
      if (p1) {
        match.status = 'finished';
        // Faire avancer immédiatement le joueur exempté au tour suivant
        if (match.next_match_id && match.next_slot && totalRounds > 1) {
          const nextMatch = roundsMatrix[1][Math.floor(i / 2)];
          if (match.next_slot === 'p1') nextMatch.player1_id = p1;
          else nextMatch.player2_id = p1;
        }
      }
    } else {
      match.player1_id = realIds[cursor++] ?? null;
      match.player2_id = realIds[cursor++] ?? null;
      match.status = 'scheduled';
    }
  }

  // Retourner dans l'ordre inverse des tours (Finale -> ... -> Tour 1)
  // afin de respecter la contrainte de clé étrangère next_match_id à l'insertion.
  return roundsMatrix.reverse().flat();
}

/**
 * Génère tous les matchs initiaux d'un tournoi selon son format.
 */
export function generateTournamentMatches(
  tournamentId: string,
  format: TournamentFormat,
  players: Player[]
): GeneratedMatchInsert[] {
  if (format === 'league') {
    return generateRoundRobinMatches(tournamentId, players, null, 1);
  }

  if (format === 'knockout') {
    const shuffledIds = shuffle(players).map((p) => p.id);
    return generateKnockoutBracket(tournamentId, shuffledIds, 1);
  }

  // groups_knockout : groupes de 4 (ou équilibrés autour de 4) puis phase finale
  const shuffledPlayers = shuffle(players);
  const n = shuffledPlayers.length;
  const numGroups = n <= 5 ? 1 : Math.max(2, Math.round(n / 4));
  const groupLabels = Array.from({ length: numGroups }, (_, idx) =>
    String.fromCharCode(65 + idx) // A, B, C, ...
  );

  const groups: Player[][] = Array.from({ length: numGroups }, () => []);
  shuffledPlayers.forEach((player, idx) => {
    groups[idx % numGroups].push(player);
  });

  const groupMatches: GeneratedMatchInsert[] = [];
  let maxGroupRound = 0;

  groups.forEach((groupPlayers, idx) => {
    const matches = generateRoundRobinMatches(tournamentId, groupPlayers, groupLabels[idx], 1);
    matches.forEach((m) => {
      if (m.round > maxGroupRound) maxGroupRound = m.round;
    });
    groupMatches.push(...matches);
  });

  // Nombre de qualifiés (top 2 par groupe)
  const qualifierCount = numGroups * 2;
  const emptyBracket = generateKnockoutBracket(
    tournamentId,
    Array.from({ length: qualifierCount }, () => null),
    maxGroupRound + 1
  );

  // Remettre les statuts du bracket vide à scheduled tant que les groupes ne sont pas terminés
  const resetKnockout = emptyBracket.map((m) => ({
    ...m,
    player1_id: null,
    player2_id: null,
    status: 'scheduled' as const,
  }));

  return [...resetKnockout, ...groupMatches];
}

/**
 * Calcule les têtes de série qualifiées depuis la phase de groupes pour remplir le 1er tour de la phase finale.
 */
export function computeKnockoutAssignmentsFromGroups(
  matches: Match[],
  standings: StandingRow[]
): { matchId: string; player1_id: string | null; player2_id: string | null; status: 'scheduled' | 'finished' }[] {
  const knockoutMatches = matches
    .filter((m) => !m.group_label)
    .sort((a, b) => a.round - b.round || a.match_order - b.match_order);

  if (knockoutMatches.length === 0) return [];

  const firstKoRound = knockoutMatches[0].round;
  const firstRoundMatches = knockoutMatches.filter((m) => m.round === firstKoRound);

  // Regrouper le classement par groupe
  const byGroup = new Map<string, StandingRow[]>();
  standings.forEach((row) => {
    if (!row.group_label) return;
    const list = byGroup.get(row.group_label) ?? [];
    list.push(row);
    byGroup.set(row.group_label, list);
  });

  const labels = Array.from(byGroup.keys()).sort();
  if (labels.length === 0) return [];

  // Tête de série croisée : A1 vs B2, B1 vs A2, C1 vs D2, D1 vs C2...
  const seededIds: string[] = [];
  if (labels.length === 1) {
    const g = byGroup.get(labels[0]) ?? [];
    if (g[0]) seededIds.push(g[0].player_id);
    if (g[1]) seededIds.push(g[1].player_id);
  } else {
    for (let i = 0; i < labels.length; i += 2) {
      const gA = byGroup.get(labels[i]) ?? [];
      const gB = labels[i + 1] ? byGroup.get(labels[i + 1]) ?? [] : [];
      if (gB.length > 0) {
        if (gA[0]) seededIds.push(gA[0].player_id);
        if (gB[1]) seededIds.push(gB[1].player_id);
        if (gB[0]) seededIds.push(gB[0].player_id);
        if (gA[1]) seededIds.push(gA[1].player_id);
      } else {
        if (gA[0]) seededIds.push(gA[0].player_id);
        if (gA[1]) seededIds.push(gA[1].player_id);
      }
    }
  }

  const bracketSize = firstRoundMatches.length * 2;
  const byeCount = Math.max(0, bracketSize - seededIds.length);
  const byeMatchIndices = new Set<number>();
  if (byeCount > 0) {
    for (let b = 0; b < byeCount; b++) {
      let candidate = Math.floor((b * firstRoundMatches.length) / byeCount);
      while (byeMatchIndices.has(candidate)) {
        candidate = (candidate + 1) % firstRoundMatches.length;
      }
      byeMatchIndices.add(candidate);
    }
  }

  let cursor = 0;
  return firstRoundMatches.map((m, idx) => {
    if (byeMatchIndices.has(idx)) {
      const p1 = seededIds[cursor++] ?? null;
      return {
        matchId: m.id,
        player1_id: p1,
        player2_id: null,
        status: p1 ? 'finished' : 'scheduled',
      };
    }
    return {
      matchId: m.id,
      player1_id: seededIds[cursor++] ?? null,
      player2_id: seededIds[cursor++] ?? null,
      status: 'scheduled',
    };
  });
}
