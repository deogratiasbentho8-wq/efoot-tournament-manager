import { Trophy } from 'lucide-react';
import { formatBracketMatchDisplayStatus, getKnockoutRoundLabel } from '../lib/formatters';
import type { Match, Player } from '../types/database';

interface BracketViewProps {
  matches: Match[];
  playersMap: Map<string, Player>;
  onSelectMatch: (match: Match) => void;
}

function getWinnerId(m: Match): string | null {
  if (m.status !== 'finished') return null;
  if (m.player1_id && !m.player2_id) return m.player1_id;
  if (m.player2_id && !m.player1_id) return m.player2_id;
  if (m.score1 === null || m.score2 === null) return null;
  if (m.score1 > m.score2) return m.player1_id;
  if (m.score2 > m.score1) return m.player2_id;
  if (m.penalties1 !== null && m.penalties2 !== null) {
    if (m.penalties1 > m.penalties2) return m.player1_id;
    if (m.penalties2 > m.penalties1) return m.player2_id;
  }
  return null;
}

export function BracketView({ matches, playersMap, onSelectMatch }: BracketViewProps) {
  const koMatches = matches
    .filter((m) => !m.group_label)
    .sort((a, b) => a.round - b.round || a.match_order - b.match_order);

  if (koMatches.length === 0) {
    return (
      <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
        Aucun tableau à élimination directe pour ce format.
      </div>
    );
  }

  const rounds = Array.from(new Set(koMatches.map((m) => m.round))).sort((a, b) => a - b);
  const maxRound = rounds[rounds.length - 1];

  return (
    <div className="animate-enter">
      <div className="bracket-scroll overflow-x-auto pb-4">
        <div className="inline-flex gap-6 min-w-full items-stretch">
          {rounds.map((roundNum, rIdx) => {
            const roundMatches = koMatches.filter((m) => m.round === roundNum);
            const fromEnd = maxRound - roundNum;
            const title = getKnockoutRoundLabel(fromEnd);
            const isFinal = fromEnd === 0;

            return (
              <div key={roundNum} className="flex flex-col w-64 shrink-0">
                <div className="flex items-center justify-between px-1 mb-3">
                  <h3 className="text-xs font-display font-bold uppercase tracking-wider text-[#E2E8F0] flex items-center gap-1.5">
                    {isFinal && <Trophy className="w-3.5 h-3.5 text-[#FFE600]" />}
                    <span>{title}</span>
                  </h3>
                  <span className="font-mono-num text-[11px] text-[#71717A]">
                    {roundMatches.length} match{roundMatches.length > 1 ? 's' : ''}
                  </span>
                </div>

                <div
                  className="flex-1 flex flex-col justify-around gap-4"
                  style={{
                    minHeight: `${Math.max(
                      220,
                      koMatches.filter((m) => m.round === rounds[0]).length * 124
                    )}px`,
                  }}
                >
                  {roundMatches.map((m) => {
                    const p1 = m.player1_id ? playersMap.get(m.player1_id) : undefined;
                    const p2 = m.player2_id ? playersMap.get(m.player2_id) : undefined;
                    const winnerId = getWinnerId(m);
                    const isBye =
                      m.status === 'finished' &&
                      ((m.player1_id && !m.player2_id) || (!m.player1_id && m.player2_id));
                    const statusInfo = formatBracketMatchDisplayStatus(m);

                    return (
                      <div key={m.id} className="relative flex items-center">
                        <button
                          type="button"
                          onClick={() => onSelectMatch(m)}
                          className={`w-full text-left hud-card rounded-2xl transition-all overflow-hidden min-h-[108px] ${
                            m.status === 'disputed'
                              ? 'border-[#DC2626]/60 hover:border-[#DC2626]'
                              : m.status === 'pending_confirmation'
                              ? 'border-[#FBBF24]/50 hover:border-[#FBBF24]'
                              : 'hover:border-[#FFE600]/50'
                          }`}
                        >
                          {/* En-tête statut du match */}
                          <div className="px-3.5 py-1.5 bg-[#050B24]/70 border-b border-white/[0.08] flex items-center justify-between gap-2">
                            <span
                              className={`text-[10px] font-semibold truncate ${
                                statusInfo.tone === 'finished'
                                  ? 'text-[#34D399]'
                                  : statusInfo.tone === 'disputed'
                                  ? 'text-[#F87171]'
                                  : statusInfo.tone === 'pending'
                                  ? 'text-[#FBBF24]'
                                  : statusInfo.tone === 'ready'
                                  ? 'text-white'
                                  : 'text-[#94A3B8]'
                              }`}
                            >
                              {isBye ? 'Terminé · Exempt' : statusInfo.label}
                            </span>
                            <span className="text-[10px] text-[#94A3B8]">Ouvrir</span>
                          </div>

                          {/* Ligne joueur 1 */}
                          <div
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/[0.06] ${
                              winnerId && winnerId === m.player1_id ? 'bg-[#FFE600]/12' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-semibold truncate ${
                                  winnerId === m.player1_id
                                    ? 'text-[#FFE600]'
                                    : p1
                                    ? 'text-white'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {p1?.pseudo ?? 'À déterminer'}
                              </div>
                              {p1 && (
                                <div className="text-[10px] text-[#94A3B8] truncate">
                                  {p1.team_name}
                                </div>
                              )}
                            </div>
                            <div className="font-mono-num text-sm font-bold text-white shrink-0">
                              {m.score1 !== null ? m.score1 : '—'}
                              {m.penalties1 !== null && (
                                <span className="text-[10px] text-[#FFE600] ml-0.5">
                                  ({m.penalties1})
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Ligne joueur 2 */}
                          <div
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                              winnerId && winnerId === m.player2_id ? 'bg-[#FFE600]/12' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-semibold truncate ${
                                  winnerId === m.player2_id
                                    ? 'text-[#FFE600]'
                                    : p2
                                    ? 'text-white'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {isBye ? 'Exempt (Bye)' : p2?.pseudo ?? 'À déterminer'}
                              </div>
                              {p2 && (
                                <div className="text-[10px] text-[#94A3B8] truncate">
                                  {p2.team_name}
                                </div>
                              )}
                            </div>
                            <div className="font-mono-num text-sm font-bold text-white shrink-0">
                              {isBye ? '' : m.score2 !== null ? m.score2 : '—'}
                              {m.penalties2 !== null && (
                                <span className="text-[10px] text-[#FFE600] ml-0.5">
                                  ({m.penalties2})
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        {rIdx < rounds.length - 1 && (
                          <div
                            aria-hidden="true"
                            className={`w-6 h-[2px] shrink-0 ${
                              winnerId ? 'bg-[#FFE600]/55' : 'bg-white/15'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
