import { useMemo, useState } from 'react';
import { ChevronRight, Plus, Trophy } from 'lucide-react';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, useTranslation } from '../contexts/LanguageContext';
import {
  formatCompetitionCategory,
  formatTournamentStatus,
  formatTournamentType,
} from '../lib/formatters';
import { getGameBadgeClass, getGameShortLabel, getRecordGame } from '../lib/games';
import { getTournamentCategory } from '../lib/leaderboard';
import type { CompetitionCategory, Tournament } from '../types/database';

interface TournamentsViewProps {
  tournaments: Tournament[];
  loading: boolean;
  error: string | null;
  onSelectTournament: (tournamentId: string) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
}

const CATEGORY_BADGE_CLASSES: Record<CompetitionCategory, string> = {
  university: 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]',
  inter_state: 'bg-[#A855F7]/15 border-[#A855F7]/45 text-[#D8B4FE]',
  friendly: 'bg-white/5 border-white/15 text-[#CBD5E1]',
};

export function TournamentsView({
  tournaments,
  loading,
  error,
  onSelectTournament,
  onOpenCreate,
  onRefresh,
}: TournamentsViewProps) {
  const { lang, t } = useTranslation();
  const { selectedGame } = useSelectedGame();
  const [categoryTab, setCategoryTab] = useState<CompetitionCategory>('university');
  const [filter, setFilter] = useState<'ongoing' | 'finished'>('ongoing');

  const scopedTournaments = useMemo(
    () => tournaments.filter((tr) => getRecordGame(tr) === selectedGame),
    [tournaments, selectedGame]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<CompetitionCategory, number> = {
      university: 0,
      inter_state: 0,
      friendly: 0,
    };
    scopedTournaments.forEach((tr) => {
      counts[getTournamentCategory(tr)] += 1;
    });
    return counts;
  }, [scopedTournaments]);

  const categoryTournaments = useMemo(
    () => scopedTournaments.filter((tr) => getTournamentCategory(tr) === categoryTab),
    [scopedTournaments, categoryTab]
  );

  const ongoingTournaments = useMemo(
    () =>
      categoryTournaments.filter((tItem) => tItem.status === 'ongoing' || tItem.status === 'draft'),
    [categoryTournaments]
  );

  const finishedTournaments = useMemo(
    () => categoryTournaments.filter((tItem) => tItem.status === 'finished'),
    [categoryTournaments]
  );

  const visibleList = filter === 'ongoing' ? ongoingTournaments : finishedTournaments;

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase">
            {interpolate(t.tournaments.title, { game: t.games[selectedGame] })}
          </h1>
          <p className="text-sm text-[#CBD5E1] mt-1">
            <span className="font-mono-num text-[#FFE600] font-semibold">
              {ongoingTournaments.length}
            </span>{' '}
            {t.tournaments.ongoingLabel} ·{' '}
            <span className="font-mono-num text-white font-semibold">
              {finishedTournaments.length}
            </span>{' '}
            {finishedTournaments.length > 1
              ? t.tournaments.finishedPlural
              : t.tournaments.finishedSingular}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="min-h-[48px] px-5 rounded-full hud-btn-primary active:scale-[0.98] text-[#050B24] font-bold text-sm flex items-center justify-center gap-2 transition-transform whitespace-nowrap shrink-0"
        >
          <Plus className="w-5 h-5" />
          <span>{t.nav.createTournament}</span>
        </button>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-1 p-1 hud-card rounded-xl">
          {(
            [
              {
                id: 'university' as const,
                label: interpolate(t.tournaments.categoryTabs.university, {
                  count: categoryCounts.university,
                }),
              },
              {
                id: 'inter_state' as const,
                label: interpolate(t.tournaments.categoryTabs.inter_state, {
                  count: categoryCounts.inter_state,
                }),
              },
              {
                id: 'friendly' as const,
                label: interpolate(t.tournaments.categoryTabs.friendly, {
                  count: categoryCounts.friendly,
                }),
              },
            ]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryTab(tab.id)}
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

        <div className="grid grid-cols-2 sm:inline-grid gap-1 p-1 hud-card rounded-xl">
          <button
            type="button"
            onClick={() => setFilter('ongoing')}
            className={`min-h-[44px] px-5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              filter === 'ongoing'
                ? 'bg-white/15 text-white font-bold border border-white/20'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {interpolate(t.tournaments.tabOngoing, { count: ongoingTournaments.length })}
          </button>
          <button
            type="button"
            onClick={() => setFilter('finished')}
            className={`min-h-[44px] px-5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              filter === 'finished'
                ? 'bg-white/15 text-white font-bold border border-white/20'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {interpolate(t.tournaments.tabFinished, { count: finishedTournaments.length })}
          </button>
        </div>
      </div>

      {error && (
        <div className="hud-card rounded-2xl p-4 border-[#EF4444]/40 flex items-center justify-between gap-3">
          <p className="text-sm text-[#FCA5A5]">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium shrink-0"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl hud-card animate-pulse" />
          ))}
        </div>
      ) : visibleList.length === 0 ? (
        <div className="hud-card rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#050B24]/80 border border-white/10 text-[#FFE600] flex items-center justify-center mx-auto mb-3">
            <Trophy className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white uppercase">
            {filter === 'ongoing'
              ? t.tournaments.emptyOngoingTitle
              : t.tournaments.emptyFinishedTitle}
          </h2>
          <p className="text-sm text-[#B8C4E0] mt-1 max-w-sm mx-auto">
            {filter === 'ongoing'
              ? t.tournaments.emptyOngoingDesc
              : t.tournaments.emptyFinishedDesc}
          </p>
          {filter === 'ongoing' && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-5 min-h-[48px] px-5 rounded-full hud-btn-primary text-[#050B24] text-sm font-bold inline-flex items-center gap-2 transition-transform"
            >
              <Plus className="w-4 h-4" />
              <span>{t.nav.createTournament}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleList.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTournament(item.id)}
              className="w-full min-h-[82px] text-left hud-card hover:border-[#FFE600]/45 hover:-translate-y-0.5 active:scale-[0.99] rounded-2xl p-4 sm:p-5 transition-all duration-200 flex items-center justify-between gap-4 group"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-white truncate group-hover:text-[#FFE600] transition-colors tracking-wide">
                    {item.name}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider shrink-0 ${getGameBadgeClass(
                      getRecordGame(item)
                    )}`}
                  >
                    {getGameShortLabel(getRecordGame(item))}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                      CATEGORY_BADGE_CLASSES[getTournamentCategory(item)]
                    }`}
                  >
                    {formatCompetitionCategory(getTournamentCategory(item), lang)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#B8C4E0] mt-1">
                  <span>{formatTournamentType(item.format, lang)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    {interpolate(t.common.playersMax, { count: item.max_players })}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      item.status === 'ongoing'
                        ? 'text-[#34D399] font-medium'
                        : item.status === 'draft'
                        ? 'text-[#FFE600] font-medium'
                        : 'text-[#94A3B8]'
                    }
                  >
                    {formatTournamentStatus(item.status, lang)}
                  </span>
                </div>
              </div>

              <div className="w-10 h-10 rounded-xl bg-[#050B24]/80 border border-white/[0.08] group-hover:border-[#FFE600]/40 flex items-center justify-center shrink-0 transition-all duration-200 group-hover:translate-x-0.5">
                <ChevronRight className="w-5 h-5 text-[#94A3B8] group-hover:text-[#FFE600] transition-colors" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
