export type GameId = 'efootball' | 'dls' | 'fc_mobile';

export const DEFAULT_GAME: GameId = 'efootball';

export const GAME_IDS: GameId[] = ['efootball', 'dls', 'fc_mobile'];

export interface GameConfig {
  id: GameId;
  name: string;
  shortName: string;
  pseudoPlaceholderFr: string;
  pseudoPlaceholderEn: string;
}

export const GAMES: Record<GameId, GameConfig> = {
  efootball: {
    id: 'efootball',
    name: 'eFootball',
    shortName: 'eFootball',
    pseudoPlaceholderFr: 'Ex. Konami_King229',
    pseudoPlaceholderEn: 'e.g. Konami_King229',
  },
  dls: {
    id: 'dls',
    name: 'Dream League Soccer',
    shortName: 'DLS',
    pseudoPlaceholderFr: 'Ex. DLS_Striker',
    pseudoPlaceholderEn: 'e.g. DLS_Striker',
  },
  fc_mobile: {
    id: 'fc_mobile',
    name: 'EA SPORTS FC Mobile',
    shortName: 'FC Mobile',
    pseudoPlaceholderFr: 'Ex. FCM_Legend',
    pseudoPlaceholderEn: 'e.g. FCM_Legend',
  },
};

export function isGameId(value: unknown): value is GameId {
  return value === 'efootball' || value === 'dls' || value === 'fc_mobile';
}

export function normalizeGameId(value: unknown, fallback: GameId = DEFAULT_GAME): GameId {
  return isGameId(value) ? value : fallback;
}

export function getRecordGame(record?: { game?: GameId | string | null } | null): GameId {
  return normalizeGameId(record?.game, DEFAULT_GAME);
}

export function getGameLabel(game?: GameId | string | null): string {
  return GAMES[normalizeGameId(game)].name;
}

export function getGameShortLabel(game?: GameId | string | null): string {
  return GAMES[normalizeGameId(game)].shortName;
}

export function getProfileGamePseudo(
  profile?: {
    pseudo?: string | null;
    pseudo_efootball?: string | null;
    pseudo_dls?: string | null;
    pseudo_fc_mobile?: string | null;
  } | null,
  game: GameId = DEFAULT_GAME
): string {
  if (!profile) return '';
  const specific =
    game === 'efootball'
      ? profile.pseudo_efootball
      : game === 'dls'
      ? profile.pseudo_dls
      : profile.pseudo_fc_mobile;
  const trimmed = typeof specific === 'string' ? specific.trim() : '';
  if (trimmed) return trimmed;
  return (profile.pseudo ?? '').trim();
}

export function getGameBadgeClass(game: GameId): string {
  switch (game) {
    case 'dls':
      return 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]';
    case 'fc_mobile':
      return 'bg-[#34D399]/15 border-[#34D399]/40 text-[#6EE7B7]';
    case 'efootball':
    default:
      return 'bg-[#FFE600]/15 border-[#FFE600]/40 text-[#FFE600]';
  }
}
