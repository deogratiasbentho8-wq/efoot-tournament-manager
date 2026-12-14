import { ArrowLeft } from 'lucide-react';
import { interpolate, useTranslation } from '../contexts/LanguageContext';
import { formatFormLetter, getPlayerForm } from '../lib/formatters';
import type { FormResult, Match, Player } from '../types/database';
import { Avatar } from './ui/Avatar';
import { FormPills } from './ui/FormPills';

interface PlayerDetailViewProps {
  player: Player;
  tournamentName: string;
  matches: Match[];
  playersMap: Map<string, Player>;
  onBack: () => void;
  onSelectMatch: (match: Match) => void;
  onOpenPublicProfile?: () => void;
}

export function PlayerDetailView({
  player,
  tournamentName,
  matches,
  playersMap,
  onBack,
  onSelectMatch,
  onOpenPublicProfile,
}: PlayerDetailViewProps) {
  const { lang, t } = useTranslation();

  const playerMatches = matches.filter(
    (m) =>
      (m.player1_id === player.id || m.player2_id === player.id) &&
      m.player1_id !== null &&
      m.player2_id !== null
  );

  const finished = playerMatches.filter(
    (m) => m.status === 'finished' && m.score1 !== null && m.score2 !== null
  );

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;

  finished.forEach((m) => {
    const isP1 = m.player1_id === player.id;
    const gf = isP1 ? m.score1! : m.score2!;
    const ga = isP1 ? m.score2! : m.score1!;
    goalsFor += gf;
    goalsAgainst += ga;

    if (gf > ga) wins++;
    else if (gf < ga) losses++;
    else if (m.penalties1 !== null && m.penalties2 !== null) {
      const pf = isP1 ? m.penalties1 : m.penalties2;
      const pa = isP1 ? m.penalties2 : m.penalties1;
      if (pf > pa) wins++;
      else if (pf < pa) losses++;
      else draws++;
    } else {
      draws++;
    }
  });

  const diff = goalsFor - goalsAgainst;
  const winRate = finished.length > 0 ? Math.round((wins / finished.length) * 100) : 0;
  const form = getPlayerForm(player.id, matches, 5);

  return (
    <div className="space-y-5 animate-enter">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#D4D4D8] hover:text-white pr-3"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t.matchDetail.backToTournament}</span>
      </button>

      <div className="hud-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar name={player.pseudo} src={player.photo_url} size="lg" />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-white truncate uppercase tracking-wide">
              {player.pseudo}
            </h1>
            <p className="text-sm text-[#A1A1AA] truncate">
              {player.team_name} · {tournamentName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-[#A1A1AA]">{t.players.formColon}</span>
            <FormPills form={form} />
          </div>
          {onOpenPublicProfile && (
            <button
              type="button"
              onClick={onOpenPublicProfile}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-[#FFE600]/50 text-xs font-semibold text-[#FFE600] transition-colors"
            >
              {t.players.viewPublicProfile}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.players.matchesPlayed}</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">{finished.length}</div>
        </div>
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.players.playerStatsRecordLabel}</div>
          <div className="font-mono-num text-xl font-bold text-white mt-1">
            <span className="text-[#34D399]">{wins}</span> / {draws} /{' '}
            <span className="text-[#F87171]">{losses}</span>
          </div>
        </div>
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.players.playerStatsGoalsLabel}</div>
          <div className="font-mono-num text-xl font-bold text-white mt-1">
            {goalsFor} / {goalsAgainst} ({diff > 0 ? `+${diff}` : diff})
          </div>
        </div>
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.players.playerStatsWinRate}</div>
          <div className="font-mono-num text-2xl font-bold text-[#FFE600] mt-1">{winRate}%</div>
        </div>
      </div>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-white uppercase tracking-wide">
          {t.myMatches.historyTitle}
        </h2>

        {playerMatches.length === 0 ? (
          <div className="hud-card rounded-2xl p-6 text-center text-sm text-[#A1A1AA]">
            {t.players.noMatchesForPlayer}
          </div>
        ) : (
          <div className="hud-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {playerMatches.map((m) => {
              const isP1 = m.player1_id === player.id;
              const opponentId = isP1 ? m.player2_id : m.player1_id;
              const opponent = opponentId ? playersMap.get(opponentId) : undefined;
              const gf = isP1 ? m.score1 : m.score2;
              const ga = isP1 ? m.score2 : m.score1;

              let outcome: FormResult | null = null;
              if (m.status === 'finished' && gf !== null && ga !== null) {
                if (gf > ga) outcome = 'V';
                else if (gf < ga) outcome = 'D';
                else if (m.penalties1 !== null && m.penalties2 !== null) {
                  const pf = isP1 ? m.penalties1 : m.penalties2;
                  const pa = isP1 ? m.penalties2 : m.penalties1;
                  outcome = pf > pa ? 'V' : pf < pa ? 'D' : 'N';
                } else outcome = 'N';
              }

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMatch(m)}
                  className="w-full text-left px-4 py-3.5 min-h-[64px] hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={opponent?.pseudo ?? '?'} src={opponent?.photo_url} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        vs {opponent?.pseudo ?? t.players.opponentFallback}
                      </div>
                      <div className="text-xs text-[#71717A] truncate">
                        {m.group_label
                          ? `${interpolate(t.statuses.rounds.group, { g: m.group_label })} · `
                          : ''}
                        {interpolate(t.statuses.rounds.roundShort, { n: m.round })} ·{' '}
                        {opponent?.team_name ?? '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {gf !== null && ga !== null ? (
                      <span className="font-mono-num text-sm font-bold text-white">
                        {gf} - {ga}
                      </span>
                    ) : (
                      <span className="text-xs text-[#71717A]">{t.players.toPlay}</span>
                    )}

                    {outcome && (
                      <span
                        className={`w-6 h-6 rounded-md font-mono-num text-[11px] font-bold flex items-center justify-center ${
                          outcome === 'V'
                            ? 'bg-[#34D399] text-[#050B24]'
                            : outcome === 'D'
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-white/20 text-white'
                        }`}
                      >
                        {formatFormLetter(outcome, lang)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
