import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Edit3,
  Minus,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatMatchStatus, isEliminationMatch } from '../lib/formatters';
import {
  adminResolveOrEditMatchScore,
  confirmMatchScore,
  disputeMatchScore,
  submitMatchScore,
} from '../lib/tournamentApi';
import type { Match, Player, Tournament } from '../types/database';
import { Avatar } from './ui/Avatar';

interface MatchScoreModalProps {
  open: boolean;
  match: Match | null;
  tournament: Tournament | null;
  player1: Player | null;
  player2: Player | null;
  currentUserId: string | null;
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
  onClose,
  onUpdated,
}: MatchScoreModalProps) {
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

  const isAdmin = Boolean(currentUserId && currentUserId === tournament.created_by);
  const isParticipant = Boolean(
    currentUserId &&
      ((player1?.user_id && player1.user_id === currentUserId) ||
        (player2?.user_id && player2.user_id === currentUserId))
  );
  const canSubmitInitial = (isParticipant || isAdmin) && match.status === 'scheduled';
  const isElimination = isEliminationMatch(tournament.format, match);
  const isDraw = score1 === score2;
  const needsPenalties = isElimination && isDraw;

  const canConfirmOrDispute =
    match.status === 'pending_confirmation' &&
    Boolean(currentUserId) &&
    ((isParticipant && match.submitted_by !== currentUserId) || isAdmin);

  const showScoreEditor =
    canSubmitInitial || (isAdmin && (match.status === 'disputed' || adminEditMode));

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setProofFile(file);
  };

  const validateScorePayload = (): boolean => {
    if (score1 < 0 || score2 < 0) {
      setError('Les scores doivent être positifs ou nuls.');
      return false;
    }
    if (needsPenalties && pen1 === pen2) {
      setError('En élimination directe, un match nul doit être départagé aux tirs au but.');
      return false;
    }
    return true;
  };

  const handleSubmitScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    setError(null);
    if (!validateScorePayload()) return;

    setLoading(true);
    try {
      if (isAdmin && (match.status === 'disputed' || adminEditMode)) {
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
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du score.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!currentUserId) return;
    setError(null);
    setLoading(true);
    try {
      await confirmMatchScore({ match, tournament, userId: currentUserId });
      await onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de confirmer le score.');
    } finally {
      setLoading(false);
    }
  };

  const handleDispute = async () => {
    setError(null);
    setLoading(true);
    try {
      await disputeMatchScore(match.id);
      await onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de contester le score.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-[#1E1E1E] rounded-t-3xl sm:rounded-2xl border border-white/10 max-h-[92vh] flex flex-col animate-enter">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <div>
            <h2 id="match-modal-title" className="text-base font-bold text-white">
              Feuille de match
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              {tournament.name} · {formatMatchStatus(match.status)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white hover:bg-white/5 -mr-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {error && (
            <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
              {error}
            </div>
          )}

          {/* Confrontation */}
          <div className="bg-[#121212] rounded-2xl p-4 border border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex flex-col items-center text-center flex-1 min-w-0">
              <Avatar name={player1?.pseudo ?? '?'} src={player1?.photo_url} size="md" />
              <div className="text-sm font-bold text-white truncate w-full mt-2">
                {player1?.pseudo ?? 'À déterminer'}
              </div>
              <div className="text-xs text-[#71717A] truncate w-full">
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
                    <div className="font-mono-num text-xs text-[#A1A1AA] mt-0.5">
                      TAB : {match.penalties1} - {match.penalties2}
                    </div>
                  )}
                </div>
              ) : (
                <div className="font-mono-num text-sm font-bold text-[#71717A]">VS</div>
              )}
            </div>

            <div className="flex flex-col items-center text-center flex-1 min-w-0">
              <Avatar name={player2?.pseudo ?? '?'} src={player2?.photo_url} size="md" />
              <div className="text-sm font-bold text-white truncate w-full mt-2">
                {player2?.pseudo ?? 'À déterminer'}
              </div>
              <div className="text-xs text-[#71717A] truncate w-full">
                {player2?.team_name ?? '—'}
              </div>
            </div>
          </div>

          {/* Preuve existante */}
          {match.proof_image_url && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">Capture de preuve</div>
              <a
                href={match.proof_image_url}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl overflow-hidden border border-white/10 bg-[#121212]"
              >
                <img
                  src={match.proof_image_url}
                  alt="Preuve du score"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-56 object-cover"
                />
              </a>
            </div>
          )}

          {/* Statut Pending Confirmation */}
          {match.status === 'pending_confirmation' && !adminEditMode && (
            <div className="space-y-3">
              {canConfirmOrDispute ? (
                <div className="bg-[#121212] rounded-2xl p-4 border border-[#FBBF24]/30 space-y-3">
                  <p className="text-sm text-[#D4D4D8]">
                    Un score a été saisi. Confirmez-vous ce résultat ?
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleDispute}
                      className="min-h-[48px] rounded-xl bg-[#DC2626]/20 hover:bg-[#DC2626]/30 text-[#FCA5A5] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      <span>Contester</span>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleConfirm}
                      className="min-h-[48px] rounded-xl bg-[#00A651] hover:bg-[#009147] text-white text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Check className="w-4 h-4" />
                      <span>Confirmer</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[#121212] border border-white/[0.06] text-sm text-[#A1A1AA]">
                  En attente de confirmation par l’adversaire ou par l’administrateur du tournoi.
                </div>
              )}
            </div>
          )}

          {/* Statut Disputed */}
          {match.status === 'disputed' && (
            <div className="p-4 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5] flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>
                Score contesté (litige). Seul l’administrateur du tournoi peut trancher et valider le score officiel.
              </span>
            </div>
          )}

          {/* Formulaire de saisie / correction */}
          {showScoreEditor && (
            <form onSubmit={handleSubmitScore} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {/* Score Joueur 1 */}
                <div className="bg-[#121212] rounded-2xl p-3 border border-white/[0.08] text-center">
                  <div className="text-xs text-[#A1A1AA] truncate mb-2">
                    {player1?.pseudo ?? 'Joueur 1'}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => setScore1((s) => Math.max(0, s - 1))}
                      aria-label="Diminuer score joueur 1"
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#1E1E1E] hover:bg-[#2A2A2E] text-white flex items-center justify-center"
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
                      aria-label="Augmenter score joueur 1"
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#1E1E1E] hover:bg-[#2A2A2E] text-white flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Score Joueur 2 */}
                <div className="bg-[#121212] rounded-2xl p-3 border border-white/[0.08] text-center">
                  <div className="text-xs text-[#A1A1AA] truncate mb-2">
                    {player2?.pseudo ?? 'Joueur 2'}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => setScore2((s) => Math.max(0, s - 1))}
                      aria-label="Diminuer score joueur 2"
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#1E1E1E] hover:bg-[#2A2A2E] text-white flex items-center justify-center"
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
                      aria-label="Augmenter score joueur 2"
                      className="min-h-[48px] min-w-[48px] rounded-xl bg-[#1E1E1E] hover:bg-[#2A2A2E] text-white flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Tirs au but obligatoires si élimination directe + égalité */}
              {needsPenalties && (
                <div className="bg-[#121212] rounded-2xl p-4 border border-[#00A651]/40 space-y-3">
                  <div className="text-xs font-semibold text-[#00A651]">
                    Match nul en élimination directe : saisissez les tirs au but (TAB)
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">
                        TAB {player1?.pseudo}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        required
                        value={pen1}
                        onChange={(e) => setPen1(Math.max(0, Number(e.target.value)))}
                        className="w-full min-h-[48px] px-3 rounded-xl bg-[#1E1E1E] border border-white/10 font-mono-num text-center text-lg font-bold text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">
                        TAB {player2?.pseudo}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        required
                        value={pen2}
                        onChange={(e) => setPen2(Math.max(0, Number(e.target.value)))}
                        className="w-full min-h-[48px] px-3 rounded-xl bg-[#1E1E1E] border border-white/10 font-mono-num text-center text-lg font-bold text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Upload capture d'écran */}
              <div>
                <label className="min-h-[48px] px-4 rounded-xl bg-[#121212] border border-dashed border-white/15 hover:border-[#00A651] text-sm text-[#D4D4D8] flex items-center justify-center gap-2 cursor-pointer transition-colors">
                  <Camera className="w-4 h-4 text-[#00A651]" />
                  <span className="truncate">
                    {proofFile ? proofFile.name : 'Ajouter une capture d’écran (optionnel)'}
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
                className="w-full min-h-[48px] rounded-xl bg-[#00A651] hover:bg-[#009147] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {loading
                    ? 'Enregistrement...'
                    : isAdmin && (match.status === 'disputed' || adminEditMode)
                    ? 'Valider le score officiel (Admin)'
                    : 'Soumettre le score'}
                </span>
              </button>
            </form>
          )}

          {/* Bouton correction Admin sur un match déjà terminé ou en attente */}
          {isAdmin &&
            !adminEditMode &&
            (match.status === 'finished' || match.status === 'pending_confirmation') && (
              <button
                type="button"
                onClick={() => setAdminEditMode(true)}
                className="w-full min-h-[48px] rounded-xl bg-[#2A2A2E] hover:bg-[#343438] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Edit3 className="w-4 h-4" />
                <span>Corriger le score (Admin)</span>
              </button>
            )}

          {!currentUserId && (
            <p className="text-xs text-center text-[#A1A1AA]">
              Connectez-vous dans l’onglet Profil pour saisir ou confirmer un score.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
