import { useMemo, useState } from 'react';
import { ChevronRight, Plus, Trophy } from 'lucide-react';
import { formatTournamentStatus, formatTournamentType } from '../lib/formatters';
import type { Tournament } from '../types/database';

interface HomeViewProps {
  tournaments: Tournament[];
  loading: boolean;
  error: string | null;
  onSelectTournament: (tournamentId: string) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
}

const ARENA_HERO_IMAGE = '/src/assets/images/efoot_futuristic_arena_1796589922023.jpg';

export function HomeView({
  tournaments,
  loading,
  error,
  onSelectTournament,
  onOpenCreate,
  onRefresh,
}: HomeViewProps) {
  const [filter, setFilter] = useState<'ongoing' | 'finished'>('ongoing');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const ongoingTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'ongoing' || t.status === 'draft'),
    [tournaments]
  );

  const finishedTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'finished'),
    [tournaments]
  );

  const visibleList = filter === 'ongoing' ? ongoingTournaments : finishedTournaments;

  return (
    <div className="space-y-5 animate-enter">
      {/* Bannière arène futuriste */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[#14171C] min-h-[188px] sm:min-h-[210px] flex items-end">
        {!heroImgFailed && (
          <img
            src={ARENA_HERO_IMAGE}
            alt="Stade eFootball futuriste illuminé"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#121212] via-[#121212]/70 to-black/25"
        />

        <div className="relative z-10 w-full p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase">
              Tournois eFootball
            </h1>
            <p className="text-sm text-[#D4D4D8] mt-1">
              <span className="font-mono-num text-[#00A651] font-semibold">
                {ongoingTournaments.length}
              </span>{' '}
              en cours ·{' '}
              <span className="font-mono-num text-white font-semibold">
                {finishedTournaments.length}
              </span>{' '}
              terminé{finishedTournaments.length > 1 ? 's' : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenCreate}
            className="min-h-[48px] px-5 rounded-xl hud-btn-primary active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="w-5 h-5" />
            <span>Créer un tournoi</span>
          </button>
        </div>
      </section>

      {/* Onglets de filtre En cours / Terminés */}
      <div className="grid grid-cols-2 sm:inline-grid gap-1 p-1 hud-card rounded-xl">
        <button
          type="button"
          onClick={() => setFilter('ongoing')}
          className={`min-h-[48px] px-5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            filter === 'ongoing'
              ? 'bg-[#00A651] text-white shadow-[0_0_16px_-4px_rgba(0,166,81,0.6)]'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          En cours ({ongoingTournaments.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('finished')}
          className={`min-h-[48px] px-5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            filter === 'finished'
              ? 'bg-[#00A651] text-white shadow-[0_0_16px_-4px_rgba(0,166,81,0.6)]'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Terminés ({finishedTournaments.length})
        </button>
      </div>

      {error && (
        <div className="hud-card rounded-2xl p-4 border-[#DC2626]/40 flex items-center justify-between gap-3">
          <p className="text-sm text-[#FCA5A5]">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[48px] px-4 rounded-xl bg-[#2A2A2E] text-white text-sm font-medium shrink-0"
          >
            Réessayer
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
          <div className="w-12 h-12 rounded-2xl bg-[#101216] border border-white/10 text-[#00A651] flex items-center justify-center mx-auto mb-3">
            <Trophy className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white">
            {filter === 'ongoing' ? 'Aucun tournoi en cours' : 'Aucun tournoi terminé'}
          </h2>
          <p className="text-sm text-[#A1A1AA] mt-1 max-w-sm mx-auto">
            {filter === 'ongoing'
              ? 'Créez votre premier tournoi entre amis et invitez les participants.'
              : 'Les compétitions clôturées apparaîtront ici avec leur palmarès.'}
          </p>
          {filter === 'ongoing' && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-5 min-h-[48px] px-5 rounded-xl hud-btn-primary text-white text-sm font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Créer un tournoi</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleList.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTournament(t.id)}
              className="w-full min-h-[82px] text-left hud-card hover:border-[#00A651]/50 active:scale-[0.99] rounded-2xl p-4 sm:p-5 transition-all flex items-center justify-between gap-4 group"
            >
              <div className="min-w-0 flex-1">
                <h2 className="text-base sm:text-lg font-bold text-white truncate group-hover:text-[#00A651] transition-colors tracking-wide">
                  {t.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#A1A1AA] mt-1">
                  <span>{formatTournamentType(t.format)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{t.max_players} joueurs max</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      t.status === 'ongoing'
                        ? 'text-[#00A651] font-medium'
                        : t.status === 'draft'
                        ? 'text-[#FBBF24] font-medium'
                        : 'text-[#A1A1AA]'
                    }
                  >
                    {formatTournamentStatus(t.status)}
                  </span>
                </div>
              </div>

              <div className="w-10 h-10 rounded-xl bg-[#101216] border border-white/[0.08] group-hover:border-[#00A651]/40 flex items-center justify-center shrink-0 transition-colors">
                <ChevronRight className="w-5 h-5 text-[#71717A] group-hover:text-[#00A651] transition-colors" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
