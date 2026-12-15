import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Edit3,
  Gavel,
  Hourglass,
  Minus,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { hasTournamentAdminAccess } from '../lib/admin';
import {
  formatMatchStatus,
  formatRemainingTime,
  isEliminationMatch,
} from '../lib/formatters';
import {
  adminResolveOrEditMatchScore,
  declareMatchForfeit,
  submitMatchScore,
  submitPlayerMatchScore,
} from '../lib/tournamentApi';
import type { Match, Player, Tournament } from '../types/database';
import { ChatPanel } from './ChatPanel';
import { Avatar } from './ui/Avatar';

interface MatchScoreModalProps {
  open: boolean;
  match: Match | null;
  tournament: Tournament | null;
  player1: Player | null;
  player2: Player | null;
  currentUserId: string | null;
  currentUserEmail?: string | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function MatchScoreModal({
  open,
  match,
  tournament,
  player1,
  player2,
  currentUserId,
  currentUserEmail,
  onClose,
  onUpdated,
}: MatchScoreModalProps) {
  const { lang, t } = useTranslation();
  const [score1, setScore1] = useState<number>(0);
  const [score2, setScore2] = useState<number>(0);
  const [pen1, setPen1] = useState<number>(0);
  const [pen2, setPen2] = useState<number>(0);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [adminEditMode, setAdminEditMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (match) {
      setScore1(match.score1 ?? 0);
      setScore2(match.score2 ?? 0);
      setPen1(match.penalties1 ?? 0);
      setPen2(match.penalties2 ?? 0);
      setProofFile(null);
      setAdminEditMode(false);
      setError(null);
    }
  }, [match]);

  if (!open || !match || !tournament) return null;

  const isAdmin = hasTournamentAdminAccess(
    currentUserId ? { id: currentUserId, email: currentUserEmail } : null,
    tournament.created_by
  );
  const isP1 = Boolean(currentUserId && player1?.user_id === currentUserId);
  const isP2 = Boolean(currentUserId && player2?.user_id === currentUserId);
  const isParticipant = isP1 || isP2;
  const callerSlot: 'p1' | 'p2' | null = isP1 ? 'p1' : isP2 ? 'p2' : null;
  const hasCallerSubmitted =
    (callerSlot === 'p1' && Boolean(match.p1_submitted_at)) ||
    (callerSlot === 'p2' && Boolean(match.p2_submitted_at));

  const isElimination = isEliminationMatch(tournament.format, match);
  const isDraw = score1 === score2;
  const needsPenalties = isElimination && isDraw;

  const canPlayerDeclare =
    isParticipant &&
    (match.status === 'scheduled' || match.status === 'pending_confirmation') &&
    !hasCallerSubmitted;

  const canAdminResolve =
    isAdmin &&
    (match.status === 'disputed' ||
      adminEditMode ||
      (match.status === 'scheduled' && !isParticipant) ||
      (match.status === 'pending_confirmation' && !isParticipant));

  const showScoreEditor = canPlayerDeclare || canAdminResolve;
  const deadlineInfo = formatRemainingTime(match.deadline_at, Date.now(), lang);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setProofFile(e.target.files?.[0] ?? null);
  };

  const handleSubmitScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    setError(null);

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
        await onUpdated();
        onClose();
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
        await submitPlayerMatchScore({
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
      onClose();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.saveScoreFailed));
    } finally {
      setLoading(false);
    }
  };

  const handleForfeit = async (winnerSlot: 'p1' | 'p2') => {
    if (!currentUserId) return;
    setLoading(true);
    setError(null);
    try {
      await declareMatchForfeit({
        match,
        tournament,
        winnerSlot,
        adminUserId: currentUserId,
      });
      await onUpdated();
      onClose();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.forfeitFailed));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#020617]/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-[#091540] rounded-t-3xl sm:rounded-2xl border border-white/12 max-h-[92vh] flex flex-col animate-enter shadow-2xl">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 id="match-modal-title" className="text-base font-bold text-white">
              {t.matchDetail.matchSheet}
            </h2>
            <p className="text-xs text-[#B8C4E0]">
              {tournament.name} · {formatMatchStatus(match.status, lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#B8C4E0] hover:text-white hover:bg-white/10 -mr-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {error && (
            <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
              {error}
            </div>
          )}

          {match.deadline_at && match.status !== 'finished' && match.status !== 'cancelled' && (
            <div className="p-3 rounded-xl bg-[#050B24]/80 border border-white/[0.08] flex items-center gap-2 text-xs text-[#CBD5E1]">
              <Hourglass className="w-4 h-4 text-[#FFE600] shrink-0" />
              <span>{deadlineInfo.label}</span>
            </div>
          )}

          <div className="bg-[#050B24]/80 rounded-2xl p-4 border border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex flex-col items-center text-center flex-1 min-w-0">
              <Avatar name={player1?.pseudo ?? '?'} src={player1?.photo_url} size="md" />
              <div className="text-sm font-bold text-white truncate w-full mt-2">
                {player1?.pseudo ?? t.common.tbd}
              </div>
              <div className="text-xs text-[#94A3B8] truncate w-full">
                {player1?.team_name ?? '—'}
              </div>
            </div>

            <div className="px-3 text-center shrink-0">
              {match.score1 !== null && match.score2 !== null ? (
                <div>
                  <div className="font-mono-num text-2xl font-bold text-white">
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
                </div>
              ) : (
                <div className="font-mono-num text-sm font-bold text-[#94A3B8]">{t.common.vs}</div>
              )}
            </div>

            <div className="flex flex-col items-center text-center flex-1 min-w-0">
              <Avatar name={player2?.pseudo ?? '?'} src={player2?.photo_url} size="md" />
              <div className="text-sm font-bold text-white truncate w-full mt-2">
                {player2?.pseudo ?? t.common.tbd}
              </div>
              <div className="text-xs text-[#94A3B8] truncate w-full">
                {player2?.team_name ?? '—'}
              </div>
            </div>
          </div>

          {match.p1_proof_url || match.p2_proof_url ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-[#050B24]/80 rounded-xl p-2.5 border border-white/10 space-y-1.5">
                <div className="text-[11px] text-[#B8C4E0] flex justify-between">
                  <span className="truncate">{player1?.pseudo}</span>
                  <span className="font-mono-num text-white font-bold">
                    {match.p1_submitted_at ? `${match.p1_score1}-${match.p1_score2}` : '—'}
                  </span>
                </div>
                {match.p1_proof_url && (
                  <a href={match.p1_proof_url} target="_blank" rel="noopener noreferrer">
                    <img
                      src={match.p1_proof_url}
                      alt={interpolate(t.matchDetail.screenshotAlt, {
                        pseudo: player1?.pseudo ?? t.matchDetail.player1Fallback,
                      })}
                      referrerPolicy="no-referrer"
                      className="w-full h-28 object-cover rounded-lg"
                    />
                  </a>
                )}
              </div>

              <div className="bg-[#050B24]/80 rounded-xl p-2.5 border border-white/10 space-y-1.5">
                <div className="text-[11px] text-[#B8C4E0] flex justify-between">
                  <span className="truncate">{player2?.pseudo}</span>
                  <span className="font-mono-num text-white font-bold">
                    {match.p2_submitted_at ? `${match.p2_score1}-${match.p2_score2}` : '—'}
                  </span>
                </div>
                {match.p2_proof_url && (
                  <a href={match.p2_proof_url} target="_blank" rel="noopener noreferrer">
                    <img
                      src={match.p2_proof_url}
                      alt={interpolate(t.matchDetail.screenshotAlt, {
                        pseudo: player2?.pseudo ?? t.matchDetail.player2Fallback,
                      })}
                      referrerPolicy="no-referrer"
                      className="w-full h-28 object-cover rounded-lg"
                    />
                  </a>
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
                  className="w-full max-h-56 object-cover"
                />
              </a>
            )
          )}

          {match.status === 'pending_confirmation' && hasCallerSubmitted && !adminEditMode && (
            <div className="p-4 rounded-xl bg-[#050B24]/80 border border-white/[0.08] text-sm text-[#B8C4E0]">
              {t.matchDetail.scoreSavedWaitOpponentModal}
            </div>
          )}

          {match.status === 'disputed' && (
            <div className="p-4 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5] flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{t.matchDetail.disputedModalNotice}</span>
            </div>
          )}

          {showScoreEditor && (
            <form onSubmit={handleSubmitScore} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#050B24]/80 rounded-2xl p-3 border border-white/[0.08] text-center">
                  <div className="text-xs text-[#B8C4E0] truncate mb-2">
                    {player1?.pseudo ?? t.matchDetail.player1Fallback}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => setScore1((s) => Math.max(0, s - 1))}
                      aria-label={t.matchDetail.decreaseScoreAria}
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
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
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="bg-[#050B24]/80 rounded-2xl p-3 border border-white/[0.08] text-center">
                  <div className="text-xs text-[#B8C4E0] truncate mb-2">
                    {player2?.pseudo ?? t.matchDetail.player2Fallback}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => setScore2((s) => Math.max(0, s - 1))}
                      aria-label={t.matchDetail.decreaseScoreAria}
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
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
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {needsPenalties && (
                <div className="bg-[#050B24]/80 rounded-2xl p-4 border border-[#FFE600]/40 space-y-3">
                  <div className="text-xs font-semibold text-[#FFE600]">
                    {t.matchDetail.penaltiesShortNote}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min={0}
                      max={30}
                      required
                      value={pen1}
                      onChange={(e) => setPen1(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[48px] px-3 rounded-xl bg-[#0D1B4C] border border-white/10 font-mono-num text-center text-lg font-bold text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      max={30}
                      required
                      value={pen2}
                      onChange={(e) => setPen2(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[48px] px-3 rounded-xl bg-[#0D1B4C] border border-white/10 font-mono-num text-center text-lg font-bold text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="min-h-[48px] px-4 rounded-xl bg-[#050B24]/80 border border-dashed border-white/20 hover:border-[#FFE600] text-sm text-[#CBD5E1] flex items-center justify-center gap-2 cursor-pointer transition-colors">
                  <Camera className="w-4 h-4 text-[#FFE600]" />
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

          {isAdmin && match.status !== 'finished' && match.status !== 'cancelled' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleForfeit('p1')}
                className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1"
              >
                <Gavel className="w-3.5 h-3.5 text-[#FFE600]" />
                <span className="truncate">
                  {t.common.forfeit} · {player1?.pseudo}
                </span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleForfeit('p2')}
                className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
                <span className="truncate">
                  {t.common.forfeit} · {player2?.pseudo}
                </span>
              </button>
            </div>
          )}

          {isAdmin &&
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

          {match.player1_id && match.player2_id && (isParticipant || isAdmin) && (
            <ChatPanel
              target={{ scope: 'match', matchId: match.id }}
              organizerUserId={tournament.created_by}
              compact
            />
          )}
        </div>
      </div>
    </div>
  );
}
