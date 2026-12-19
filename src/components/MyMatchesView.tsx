import { AlertTriangle, Calendar, CheckCircle2, Clock, Hourglass } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { formatMatchStatus, formatRemainingTime } from '../lib/formatters';
import { getGameBadgeClass, getGameShortLabel, getRecordGame } from '../lib/games';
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
  const { lang, t } = useTranslation();

  if (!userId) {
    return (
      <div className="hud-card rounded-2xl p-8 text-center animate-enter">
        <Calendar className="w-10 h-10 text-[#FFE600] mx-auto mb-3" />
        <h1 className="text-xl font-bold text-white">{t.myMatches.guestTitle}</h1>
        <p className="text-sm text-[#B8C4E0] mt-1 max-w-sm mx-auto">
          {t.myMatches.guestSubtitle}
        </p>
        <button
          type="button"
          onClick={onGoToProfile}
          className="mt-5 min-h-[48px] px-6 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold transition-colors"
        >
          {t.myMatches.signInBtn}
        </button>
      </div>
    );
  }

  const actionable = items.filter(
    (i) => i.match.status !== 'finished' && i.match.status !== 'cancelled'
  );
  const completed = items.filter(
    (i) => i.match.status === 'finished' || i.match.status === 'cancelled'
  );

  return (
    <div className="space-y-6 animate-enter">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight uppercase">
          {t.myMatches.title}
        </h1>
        <p className="text-sm text-[#B8C4E0] mt-0.5">
          {actionable.length}{' '}
          {actionable.length > 1
            ? t.myMatches.pendingCountPlural
            : t.myMatches.pendingCountSingular}{' '}
          · {completed.length}{' '}
          {completed.length > 1
            ? t.myMatches.completedCountPlural
            : t.myMatches.completedCountSingular}
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl hud-card animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="hud-card rounded-2xl p-8 text-center">
          <Calendar className="w-10 h-10 text-[#94A3B8] mx-auto mb-3" />
          <h2 className="text-base font-bold text-white">{t.myMatches.emptyTitle}</h2>
          <p className="text-sm text-[#B8C4E0] mt-1 max-w-sm mx-auto">
            {t.myMatches.emptySubtitle}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {actionable.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#D4D4D8]">
                {t.myMatches.actionableTitle}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {actionable.map((item) => {
                  const needsMyDeclaration =
                    item.match.status === 'pending_confirmation' &&
                    item.match.submitted_by !== userId;
                  const hasExtRequest =
                    item.match.extension_status === 'pending' &&
                    item.match.extension_requested_by !== userId;
                  const hasCancelRequest =
                    item.match.cancel_status === 'pending' &&
                    item.match.cancel_requested_by !== userId;
                  const deadlineInfo = formatRemainingTime(
                    item.match.deadline_at,
                    Date.now(),
                    lang
                  );

                  return (
                    <button
                      key={item.match.id}
                      type="button"
                      onClick={() => onSelectMatch(item)}
                      className="w-full text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 transition-all min-h-[96px] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[#B8C4E0]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                              getRecordGame(item.tournament)
                            )}`}
                          >
                            {getGameShortLabel(getRecordGame(item.tournament))}
                          </span>
                          <span className="truncate font-medium text-[#E2E8F0]">
                            {item.tournament.name}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 flex items-center gap-1 font-medium ${
                            item.match.status === 'disputed'
                              ? 'text-[#F87171]'
                              : needsMyDeclaration || hasExtRequest || hasCancelRequest
                              ? 'text-[#FFE600]'
                              : 'text-[#FBBF24]'
                          }`}
                        >
                          {item.match.status === 'disputed' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {hasExtRequest
                            ? t.myMatches.extRequestBadge
                            : hasCancelRequest
                            ? t.myMatches.cancelRequestBadge
                            : needsMyDeclaration
                            ? t.myMatches.declareScoreBadge
                            : formatMatchStatus(item.match.status, lang)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <Avatar
                            name={item.player1?.pseudo ?? t.common.tbd}
                            src={item.player1?.photo_url}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {item.player1?.pseudo ?? t.common.tbd}
                            </div>
                            <div className="text-xs text-[#71717A] truncate">
                              {item.player1?.team_name ?? '—'}
                            </div>
                          </div>
                        </div>

                        <div className="hud-score-box px-3 py-1 rounded-xl font-mono-num text-base font-bold text-white shrink-0">
                          {item.match.score1 !== null && item.match.score2 !== null
                            ? `${item.match.score1} - ${item.match.score2}`
                            : t.common.vs}
                        </div>

                        <div className="flex items-center justify-end gap-2.5 min-w-0 flex-1 text-right">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {item.player2?.pseudo ?? t.common.tbd}
                            </div>
                            <div className="text-xs text-[#71717A] truncate">
                              {item.player2?.team_name ?? '—'}
                            </div>
                          </div>
                          <Avatar
                            name={item.player2?.pseudo ?? t.common.tbd}
                            src={item.player2?.photo_url}
                            size="sm"
                          />
                        </div>
                      </div>

                      {item.match.deadline_at && (
                        <div
                          className={`flex items-center gap-1.5 text-[11px] ${
                            deadlineInfo.expired
                              ? 'text-[#FCA5A5]'
                              : deadlineInfo.urgent
                              ? 'text-[#FBBF24]'
                              : 'text-[#A1A1AA]'
                          }`}
                        >
                          <Hourglass className="w-3 h-3 shrink-0" />
                          <span>{deadlineInfo.label}</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {completed.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#D4D4D8] uppercase tracking-wide">
                {t.myMatches.historyTitle}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {completed.map((item) => (
                  <button
                    key={item.match.id}
                    type="button"
                    onClick={() => onSelectMatch(item)}
                    className="w-full text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 transition-all min-h-[80px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#B8C4E0] mb-2.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                            getRecordGame(item.tournament)
                          )}`}
                        >
                          {getGameShortLabel(getRecordGame(item.tournament))}
                        </span>
                        <span className="truncate">{item.tournament.name}</span>
                      </div>
                      <span
                        className={`flex items-center gap-1 shrink-0 ${
                          item.match.status === 'cancelled'
                            ? 'text-[#94A3B8]'
                            : 'text-[#34D399]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {item.match.status === 'cancelled'
                          ? t.statuses.match.cancelled
                          : item.match.is_forfeit
                          ? t.common.forfeit
                          : t.statuses.match.finished}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-white truncate flex-1">
                        {item.player1?.pseudo ?? '—'}
                      </span>
                      <span className="hud-score-box px-3 py-1 rounded-xl font-mono-num font-bold text-white shrink-0">
                        {item.match.status === 'cancelled'
                          ? '—'
                          : `${item.match.score1} - ${item.match.score2}${
                              item.match.penalties1 !== null && item.match.penalties2 !== null
                                ? ` (${item.match.penalties1}-${item.match.penalties2})`
                                : ''
                            }`}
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
