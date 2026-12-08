import { useMemo, useState } from 'react';
import { ChevronRight, Plus, Trophy } from 'lucide-react';
import { formatTournamentStatus, formatTournamentType } from '../lib/formatters';
import type { Tournament } from '../types/database';
import messiNeymarWide from '../assets/images/efootball_messi_neymar_wide_1796681353433.jpg';

interface HomeViewProps {
  tournaments: Tournament[];
  loading: boolean;
  error: string | null;
  onSelectTournament: (tournamentId: string) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
}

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
    <div className="space-y-6 animate-enter">
      {/* Bannière épurée façon écran d'accueil officiel eFootball */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.12] bg-[#08133A]/70 min-h-[196px] sm:min-h-[228px] flex items-end">
        {!heroImgFailed && (
          <img
            src={messiNeymarWide}
            alt="Messi et Neymar dans l'arène eFootball"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-top opacity-80 arena-hero-pan"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#050B24] via-[#050B24]/55 to-transparent"
        />

        {/* Séquence tactique animée (action de jeu en mouvement) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 360 150"
          className="pointer-events-none select-none absolute right-3 top-3 w-48 sm:w-64 h-auto opacity-75"
        >
          <defs>
            <path
              id="heroGoalPlay"
              d="M 28 118 Q 105 62 178 78 T 318 38"
              fill="none"
            />
          </defs>
          {/* Demi-terrain stylisé */}
          <g stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none">
            <rect x="215" y="14" width="130" height="72" rx="4" />
            <rect x="285" y="28" width="60" height="44" rx="2" />
            <path d="M 215 36 A 26 26 0 0 0 215 64" />
          </g>
          {/* Trajectoire de passe animée */}
          <use
            href="#heroGoalPlay"
            stroke="#FFE600"
            strokeOpacity="0.65"
            strokeWidth="2"
            strokeDasharray="6 8"
            className="pitch-pass-flow"
          />
          {/* Relais joueurs en mouvement */}
          <circle cx="178" cy="78" r="5" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1.4" className="tactical-node-drift" />
          <circle cx="318" cy="38" r="7" fill="none" stroke="#FFE600" strokeOpacity="0.7" strokeWidth="1.4" className="tactical-node-drift-alt" />
          {/* Ballon en déplacement continu */}
          <g className="ball-motion-group">
            <animateMotion dur="4.2s" repeatCount="indefinite" rotate="auto">
              <mpath href="#heroGoalPlay" />
            </animateMotion>
            <circle r="8.5" fill="rgba(255,230,0,0.28)" />
            <circle r="5" fill="#FFFFFF" stroke="#050B24" strokeWidth="1.2" />
            <polygon points="0,-2.4 2.2,-0.7 1.4,2 -1.4,2 -2.2,-0.7" fill="#050B24" />
          </g>
        </svg>

        <div className="relative z-10 w-full p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase">
              Tournois eFootball
            </h1>
            <p className="text-sm text-[#CBD5E1] mt-1">
              <span className="font-mono-num text-[#FFE600] font-semibold">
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
            className="min-h-[48px] px-5 rounded-xl hud-btn-primary active:scale-[0.98] text-[#050B24] font-bold text-sm flex items-center justify-center gap-2 transition-transform whitespace-nowrap shrink-0"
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
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          En cours ({ongoingTournaments.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('finished')}
          className={`min-h-[48px] px-5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            filter === 'finished'
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          Terminés ({finishedTournaments.length})
        </button>
      </div>

      {error && (
        <div className="hud-card rounded-2xl p-4 border-[#EF4444]/40 flex items-center justify-between gap-3">
          <p className="text-sm text-[#FCA5A5]">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium shrink-0"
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
          <div className="w-12 h-12 rounded-2xl bg-[#050B24]/80 border border-white/10 text-[#FFE600] flex items-center justify-center mx-auto mb-3 tactical-node-drift">
            <Trophy className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white">
            {filter === 'ongoing' ? 'Aucun tournoi en cours' : 'Aucun tournoi terminé'}
          </h2>
          <p className="text-sm text-[#B8C4E0] mt-1 max-w-sm mx-auto">
            {filter === 'ongoing'
              ? 'Créez votre premier tournoi entre amis et invitez les participants.'
              : 'Les compétitions clôturées apparaîtront ici avec leur palmarès.'}
          </p>
          {filter === 'ongoing' && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-5 min-h-[48px] px-5 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold inline-flex items-center gap-2 transition-transform"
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
              className="w-full min-h-[82px] text-left hud-card hover:border-[#FFE600]/45 hover:-translate-y-0.5 active:scale-[0.99] rounded-2xl p-4 sm:p-5 transition-all duration-200 flex items-center justify-between gap-4 group"
            >
              <div className="min-w-0 flex-1">
                <h2 className="text-base sm:text-lg font-bold text-white truncate group-hover:text-[#FFE600] transition-colors tracking-wide">
                  {t.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#B8C4E0] mt-1">
                  <span>{formatTournamentType(t.format)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{t.max_players} joueurs max</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      t.status === 'ongoing'
                        ? 'text-[#34D399] font-medium'
                        : t.status === 'draft'
                        ? 'text-[#FFE600] font-medium'
                        : 'text-[#94A3B8]'
                    }
                  >
                    {formatTournamentStatus(t.status)}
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
