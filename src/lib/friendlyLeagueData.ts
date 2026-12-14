import type { Language } from '../i18n/types';

export const NO_UNIVERSITY_VALUE = 'NONE';
export const OTHER_CITY_VALUE = 'Autre / Diaspora';
export const OTHER_UNIVERSITY_VALUE = 'Autre université';

export const FRIENDLY_START_ELO = 1000;
export const FRIENDLY_ELO_FLOOR = 800;
export const FRIENDLY_ELO_K = 32;
export const FRIENDLY_MAX_MATCHES_PER_DAY_PAIR = 3;

export const FRIENDLY_CITIES: readonly string[] = [
  'Abomey',
  'Abomey-Calavi',
  'Allada',
  'Aplahoué',
  'Bohicon',
  'Comè',
  'Cotonou',
  'Dassa-Zoumè',
  'Djougou',
  'Dogbo',
  'Grand-Popo',
  'Kandi',
  'Kétou',
  'Kouandé',
  'Lokossa',
  'Malanville',
  'Natitingou',
  'Nikki',
  'Ouidah',
  'Parakou',
  'Pobè',
  'Porto-Novo',
  'Sakété',
  'Savalou',
  'Savè',
  'Sèmè-Podji',
  'Tchaourou',
  OTHER_CITY_VALUE,
];

export const FRIENDLY_UNIVERSITIES: readonly string[] = [
  NO_UNIVERSITY_VALUE,
  'UAC (Abomey-Calavi)',
  'UP (Parakou)',
  'UNSTIM (Abomey)',
  'UNA (Porto-Novo / Kétou)',
  'EPAC (UAC)',
  'IFRI (UAC)',
  'ENEAM (UAC)',
  'FSS (UAC)',
  'FASEG / FADESP / FASHS (UAC)',
  'INSTI / IUT Lokossa',
  'UCAO-UUB Cotonou',
  'ESGIS Bénin',
  'Pigier Bénin',
  'HECM Bénin',
  'Epitech Bénin',
  'ISM Adonaï',
  'UATM Gasa-Formation',
  'IRGIB-Africa',
  'HNAUB (Houdegbe)',
  OTHER_UNIVERSITY_VALUE,
];

export function getFriendlyDivision(eloRating: number): number {
  const safeRating = Number.isFinite(eloRating) ? eloRating : FRIENDLY_START_ELO;
  if (safeRating < 1050) return 10;
  return Math.max(1, 10 - Math.floor((safeRating - 1000) / 50));
}

export function getDivisionBadgeStyle(division: number): string {
  if (division === 1) {
    return 'bg-[#FFE600]/20 text-[#FFE600] border-[#FFE600]/55';
  }
  if (division <= 3) {
    return 'bg-[#A855F7]/20 text-[#D8B4FE] border-[#A855F7]/45';
  }
  if (division <= 5) {
    return 'bg-[#38BDF8]/18 text-[#7DD3FC] border-[#38BDF8]/40';
  }
  if (division <= 7) {
    return 'bg-[#34D399]/15 text-[#6EE7B7] border-[#34D399]/35';
  }
  return 'bg-white/10 text-[#CBD5E1] border-white/15';
}

export function isBeninCountry(country?: string | null): boolean {
  if (!country) return false;
  const norm = country.trim().toLowerCase();
  return norm === 'bj' || norm === 'bénin' || norm === 'benin';
}

export function formatFriendlyCity(city: string | null | undefined, lang: Language): string {
  if (!city) return '';
  if (city === OTHER_CITY_VALUE) {
    return lang === 'en' ? 'Other / Diaspora' : 'Autre / Diaspora';
  }
  return city;
}

export function formatFriendlyUniversity(
  university: string | null | undefined,
  lang: Language
): string {
  if (!university || university === NO_UNIVERSITY_VALUE) {
    return lang === 'en' ? 'No university' : 'Aucune université';
  }
  if (university === OTHER_UNIVERSITY_VALUE) {
    return lang === 'en' ? 'Other university' : 'Autre université';
  }
  return university;
}

export function getPortoNovoDateKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Porto-Novo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return date.toISOString().slice(0, 10);
}
