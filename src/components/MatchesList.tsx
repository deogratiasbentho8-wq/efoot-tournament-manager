import { AlertTriangle, Camera, CheckCircle2, Clock } from 'lucide-react';
import { formatMatchStatus, getKnockoutRoundLabel } from '../lib/formatters';
import type { Match, Player, TournamentFormat } from '../types/database';
import { Avatar } from './ui/Avatar';

interface MatchesListProps {
  format: TournamentFormat;
  matches: Match[];
  playersMap: Map<string, Player>;
  onSelectMatch: (match: Match) => void;
}

export function MatchesList({
  format,
  matches,
  playersMap,
  onSelectMatch,
}: MatchesListProps) {
  if (matches.length === 0) {
    return (
      <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
        Aucun match généré pour le moment.
      </div>
    );
  }

  const knockoutMatches = matches.filter(
    (m) => format === 'knockout' || (format === 'groups_knockout' && !m.group_label)
  );
  const maxKoRound =
    knockoutMatches.length > 0 ? Math.max(...knockoutMatches.map((m) => m.round)) : 0;

  const sections = new Map<string, Match[]>();

  matches.forEach((m) => {
    let title = '';
    if (format === 'league') {
      title = `Journée ${m.round}`;
    } else if (format === 'groups_knockout' && m.group_label) {
      title = `Groupe ${m.group_label} · Journée ${m.round}`;
    } else {
      const fromEnd = maxKoRound - m.round;
      title = getKnockoutRoundLabel(fromEnd);
    }
    const list = sections.get(title) ?? [];
    list.push(m);
    sections.set(title, list);
  });

  return (
    <div className="space-y-5 animate-enter">
      {Array.from(sections.entries()).map(([sectionTitle, sectionMatches]) => (
        <section key={sectionTitle} className="space-y-2.5">
          <h3 className="text-xs font-display font-bold tracking-wider uppercase text-[#A1A1AA] px-1">
            {sectionTitle}
          </h3>

          <div className="hud-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {sectionMatches.map((m) => {
              const p1 = m.player1_id ? playersMap.get(m.player1_id) : undefined;
              const p2 = m.player2_id ? playersMap.get(m.player2_id) : undefined;
              const isBye =
                m.status === 'finished' &&
                ((m.player1_id && !m.player2_id) || (!m.player1_id && m.player2_id));
              const clickable = !isBye;

              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onSelectMatch(m)}
                  className="group w-full text-left px-4 py-3.5 min-h-[72px] hover:bg-white/[0.04] disabled:hover:bg-transparent disabled:opacity-65 transition-colors flex items-center justify-between gap-3"
                >
                  {/* Joueur 1 */}
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Avatar name={p1?.pseudo ?? '?'} src={p1?.photo_url} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white group-hover:text-[#FFE600] transition-colors truncate">
                        {p1?.pseudo ?? 'À déterminer'}
                      </div>
                      <div className="text-xs text-[#94A3B8] truncate">
                        {p1?.team_name ?? '—'}
                      </div>
                    </div>
                  </div>

                  {/* Scoreboard central encastré */}
                  <div className="flex flex-col items-center justify-center shrink-0 min-w-[92px]">
                    <div className="hud-score-box group-hover:border-[#FFE600]/45 group-hover:scale-105 transition-all duration-200 px-3 py-1 rounded-xl flex items-center gap-1.5">
                      {isBye ? (
                        <span className="text-xs font-medium text-[#B8C4E0]">Bye</span>
                      ) : m.score1 !== null && m.score2 !== null ? (
                        <>
                          <span className="font-mono-num text-base font-bold text-white">
                            {m.score1} - {m.score2}
                          </span>
                          {m.penalties1 !== null && m.penalties2 !== null && (
                            <span className="font-mono-num text-[11px] text-[#FFE600]">
                              ({m.penalties1}-{m.penalties2})
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="font-mono-num text-xs font-semibold text-[#FFE600]/90">
                          VS
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 mt-1 text-[11px]">
                      {m.status === 'finished' ? (
                        <span className="text-[#34D399] flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isBye ? 'Qualifié' : 'Terminé'}</span>
                        </span>
                      ) : m.status === 'pending_confirmation' ? (
                        <span className="text-[#FFE600] flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>À confirmer</span>
                        </span>
                      ) : m.status === 'disputed' ? (
                        <span className="text-[#F87171] flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Litige</span>
                        </span>
                      ) : (
                        <span className="text-[#94A3B8]">{formatMatchStatus(m.status)}</span>
                      )}

                      {m.proof_image_url && (
                        <Camera className="w-3 h-3 text-[#B8C4E0] ml-1" aria-label="Preuve jointe" />
                      )}
                    </div>
                  </div>

                  {/* Joueur 2 */}
                  <div className="flex items-center justify-end gap-2.5 min-w-0 flex-1 text-right">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white group-hover:text-[#FFE600] transition-colors truncate">
                        {isBye ? 'Bye' : p2?.pseudo ?? 'À déterminer'}
                      </div>
                      <div className="text-xs text-[#94A3B8] truncate">
                        {isBye ? 'Qualification auto.' : p2?.team_name ?? '—'}
                      </div>
                    </div>
                    <Avatar
                      name={isBye ? 'BYE' : p2?.pseudo ?? '?'}
                      src={p2?.photo_url}
                      size="sm"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
