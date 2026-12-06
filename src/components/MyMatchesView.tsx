import { AlertTriangle, Calendar, CheckCircle2, Clock } from 'lucide-react';
import { formatMatchStatus } from '../lib/formatters';
import type { UserMatchItem } from '../lib/tournamentApi';
import { Avatar } from './ui/Avatar';

interface MyMatchesViewProps {
  userId: string | null;
  items: UserMatchItem[];
  loading: boolean;
  onSelectMatch: (item: UserMatchItem) => void;
  onGoToProfile: () => void;
}

export function MyMatchesView({
  userId,
  items,
  loading,
  onSelectMatch,
  onGoToProfile,
}: MyMatchesViewProps) {
  if (!userId) {
    return (
      <div className="bg-[#1E1E1E] rounded-2xl p-8 text-center border border-white/[0.06] animate-enter">
        <Calendar className="w-10 h-10 text-[#00A651] mx-auto mb-3" />
        <h1 className="text-xl font-bold text-white">Vos matchs eFootball</h1>
        <p className="text-sm text-[#A1A1AA] mt-1 max-w-sm mx-auto">
          Connectez-vous pour consulter vos rencontres à jouer et confirmer les scores saisis par vos adversaires.
        </p>
        <button
          type="button"
          onClick={onGoToProfile}
          className="mt-5 min-h-[48px] px-6 rounded-xl bg-[#00A651] hover:bg-[#009147] text-white text-sm font-semibold transition-colors"
        >
          Se connecter
        </button>
      </div>
    );
  }

  const actionable = items.filter((i) => i.match.status !== 'finished');
  const completed = items.filter((i) => i.match.status === 'finished');

  return (
    <div className="space-y-6 animate-enter">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Mes matchs</h1>
        <p className="text-sm text-[#A1A1AA] mt-0.5">
          {actionable.length} rencontre{actionable.length > 1 ? 's' : ''} en attente · {completed.length} terminée{completed.length > 1 ? 's' : ''}
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-[#1E1E1E] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-[#1E1E1E] rounded-2xl p-8 text-center border border-white/[0.06]">
          <Calendar className="w-10 h-10 text-[#71717A] mx-auto mb-3" />
          <h2 className="text-base font-bold text-white">Aucun match assigné</h2>
          <p className="text-sm text-[#A1A1AA] mt-1 max-w-sm mx-auto">
            Lorsque l’organisateur d’un tournoi associe votre compte à un joueur, vos matchs apparaîtront ici automatiquement.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {actionable.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#D4D4D8]">À jouer ou à valider</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {actionable.map((item) => {
                  const needsMyConfirm =
                    item.match.status === 'pending_confirmation' &&
                    item.match.submitted_by !== userId;
                  return (
                    <button
                      key={item.match.id}
                      type="button"
                      onClick={() => onSelectMatch(item)}
                      className="w-full text-left hud-card hover:border-[#00A651]/45 rounded-2xl p-4 transition-all min-h-[88px]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] mb-3">
                        <span className="truncate font-medium text-[#D4D4D8]">
                          {item.tournament.name}
                        </span>
                        <span
                          className={`shrink-0 flex items-center gap-1 font-medium ${
                            item.match.status === 'disputed'
                              ? 'text-[#F87171]'
                              : needsMyConfirm
                              ? 'text-[#00A651]'
                              : 'text-[#FBBF24]'
                          }`}
                        >
                          {item.match.status === 'disputed' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {needsMyConfirm
                            ? 'Action requise : confirmer'
                            : formatMatchStatus(item.match.status)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <Avatar
                            name={item.player1?.pseudo ?? 'À déterminer'}
                            src={item.player1?.photo_url}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {item.player1?.pseudo ?? 'À déterminer'}
                            </div>
                            <div className="text-xs text-[#71717A] truncate">
                              {item.player1?.team_name ?? '—'}
                            </div>
                          </div>
                        </div>

                        <div className="hud-score-box px-3 py-1 rounded-xl font-mono-num text-base font-bold text-white shrink-0">
                          {item.match.score1 !== null && item.match.score2 !== null
                            ? `${item.match.score1} - ${item.match.score2}`
                            : 'VS'}
                        </div>

                        <div className="flex items-center justify-end gap-2.5 min-w-0 flex-1 text-right">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {item.player2?.pseudo ?? 'À déterminer'}
                            </div>
                            <div className="text-xs text-[#71717A] truncate">
                              {item.player2?.team_name ?? '—'}
                            </div>
                          </div>
                          <Avatar
                            name={item.player2?.pseudo ?? 'À déterminer'}
                            src={item.player2?.photo_url}
                            size="sm"
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {completed.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#D4D4D8] uppercase tracking-wide">
                Historique
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {completed.map((item) => (
                  <button
                    key={item.match.id}
                    type="button"
                    onClick={() => onSelectMatch(item)}
                    className="w-full text-left hud-card hover:border-[#00A651]/45 rounded-2xl p-4 transition-all min-h-[80px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] mb-2.5">
                      <span className="truncate">{item.tournament.name}</span>
                      <span className="text-[#00A651] flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Terminé
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-white truncate flex-1">
                        {item.player1?.pseudo ?? '—'}
                      </span>
                      <span className="hud-score-box px-3 py-1 rounded-xl font-mono-num font-bold text-white shrink-0">
                        {item.match.score1} - {item.match.score2}
                        {item.match.penalties1 !== null && item.match.penalties2 !== null
                          ? ` (${item.match.penalties1}-${item.match.penalties2})`
                          : ''}
                      </span>
                      <span className="font-semibold text-white truncate flex-1 text-right">
                        {item.player2?.pseudo ?? '—'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
