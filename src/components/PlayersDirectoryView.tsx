import { useMemo, useState } from 'react';
import { Building2, ChevronRight, Globe, LayoutGrid, Search, Trophy } from 'lucide-react';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, useTranslation } from '../contexts/LanguageContext';
import { getCountryLabel } from '../lib/countries';
import { getProfileGamePseudo } from '../lib/games';
import {
  computeGlobalLeaderboard,
  computeOrganizationRankings,
  PODIUM_POINTS,
} from '../lib/leaderboard';
import type { AdminDashboardData } from '../lib/tournamentApi';
import type { CompetitionCategory, Profile } from '../types/database';
import { Avatar } from './ui/Avatar';
import { FormPills } from './ui/FormPills';

interface PlayersDirectoryViewProps {
  leaderboardBundle: AdminDashboardData | null;
  loading: boolean;
  onSelectProfile: (userId: string) => void;
}

type PlayersSubTab = 'leaderboard' | 'cards' | 'organizations';

export function PlayersDirectoryView({
  leaderboardBundle,
  loading,
  onSelectProfile,
}: PlayersDirectoryViewProps) {
  const { lang, t } = useTranslation();
  const { selectedGame } = useSelectedGame();
  const [categoryTab, setCategoryTab] = useState<CompetitionCategory>('university');
  const [subTab, setSubTab] = useState<PlayersSubTab>('leaderboard');
  const [query, setQuery] = useState('');

  const getDisplayPseudo = (p: Profile) => getProfileGamePseudo(p, selectedGame) || p.pseudo;

  const playersStats = useMemo(() => {
    if (!leaderboardBundle) return [];
    return computeGlobalLeaderboard(leaderboardBundle, lang, categoryTab, selectedGame);
  }, [leaderboardBundle, lang, categoryTab, selectedGame]);

  const orgRankings = useMemo(() => {
    if (!leaderboardBundle || categoryTab === 'friendly') return [];
    return computeOrganizationRankings(leaderboardBundle, categoryTab, selectedGame);
  }, [leaderboardBundle, categoryTab, selectedGame]);

  const pseudoCounts = useMemo(() => {
    const counts = new Map<string, number>();
    playersStats.forEach((item) => {
      const key = getDisplayPseudo(item.profile).trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
  }, [playersStats, selectedGame]);

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return playersStats;
    return playersStats.filter((item) => {
      const displayMatch = getDisplayPseudo(item.profile).toLowerCase().includes(q);
      const pseudoMatch = item.profile.pseudo.toLowerCase().includes(q);
      const uniMatch = item.profile.university?.toLowerCase().includes(q) ?? false;
      const countryLabel = item.profile.country
        ? getCountryLabel(item.profile.country, lang).toLowerCase()
        : '';
      const countryMatch = countryLabel.includes(q);
      return displayMatch || pseudoMatch || uniMatch || countryMatch;
    });
  }, [playersStats, query, lang, selectedGame]);

  const filteredOrgs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orgRankings;
    return orgRankings.filter((org) => {
      const displayName =
        categoryTab === 'inter_state' ? getCountryLabel(org.name, lang) : org.name;
      return displayName.toLowerCase().includes(q);
    });
  }, [orgRankings, query, categoryTab, lang]);

  const handleCategoryChange = (next: CompetitionCategory) => {
    setCategoryTab(next);
    if (next === 'friendly' && subTab === 'organizations') {
      setSubTab('leaderboard');
    }
  };

  const emptyPlayersMessage =
    categoryTab === 'university'
      ? t.players.noUniversityPlayers
      : categoryTab === 'inter_state'
      ? t.players.noInterStatePlayers
      : t.players.noFriendlyPlayers;

  const isFriendly = categoryTab === 'friendly';

  return (
    <div className="space-y-5 animate-enter">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase">
          {t.players.directoryTitle} · {t.games.short[selectedGame]}
        </h1>
        <p className="text-xs sm:text-sm text-[#B8C4E0] mt-1">
          {interpolate(t.players.directorySubtitle, {
            first: PODIUM_POINTS.FIRST,
            second: PODIUM_POINTS.SECOND,
            third: PODIUM_POINTS.THIRD,
          })}
        </p>
        <p className="text-xs text-[#FFE600]/90 mt-1">{t.players.officialOnlyHint}</p>
      </div>

      {/* Onglets Catégorie : Universitaire | Inter-États | Amicaux */}
      <div className="grid grid-cols-3 gap-1 p-1 hud-card rounded-xl">
        {(
          [
            { id: 'university' as const, label: t.players.tabUniversity },
            { id: 'inter_state' as const, label: t.players.tabInterState },
            { id: 'friendly' as const, label: t.players.tabFriendly },
          ]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleCategoryChange(tab.id)}
            className={`min-h-[48px] px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              categoryTab === tab.id
                ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isFriendly && (
        <div className="hud-card rounded-2xl p-3.5 border-white/15 text-xs sm:text-sm text-[#CBD5E1]">
          {t.players.friendlyZeroPtsNotice}
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.players.searchPlaceholder}
          aria-label={t.players.searchAria}
          className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[#08133A]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
        />
      </div>

      {/* Sous-onglets : Classement joueurs | Fiches joueurs | Classement Universités / Pays */}
      <div className="hud-card rounded-xl p-1 overflow-x-auto no-scrollbar">
        <div
          className={`flex sm:inline-grid gap-1 min-w-max sm:min-w-0 ${
            isFriendly ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setSubTab('leaderboard')}
            className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              subTab === 'leaderboard'
                ? 'bg-white/15 text-white font-bold border border-white/20'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>{t.players.subTabPlayers}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('cards')}
            className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              subTab === 'cards'
                ? 'bg-white/15 text-white font-bold border border-white/20'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>{interpolate(t.players.subTabCards, { count: playersStats.length })}</span>
          </button>

          {!isFriendly && (
            <button
              type="button"
              onClick={() => setSubTab('organizations')}
              className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                subTab === 'organizations'
                  ? 'bg-white/15 text-white font-bold border border-white/20'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {categoryTab === 'university' ? (
                <>
                  <Building2 className="w-4 h-4" />
                  <span>{t.players.subTabUniversities}</span>
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4" />
                  <span>{t.players.subTabCountries}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-2xl hud-card animate-pulse" />
          ))}
        </div>
      ) : subTab === 'organizations' && !isFriendly ? (
        filteredOrgs.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
            {query.trim()
              ? interpolate(t.players.noSearchResult, { query })
              : categoryTab === 'university'
              ? t.players.noUniversityRankings
              : t.players.noCountryRankings}
          </div>
        ) : (
          <div className="hud-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#050B24]/60 text-[11px] font-semibold text-[#94A3B8]">
                    <th className="py-3 pl-4 pr-2 w-12 text-center">#</th>
                    <th className="py-3 px-2">
                      {categoryTab === 'university'
                        ? t.players.colUniversity
                        : t.players.colCountry}
                    </th>
                    <th className="py-3 px-2 text-center w-20">{t.players.colPlayers}</th>
                    <th className="py-3 px-2 text-center w-16">{t.common.matchesShort}</th>
                    <th className="py-3 px-2 text-center w-24">{t.players.recordLabel}</th>
                    <th className="py-3 px-2 text-center w-16">{t.common.goalDiffShort}</th>
                    <th className="py-3 px-2 text-center w-16">{t.players.tableTitles}</th>
                    <th className="py-3 pl-2 pr-4 text-right w-24 text-white">
                      {t.players.tablePoints}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredOrgs.map((org) => {
                    const isTop3 = org.rank <= 3 && org.pts > 0;
                    const displayName =
                      categoryTab === 'inter_state' ? getCountryLabel(org.name, lang) : org.name;
                    return (
                      <tr key={org.key} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3 pl-4 pr-2 text-center">
                          <span
                            className={`font-mono-num text-xs font-bold inline-flex items-center justify-center w-7 h-7 rounded-md ${
                              org.rank === 1 && isTop3
                                ? 'bg-[#FFE600]/20 text-[#FFE600] border border-[#FFE600]/40'
                                : org.rank === 2 && isTop3
                                ? 'bg-white/15 text-white border border-white/25'
                                : org.rank === 3 && isTop3
                                ? 'bg-[#CD7F32]/20 text-[#E59866] border border-[#CD7F32]/40'
                                : 'text-[#94A3B8]'
                            }`}
                          >
                            {org.rank}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-sm font-semibold text-white">
                          {displayName}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#CBD5E1]">
                          {org.playersCount}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#CBD5E1]">
                          {org.mj}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#CBD5E1]">
                          {org.wins}/{org.draws}/{org.losses}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#CBD5E1]">
                          {org.gd >= 0 ? `+${org.gd}` : org.gd}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs font-bold text-[#FBBF24]">
                          {org.titles}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right font-mono-num text-sm font-bold text-[#FFE600]">
                          {org.pts}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredPlayers.length === 0 ? (
        <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
          {query.trim() ? interpolate(t.players.noSearchResult, { query }) : emptyPlayersMessage}
        </div>
      ) : subTab === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredPlayers.map((item) => {
            const displayName = getDisplayPseudo(item.profile);
            const hasDuplicatePseudo =
              (pseudoCounts.get(displayName.trim().toLowerCase()) ?? 0) > 1;
            const isTop3 = !isFriendly && item.rank <= 3 && item.points > 0;
            const rankAccent =
              item.rank === 1 && isTop3
                ? 'border-[#FFE600]/40 text-[#FFE600] bg-[#FFE600]/15'
                : item.rank === 2 && isTop3
                ? 'border-white/30 text-white bg-white/10'
                : item.rank === 3 && isTop3
                ? 'border-[#CD7F32]/45 text-[#E59866] bg-[#CD7F32]/15'
                : 'border-white/10 text-[#94A3B8] bg-[#050B24]/70';

            const affiliation =
              categoryTab === 'university'
                ? item.profile.university?.trim()
                : categoryTab === 'inter_state' && item.profile.country
                ? getCountryLabel(item.profile.country, lang)
                : null;

            return (
              <button
                key={item.profile.id}
                type="button"
                onClick={() => onSelectProfile(item.profile.id)}
                className="group w-full text-left hud-card hover:border-[#FFE600]/50 hover:-translate-y-0.5 rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5 transition-all"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono-num text-xs font-bold w-8 h-8 rounded-lg border inline-flex items-center justify-center shrink-0 ${rankAccent}`}
                    >
                      #{item.rank}
                    </span>
                    <Avatar name={displayName} src={item.profile.avatar_url} size="md" />
                    <div className="min-w-0">
                      <div className="text-base font-bold text-white truncate group-hover:text-[#FFE600] transition-colors">
                        {displayName}
                      </div>
                      <div className="text-xs text-[#94A3B8] flex items-center gap-2 flex-wrap">
                        <span className="font-mono-num text-[#FFE600] font-semibold">
                          {item.points} {t.common.pts}
                        </span>
                        {affiliation && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#CBD5E1] truncate max-w-[160px]">
                              {affiliation}
                            </span>
                          </>
                        )}
                        {!isFriendly && item.titles > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[#FBBF24] font-semibold font-mono-num">
                              <Trophy className="w-3 h-3" />
                              {item.titles}{' '}
                              {item.titles > 1 ? t.common.titlePlural : t.common.titleSingular}
                            </span>
                          </>
                        )}
                        {hasDuplicatePseudo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num text-[#94A3B8]">
                              {interpolate(t.common.accountNumber, {
                                id: item.profile.id.slice(0, 4),
                              })}
                            </span>
                          </>
                        )}
                        {item.profile.is_banned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#F87171]">{t.common.suspended}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <ChevronRight className="w-5 h-5 text-[#94A3B8] group-hover:text-[#FFE600] group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] px-2.5 py-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {t.players.matchesLabel}
                    </div>
                    <div className="font-mono-num text-sm sm:text-base font-bold text-white mt-0.5">
                      {item.matchesPlayed}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] px-2.5 py-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {t.players.recordLabel}
                    </div>
                    <div className="font-mono-num text-xs sm:text-sm font-bold text-white mt-1 truncate">
                      <span className="text-[#34D399]">{item.wins}</span>
                      <span className="text-[#64748B]">/</span>
                      <span className="text-[#CBD5E1]">{item.draws}</span>
                      <span className="text-[#64748B]">/</span>
                      <span className="text-[#F87171]">{item.losses}</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] px-2.5 py-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {t.players.goalsLabel}
                    </div>
                    <div className="font-mono-num text-xs sm:text-sm font-bold text-white mt-1">
                      {item.goalsFor}
                      <span className="text-[#64748B]"> / </span>
                      {item.goalsAgainst}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#050B24]/70 border border-white/[0.06] px-2.5 py-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {t.players.winRateLabel}
                    </div>
                    <div className="font-mono-num text-sm sm:text-base font-bold text-[#FFE600] mt-0.5">
                      {item.winRate}%
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/[0.07] flex items-center justify-between gap-3">
                  <span className="text-[11px] font-medium text-[#94A3B8]">
                    {t.players.recentFormLabel}
                  </span>
                  <FormPills form={item.recentForm} compact />
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="hud-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#050B24]/60 text-[11px] font-semibold text-[#94A3B8]">
                  <th className="py-3 pl-4 pr-2 w-12 text-center">#</th>
                  <th className="py-3 px-2">{t.players.tablePlayer}</th>
                  {!isFriendly && (
                    <th className="py-3 px-2">
                      {categoryTab === 'university'
                        ? t.players.universityLabel
                        : t.players.countryLabel}
                    </th>
                  )}
                  <th className="py-3 px-2 text-center w-16">{t.common.matchesShort}</th>
                  <th className="py-3 px-2 text-center w-24">{t.players.recordLabel}</th>
                  <th className="py-3 px-2 text-center w-16">{t.common.winRateShort}</th>
                  {!isFriendly && (
                    <th className="py-3 px-2 text-center w-16">{t.players.tableTitles}</th>
                  )}
                  <th className="py-3 pl-2 pr-4 text-right w-24 text-white">
                    {t.players.tablePoints}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredPlayers.map((item) => {
                  const displayName = getDisplayPseudo(item.profile);
                  const isTop3 = !isFriendly && item.rank <= 3 && item.points > 0;
                  const affiliation =
                    categoryTab === 'university'
                      ? item.profile.university?.trim() || '—'
                      : item.profile.country
                      ? getCountryLabel(item.profile.country, lang)
                      : '—';

                  return (
                    <tr
                      key={item.profile.id}
                      onClick={() => onSelectProfile(item.profile.id)}
                      className="hover:bg-white/[0.04] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-4 pr-2 text-center">
                        <span
                          className={`font-mono-num text-xs font-bold inline-flex items-center justify-center w-7 h-7 rounded-md ${
                            item.rank === 1 && isTop3
                              ? 'bg-[#FFE600]/20 text-[#FFE600] border border-[#FFE600]/40'
                              : item.rank === 2 && isTop3
                              ? 'bg-white/15 text-white border border-white/25'
                              : item.rank === 3 && isTop3
                              ? 'bg-[#CD7F32]/20 text-[#E59866] border border-[#CD7F32]/40'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {item.rank}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={displayName}
                            src={item.profile.avatar_url}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {displayName}
                            </div>
                            {item.profile.is_banned && (
                              <div className="text-[11px] text-[#F87171]">{t.common.suspended}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      {!isFriendly && (
                        <td className="py-3 px-2 text-xs text-[#CBD5E1] max-w-[180px] truncate">
                          {affiliation}
                        </td>
                      )}
                      <td className="py-3 px-2 text-center font-mono-num text-xs text-[#CBD5E1]">
                        {item.matchesPlayed}
                      </td>
                      <td className="py-3 px-2 text-center font-mono-num text-xs text-[#CBD5E1]">
                        {item.wins}/{item.draws}/{item.losses}
                      </td>
                      <td className="py-3 px-2 text-center font-mono-num text-xs text-[#34D399] font-semibold">
                        {item.winRate}%
                      </td>
                      {!isFriendly && (
                        <td className="py-3 px-2 text-center font-mono-num text-xs font-bold text-[#FBBF24]">
                          {item.titles}
                        </td>
                      )}
                      <td className="py-3 pl-2 pr-4 text-right font-mono-num text-sm font-bold text-[#FFE600]">
                        {item.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
