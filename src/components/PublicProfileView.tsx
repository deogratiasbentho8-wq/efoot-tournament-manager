import {
  ArrowLeft,
  Award,
  Calendar,
  ChevronRight,
  Medal,
  ShieldAlert,
  Swords,
  Trophy,
} from 'lucide-react';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, useTranslation } from '../contexts/LanguageContext';
import {
  formatCompetitionCategory,
  formatFormLetter,
  formatTournamentDate,
  formatTournamentStatus,
  formatTournamentType,
} from '../lib/formatters';
import { getCountryLabel } from '../lib/countries';
import {
  formatFriendlyCity,
  formatFriendlyUniversity,
  getDivisionBadgeStyle,
  getFriendlyDivision,
} from '../lib/friendlyLeagueData';
import {
  getGameBadgeClass,
  getGameShortLabel,
  getProfileGamePseudo,
  getRecordGame,
} from '../lib/games';
import { getTournamentCategory, type GlobalPlayerStats } from '../lib/leaderboard';
import type { FormResult, FriendlyLeaguePlayer } from '../types/database';
import { Avatar } from './ui/Avatar';
import { FormPills } from './ui/FormPills';

interface PublicProfileViewProps {
  stats: GlobalPlayerStats;
  friendlyPlayer?: FriendlyLeaguePlayer | null;
  onBack: () => void;
  onOpenTournament: (tournamentId: string) => void;
  onOpenSeason?: (seasonNumber?: number) => void;
  onSelectProfile?: (userId: string) => void;
}

const OUTCOME_BADGE: Record<FormResult, string> = {
  V: 'bg-[#34D399] text-[#050B24]',
  N: 'bg-[#334155] text-white',
  D: 'bg-[#DC2626] text-white',
};

export function PublicProfileView({
  stats,
  friendlyPlayer,
  onBack,
  onOpenTournament,
  onOpenSeason,
  onSelectProfile,
}: PublicProfileViewProps) {
  const { lang, t } = useTranslation();
  const { selectedGame } = useSelectedGame();
  const { profile, history, matchHistory } = stats;
  const displayGamePseudo = getProfileGamePseudo(profile, selectedGame);
  const wonTournaments = history.filter((item) => item.placement === 1 && item.isOfficial);

  const openEntryTarget = (
    tournamentId: string,
    isSeason?: boolean,
    seasonNumber?: number
  ) => {
    if (isSeason && onOpenSeason) {
      onOpenSeason(seasonNumber);
    } else {
      onOpenTournament(tournamentId);
    }
  };

  return (
    <div className="space-y-5 animate-enter">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#CBD5E1] hover:text-white pr-3"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t.common.back}</span>
      </button>

      <div className="hud-card rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar name={profile.pseudo} src={profile.avatar_url} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-white truncate uppercase tracking-wide">
                  {displayGamePseudo || profile.pseudo}
                </h1>
                {displayGamePseudo && displayGamePseudo !== profile.pseudo && (
                  <span className="text-xs text-[#94A3B8] font-medium">
                    ({profile.pseudo})
                  </span>
                )}
                {profile.is_banned && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F87171]">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{t.common.suspended}</span>
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#B8C4E0] mt-0.5">
                <span className="text-[#FFE600] font-semibold">{t.games.short[selectedGame]}</span>
                <span aria-hidden="true"> · </span>
                {t.players.generalRank}{' '}
                <span className="font-mono-num text-white font-semibold">#{stats.rank}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num text-[#FFE600] font-semibold">
                  {stats.points} {t.common.pts}
                </span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num">{stats.tournamentsPlayed}</span>{' '}
                {stats.tournamentsPlayed > 1
                  ? t.common.tournamentPlural
                  : t.common.tournamentSingular}
              </p>
              {(profile.country || profile.university || profile.city) && (
                <p className="text-xs text-[#CBD5E1] mt-1">
                  {[
                    profile.country ? getCountryLabel(profile.country, lang) : null,
                    profile.city?.trim() || null,
                    profile.university?.trim() || null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm shrink-0">
            <div className="flex items-center gap-1.5 text-[#FFE600] font-semibold">
              <Trophy className="w-4 h-4" />
              <span className="font-mono-num">{stats.titles}</span>
              <span>{stats.titles > 1 ? t.common.titlePlural : t.common.titleSingular}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#CBD5E1]">
              <Medal className="w-4 h-4 text-[#94A3B8]" />
              <span className="font-mono-num">{stats.runnerUps + stats.thirds}</span>
              <span>
                {stats.runnerUps + stats.thirds > 1
                  ? t.common.podiumPlural
                  : t.common.podiumSingular}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-4 border-t border-white/[0.08]">
          <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] p-3">
            <div className="text-[11px] text-[#94A3B8]">{t.players.matchesPlayed}</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {stats.matchesPlayed}
            </div>
          </div>

          <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] p-3">
            <div className="text-[11px] text-[#94A3B8]">{t.players.recordLabel}</div>
            <div className="font-mono-num text-lg sm:text-xl font-bold text-white mt-0.5">
              <span className="text-[#34D399]">{stats.wins}</span>
              <span className="text-[#64748B]">/</span>
              <span className="text-[#CBD5E1]">{stats.draws}</span>
              <span className="text-[#64748B]">/</span>
              <span className="text-[#F87171]">{stats.losses}</span>
            </div>
          </div>

          <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] p-3">
            <div className="text-[11px] text-[#94A3B8]">{t.players.goalsTitle}</div>
            <div className="font-mono-num text-lg sm:text-xl font-bold text-white mt-0.5">
              {stats.goalsFor}
              <span className="text-[#64748B]"> / </span>
              {stats.goalsAgainst}
            </div>
            <div className="text-[11px] font-mono-num text-[#94A3B8]">
              {interpolate(t.players.diffLabel, {
                diff: stats.goalDiff >= 0 ? `+${stats.goalDiff}` : stats.goalDiff,
              })}
            </div>
          </div>

          <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] p-3">
            <div className="text-[11px] text-[#94A3B8]">{t.players.winRateLabel}</div>
            <div className="font-mono-num text-xl font-bold text-[#FFE600] mt-0.5">
              {stats.winRate}%
            </div>
          </div>

          <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] p-3 col-span-2 sm:col-span-1 flex flex-col justify-between">
            <div className="text-[11px] text-[#94A3B8] mb-1.5">{t.players.last5Matches}</div>
            <FormPills form={stats.recentForm} />
          </div>
        </div>

        {friendlyPlayer && (
          <div className="rounded-2xl bg-[#050B24]/75 border border-[#FFE600]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
                <Swords className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">
                  {interpolate(t.friendlyLeague.profileCardTitleGame, {
                    game: t.games.short[selectedGame],
                  })}
                </div>
                <div className="text-xs text-[#94A3B8] truncate">
                  {formatFriendlyCity(friendlyPlayer.city, lang)} ·{' '}
                  {formatFriendlyUniversity(friendlyPlayer.university, lang)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${getDivisionBadgeStyle(
                  getFriendlyDivision(friendlyPlayer.elo_rating)
                )}`}
              >
                {interpolate(t.friendlyLeague.divisionLabel, {
                  div: getFriendlyDivision(friendlyPlayer.elo_rating),
                })}
              </span>
              <span className="font-mono-num text-sm font-bold text-[#FFE600]">
                {interpolate(t.friendlyLeague.eloPts, { pts: friendlyPlayer.elo_rating })}
              </span>
              <span className="font-mono-num text-xs text-[#CBD5E1]">
                ({friendlyPlayer.wins}
                {t.common.winsShort} {friendlyPlayer.draws}
                {t.common.drawsShort} {friendlyPlayer.losses}
                {t.common.lossesShort})
              </span>
            </div>
          </div>
        )}
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#FFE600]" />
          <span>{interpolate(t.players.wonTournamentsTitle, { count: wonTournaments.length })}</span>
        </h2>

        {wonTournaments.length === 0 ? (
          <div className="hud-card rounded-2xl p-6 text-center text-sm text-[#94A3B8]">
            {t.players.noWonTournaments}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {wonTournaments.map((item) => (
              <button
                key={`won-${item.tournament.id}-${item.player.id}`}
                type="button"
                onClick={() => openEntryTarget(item.tournament.id, item.isSeason, item.seasonNumber)}
                className="group w-full text-left hud-card border-[#FFE600]/30 hover:border-[#FFE600]/65 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/40 text-[#FFE600] flex items-center justify-center shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                          getRecordGame(item.tournament)
                        )}`}
                      >
                        {getGameShortLabel(getRecordGame(item.tournament))}
                      </span>
                      <div className="text-sm sm:text-base font-bold text-white truncate group-hover:text-[#FFE600] transition-colors">
                        {item.tournament.name}
                      </div>
                    </div>
                    <div className="text-xs text-[#B8C4E0] truncate mt-0.5">
                      <span>{item.player.team_name}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatTournamentType(item.tournament.format, lang)}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono-num">
                        {item.wins}
                        {t.common.winsShort} {item.draws}
                        {t.common.drawsShort} {item.losses}
                        {t.common.lossesShort}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num text-xs font-bold text-[#FFE600]">
                    +{item.pointsEarned} {t.common.pts}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#FFE600] transition-colors" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#FFE600]" />
          <span>{interpolate(t.players.matchHistoryTitle, { count: matchHistory.length })}</span>
        </h2>

        {matchHistory.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
            {t.players.noValidatedMatches}
          </div>
        ) : (
          <div className="hud-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {matchHistory.map((item) => (
              <div
                key={item.match.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className={`w-7 h-7 rounded-lg font-mono-num text-xs font-bold inline-flex items-center justify-center shrink-0 ${
                      OUTCOME_BADGE[item.outcome]
                    }`}
                  >
                    {formatFormLetter(item.outcome, lang)}
                  </span>

                  <Avatar
                    name={item.opponentPseudo}
                    src={item.opponentAvatarUrl}
                    size="sm"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm">
                      <span className="text-[#94A3B8]">{item.playerTeam}</span>
                      <span className="text-[#64748B] text-xs font-semibold">vs</span>
                      {onSelectProfile && item.opponentUserId ? (
                        <button
                          type="button"
                          onClick={() => onSelectProfile(item.opponentUserId!)}
                          className="font-bold text-white hover:text-[#FFE600] transition-colors truncate text-left"
                        >
                          {item.opponentPseudo}
                        </button>
                      ) : (
                        <span className="font-bold text-white truncate">
                          {item.opponentPseudo}
                        </span>
                      )}
                      <span className="text-xs text-[#94A3B8] truncate">
                        ({item.opponentTeam})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8] mt-0.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                          getRecordGame(item.tournament)
                        )}`}
                      >
                        {getGameShortLabel(getRecordGame(item.tournament))}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEntryTarget(item.tournament.id, item.isSeason)}
                        className="text-[#B8C4E0] hover:text-[#FFE600] transition-colors font-medium truncate max-w-[220px] sm:max-w-xs text-left"
                      >
                        {item.tournament.name}
                      </button>
                      <span aria-hidden="true">·</span>
                      <span>{item.roundLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTournamentDate(item.playedAt, lang)}</span>
                      {item.isForfeit && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#F87171] font-semibold">{t.common.forfeit}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openEntryTarget(item.tournament.id, item.isSeason)}
                  className="self-end sm:self-center flex items-center gap-2.5 shrink-0 min-h-[40px] px-2 -mr-2 rounded-lg hover:bg-white/[0.04] transition-colors"
                  aria-label={interpolate(t.players.openTournamentAria, {
                    name: item.tournament.name,
                  })}
                >
                  <div className="hud-score-box rounded-lg px-3 py-1 text-center">
                    <span className="font-mono-num text-sm sm:text-base font-bold text-white">
                      {item.goalsFor} - {item.goalsAgainst}
                    </span>
                    {item.penaltiesFor !== null && item.penaltiesAgainst !== null && (
                      <span className="block font-mono-num text-[10px] text-[#FFE600]">
                        {interpolate(t.matchDetail.penaltiesLabel, {
                          p1: item.penaltiesFor,
                          p2: item.penaltiesAgainst,
                        })}
                      </span>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
          <Award className="w-4 h-4 text-[#FFE600]" />
          <span>{interpolate(t.players.participationsTitle, { count: history.length })}</span>
        </h2>

        {history.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
            {t.players.noTournamentsPlayed}
          </div>
        ) : (
          <div className="hud-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {history.map((item) => (
              <button
                key={`${item.tournament.id}-${item.player.id}`}
                type="button"
                onClick={() => openEntryTarget(item.tournament.id, item.isSeason, item.seasonNumber)}
                className="w-full text-left px-4 sm:px-5 py-3.5 min-h-[72px] hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm sm:text-base font-bold text-white truncate">
                      {item.tournament.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                        getRecordGame(item.tournament)
                      )}`}
                    >
                      {getGameShortLabel(getRecordGame(item.tournament))}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                        getTournamentCategory(item.tournament) === 'university'
                          ? 'bg-[#38BDF8]/15 text-[#7DD3FC] border-[#38BDF8]/35'
                          : getTournamentCategory(item.tournament) === 'inter_state'
                          ? 'bg-[#A855F7]/15 text-[#D8B4FE] border-[#A855F7]/35'
                          : 'bg-white/5 text-[#94A3B8] border-white/10'
                      }`}
                    >
                      {formatCompetitionCategory(getTournamentCategory(item.tournament), lang)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8] mt-0.5">
                    <span>{item.player.team_name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTournamentType(item.tournament.format, lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTournamentStatus(item.tournament.status, lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-[#CBD5E1]">
                      {item.wins}
                      {t.common.winsShort} {item.draws}
                      {t.common.drawsShort} {item.losses}
                      {t.common.lossesShort}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {!item.isOfficial && item.tournament.status === 'finished' && (
                    <span className="text-xs font-medium text-[#94A3B8]">
                      {t.players.unofficialZeroPts}
                    </span>
                  )}
                  {item.placement === 1 && (
                    <span className="text-xs font-bold text-[#FFE600]">
                      {t.players.championLabel} · +{item.pointsEarned} {t.common.pts}
                    </span>
                  )}
                  {item.placement === 2 && (
                    <span className="text-xs font-bold text-[#CBD5E1]">
                      {t.players.finalistLabel} · +{item.pointsEarned} {t.common.pts}
                    </span>
                  )}
                  {item.placement === 3 && (
                    <span className="text-xs font-bold text-[#E59866]">
                      {t.players.thirdPlaceLabel} · +{item.pointsEarned} {t.common.pts}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
