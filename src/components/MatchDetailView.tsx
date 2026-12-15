import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Camera,
  Check,
  Clock,
  Edit3,
  Flag,
  Gavel,
  Hourglass,
  Minus,
  Plus,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { hasTournamentAdminAccess } from '../lib/admin';
import {
  formatBracketMatchDisplayStatus,
  formatMatchRoundLabel,
  formatRemainingTime,
  formatTournamentDate,
  formatTournamentType,
  isEliminationMatch,
} from '../lib/formatters';
import {
  adminResolveOrEditMatchScore,
  banUserProfile,
  claimOpponentReady,
  declareMatchForfeit,
  requestMatchAppeal,
  requestMatchCancel,
  requestMatchExtension,
  respondMatchCancel,
  respondMatchExtension,
  submitMatchScore,
  submitPlayerMatchScore,
} from '../lib/tournamentApi';
import type { Match, Player, Profile, Tournament } from '../types/database';
import { ChatPanel } from './ChatPanel';
import { Avatar } from './ui/Avatar';

interface MatchDetailViewProps {
  match: Match;
  tournament: Tournament;
  allMatches: Match[];
  player1: Player | null;
  player2: Player | null;
  currentUserId: string | null;
  currentUserEmail?: string | null;
  currentUserProfile?: Profile | null;
  onBack: () => void;
  onUpdated: () => Promise<void>;
  onSelectPlayer?: (playerId: string) => void;
}

export function MatchDetailView({
  match,
  tournament,
  allMatches,
  player1,
  player2,
  currentUserId,
  currentUserEmail,
  currentUserProfile,
  onBack,
  onUpdated,
  onSelectPlayer,
}: MatchDetailViewProps) {
  const { lang, t } = useTranslation();
  const [score1, setScore1] = useState<number>(match.score1 ?? 0);
  const [score2, setScore2] = useState<number>(match.score2 ?? 0);
  const [pen1, setPen1] = useState<number>(match.penalties1 ?? 0);
  const [pen2, setPen2] = useState<number>(match.penalties2 ?? 0);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [adminEditMode, setAdminEditMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [appealProof, setAppealProof] = useState<File | null>(null);

  const [banTarget, setBanTarget] = useState<{ userId: string; pseudo: string } | null>(null);
  const [banReason, setBanReason] = useState(t.matchDetail.defaultBanReason);

  useEffect(() => {
    setScore1(match.score1 ?? 0);
    setScore2(match.score2 ?? 0);
    setPen1(match.penalties1 ?? 0);
    setPen2(match.penalties2 ?? 0);
    setProofFile(null);
    setAdminEditMode(false);
    setError(null);
    setAppealOpen(false);
    setAppealReason('');
    setAppealProof(null);
    setBanTarget(null);
  }, [match]);

  const isAdmin = hasTournamentAdminAccess(
    currentUserId ? { id: currentUserId, email: currentUserEmail } : null,
    tournament.created_by
  );

  const isP1 = Boolean(currentUserId && player1?.user_id === currentUserId);
  const isP2 = Boolean(currentUserId && player2?.user_id === currentUserId);
  const isParticipant = isP1 || isP2;
  const callerSlot: 'p1' | 'p2' | null = isP1 ? 'p1' : isP2 ? 'p2' : null;
  const isBanned = Boolean(currentUserProfile?.is_banned);

  const bothPlayersReady = Boolean(match.player1_id && match.player2_id);
  const statusInfo = formatBracketMatchDisplayStatus(match, lang);
  const deadlineInfo = formatRemainingTime(match.deadline_at, nowMs, lang);

  const hasCallerSubmitted =
    (callerSlot === 'p1' && Boolean(match.p1_submitted_at)) ||
    (callerSlot === 'p2' && Boolean(match.p2_submitted_at));

  const isElimination = isEliminationMatch(tournament.format, match);
  const isDraw = score1 === score2;
  const needsPenalties = isElimination && isDraw;

  const canPlayerDeclare =
    bothPlayersReady &&
    isParticipant &&
    !isBanned &&
    (match.status === 'scheduled' || match.status === 'pending_confirmation') &&
    !hasCallerSubmitted;

  const canAdminSubmitOrEdit =
    bothPlayersReady &&
    isAdmin &&
    (match.status === 'disputed' ||
      adminEditMode ||
      (match.status === 'scheduled' && !isParticipant) ||
      (match.status === 'pending_confirmation' && !isParticipant));

  const showScoreEditor = canPlayerDeclare || canAdminSubmitOrEdit;

  const appealDeadlineMs = match.admin_decided_at
    ? new Date(match.admin_decided_at).getTime() + 48 * 60 * 60 * 1000
    : 0;
  const canRequestAppeal =
    match.status === 'finished' &&
    isParticipant &&
    !isBanned &&
    !match.appeal_used &&
    Boolean(match.admin_decided_at) &&
    nowMs <= appealDeadlineMs;

  const koMatches = allMatches.filter(
    (m) =>
      tournament.format === 'knockout' ||
      (tournament.format === 'groups_knockout' && !m.group_label)
  );
  const maxKoRound =
    koMatches.length > 0 ? Math.max(...koMatches.map((m) => m.round)) : match.round;

  const roundLabel = formatMatchRoundLabel(
    tournament.format,
    match.round,
    match.group_label,
    maxKoRound,
    lang
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setProofFile(e.target.files?.[0] ?? null);
  };

  const handleSubmitScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    setError(null);
    setActionMsg(null);

    if (score1 < 0 || score2 < 0) {
      setError(t.errors.negativeScores);
      return;
    }
    if (needsPenalties && pen1 === pen2) {
      setError(t.errors.penaltiesRequiredOnDraw);
      return;
    }

    if (isAdmin && (match.status === 'disputed' || adminEditMode || !callerSlot)) {
      setLoading(true);
      try {
        await adminResolveOrEditMatchScore({
          match,
          tournament,
          score1,
          score2,
          penalties1: needsPenalties ? pen1 : null,
          penalties2: needsPenalties ? pen2 : null,
          proofFile,
          existingProofUrl: match.proof_image_url,
          adminUserId: currentUserId,
        });
        setActionMsg(t.matchDetail.adminScoreValidated);
        await onUpdated();
      } catch (err) {
        setError(translateErrorMessage(err, t, t.errors.saveScoreFailed));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      if (callerSlot) {
        const resultStatus = await submitPlayerMatchScore({
          match,
          tournament,
          slot: callerSlot,
          score1,
          score2,
          penalties1: needsPenalties ? pen1 : null,
          penalties2: needsPenalties ? pen2 : null,
          proofFile,
          userId: currentUserId,
        });

        if (resultStatus === 'finished') {
          setActionMsg(t.matchDetail.scoresMatchImmediate);
        } else if (resultStatus === 'disputed') {
          setActionMsg(t.matchDetail.disputeOpenedMsg);
        } else {
          setActionMsg(t.matchDetail.scoreSavedWaitOpponent);
        }
      } else {
        await submitMatchScore({
          matchId: match.id,
          tournamentId: tournament.id,
          score1,
          score2,
          penalties1: needsPenalties ? pen1 : null,
          penalties2: needsPenalties ? pen2 : null,
          proofFile,
          existingProofUrl: match.proof_image_url,
          userId: currentUserId,
        });
      }
      await onUpdated();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.submitScoreFailed));
    } finally {
      setLoading(false);
    }
  };

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setError(null);
    setActionMsg(null);
    setLoading(true);
    try {
      await fn();
      setActionMsg(successText);
      await onUpdated();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAppeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !appealReason.trim()) {
      setError(t.errors.appealReasonRequired);
      return;
    }
    await runAction(
      () =>
        requestMatchAppeal({
          match,
          tournamentId: tournament.id,
          userId: currentUserId,
          reason: appealReason,
          proofFile: appealProof,
        }),
      t.matchDetail.appealSentMsg
    );
    setAppealOpen(false);
  };

  const handleBanUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!banTarget) return;
    await runAction(
      () => banUserProfile(banTarget.userId, banReason),
      interpolate(t.matchDetail.bannedSuccess, { pseudo: banTarget.pseudo })
    );
    setBanTarget(null);
  };

  const readyClaimAuthor =
    match.ready_claimed_by && player1?.user_id === match.ready_claimed_by
      ? player1.pseudo
      : match.ready_claimed_by && player2?.user_id === match.ready_claimed_by
      ? player2.pseudo
      : null;

  const canRespondExtension =
    isParticipant &&
    !isBanned &&
    match.extension_status === 'pending' &&
    match.extension_requested_by &&
    match.extension_requested_by !== currentUserId;

  const canRespondCancel =
    isParticipant &&
    !isBanned &&
    match.cancel_status === 'pending' &&
    match.cancel_requested_by &&
    match.cancel_requested_by !== currentUserId;

  return (
    <div className="space-y-5 animate-enter">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4E0] hover:text-white pr-3"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t.matchDetail.backToTournament}</span>
      </button>

      <div className="hud-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#B8C4E0]">
          <div>
            <span className="text-white font-semibold">{tournament.name}</span>
            <span aria-hidden="true"> · </span>
            <span>{formatTournamentType(tournament.format, lang)}</span>
            <span aria-hidden="true"> · </span>
            <span>{roundLabel}</span>
          </div>
          <span
            className={`font-semibold ${
              statusInfo.tone === 'finished'
                ? 'text-[#34D399]'
                : statusInfo.tone === 'disputed'
                ? 'text-[#F87171]'
                : statusInfo.tone === 'pending'
                ? 'text-[#FFE600]'
                : statusInfo.tone === 'cancelled'
                ? 'text-[#94A3B8]'
                : statusInfo.tone === 'ready'
                ? 'text-white'
                : 'text-[#94A3B8]'
            }`}
          >
            {statusInfo.label}
          </span>
        </div>

        {match.deadline_at && match.status !== 'finished' && match.status !== 'cancelled' && (
          <div
            className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm ${
              deadlineInfo.expired
                ? 'bg-[#EF4444]/15 border-[#EF4444]/35 text-[#FCA5A5]'
                : deadlineInfo.urgent
                ? 'bg-[#FFE600]/15 border-[#FFE600]/35 text-[#FEF08A]'
                : 'bg-[#050B24]/75 border-white/[0.08] text-[#CBD5E1]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              <Hourglass className="w-4 h-4 shrink-0" />
              <span>{deadlineInfo.label}</span>
            </div>
            <span className="text-xs opacity-85">
              {interpolate(t.matchDetail.deadlineLabel, {
                date: formatTournamentDate(match.deadline_at, lang),
              })}
            </span>
          </div>
        )}

        <div className="bg-[#050B24]/75 rounded-2xl p-5 border border-white/[0.08] flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={!player1 || !onSelectPlayer}
            onClick={() => player1 && onSelectPlayer?.(player1.id)}
            className="flex flex-col items-center text-center flex-1 min-w-0 disabled:cursor-default group"
          >
            <Avatar name={player1?.pseudo ?? '?'} src={player1?.photo_url} size="lg" />
            <div className="text-sm sm:text-base font-bold text-white truncate w-full mt-2.5 group-hover:text-[#FFE600] transition-colors">
              {player1?.pseudo ?? t.common.tbd}
            </div>
            <div className="text-xs text-[#94A3B8] truncate w-full">
              {player1?.team_name ?? t.matchDetail.waitingLabel}
            </div>
          </button>

          <div className="px-3 text-center shrink-0">
            <div className="hud-score-box px-4 py-2 rounded-2xl">
              {match.status === 'cancelled' ? (
                <div className="font-mono-num text-sm font-bold text-[#94A3B8]">
                  {t.matchDetail.cancelledCaps}
                </div>
              ) : match.score1 !== null && match.score2 !== null ? (
                <div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-bold text-white">
                    {match.score1} - {match.score2}
                  </div>
                  {match.penalties1 !== null && match.penalties2 !== null && (
                    <div className="font-mono-num text-xs text-[#FFE600] mt-0.5">
                      {interpolate(t.matchDetail.penaltiesLabel, {
                        p1: match.penalties1,
                        p2: match.penalties2,
                      })}
                    </div>
                  )}
                  {match.is_forfeit && (
                    <div className="text-[11px] text-[#FFE600] font-semibold mt-0.5">
                      {t.common.forfeit}
                    </div>
                  )}
                </div>
              ) : (
                <div className="font-mono-num text-base font-bold text-[#94A3B8]">
                  {t.common.vs}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={!player2 || !onSelectPlayer}
            onClick={() => player2 && onSelectPlayer?.(player2.id)}
            className="flex flex-col items-center text-center flex-1 min-w-0 disabled:cursor-default group"
          >
            <Avatar name={player2?.pseudo ?? '?'} src={player2?.photo_url} size="lg" />
            <div className="text-sm sm:text-base font-bold text-white truncate w-full mt-2.5 group-hover:text-[#FFE600] transition-colors">
              {player2?.pseudo ?? t.common.tbd}
            </div>
            <div className="text-xs text-[#94A3B8] truncate w-full">
              {player2?.team_name ?? t.matchDetail.waitingLabel}
            </div>
          </button>
        </div>

        {!bothPlayersReady && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-white/[0.08] text-sm text-[#B8C4E0] text-center">
            {t.matchDetail.upcomingNotice}
          </div>
        )}

        {isBanned && isParticipant && (
          <div className="p-4 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
            {interpolate(t.matchDetail.bannedNotice, {
              reason: currentUserProfile?.banned_reason || t.tournaments.defaultBanReason,
            })}
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}

        {actionMsg && (
          <div className="p-3.5 rounded-xl bg-[#34D399]/15 border border-[#34D399]/35 text-sm text-[#86EFAC]">
            {actionMsg}
          </div>
        )}

        {readyClaimAuthor && match.status !== 'finished' && match.status !== 'cancelled' && (
          <div className="p-3.5 rounded-xl bg-[#050B24]/75 border border-[#34D399]/35 text-xs sm:text-sm text-[#CBD5E1] flex items-center gap-2.5">
            <Flag className="w-4 h-4 text-[#34D399] shrink-0" />
            <span>{interpolate(t.matchDetail.readyClaimBanner, { pseudo: readyClaimAuthor })}</span>
          </div>
        )}

        {match.extension_status === 'pending' && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-[#FFE600]/35 space-y-3">
            <p className="text-sm text-[#CBD5E1]">{t.matchDetail.extensionBanner}</p>
            {canRespondExtension ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchExtension({ match, accept: false }),
                      t.matchDetail.extensionRejected
                    )
                  }
                  className="min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-[#FCA5A5]"
                >
                  {t.matchDetail.refuse}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchExtension({ match, accept: true }),
                      t.matchDetail.extensionAccepted
                    )
                  }
                  className="min-h-[48px] rounded-xl hud-btn-primary text-sm font-bold text-[#050B24]"
                >
                  {t.matchDetail.acceptExtension}
                </button>
              </div>
            ) : (
              <div className="text-xs text-[#B8C4E0]">{t.matchDetail.waitingOpponent}</div>
            )}
          </div>
        )}

        {match.cancel_status === 'pending' && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-[#F87171]/35 space-y-3">
            <p className="text-sm text-[#CBD5E1]">{t.matchDetail.cancelBanner}</p>
            {canRespondCancel ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchCancel({ matchId: match.id, accept: false }),
                      t.matchDetail.cancelRejected
                    )
                  }
                  className="min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white"
                >
                  {t.matchDetail.refuse}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchCancel({ matchId: match.id, accept: true }),
                      t.matchDetail.cancelAccepted
                    )
                  }
                  className="min-h-[48px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-sm font-semibold text-white"
                >
                  {t.matchDetail.acceptCancel}
                </button>
              </div>
            ) : (
              <div className="text-xs text-[#B8C4E0]">{t.matchDetail.waitingOpponent}</div>
            )}
          </div>
        )}

        {bothPlayersReady &&
          isParticipant &&
          !isBanned &&
          (match.status === 'scheduled' || match.status === 'pending_confirmation') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={loading || match.ready_claimed_by === currentUserId}
                onClick={() =>
                  currentUserId &&
                  runAction(
                    () => claimOpponentReady(match.id, currentUserId),
                    t.matchDetail.readyRecorded
                  )
                }
                className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/75 hover:bg-[#0D1B4C] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#CBD5E1] flex items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Flag className="w-4 h-4 text-[#34D399] shrink-0" />
                <span>{t.matchDetail.btnReady}</span>
              </button>

              <button
                type="button"
                disabled={loading || match.extension_status === 'pending'}
                onClick={() =>
                  currentUserId &&
                  runAction(
                    () => requestMatchExtension(match.id, currentUserId),
                    t.matchDetail.extensionSent
                  )
                }
                className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/75 hover:bg-[#0D1B4C] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#CBD5E1] flex items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Clock className="w-4 h-4 text-[#FFE600] shrink-0" />
                <span>{t.matchDetail.btnExtension}</span>
              </button>

              <button
                type="button"
                disabled={loading || match.cancel_status === 'pending'}
                onClick={() =>
                  currentUserId &&
                  runAction(
                    () => requestMatchCancel(match.id, currentUserId),
                    t.matchDetail.cancelSent
                  )
                }
                className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/75 hover:bg-[#0D1B4C] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#FCA5A5] flex items-center justify-center gap-1.5 text-center transition-colors"
              >
                <XCircle className="w-4 h-4 shrink-0" />
                <span>{t.matchDetail.btnCancel}</span>
              </button>
            </div>
          )}

        {(match.p1_submitted_at || match.p2_submitted_at || match.proof_image_url) && (
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#B8C4E0]">
              {t.matchDetail.declarationsTitle}
            </h2>

            {match.p1_submitted_at || match.p2_submitted_at ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {player1?.pseudo ?? t.matchDetail.player1Fallback}
                    </span>
                    {match.p1_submitted_at ? (
                      <span className="font-mono-num text-sm font-bold text-[#34D399]">
                        {match.p1_score1} - {match.p1_score2}
                        {match.p1_pen1 !== null && match.p1_pen2 !== null
                          ? ` (${match.p1_pen1}-${match.p1_pen2})`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">{t.matchDetail.notDeclared}</span>
                    )}
                  </div>

                  {match.p1_proof_url && (
                    <a
                      href={match.p1_proof_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl overflow-hidden border border-white/10 bg-[#04081A]"
                    >
                      <img
                        src={match.p1_proof_url}
                        alt={interpolate(t.matchDetail.screenshotAlt, {
                          pseudo: player1?.pseudo ?? t.matchDetail.player1Fallback,
                        })}
                        referrerPolicy="no-referrer"
                        className="w-full h-44 object-cover"
                      />
                    </a>
                  )}

                  {isAdmin && player1?.user_id && match.status === 'disputed' && (
                    <button
                      type="button"
                      onClick={() =>
                        setBanTarget({ userId: player1.user_id!, pseudo: player1.pseudo })
                      }
                      className="w-full min-h-[44px] rounded-xl bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-[#FCA5A5] text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>
                        {interpolate(t.matchDetail.banForFake, { pseudo: player1.pseudo })}
                      </span>
                    </button>
                  )}
                </div>

                <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {player2?.pseudo ?? t.matchDetail.player2Fallback}
                    </span>
                    {match.p2_submitted_at ? (
                      <span className="font-mono-num text-sm font-bold text-[#34D399]">
                        {match.p2_score1} - {match.p2_score2}
                        {match.p2_pen1 !== null && match.p2_pen2 !== null
                          ? ` (${match.p2_pen1}-${match.p2_pen2})`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">{t.matchDetail.notDeclared}</span>
                    )}
                  </div>

                  {match.p2_proof_url && (
                    <a
                      href={match.p2_proof_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl overflow-hidden border border-white/10 bg-[#04081A]"
                    >
                      <img
                        src={match.p2_proof_url}
                        alt={interpolate(t.matchDetail.screenshotAlt, {
                          pseudo: player2?.pseudo ?? t.matchDetail.player2Fallback,
                        })}
                        referrerPolicy="no-referrer"
                        className="w-full h-44 object-cover"
                      />
                    </a>
                  )}

                  {isAdmin && player2?.user_id && match.status === 'disputed' && (
                    <button
                      type="button"
                      onClick={() =>
                        setBanTarget({ userId: player2.user_id!, pseudo: player2.pseudo })
                      }
                      className="w-full min-h-[44px] rounded-xl bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-[#FCA5A5] text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>
                        {interpolate(t.matchDetail.banForFake, { pseudo: player2.pseudo })}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              match.proof_image_url && (
                <a
                  href={match.proof_image_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl overflow-hidden border border-white/10 bg-[#050B24]"
                >
                  <img
                    src={match.proof_image_url}
                    alt={t.matches.proofAttached}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-72 object-cover"
                  />
                </a>
              )
            )}
          </div>
        )}

        {isAdmin && banTarget && (
          <form
            onSubmit={handleBanUser}
            className="bg-[#EF4444]/10 border border-[#EF4444]/35 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#FCA5A5]">
                {interpolate(t.matchDetail.banModalTitle, { pseudo: banTarget.pseudo })}
              </div>
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#B8C4E0] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder={t.matchDetail.banReasonPlaceholder}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold"
            >
              {t.matchDetail.confirmBan}
            </button>
          </form>
        )}

        {bothPlayersReady && match.status === 'pending_confirmation' && hasCallerSubmitted && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-white/[0.08] text-sm text-[#B8C4E0]">
            {t.matchDetail.waitingOpponentDeclaration}
          </div>
        )}

        {match.status === 'disputed' && (
          <div className="p-4 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5] space-y-1.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>
                {match.appeal_status === 'pending'
                  ? t.matchDetail.appealPendingNotice
                  : t.matchDetail.disputedNotice}
              </span>
            </div>
            {match.appeal_reason && (
              <div className="pl-7 text-xs text-white/90">
                {interpolate(t.matchDetail.appealReasonLabel, { reason: match.appeal_reason })}
              </div>
            )}
            {match.appeal_proof_url && (
              <div className="pl-7 pt-1">
                <a
                  href={match.appeal_proof_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs underline text-white"
                >
                  {t.matchDetail.viewAppealProof}
                </a>
              </div>
            )}
          </div>
        )}

        {showScoreEditor && (
          <form onSubmit={handleSubmitScore} className="space-y-4">
            <div className="text-xs font-semibold text-[#E2E8F0]">
              {isAdmin && (match.status === 'disputed' || adminEditMode || !callerSlot)
                ? t.matchDetail.officialAdminDecision
                : t.matchDetail.declareScorePrompt}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#050B24]/75 rounded-2xl p-3 border border-white/[0.08] text-center">
                <div className="text-xs text-[#B8C4E0] truncate mb-2">
                  {player1?.pseudo ?? t.matchDetail.player1Fallback}
                </div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setScore1((s) => Math.max(0, s - 1))}
                    aria-label={t.matchDetail.decreaseScoreAria}
                    className="min-h-[48px] min-w-[48px] rounded-xl bg-[#091540] hover:bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={score1}
                    onChange={(e) => setScore1(Math.max(0, Number(e.target.value)))}
                    className="w-12 text-center font-mono-num text-2xl font-bold bg-transparent text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setScore1((s) => s + 1)}
                    aria-label={t.matchDetail.increaseScoreAria}
                    className="min-h-[48px] min-w-[48px] rounded-xl bg-[#091540] hover:bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="bg-[#050B24]/75 rounded-2xl p-3 border border-white/[0.08] text-center">
                <div className="text-xs text-[#B8C4E0] truncate mb-2">
                  {player2?.pseudo ?? t.matchDetail.player2Fallback}
                </div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setScore2((s) => Math.max(0, s - 1))}
                    aria-label={t.matchDetail.decreaseScoreAria}
                    className="min-h-[48px] min-w-[48px] rounded-xl bg-[#091540] hover:bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={score2}
                    onChange={(e) => setScore2(Math.max(0, Number(e.target.value)))}
                    className="w-12 text-center font-mono-num text-2xl font-bold bg-transparent text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setScore2((s) => s + 1)}
                    aria-label={t.matchDetail.increaseScoreAria}
                    className="min-h-[48px] min-w-[48px] rounded-xl bg-[#091540] hover:bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {needsPenalties && (
              <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-[#FFE600]/40 space-y-3">
                <div className="text-xs font-semibold text-[#FFE600]">
                  {t.matchDetail.penaltiesRequiredNote}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#B8C4E0] mb-1">
                      {player1?.pseudo}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      required
                      value={pen1}
                      onChange={(e) => setPen1(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[48px] px-3 rounded-xl bg-[#091540] border border-white/10 font-mono-num text-center text-lg font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#B8C4E0] mb-1">
                      {player2?.pseudo}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      required
                      value={pen2}
                      onChange={(e) => setPen2(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[48px] px-3 rounded-xl bg-[#091540] border border-white/10 font-mono-num text-center text-lg font-bold text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="min-h-[48px] px-4 rounded-xl bg-[#050B24]/75 border border-dashed border-white/20 hover:border-[#FFE600] text-sm text-[#CBD5E1] flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <Camera className="w-4 h-4 text-[#FFE600] shrink-0" />
                <span className="truncate">
                  {proofFile ? proofFile.name : t.matchDetail.screenshotOptionalLabel}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] font-bold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {loading
                  ? t.common.saving
                  : isAdmin && (match.status === 'disputed' || adminEditMode || !callerSlot)
                  ? t.matchDetail.validateOfficialAdmin
                  : t.matchDetail.declareMyScore}
              </span>
            </button>
          </form>
        )}

        {isAdmin &&
          bothPlayersReady &&
          match.status !== 'finished' &&
          match.status !== 'cancelled' && (
            <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wide text-[#CBD5E1] flex items-center gap-1.5">
                  <Gavel className="w-4 h-4 text-[#FFE600]" />
                  <span>{t.matchDetail.forfeitSectionTitle}</span>
                </div>
                <span className="text-[11px] text-[#94A3B8]">
                  {deadlineInfo.expired
                    ? t.matchDetail.deadlineExceeded
                    : t.matchDetail.orConfirmedAbsence}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    currentUserId &&
                    runAction(
                      () =>
                        declareMatchForfeit({
                          match,
                          tournament,
                          winnerSlot: 'p1',
                          adminUserId: currentUserId,
                        }),
                      interpolate(t.matchDetail.forfeitDeclaredMsg, {
                        pseudo: player1?.pseudo ?? t.matchDetail.player1Fallback,
                        score: '3-0',
                      })
                    )
                  }
                  className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-[#34D399]" />
                  <span>
                    {interpolate(t.matchDetail.forfeitWinnerBtn, {
                      pseudo: player1?.pseudo ?? t.matchDetail.player1Fallback,
                    })}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    currentUserId &&
                    runAction(
                      () =>
                        declareMatchForfeit({
                          match,
                          tournament,
                          winnerSlot: 'p2',
                          adminUserId: currentUserId,
                        }),
                      interpolate(t.matchDetail.forfeitDeclaredMsg, {
                        pseudo: player2?.pseudo ?? t.matchDetail.player2Fallback,
                        score: '0-3',
                      })
                    )
                  }
                  className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-[#34D399]" />
                  <span>
                    {interpolate(t.matchDetail.forfeitWinnerBtn, {
                      pseudo: player2?.pseudo ?? t.matchDetail.player2Fallback,
                    })}
                  </span>
                </button>
              </div>
            </div>
          )}

        {canRequestAppeal && !appealOpen && (
          <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#B8C4E0]">{t.matchDetail.appealPromptText}</div>
            <button
              type="button"
              onClick={() => setAppealOpen(true)}
              className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white shrink-0"
            >
              {t.matchDetail.requestAppealBtn}
            </button>
          </div>
        )}

        {canRequestAppeal && appealOpen && (
          <form
            onSubmit={handleSubmitAppeal}
            className="bg-[#050B24]/75 rounded-2xl p-4 border border-[#FFE600]/40 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white">{t.matchDetail.appealModalTitle}</div>
              <button
                type="button"
                onClick={() => setAppealOpen(false)}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#B8C4E0] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              placeholder={t.matchDetail.appealPlaceholder}
              className="w-full p-3 rounded-xl bg-[#091540] border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
            />
            <label className="min-h-[48px] px-4 rounded-xl bg-[#091540] border border-dashed border-white/15 hover:border-[#FFE600] text-xs text-[#CBD5E1] flex items-center justify-center gap-2 cursor-pointer">
              <Camera className="w-4 h-4 text-[#FFE600]" />
              <span className="truncate">
                {appealProof ? appealProof.name : t.matchDetail.appealAttachProof}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setAppealProof(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold"
            >
              {t.matchDetail.sendAppealBtn}
            </button>
          </form>
        )}

        {bothPlayersReady &&
          isAdmin &&
          !adminEditMode &&
          (match.status === 'finished' || match.status === 'pending_confirmation') && (
            <button
              type="button"
              onClick={() => setAdminEditMode(true)}
              className="w-full min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Edit3 className="w-4 h-4" />
              <span>{t.matchDetail.editScoreAdmin}</span>
            </button>
          )}
      </div>

      {bothPlayersReady && (isParticipant || isAdmin) && (
        <ChatPanel
          target={{ scope: 'match', matchId: match.id }}
          organizerUserId={tournament.created_by}
        />
      )}
    </div>
  );
}
