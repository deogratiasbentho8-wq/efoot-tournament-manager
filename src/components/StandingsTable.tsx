import { interpolate, useTranslation } from '../contexts/LanguageContext';
import { getPlayerForm } from '../lib/formatters';
import type { Match, StandingRow, TournamentFormat } from '../types/database';
import { Avatar } from './ui/Avatar';
import { FormPills } from './ui/FormPills';

interface StandingsTableProps {
  format: TournamentFormat;
  standings: StandingRow[];
  matches: Match[];
  onSelectPlayer: (playerId: string) => void;
}

export function StandingsTable({
  format,
  standings,
  matches,
  onSelectPlayer,
}: StandingsTableProps) {
  const { t } = useTranslation();

  if (standings.length === 0) {
    return (
      <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
        {t.matches.noStandingsYet}
      </div>
    );
  }

  const generalKey = '__general__';
  const groups = new Map<string, StandingRow[]>();
  standings.forEach((row) => {
    const key = format === 'groups_knockout' ? row.group_label || generalKey : generalKey;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  });

  const groupKeys = Array.from(groups.keys()).sort();

  return (
    <div className="space-y-5 animate-enter">
      {groupKeys.map((key) => {
        const rows = groups.get(key) ?? [];
        const groupMatches =
          format === 'groups_knockout' && key !== generalKey
            ? matches.filter((m) => m.group_label === key)
            : matches;

        return (
          <div key={key} className="hud-card rounded-2xl overflow-hidden">
            {format === 'groups_knockout' && key !== generalKey && (
              <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
                <h3 className="text-sm font-display font-bold uppercase tracking-wider text-white">
                  {interpolate(t.statuses.rounds.group, { g: key })}
                </h3>
                <span className="text-xs text-[#FFE600] font-medium">
                  {t.matches.top2Qualified}
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#050B24]/60 text-[11px] font-semibold text-[#94A3B8]">
                    <th className="py-3 pl-4 pr-2 w-10 text-center">#</th>
                    <th className="py-3 px-2">{t.matches.table.player}</th>
                    <th className="py-3 px-2 text-center w-10" title={t.matches.table.playedTitle}>
                      {t.common.matchesShort}
                    </th>
                    <th className="py-3 px-2 text-center w-10" title={t.matches.table.wonTitle}>
                      {t.common.winsShort}
                    </th>
                    <th className="py-3 px-2 text-center w-10" title={t.matches.table.drawnTitle}>
                      {t.common.drawsShort}
                    </th>
                    <th className="py-3 px-2 text-center w-10" title={t.matches.table.lostTitle}>
                      {t.common.lossesShort}
                    </th>
                    <th className="py-3 px-2 text-center w-12" title={t.matches.table.gdTitle}>
                      {t.common.goalDiffShort}
                    </th>
                    <th
                      className="py-3 px-2 text-center w-12 text-white"
                      title={t.matches.table.ptsTitle}
                    >
                      {t.common.pts}
                    </th>
                    <th className="py-3 pl-2 pr-4 text-right w-32">{t.matches.table.form}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {rows.map((row, idx) => {
                    const pos = idx + 1;
                    const isQualifiedZone =
                      (format === 'groups_knockout' && pos <= 2) ||
                      (format === 'league' && pos === 1);
                    const form = getPlayerForm(row.player_id, groupMatches, 5);

                    return (
                      <tr
                        key={row.player_id}
                        onClick={() => onSelectPlayer(row.player_id)}
                        className="hover:bg-white/[0.04] cursor-pointer transition-colors"
                      >
                        <td className="py-3 pl-4 pr-2 text-center">
                          <span
                            className={`font-mono-num text-xs font-bold inline-flex items-center justify-center w-6 h-6 rounded-md ${
                              isQualifiedZone
                                ? 'bg-[#FFE600]/20 text-[#FFE600] border border-[#FFE600]/40'
                                : 'text-[#94A3B8]'
                            }`}
                          >
                            {pos}
                          </span>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={row.pseudo} src={row.photo_url} size="sm" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate max-w-[140px] sm:max-w-[200px]">
                                {row.pseudo}
                              </div>
                              <div className="text-xs text-[#71717A] truncate max-w-[140px] sm:max-w-[200px]">
                                {row.team_name}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#D4D4D8]">
                          {row.mj}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#D4D4D8]">
                          {row.g}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#A1A1AA]">
                          {row.n}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-xs text-[#A1A1AA]">
                          {row.p}
                        </td>
                        <td
                          className={`py-3 px-2 text-center font-mono-num text-xs font-medium ${
                            row.db > 0
                              ? 'text-[#34D399]'
                              : row.db < 0
                              ? 'text-[#F87171]'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {row.db > 0 ? `+${row.db}` : row.db}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-sm font-bold text-[#FFE600]">
                          {row.pts}
                        </td>
                        <td className="py-3 pl-2 pr-4">
                          <div className="flex justify-end">
                            <FormPills form={form} compact />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
