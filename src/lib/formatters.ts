import type {
  FormResult,
  Match,
  MatchStatus,
  RegistrationMode,
  TournamentFormat,
  TournamentStatus,
} from '../types/database';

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
      return 'Inscriptions ouvertes';
    case 'ongoing':
      return 'En cours';
    case 'finished':
      return 'Terminé';
  }
}

export function formatRegistrationMode(mode?: RegistrationMode): string {
  return mode === 'on_request' ? 'Sur demande (validation admin)' : 'Automatique';
}

export function formatMatchStatus(status: MatchStatus): string {
  switch (status) {
    case 'scheduled':
      return 'À jouer';
    case 'pending_confirmation':
      return 'En attente de confirmation';
    case 'disputed':
      return 'Litige';
    case 'finished':
      return 'Terminé';
    case 'cancelled':
      return 'Annulé';
  }
}

export function formatBracketMatchDisplayStatus(match: Match): {
  label: string;
  tone: 'upcoming' | 'ready' | 'pending' | 'disputed' | 'finished' | 'cancelled';
} {
  if (match.status === 'cancelled') {
    return { label: 'Annulé', tone: 'cancelled' };
  }
  if (match.status === 'finished') {
    return { label: match.is_forfeit ? 'Terminé · Forfait' : 'Terminé', tone: 'finished' };
  }
  if (match.status === 'disputed') {
    return { label: 'Litige', tone: 'disputed' };
  }
  if (match.status === 'pending_confirmation') {
    return { label: 'En attente de confirmation', tone: 'pending' };
  }
  if (!match.player1_id || !match.player2_id) {
    return { label: 'À venir', tone: 'upcoming' };
  }
  return { label: 'À jouer', tone: 'ready' };
}

export function formatTournamentDate(dateStr?: string | null): string {
  if (!dateStr) return 'À définir';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'À définir';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRemainingTime(
  deadlineIso?: string | null,
  nowMs: number = Date.now()
): {
  label: string;
  expired: boolean;
  urgent: boolean;
} {
  if (!deadlineIso) {
    return { label: 'Aucune date limite fixée', expired: false, urgent: false };
  }
  const target = new Date(deadlineIso).getTime();
  if (Number.isNaN(target)) {
    return { label: 'Aucune date limite fixée', expired: false, urgent: false };
  }

  const diffMs = target - nowMs;
  const absMs = Math.abs(diffMs);
  const totalMinutes = Math.floor(absMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  let duration = '';
  if (days > 0) {
    duration = `${days} j ${hours} h`;
  } else if (hours > 0) {
    duration = `${hours} h ${minutes} min`;
  } else {
    duration = `${Math.max(1, minutes)} min`;
  }

  if (diffMs <= 0) {
    return {
      label: `Date limite dépassée depuis ${duration}`,
      expired: true,
      urgent: true,
    };
  }

  return {
    label: `Temps restant : ${duration}`,
    expired: false,
    urgent: diffMs < 12 * 60 * 60 * 1000,
  };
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
      return 'Tour préliminaire';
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
