import { getDictionary, interpolate } from '../contexts/LanguageContext';
import type { Language } from '../i18n/types';
export { getGameLabel as formatGameName, getGameShortLabel as formatGameShortName } from './games';
import type {
  CompetitionCategory,
  FormResult,
  Match,
  MatchStatus,
  RegistrationMode,
  TournamentFormat,
  TournamentStatus,
} from '../types/database';

export function formatCompetitionCategory(
  category: CompetitionCategory | 'open' | undefined | null,
  lang: Language = 'fr'
): string {
  const t = getDictionary(lang);
  if (category === 'university') return t.categories.university;
  if (category === 'inter_state') return t.categories.inter_state;
  if (category === 'open') return t.categories.open;
  return t.categories.friendly;
}

export function formatTournamentType(format: TournamentFormat, lang: Language = 'fr'): string {
  const t = getDictionary(lang);
  return t.formats[format];
}

export function formatTournamentStatus(status: TournamentStatus, lang: Language = 'fr'): string {
  const t = getDictionary(lang);
  return t.statuses.tournament[status];
}

export function formatRegistrationMode(mode?: RegistrationMode, lang: Language = 'fr'): string {
  const t = getDictionary(lang);
  return mode === 'on_request'
    ? t.statuses.registration.on_requestFull
    : t.statuses.registration.automatic;
}

export function formatMatchStatus(status: MatchStatus, lang: Language = 'fr'): string {
  const t = getDictionary(lang);
  return t.statuses.match[status];
}

export function formatBracketMatchDisplayStatus(
  match: Match,
  lang: Language = 'fr'
): {
  label: string;
  tone: 'upcoming' | 'ready' | 'pending' | 'disputed' | 'finished' | 'cancelled';
} {
  const t = getDictionary(lang);
  if (match.status === 'cancelled') {
    return { label: t.statuses.match.cancelled, tone: 'cancelled' };
  }
  if (match.status === 'finished') {
    return {
      label: match.is_forfeit ? t.statuses.match.finishedForfeit : t.statuses.match.finished,
      tone: 'finished',
    };
  }
  if (match.status === 'disputed') {
    return { label: t.statuses.match.disputed, tone: 'disputed' };
  }
  if (match.status === 'pending_confirmation') {
    return { label: t.statuses.match.pending_confirmation, tone: 'pending' };
  }
  if (!match.player1_id || !match.player2_id) {
    return { label: t.statuses.match.upcoming, tone: 'upcoming' };
  }
  return { label: t.statuses.match.scheduled, tone: 'ready' };
}

export function formatTournamentDate(dateStr?: string | null, lang: Language = 'fr'): string {
  const t = getDictionary(lang);
  if (!dateStr) return t.statuses.dates.tbd;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return t.statuses.dates.tbd;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatCalendarDate(dateStr?: string | null, lang: Language = 'fr'): string {
  const t = getDictionary(lang);
  if (!dateStr) return t.statuses.dates.tbd;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return t.statuses.dates.tbd;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatRemainingTime(
  deadlineIso?: string | null,
  nowMs: number = Date.now(),
  lang: Language = 'fr'
): {
  label: string;
  expired: boolean;
  urgent: boolean;
} {
  const t = getDictionary(lang);
  if (!deadlineIso) {
    return { label: t.statuses.dates.noDeadline, expired: false, urgent: false };
  }
  const target = new Date(deadlineIso).getTime();
  if (Number.isNaN(target)) {
    return { label: t.statuses.dates.noDeadline, expired: false, urgent: false };
  }

  const diffMs = target - nowMs;
  const absMs = Math.abs(diffMs);
  const totalMinutes = Math.floor(absMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const dUnit = t.statuses.dates.dayShort;
  const hUnit = t.statuses.dates.hourShort;
  const mUnit = t.statuses.dates.minuteShort;

  let duration = '';
  if (days > 0) {
    duration = `${days} ${dUnit} ${hours} ${hUnit}`;
  } else if (hours > 0) {
    duration = `${hours} ${hUnit} ${minutes} ${mUnit}`;
  } else {
    duration = `${Math.max(1, minutes)} ${mUnit}`;
  }

  if (diffMs <= 0) {
    return {
      label: interpolate(t.statuses.dates.deadlineExpired, { duration }),
      expired: true,
      urgent: true,
    };
  }

  return {
    label: interpolate(t.statuses.dates.timeRemaining, { duration }),
    expired: false,
    urgent: diffMs < 12 * 60 * 60 * 1000,
  };
}

export function getKnockoutRoundLabel(
  roundIndexFromEnd: number,
  lang: Language = 'fr'
): string {
  const t = getDictionary(lang);
  switch (roundIndexFromEnd) {
    case 0:
      return t.statuses.rounds.final;
    case 1:
      return t.statuses.rounds.semis;
    case 2:
      return t.statuses.rounds.quarters;
    case 3:
      return t.statuses.rounds.round16;
    case 4:
      return t.statuses.rounds.round32;
    default:
      return t.statuses.rounds.preliminary;
  }
}

export function formatMatchRoundLabel(
  format: TournamentFormat,
  round: number,
  groupLabel: string | null,
  maxKoRound: number,
  lang: Language = 'fr'
): string {
  const t = getDictionary(lang);
  if (format === 'league') {
    return interpolate(t.statuses.rounds.matchday, { n: round });
  }
  if (format === 'groups_knockout' && groupLabel) {
    return interpolate(t.statuses.rounds.groupMatchday, { g: groupLabel, n: round });
  }
  return getKnockoutRoundLabel(Math.max(0, maxKoRound - round), lang);
}

export function formatFormLetter(res: FormResult, lang: Language = 'fr'): string {
  if (lang === 'en') {
    if (res === 'V') return 'W';
    if (res === 'N') return 'D';
    return 'L';
  }
  return res;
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
