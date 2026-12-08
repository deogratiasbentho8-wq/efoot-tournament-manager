import { useMemo, useState } from 'react';
import { ChevronRight, Search, Trophy, Users } from 'lucide-react';
import { PODIUM_POINTS, type GlobalPlayerStats } from '../lib/leaderboard';
import { Avatar } from './ui/Avatar';

interface PlayersDirectoryViewProps {
  playersStats: GlobalPlayerStats[];
  loading: boolean;
  onSelectProfile: (userId: string) => void;
}

type PlayersSubTab = 'leaderboard' | 'directory';

export function PlayersDirectoryView({
  playersStats,
  loading,
  onSelectProfile,
}: PlayersDirectoryViewProps) {
  const [query, setQuery] = useState('');
  const [subTab, setSubTab] = useState<PlayersSubTab>('leaderboard');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base =
      subTab === 'directory'
        ? [...playersStats].sort((a, b) => a.profile.pseudo.localeCompare(b.profile.pseudo))
        : playersStats;
    if (!q) return base;
    return base.filter((item) => item.profile.pseudo.toLowerCase().includes(q));
  }, [playersStats, query, subTab]);

  return (
    <div className="space-y-5 animate-enter">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase">
          Joueurs & Classement général
        </h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
          Barème tournoi terminé : Champion {PODIUM_POINTS.FIRST} pts · Finaliste{' '}
          {PODIUM_POINTS.SECOND} pts · 3e place {PODIUM_POINTS.THIRD} pts
        </p>
      </div>

      {/* Barre de recherche par pseudo */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un joueur par pseudo eFootball..."
          aria-label="Rechercher un joueur par pseudo"
          className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[#08133A]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
        />
      </div>

      {/* Onglets Classement général / Annuaire */}
      <div className="grid grid-cols-2 sm:inline-grid gap-1 p-1 hud-card rounded-xl">
        <button
          type="button"
          onClick={() => setSubTab('leaderboard')}
          className={`min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            subTab === 'leaderboard'
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Classement général</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('directory')}
          className={`min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            subTab === 'directory'
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Annuaire ({playersStats.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-2xl hud-card animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
          {query.trim()
            ? `Aucun joueur trouvé pour « ${query} ».`
            : 'Aucun joueur enregistré pour le moment.'}
        </div>
      ) : subTab === 'leaderboard' ? (
        <div className="hud-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#050B24]/60 text-[11px] font-semibold text-[#94A3B8]">
                  <th className="py-3 pl-4 pr-2 w-12 text-center">#</th>
                  <th className="py-3 px-2">Joueur</th>
                  <th className="py-3 px-2 text-center w-20">Tournois</th>
                  <th className="py-3 px-2 text-center w-20">Victoires</th>
                  <th className="py-3 px-2 text-center w-16">Titres</th>
                  <th className="py-3 pl-2 pr-4 text-right w-24 text-white">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((item) => {
                  const isTop3 = item.rank <= 3 && item.points > 0;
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
                              ? 'bg-[#FBBF24]/20 text-[#FBBF24] border border-[#FBBF24]/40'
                              : item.rank === 2 && isTop3
                              ? 'bg-white/15 text-white border border-white/25'
                              : item.rank === 3 && isTop3
                              ? 'bg-[#CD7F32]/20 text-[#E59866] border border-[#CD7F32]/40'
                              : 'text-[#A1A1AA]'
                          }`}
                        >
                          {item.rank}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={item.profile.pseudo}
                            src={item.profile.avatar_url}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {item.profile.pseudo}
                            </div>
                            {item.profile.is_banned && (
                              <div className="text-[11px] text-[#F87171]">Compte suspendu</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center font-mono-num text-xs text-[#D4D4D8]">
                        {item.tournamentsPlayed}
                      </td>
                      <td className="py-3 px-2 text-center font-mono-num text-xs text-[#D4D4D8]">
                        {item.wins}
                      </td>
                      <td className="py-3 px-2 text-center font-mono-num text-xs font-bold text-[#FBBF24]">
                        {item.titles}
                      </td>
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
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((item) => (
            <button
              key={item.profile.id}
              type="button"
              onClick={() => onSelectProfile(item.profile.id)}
              className="w-full text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 flex items-center justify-between gap-3 min-h-[76px] transition-all"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={item.profile.pseudo} src={item.profile.avatar_url} size="md" />
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-bold text-white truncate">
                    {item.profile.pseudo}
                  </div>
                  <div className="text-xs text-[#B8C4E0] truncate">
                    <span className="font-mono-num">{item.tournamentsPlayed}</span> tournois ·{' '}
                    <span className="font-mono-num">{item.wins}</span> victoires ·{' '}
                    <span className="font-mono-num text-[#FFE600] font-semibold">{item.points} pts</span>
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#94A3B8] shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
