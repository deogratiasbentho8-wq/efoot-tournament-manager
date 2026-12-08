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
import { hasTournamentAdminAccess } from '../lib/admin';
import {
  formatBracketMatchDisplayStatus,
  formatRemainingTime,
  formatTournamentDate,
  formatTournamentType,
  getKnockoutRoundLabel,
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
  const [score1, setScore1] = useState<number>(match.score1 ?? 0);
  const [score2, setScore2] = useState<number>(match.score2 ?? 0);
  const [pen1, setPen1] = useState<number>(match.penalties1 ?? 0);
  const [pen2, setPen2] = useState<number>(match.penalties2 ?? 0);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [adminEditMode, setAdminEditMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Compte à rebours en direct
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Formulaire de recours (Étape C)
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [appealProof, setAppealProof] = useState<File | null>(null);

  // Bannissement joueur par admin (Étape C)
  const [banTarget, setBanTarget] = useState<{ userId: string; pseudo: string } | null>(null);
  const [banReason, setBanReason] = useState('Capture d’écran truquée');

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
  const statusInfo = formatBracketMatchDisplayStatus(match);
  const deadlineInfo = formatRemainingTime(match.deadline_at, nowMs);

  const hasCallerSubmitted =
    (callerSlot === 'p1' && Boolean(match.p1_submitted_at)) ||
    (callerSlot === 'p2' && Boolean(match.p2_submitted_at));

  const isElimination = isEliminationMatch(tournament.format, match);
  const isDraw = score1 === score2;
  const needsPenalties = isElimination && isDraw;

  // Un joueur peut soumettre sa propre déclaration tant que le match est scheduled ou pending_confirmation (et qu'il n'a pas encore soumis)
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

  // Fenêtre de recours : 48h après admin_decided_at, une seule fois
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

  // Libellé du tour
  const koMatches = allMatches.filter(
    (m) =>
      tournament.format === 'knockout' ||
      (tournament.format === 'groups_knockout' && !m.group_label)
  );
  const maxKoRound =
    koMatches.length > 0 ? Math.max(...koMatches.map((m) => m.round)) : match.round;

  const roundLabel =
    tournament.format === 'league'
      ? `Journée ${match.round}`
      : tournament.format === 'groups_knockout' && match.group_label
      ? `Groupe ${match.group_label} · Journée ${match.round}`
      : getKnockoutRoundLabel(Math.max(0, maxKoRound - match.round));

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setProofFile(e.target.files?.[0] ?? null);
  };

  const handleSubmitScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    setError(null);
    setActionMsg(null);

    if (score1 < 0 || score2 < 0) {
      setError('Les scores doivent être positifs ou nuls.');
      return;
    }
    if (needsPenalties && pen1 === pen2) {
      setError('En élimination directe, un match nul doit être départagé aux tirs au but.');
      return;
    }

    // Cas Admin qui tranche / modifie directement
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
        setActionMsg('Score officiel validé.');
        await onUpdated();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Cas Joueur : capture d'écran obligatoire !
    if (!proofFile) {
      setError('Une capture d’écran du score final est obligatoire pour valider votre déclaration.');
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
          setActionMsg('Les deux scores sont identiques : match validé immédiatement !');
        } else if (resultStatus === 'disputed') {
          setActionMsg(
            'Scores différents détectés : un litige est ouvert pour arbitrage par l’administrateur.'
          );
        } else {
          setActionMsg(
            'Score et capture enregistrés. En attente de la déclaration de votre adversaire.'
          );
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
      setError(err instanceof Error ? err.message : 'Erreur lors de la soumission du score.');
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
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAppeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !appealReason.trim()) {
      setError('Expliquez le motif de votre recours.');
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
      'Recours envoyé à l’administrateur pour réexamen.'
    );
    setAppealOpen(false);
  };

  const handleBanUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!banTarget) return;
    await runAction(
      () => banUserProfile(banTarget.userId, banReason),
      `${banTarget.pseudo} a été banni.`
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
        <span>Retour au tournoi</span>
      </button>

      {/* En-tête de la page de match */}
      <div className="hud-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#B8C4E0]">
          <div>
            <span className="text-white font-semibold">{tournament.name}</span>
            <span aria-hidden="true"> · </span>
            <span>{formatTournamentType(tournament.format)}</span>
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

        {/* Bandeau date limite & temps restant (Étape B) */}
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
              Échéance : {formatTournamentDate(match.deadline_at)}
            </span>
          </div>
        )}

        {/* Confrontation */}
        <div className="bg-[#050B24]/75 rounded-2xl p-5 border border-white/[0.08] flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={!player1 || !onSelectPlayer}
            onClick={() => player1 && onSelectPlayer?.(player1.id)}
            className="flex flex-col items-center text-center flex-1 min-w-0 disabled:cursor-default group"
          >
            <Avatar name={player1?.pseudo ?? '?'} src={player1?.photo_url} size="lg" />
            <div className="text-sm sm:text-base font-bold text-white truncate w-full mt-2.5 group-hover:text-[#FFE600] transition-colors">
              {player1?.pseudo ?? 'À déterminer'}
            </div>
            <div className="text-xs text-[#94A3B8] truncate w-full">
              {player1?.team_name ?? 'En attente'}
            </div>
          </button>

          <div className="px-3 text-center shrink-0">
            <div className="hud-score-box px-4 py-2 rounded-2xl">
              {match.status === 'cancelled' ? (
                <div className="font-mono-num text-sm font-bold text-[#94A3B8]">ANNULÉ</div>
              ) : match.score1 !== null && match.score2 !== null ? (
                <div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-bold text-white">
                    {match.score1} - {match.score2}
                  </div>
                  {match.penalties1 !== null && match.penalties2 !== null && (
                    <div className="font-mono-num text-xs text-[#FFE600] mt-0.5">
                      TAB : {match.penalties1} - {match.penalties2}
                    </div>
                  )}
                  {match.is_forfeit && (
                    <div className="text-[11px] text-[#FFE600] font-semibold mt-0.5">
                      Forfait
                    </div>
                  )}
                </div>
              ) : (
                <div className="font-mono-num text-base font-bold text-[#94A3B8]">VS</div>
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
              {player2?.pseudo ?? 'À déterminer'}
            </div>
            <div className="text-xs text-[#94A3B8] truncate w-full">
              {player2?.team_name ?? 'En attente'}
            </div>
          </button>
        </div>

        {!bothPlayersReady && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-white/[0.08] text-sm text-[#B8C4E0] text-center">
            Ce match est à venir : les qualifiés du tour précédent ne sont pas encore tous connus.
          </div>
        )}

        {isBanned && isParticipant && (
          <div className="p-4 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
            Votre compte est suspendu ({currentUserProfile?.banned_reason || 'sanction admin'}).
            Vous ne pouvez plus déclarer de score ni déposer de recours.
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

        {/* Alertes d'état (disponibilité / prolongation / annulation) */}
        {readyClaimAuthor && match.status !== 'finished' && match.status !== 'cancelled' && (
          <div className="p-3.5 rounded-xl bg-[#050B24]/75 border border-[#34D399]/35 text-xs sm:text-sm text-[#CBD5E1] flex items-center gap-2.5">
            <Flag className="w-4 h-4 text-[#34D399] shrink-0" />
            <span>
              <span className="font-semibold text-white">{readyClaimAuthor}</span> s’est signalé
              prêt à jouer (adversaire inactif).
            </span>
          </div>
        )}

        {match.extension_status === 'pending' && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-[#FFE600]/35 space-y-3">
            <p className="text-sm text-[#CBD5E1]">
              Une prolongation de <span className="font-semibold text-white">48 heures</span> a été
              demandée pour jouer ce match.
            </p>
            {canRespondExtension ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchExtension({ match, accept: false }),
                      'Demande de prolongation refusée.'
                    )
                  }
                  className="min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-[#FCA5A5]"
                >
                  Refuser
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchExtension({ match, accept: true }),
                      'Prolongation de 48 h accordée.'
                    )
                  }
                  className="min-h-[48px] rounded-xl hud-btn-primary text-sm font-bold text-[#050B24]"
                >
                  Accepter (+48 h)
                </button>
              </div>
            ) : (
              <div className="text-xs text-[#B8C4E0]">En attente de la réponse de l’adversaire.</div>
            )}
          </div>
        )}

        {match.cancel_status === 'pending' && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-[#F87171]/35 space-y-3">
            <p className="text-sm text-[#CBD5E1]">
              Une <span className="font-semibold text-white">annulation d’un commun accord</span>{' '}
              a été proposée pour ce match.
            </p>
            {canRespondCancel ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchCancel({ matchId: match.id, accept: false }),
                      'Proposition d’annulation refusée.'
                    )
                  }
                  className="min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white"
                >
                  Refuser
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAction(
                      () => respondMatchCancel({ matchId: match.id, accept: true }),
                      'Match annulé d’un commun accord.'
                    )
                  }
                  className="min-h-[48px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-sm font-semibold text-white"
                >
                  Accepter l’annulation
                </button>
              </div>
            ) : (
              <div className="text-xs text-[#B8C4E0]">En attente de la réponse de l’adversaire.</div>
            )}
          </div>
        )}

        {/* Boutons d'organisation du match (Étape B) */}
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
                    'Votre disponibilité a été enregistrée.'
                  )
                }
                className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/75 hover:bg-[#0D1B4C] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#CBD5E1] flex items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Flag className="w-4 h-4 text-[#34D399] shrink-0" />
                <span>Je suis prêt, mon adversaire ne répond pas</span>
              </button>

              <button
                type="button"
                disabled={loading || match.extension_status === 'pending'}
                onClick={() =>
                  currentUserId &&
                  runAction(
                    () => requestMatchExtension(match.id, currentUserId),
                    'Demande de 48 h supplémentaires envoyée à votre adversaire.'
                  )
                }
                className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/75 hover:bg-[#0D1B4C] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#CBD5E1] flex items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Clock className="w-4 h-4 text-[#FFE600] shrink-0" />
                <span>Demander 48 h de plus</span>
              </button>

              <button
                type="button"
                disabled={loading || match.cancel_status === 'pending'}
                onClick={() =>
                  currentUserId &&
                  runAction(
                    () => requestMatchCancel(match.id, currentUserId),
                    'Proposition d’annulation envoyée à votre adversaire.'
                  )
                }
                className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/75 hover:bg-[#0D1B4C] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#FCA5A5] flex items-center justify-center gap-1.5 text-center transition-colors"
              >
                <XCircle className="w-4 h-4 shrink-0" />
                <span>Proposer d’annuler</span>
              </button>
            </div>
          )}

        {/* Comparatif des déclarations & captures des deux joueurs (Étape C) */}
        {(match.p1_submitted_at || match.p2_submitted_at || match.proof_image_url) && (
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#B8C4E0]">
              Déclarations & captures d’écran
            </h2>

            {match.p1_submitted_at || match.p2_submitted_at ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Slot Joueur 1 */}
                <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {player1?.pseudo ?? 'Joueur 1'}
                    </span>
                    {match.p1_submitted_at ? (
                      <span className="font-mono-num text-sm font-bold text-[#34D399]">
                        {match.p1_score1} - {match.p1_score2}
                        {match.p1_pen1 !== null && match.p1_pen2 !== null
                          ? ` (${match.p1_pen1}-${match.p1_pen2})`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Non déclaré</span>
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
                        alt={`Capture ${player1?.pseudo ?? 'Joueur 1'}`}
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
                      <span>Bannir {player1.pseudo} (capture truquée)</span>
                    </button>
                  )}
                </div>

                {/* Slot Joueur 2 */}
                <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {player2?.pseudo ?? 'Joueur 2'}
                    </span>
                    {match.p2_submitted_at ? (
                      <span className="font-mono-num text-sm font-bold text-[#34D399]">
                        {match.p2_score1} - {match.p2_score2}
                        {match.p2_pen1 !== null && match.p2_pen2 !== null
                          ? ` (${match.p2_pen1}-${match.p2_pen2})`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Non déclaré</span>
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
                        alt={`Capture ${player2?.pseudo ?? 'Joueur 2'}`}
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
                      <span>Bannir {player2.pseudo} (capture truquée)</span>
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
                    alt="Preuve du score"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-72 object-cover"
                  />
                </a>
              )
            )}
          </div>
        )}

        {/* Confirmation inline de bannissement par l'admin */}
        {isAdmin && banTarget && (
          <form
            onSubmit={handleBanUser}
            className="bg-[#EF4444]/10 border border-[#EF4444]/35 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#FCA5A5]">
                Bannir {banTarget.pseudo}
              </div>
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                aria-label="Fermer"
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
              placeholder="Motif du bannissement"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold"
            >
              Confirmer le bannissement
            </button>
          </form>
        )}

        {bothPlayersReady && match.status === 'pending_confirmation' && hasCallerSubmitted && (
          <div className="p-4 rounded-xl bg-[#050B24]/75 border border-white/[0.08] text-sm text-[#B8C4E0]">
            Votre score et votre capture d’écran sont enregistrés. En attente de la déclaration de
            votre adversaire (deux scores identiques valident immédiatement le match).
          </div>
        )}

        {match.status === 'disputed' && (
          <div className="p-4 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5] space-y-1.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>
                {match.appeal_status === 'pending'
                  ? 'Recours en cours d’examen : l’administrateur réexamine les captures et va rendre sa décision définitive.'
                  : 'Litige ouvert (scores différents ou contestés). L’administrateur tranche en comparant les deux captures.'}
              </span>
            </div>
            {match.appeal_reason && (
              <div className="pl-7 text-xs text-white/90">
                Motif du recours : {match.appeal_reason}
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
                  Voir la pièce complémentaire du recours
                </a>
              </div>
            )}
          </div>
        )}

        {/* Formulaire de saisie du score */}
        {showScoreEditor && (
          <form onSubmit={handleSubmitScore} className="space-y-4">
            <div className="text-xs font-semibold text-[#E2E8F0]">
              {isAdmin && (match.status === 'disputed' || adminEditMode || !callerSlot)
                ? 'Décision officielle de l’administrateur'
                : 'Déclarer mon score (capture d’écran obligatoire)'}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#050B24]/75 rounded-2xl p-3 border border-white/[0.08] text-center">
                <div className="text-xs text-[#B8C4E0] truncate mb-2">
                  {player1?.pseudo ?? 'Joueur 1'}
                </div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setScore1((s) => Math.max(0, s - 1))}
                    aria-label="Diminuer score joueur 1"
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
                    aria-label="Augmenter score joueur 1"
                    className="min-h-[48px] min-w-[48px] rounded-xl bg-[#091540] hover:bg-[#0D1B4C] border border-white/10 text-white flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="bg-[#050B24]/75 rounded-2xl p-3 border border-white/[0.08] text-center">
                <div className="text-xs text-[#B8C4E0] truncate mb-2">
                  {player2?.pseudo ?? 'Joueur 2'}
                </div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setScore2((s) => Math.max(0, s - 1))}
                    aria-label="Diminuer score joueur 2"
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
                    aria-label="Augmenter score joueur 2"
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
                  Match nul en élimination directe : saisissez les tirs au but (TAB)
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#B8C4E0] mb-1">
                      TAB {player1?.pseudo}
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
                      TAB {player2?.pseudo}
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
                  {proofFile
                    ? proofFile.name
                    : canPlayerDeclare && !isAdmin
                    ? 'Ajouter la capture d’écran du score (obligatoire)'
                    : 'Ajouter une capture d’écran (optionnel)'}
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
                  ? 'Enregistrement...'
                  : isAdmin && (match.status === 'disputed' || adminEditMode || !callerSlot)
                  ? 'Valider le score officiel (Admin)'
                  : 'Déclarer mon score avec capture'}
              </span>
            </button>
          </form>
        )}

        {/* Section Forfait Admin (Étape B) */}
        {isAdmin &&
          bothPlayersReady &&
          match.status !== 'finished' &&
          match.status !== 'cancelled' && (
            <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wide text-[#CBD5E1] flex items-center gap-1.5">
                  <Gavel className="w-4 h-4 text-[#FFE600]" />
                  <span>Forfait (Admin)</span>
                </div>
                <span className="text-[11px] text-[#94A3B8]">
                  {deadlineInfo.expired ? 'Date limite dépassée' : 'Ou absence avérée'}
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
                      `Forfait déclaré : ${player1?.pseudo ?? 'Joueur 1'} qualifié (3-0).`
                    )
                  }
                  className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-[#34D399]" />
                  <span>Forfait · Vainqueur {player1?.pseudo}</span>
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
                      `Forfait déclaré : ${player2?.pseudo ?? 'Joueur 2'} qualifié (0-3).`
                    )
                  }
                  className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-[#34D399]" />
                  <span>Forfait · Vainqueur {player2?.pseudo}</span>
                </button>
              </div>
            </div>
          )}

        {/* Recours unique sous 48h après décision admin (Étape C) */}
        {canRequestAppeal && !appealOpen && (
          <div className="bg-[#050B24]/75 rounded-2xl p-4 border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#B8C4E0]">
              Désaccord avec la décision de l’administrateur ? Vous disposez d’un{' '}
              <span className="text-white font-semibold">recours unique</span> sous 48 h.
            </div>
            <button
              type="button"
              onClick={() => setAppealOpen(true)}
              className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white shrink-0"
            >
              Demander un recours
            </button>
          </div>
        )}

        {canRequestAppeal && appealOpen && (
          <form
            onSubmit={handleSubmitAppeal}
            className="bg-[#050B24]/75 rounded-2xl p-4 border border-[#FFE600]/40 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white">Demander un recours (unique)</div>
              <button
                type="button"
                onClick={() => setAppealOpen(false)}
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
              placeholder="Expliquez pourquoi vous contestez la décision..."
              className="w-full p-3 rounded-xl bg-[#091540] border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
            />
            <label className="min-h-[48px] px-4 rounded-xl bg-[#091540] border border-dashed border-white/15 hover:border-[#FFE600] text-xs text-[#CBD5E1] flex items-center justify-center gap-2 cursor-pointer">
              <Camera className="w-4 h-4 text-[#FFE600]" />
              <span className="truncate">
                {appealProof ? appealProof.name : 'Joindre une nouvelle preuve (optionnel)'}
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
              Envoyer mon recours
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
              <span>Corriger le score (Admin)</span>
            </button>
          )}
      </div>
    </div>
  );
}
