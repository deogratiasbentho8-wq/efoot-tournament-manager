import { ArrowLeft, Award, ChevronRight, Medal, ShieldAlert, Trophy, Users } from 'lucide-react';
import { formatTournamentStatus, formatTournamentType } from '../lib/formatters';
import type { GlobalPlayerStats } from '../lib/leaderboard';
import { Avatar } from './ui/Avatar';

interface PublicProfileViewProps {
  stats: GlobalPlayerStats;
  onBack: () => void;
  onOpenTournament: (tournamentId: string) => void;
}

export function PublicProfileView({
  stats,
  onBack,
  onOpenTournament,
}: PublicProfileViewProps) {
  const { profile, history } = stats;
  const winRate =
    stats.matchesPlayed > 0
      ? Math.round((stats.wins / stats.matchesPlayed) * 100)
      : 0;

  return (
    <div className="space-y-5 animate-enter">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#D4D4D8] hover:text-white pr-3"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Retour</span>
      </button>

      {/* En-tête profil public */}
      <div className="hud-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar name={profile.pseudo} src={profile.avatar_url} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-white truncate uppercase tracking-wide">
                {profile.pseudo}
              </h1>
              {profile.is_banned && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F87171]">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Compte suspendu</span>
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#B8C4E0] mt-0.5">
              Rang général :{' '}
              <span className="font-mono-num text-white font-semibold">#{stats.rank}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono-num text-[#FFE600] font-semibold">
                {stats.points} pts
              </span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono-num">{stats.referralsCount}</span> joueur
              {stats.referralsCount > 1 ? 's' : ''} parrainé
              {stats.referralsCount > 1 ? 's' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs sm:text-sm shrink-0">
          <div className="flex items-center gap-1.5 text-[#FBBF24] font-semibold">
            <Trophy className="w-4 h-4" />
            <span className="font-mono-num">{stats.titles}</span>
            <span>titre{stats.titles > 1 ? 's' : ''}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[#D4D4D8]">
            <Medal className="w-4 h-4 text-[#A1A1AA]" />
            <span className="font-mono-num">{stats.runnerUps + stats.thirds}</span>
            <span>podium{stats.runnerUps + stats.thirds > 1 ? 's' : ''}</span>
          </div>
        </div>
      </div>

      {/* Statistiques principales */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#A1A1AA]">Tournois joués</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {stats.tournamentsPlayed}
          </div>
        </div>
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">Victoires</div>
          <div className="font-mono-num text-2xl font-bold text-[#34D399] mt-1">
            {stats.wins}
          </div>
          <div className="text-[11px] text-[#94A3B8] font-mono-num">
            sur {stats.matchesPlayed} matchs ({winRate}%)
          </div>
        </div>
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">Titres (1er)</div>
          <div className="font-mono-num text-2xl font-bold text-[#FFE600] mt-1">
            {stats.titles}
          </div>
        </div>
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">Points général</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">{stats.points}</div>
        </div>
        <div className="hud-card rounded-2xl p-4 col-span-2 sm:col-span-1">
          <div className="text-xs text-[#B8C4E0] flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#FFE600]" />
            <span>Parrainages</span>
          </div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {stats.referralsCount}
          </div>
        </div>
      </div>

      {/* Historique des tournois */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
          <Award className="w-4 h-4 text-[#FFE600]" />
          <span>Historique des tournois</span>
        </h2>

        {history.length === 0 ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
            Aucun tournoi disputé pour le moment.
          </div>
        ) : (
          <div className="hud-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {history.map((item) => (
              <button
                key={`${item.tournament.id}-${item.player.id}`}
                type="button"
                onClick={() => onOpenTournament(item.tournament.id)}
                className="w-full text-left px-4 sm:px-5 py-3.5 min-h-[72px] hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm sm:text-base font-bold text-white truncate">
                    {item.tournament.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A1A1AA] mt-0.5">
                    <span>{item.player.team_name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTournamentType(item.tournament.format)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTournamentStatus(item.tournament.status)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {item.wins}V {item.draws}N {item.losses}D
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {item.placement === 1 && (
                    <span className="text-xs font-bold text-[#FBBF24]">
                      Champion · +{item.pointsEarned} pts
                    </span>
                  )}
                  {item.placement === 2 && (
                    <span className="text-xs font-bold text-[#D4D4D8]">
                      Finaliste · +{item.pointsEarned} pts
                    </span>
                  )}
                  {item.placement === 3 && (
                    <span className="text-xs font-bold text-[#CD7F32]">
                      3e place · +{item.pointsEarned} pts
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#71717A]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
