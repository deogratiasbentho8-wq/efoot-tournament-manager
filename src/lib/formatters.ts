import type { FormResult, Match, MatchStatus, TournamentFormat, TournamentStatus } from '../types/database';

export function formatTournamentType(format: TournamentFormat): string {
  switch (format) {
    case 'league':
      return 'Championnat';
    case 'knockout':
      return 'Élimination directe';
    case 'groups_knockout':
      return 'Groupes + Phase finale';
  }
}

export function formatTournamentStatus(status: TournamentStatus): string {
  switch (status) {
    case 'draft':
      return 'En préparation';
    case 'ongoing':
      return 'En cours';
    case 'finished':
      return 'Terminé';
  }
}

export function formatMatchStatus(status: MatchStatus): string {
  switch (status) {
    case 'scheduled':
      return 'À jouer';
    case 'pending_confirmation':
      return 'À confirmer';
    case 'disputed':
      return 'Litige';
    case 'finished':
      return 'Terminé';
  }
}

export function getKnockoutRoundLabel(roundIndexFromEnd: number): string {
  switch (roundIndexFromEnd) {
    case 0:
      return 'Finale';
    case 1:
      return 'Demi-finales';
    case 2:
      return 'Quarts de finale';
    case 3:
      return 'Huitièmes de finale';
    case 4:
      return 'Seizièmes de finale';
    default:
      return `Tour préliminaire`;
  }
}

export function isEliminationMatch(
  format: TournamentFormat,
  match: Pick<Match, 'group_label'>
): boolean {
  return format === 'knockout' || (format === 'groups_knockout' && !match.group_label);
}

export function getPlayerForm(playerId: string, matches: Match[], limit = 5): FormResult[] {
  const finished = matches
    .filter(
      (m) =>
        m.status === 'finished' &&
        m.score1 !== null &&
        m.score2 !== null &&
        m.player1_id !== null &&
        m.player2_id !== null &&
        (m.player1_id === playerId || m.player2_id === playerId)
    )
    .sort((a, b) => {
      const timeA = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const timeB = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB;
      return a.round - b.round || a.match_order - b.match_order;
    });

  return finished.slice(-limit).map((m) => {
    const isP1 = m.player1_id === playerId;
    const gf = isP1 ? m.score1! : m.score2!;
    const ga = isP1 ? m.score2! : m.score1!;
    if (gf > ga) return 'V';
    if (gf < ga) return 'D';
    // En cas d'égalité aux tirs au but sur un match à élimination directe
    if (m.penalties1 !== null && m.penalties2 !== null) {
      const pf = isP1 ? m.penalties1 : m.penalties2;
      const pa = isP1 ? m.penalties2 : m.penalties1;
      if (pf > pa) return 'V';
      if (pf < pa) return 'D';
    }
    return 'N';
  });
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
