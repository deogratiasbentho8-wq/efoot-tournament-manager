import { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  ChevronRight,
  Crown,
  ExternalLink,
  MessageCircle,
  Newspaper,
  Plus,
  ShieldCheck,
  Swords,
  Trophy,
} from 'lucide-react';
import { COMMUNITY_CONFIG } from '../lib/communityConfig';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, useTranslation } from '../contexts/LanguageContext';
import {
  formatCalendarDate,
  formatCompetitionCategory,
  formatTournamentStatus,
  formatTournamentType,
} from '../lib/formatters';
import { getProfileGamePseudo, getRecordGame } from '../lib/games';
import { getTournamentCategory, type GlobalPlayerStats } from '../lib/leaderboard';
import { cleanNewsText, sanitizeExternalHttpUrl } from '../lib/newsApi';
import efootFuturisticArena from '../assets/images/efoot_futuristic_arena_1796589922023.jpg';
import type { EfootballNewsItem, Tournament } from '../types/database';
import { Avatar } from './ui/Avatar';

interface HomeViewProps {
  tournaments: Tournament[];
  playerCountsByTournament: Map<string, number>;
  topPlayers: GlobalPlayerStats[];
  latestNews: EfootballNewsItem[];
  loadingTournaments: boolean;
  loadingLeaderboard: boolean;
  loadingNews: boolean;
  error: string | null;
  onSelectTournament: (tournamentId: string) => void;
  onViewTournaments: () => void;
  onViewPlayers: () => void;
  onViewNews: () => void;
  onViewSeasonOne: () => void;
  onSelectProfile: (userId: string) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
}

export function HomeView({
  tournaments,
  playerCountsByTournament,
  topPlayers,
  latestNews,
  loadingTournaments,
  loadingLeaderboard,
  loadingNews,
  error,
  onSelectTournament,
  onViewTournaments,
  onViewPlayers,
  onViewNews,
  onViewSeasonOne,
  onSelectProfile,
  onOpenCreate,
  onRefresh,
}: HomeViewProps) {
  const { lang, t } = useTranslation();
  const { selectedGame } = useSelectedGame();

  const ongoingTournaments = useMemo(
    () =>
      tournaments.filter(
        (tr) =>
          getRecordGame(tr) === selectedGame && (tr.status === 'ongoing' || tr.status === 'draft')
      ),
    [tournaments, selectedGame]
  );

  const podium = topPlayers.slice(0, 3);
  const top3News = useMemo(
    () => latestNews.filter((n) => !n.is_hidden && getRecordGame(n) === selectedGame).slice(0, 3),
    [latestNews, selectedGame]
  );

  const aboutIcons = [Trophy, Award, Swords, ShieldCheck];

  return (
    <div className="space-y-16 sm:space-y-24 pb-8 animate-enter">
      {/* SECTION PRINCIPALE CENTRÉE */}
      <section className="pt-8 sm:pt-14 pb-4 text-center max-w-3xl mx-auto flex flex-col items-center">
        <span className="inline-flex items-center px-4 py-1.5 rounded-full border border-[#A855F7]/35 bg-[#080F2A]/75 text-[11px] font-display font-bold uppercase tracking-[0.22em] text-[#E2E8F0] shadow-[0_0_24px_-6px_rgba(168,85,247,0.48)]">
          {t.home.badge}
        </span>

        <h1 className="mt-7 font-display font-extrabold uppercase tracking-wider leading-[1.08] text-4xl sm:text-6xl text-white">
          {t.home.heroLine1}
          <span className="block mt-1 text-[#FFE600] drop-shadow-[0_0_28px_rgba(255,230,0,0.38)]">
            {t.home.heroHighlight}
          </span>
        </h1>

        <p className="mt-6 text-base sm:text-lg text-[#B8C4E0] max-w-xl leading-relaxed">
          {t.home.subtitle}
        </p>

        <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
          <button
            type="button"
            onClick={onViewTournaments}
            className="w-full sm:w-auto min-h-[48px] px-7 rounded-full bg-[#09102C]/85 hover:bg-[#111B48] border border-white/20 hover:border-[#A855F7]/65 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_0_26px_-8px_rgba(139,92,246,0.45)] transition-all whitespace-nowrap"
          >
            <span>{t.home.viewTournaments}</span>
            <ArrowRight className="w-4 h-4 text-[#FFE600]" />
          </button>

          <button
            type="button"
            onClick={onOpenCreate}
            className="w-full sm:w-auto min-h-[48px] px-7 rounded-full hud-btn-primary text-[#050B24] font-bold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.home.createTournament}</span>
          </button>
        </div>
      </section>

      {/* PRÉSENTATION DÉTAILLÉE DE LA PLATEFORME */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="font-display text-lg sm:text-2xl font-bold uppercase tracking-wider text-white">
            {t.home.aboutTitle}
          </h2>
          <p className="text-sm sm:text-base text-[#B8C4E0] leading-relaxed">
            {t.home.aboutSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {t.home.aboutCards.map((card, idx) => {
            const Icon = aboutIcons[idx % aboutIcons.length];
            return (
              <div
                key={card.title}
                className="card-dynamic rounded-2xl bg-[#070D26]/80 border border-white/[0.1] hover:border-[#FFE600]/45 p-5 sm:p-6 flex flex-col gap-3 shadow-[0_12px_32px_-16px_rgba(2,6,23,0.9)] transition-all duration-200"
              >
                <div className="w-10 h-10 rounded-xl bg-[#FFE600]/12 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wide text-white">
                  {card.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">
                  {card.body}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* TOURNOIS EN COURS */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold uppercase tracking-wider text-white">
              {t.home.ongoingTitle} · <span className="text-[#FFE600]">{t.games.short[selectedGame]}</span>
            </h2>
            <p className="text-sm text-[#94A3B8] mt-1">{t.home.ongoingSubtitle}</p>
          </div>

          <button
            type="button"
            onClick={onViewTournaments}
            className="min-h-[44px] px-4 rounded-full border border-white/10 hover:border-[#FFE600]/45 text-xs sm:text-sm font-semibold text-[#CBD5E1] hover:text-[#FFE600] transition-colors whitespace-nowrap shrink-0"
          >
            {t.home.viewAll}
          </button>
        </div>

        {error && (
          <div className="hud-card rounded-2xl p-4 border-[#EF4444]/40 flex items-center justify-between gap-3">
            <p className="text-sm text-[#FCA5A5]">{error}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/15 text-white text-sm font-medium shrink-0"
            >
              {t.common.retry}
            </button>
          </div>
        )}

        {loadingTournaments ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-36 rounded-2xl hud-card animate-pulse" />
            ))}
          </div>
        ) : ongoingTournaments.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 sm:p-10 text-center">
            <Trophy className="w-7 h-7 text-[#FFE600] mx-auto mb-3" />
            <p className="text-base font-semibold text-white">{t.home.noOngoingTitle}</p>
            <p className="text-sm text-[#94A3B8] mt-1">{t.home.noOngoingSubtitle}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ongoingTournaments.slice(0, 6).map((tr) => {
              const registered = playerCountsByTournament.get(tr.id) ?? 0;
              const playersText =
                registered > 0
                  ? interpolate(t.common.playersCount, {
                      count: `${registered} / ${tr.max_players}`,
                    })
                  : interpolate(t.common.playersMax, { count: tr.max_players });

              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onSelectTournament(tr.id)}
                  className="card-dynamic group w-full text-left rounded-2xl bg-[#070D26]/75 hover:bg-[#0B1438]/90 border border-white/[0.1] hover:border-[#FFE600]/50 p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-200 shadow-[0_12px_32px_-16px_rgba(2,6,23,0.9)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span
                        className={`inline-block mb-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                          getTournamentCategory(tr) === 'university'
                            ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]'
                            : getTournamentCategory(tr) === 'inter_state'
                            ? 'bg-[#A855F7]/15 border-[#A855F7]/45 text-[#D8B4FE]'
                            : 'bg-white/5 border-white/15 text-[#CBD5E1]'
                        }`}
                      >
                        {formatCompetitionCategory(getTournamentCategory(tr), lang)}
                      </span>
                      <h3 className="font-display text-base sm:text-lg font-bold uppercase tracking-wide text-white group-hover:text-[#FFE600] transition-colors line-clamp-2">
                        {tr.name}
                      </h3>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#94A3B8] group-hover:text-[#FFE600] shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5" />
                  </div>

                  <div className="space-y-1.5 text-sm text-[#B8C4E0]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#94A3B8]">{t.home.formatLabel}</span>
                      <span className="font-medium text-white">
                        {formatTournamentType(tr.format, lang)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#94A3B8]">{t.home.playersLabel}</span>
                      <span className="font-mono-num font-medium text-white">{playersText}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#94A3B8]">{t.home.statusLabel}</span>
                      <span
                        className={`font-semibold ${
                          tr.status === 'ongoing' ? 'text-[#34D399]' : 'text-[#FFE600]'
                        }`}
                      >
                        {formatTournamentStatus(tr.status, lang)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* SPOTLIGHT SAISON 1 */}
      <section className="rounded-3xl bg-gradient-to-r from-[#0B1336]/90 via-[#121646]/85 to-[#090F2B]/90 border border-[#A855F7]/35 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-[0_16px_48px_-20px_rgba(168,85,247,0.45)]">
        <div className="space-y-2 max-w-2xl">
          <div className="text-[11px] font-display font-bold uppercase tracking-[0.2em] text-[#C084FC]">
            {t.home.seasonBannerTag}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-white">
            {t.home.seasonBannerTitle}
          </h2>
          <p className="text-sm text-[#CBD5E1]">{t.home.seasonBannerSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={onViewSeasonOne}
          className="min-h-[48px] px-6 rounded-full hud-btn-primary text-[#050B24] font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          <span>{t.home.seasonBannerCta}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* PODIUM DES 3 MEILLEURS JOUEURS */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold uppercase tracking-wider text-white">
              {t.home.podiumTitle}
            </h2>
            <p className="text-sm text-[#94A3B8] mt-1">{t.home.podiumSubtitle}</p>
          </div>

          <button
            type="button"
            onClick={onViewPlayers}
            className="min-h-[44px] px-4 rounded-full border border-white/10 hover:border-[#A855F7]/60 text-xs sm:text-sm font-semibold text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {t.home.allPlayers}
          </button>
        </div>

        {loadingLeaderboard ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-2xl hud-card animate-pulse" />
            ))}
          </div>
        ) : podium.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
            {t.home.noRankedPlayers}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            {podium.map((player) => {
              const isFirst = player.rank === 1;
              const isSecond = player.rank === 2;
              const orderClass = isFirst
                ? 'order-1 md:order-2'
                : isSecond
                ? 'order-2 md:order-1'
                : 'order-3 md:order-3';

              const cardStyle = isFirst
                ? 'bg-gradient-to-b from-[#131942]/90 to-[#070D26]/90 border-[#FFE600]/45 shadow-[0_0_36px_-12px_rgba(255,230,0,0.4)] md:pb-8'
                : isSecond
                ? 'bg-[#070D26]/75 border-white/20 shadow-[0_10px_28px_-16px_rgba(139,92,246,0.28)]'
                : 'bg-[#070D26]/75 border-[#CD7F32]/40';

              const rankColor = isFirst
                ? 'text-[#FFE600]'
                : isSecond
                ? 'text-[#E2E8F0]'
                : 'text-[#E59866]';

              const titleLabel =
                player.titles > 1 ? t.common.titlePlural : t.common.titleSingular;

              return (
                <button
                  key={player.profile.id}
                  type="button"
                  onClick={() => onSelectProfile(player.profile.id)}
                  className={`card-dynamic ${orderClass} ${cardStyle} group w-full text-center rounded-2xl border p-6 flex flex-col items-center gap-3.5 transition-all duration-200 hover:border-[#FFE600]/65`}
                >
                  <div
                    className={`font-display text-xs font-bold uppercase tracking-[0.18em] flex items-center gap-1.5 ${rankColor}`}
                  >
                    {isFirst && <Crown className="w-4 h-4" />}
                    <span>#{player.rank}</span>
                  </div>

                  <Avatar
                    name={getProfileGamePseudo(player.profile, selectedGame) || player.profile.pseudo}
                    src={player.profile.avatar_url}
                    size={isFirst ? 'lg' : 'md'}
                  />

                  <div className="min-w-0 w-full">
                    <div className="font-display text-base sm:text-lg font-bold uppercase text-white truncate group-hover:text-[#FFE600] transition-colors">
                      {getProfileGamePseudo(player.profile, selectedGame) || player.profile.pseudo}
                    </div>
                    <div className="text-xs sm:text-sm text-[#B8C4E0] mt-1 font-mono-num">
                      <span className="text-[#FFE600] font-bold">
                        {player.points} {t.common.pts}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {player.titles} {titleLabel}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {player.wins} {t.common.winsShort}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 3 DERNIÈRES ACTUALITÉS EFOOTBALL */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold uppercase tracking-wider text-white">
              {t.home.newsTitle} · <span className="text-[#FFE600]">{t.games.short[selectedGame]}</span>
            </h2>
            <p className="text-sm text-[#94A3B8] mt-1">{t.home.newsSubtitle}</p>
          </div>

          <button
            type="button"
            onClick={onViewNews}
            className="min-h-[44px] px-4 rounded-full border border-white/10 hover:border-[#FFE600]/45 text-xs sm:text-sm font-semibold text-[#CBD5E1] hover:text-[#FFE600] transition-colors whitespace-nowrap shrink-0"
          >
            {t.home.allNews}
          </button>
        </div>

        {loadingNews ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 rounded-2xl hud-card animate-pulse" />
            ))}
          </div>
        ) : top3News.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
            <Newspaper className="w-7 h-7 text-[#FFE600] mx-auto mb-2" />
            {t.home.noNewsYet}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {top3News.map((item) => {
              const title = cleanNewsText(lang === 'en' ? item.title_en : item.title_fr);
              const summary = cleanNewsText(lang === 'en' ? item.summary_en : item.summary_fr);
              const safeUrl = sanitizeExternalHttpUrl(item.source_url);
              const photoSrc = sanitizeExternalHttpUrl(item.image_url) || efootFuturisticArena;
              const catLabel = t.news.categories[item.category];

              return (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[#070D26]/75 border border-white/[0.1] hover:border-[#FFE600]/45 overflow-hidden flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="relative aspect-[16/9] w-full bg-[#050B24] overflow-hidden">
                      <img
                        src={photoSrc}
                        alt={title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.dataset.fallbackApplied) return;
                          e.currentTarget.dataset.fallbackApplied = '1';
                          e.currentTarget.src = efootFuturisticArena;
                        }}
                        className="w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#070D26] via-transparent to-transparent" />
                    </div>

                    <div className="p-5 pb-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#FFE600] uppercase tracking-wider">
                          {catLabel}
                        </span>
                        <time className="text-[#94A3B8] font-mono-num">
                          {formatCalendarDate(item.published_at, lang)}
                        </time>
                      </div>

                      <h3 className="font-display text-sm sm:text-base font-bold text-white leading-snug line-clamp-2">
                        {title}
                      </h3>

                      <p className="text-xs sm:text-sm text-[#CBD5E1] line-clamp-3 leading-relaxed">
                        {summary}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[#FFE600] hover:underline inline-flex items-center gap-1"
                      >
                        <span>{t.home.readSource}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={onViewNews}
                        className="text-xs font-semibold text-[#FFE600] hover:underline"
                      >
                        {t.home.allNews}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* COMMUNAUTÉ & CONTACTS WHATSAPP */}
      <section className="rounded-3xl bg-gradient-to-br from-[#08222B]/85 via-[#0B163B]/90 to-[#0E1338]/90 border border-[#25D366]/35 p-6 sm:p-8 shadow-[0_16px_48px_-20px_rgba(37,211,102,0.3)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] font-display font-bold uppercase tracking-[0.18em] text-[#4ADE80]">
              <MessageCircle className="w-4 h-4" />
              <span>WHATSAPP COMMUNITY</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-white">
              {t.home.whatsappTitle}
            </h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              {t.home.whatsappSubtitle}
            </p>
            <p className="text-xs text-[#94A3B8]">{t.home.whatsappNote}</p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <a
              href={COMMUNITY_CONFIG.whatsappCommunityUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-dynamic min-h-[48px] px-6 rounded-full bg-[#25D366] hover:bg-[#22C35E] text-[#041E10] font-bold text-sm inline-flex items-center justify-center gap-2 shadow-[0_0_24px_-4px_rgba(37,211,102,0.55)] whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{t.home.whatsappGroupBtn}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <a
              href={COMMUNITY_CONFIG.whatsappAdminHref}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-dynamic min-h-[48px] px-6 rounded-full bg-[#091538]/90 hover:bg-[#112152] border border-[#25D366]/45 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 text-[#4ADE80]" />
              <span>{t.home.whatsappAdminBtn}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#4ADE80]" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
