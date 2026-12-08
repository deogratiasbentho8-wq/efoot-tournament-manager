import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Share2,
  Ticket,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { hasTournamentAdminAccess } from '../lib/admin';
import {
  formatRegistrationMode,
  formatTournamentDate,
  formatTournamentStatus,
  formatTournamentType,
  getKnockoutRoundLabel,
} from '../lib/formatters';
import {
  fetchProfiles,
  fetchTournamentDetail,
  finishTournament,
  registerForTournament,
  removePlayerFromTournament,
  setRoundDeadline,
  updateTournamentInfo,
  type TournamentBundle,
} from '../lib/tournamentApi';
import type { Player, Profile, RegistrationMode } from '../types/database';
import { BracketView } from './BracketView';
import { DraftLobbySection } from './DraftLobbySection';
import { MatchDetailView } from './MatchDetailView';
import { MatchesList } from './MatchesList';
import { PlayerDetailView } from './PlayerDetailView';
import { ShareCardModal } from './ShareCardModal';
import { StandingsTable } from './StandingsTable';
import { Avatar } from './ui/Avatar';

interface TournamentDetailViewProps {
  tournamentId: string;
  referredBy?: string | null;
  onBack: () => void;
  onTournamentUpdated?: () => void;
  onRequireAuth?: () => void;
  onSelectPublicProfile?: (userId: string) => void;
}

type DetailTab = 'info' | 'participants' | 'matches' | 'bracket' | 'standings';

function toDatetimeLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function TournamentDetailView({
  tournamentId,
  referredBy,
  onBack,
  onTournamentUpdated,
  onRequireAuth,
  onSelectPublicProfile,
}: TournamentDetailViewProps) {
  const { user, profile } = useAuth();
  const [bundle, setBundle] = useState<TournamentBundle | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const initializedTabForId = useRef<string | null>(null);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  // Partage & Image à partager (Étape E)
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Auto-inscription joueur
  const [regPseudo, setRegPseudo] = useState('');
  const [regTeam, setRegTeam] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  // Édition infos admin
  const [editingInfo, setEditingInfo] = useState(false);
  const [editStartDate, setEditStartDate] = useState('');
  const [editReward, setEditReward] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editRegMode, setEditRegMode] = useState<RegistrationMode>('automatic');
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  // Dates limites par tour (Étape B)
  const [deadlineInputs, setDeadlineInputs] = useState<Record<string, string>>({});
  const [savingDeadlineKey, setSavingDeadlineKey] = useState<string | null>(null);
  const [deadlineMsg, setDeadlineMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.pseudo && !regPseudo) {
      setRegPseudo(profile.pseudo);
    }
  }, [profile?.pseudo, regPseudo]);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [detail, profs] = await Promise.all([
        fetchTournamentDetail(tournamentId),
        fetchProfiles().catch(() => []),
      ]);
      setBundle(detail);
      setProfiles(profs);

      // Pré-remplir les inputs de dates limites existants
      const initialDeadlines: Record<string, string> = {};
      detail.roundDeadlines.forEach((d) => {
        const key = `${d.group_label || ''}::${d.round}`;
        initialDeadlines[key] = toDatetimeLocalInput(d.deadline_at);
      });
      detail.matches.forEach((m) => {
        if (m.deadline_at) {
          const key = `${m.group_label || ''}::${m.round}`;
          if (!initialDeadlines[key]) {
            initialDeadlines[key] = toDatetimeLocalInput(m.deadline_at);
          }
        }
      });
      setDeadlineInputs(initialDeadlines);

      if (initializedTabForId.current !== tournamentId) {
        initializedTabForId.current = tournamentId;
        if (detail.tournament.status === 'draft') {
          setActiveTab('info');
        } else if (detail.tournament.format === 'knockout') {
          setActiveTab('bracket');
        } else {
          setActiveTab('standings');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le tournoi.');
    } finally {
      setLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    setLoading(true);
    setSelectedPlayerId(null);
    setSelectedMatchId(null);
    initializedTabForId.current = null;
    loadData();
  }, [loadData]);

  const playersMap = useMemo(() => {
    const map = new Map<string, Player>();
    bundle?.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [bundle]);

  const handleRefresh = async () => {
    await loadData();
    onTournamentUpdated?.();
  };

  const handleFinishTournament = async () => {
    if (!bundle) return;
    setFinishing(true);
    try {
      await finishTournament(bundle.tournament.id);
      await handleRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de clôturer le tournoi.');
    } finally {
      setFinishing(false);
    }
  };

  const handleCopyLink = async (shareUrl: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.createElement('input');
        input.value = shareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setError('Impossible de copier le lien dans le presse-papier.');
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!bundle || !user) return;
    setRegError(null);
    setRegSuccess(null);

    if (profile?.is_banned) {
      setRegError('Votre compte est suspendu et ne peut pas s’inscrire à un tournoi.');
      return;
    }

    if (!regPseudo.trim() || !regTeam.trim()) {
      setRegError('Renseignez votre pseudo eFootball et votre équipe.');
      return;
    }

    setRegLoading(true);
    try {
      const created = await registerForTournament({
        tournament: bundle.tournament,
        userId: user.id,
        pseudo: regPseudo,
        team_name: regTeam,
        referredBy,
      });
      setRegSuccess(
        created.registration_status === 'pending'
          ? 'Votre demande d’inscription a bien été envoyée à l’administrateur.'
          : 'Inscription confirmée ! Votre place est réservée.'
      );
      setRegTeam('');
      await handleRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de finaliser l’inscription.';
      if (msg.includes('players_tournament_pseudo_unique')) {
        setRegError('Ce pseudo eFootball est déjà utilisé dans ce tournoi.');
      } else if (msg.includes('idx_players_tournament_user_unique')) {
        setRegError('Vous êtes déjà inscrit à ce tournoi.');
      } else if (msg.includes('complet')) {
        setRegError('Ce tournoi est complet.');
      } else {
        setRegError(msg);
      }
    } finally {
      setRegLoading(false);
    }
  };

  const handleWithdraw = async (playerId: string) => {
    setRegError(null);
    setRegSuccess(null);
    setRegLoading(true);
    try {
      await removePlayerFromTournament(playerId);
      setRegSuccess('Votre inscription a été annulée.');
      await handleRefresh();
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Impossible d’annuler l’inscription.');
    } finally {
      setRegLoading(false);
    }
  };

  const openInfoEditor = () => {
    if (!bundle) return;
    setEditStartDate(toDatetimeLocalInput(bundle.tournament.start_date));
    setEditReward(bundle.tournament.reward_text ?? '');
    setEditRules(bundle.tournament.rules_text ?? '');
    setEditRegMode(bundle.tournament.registration_mode ?? 'automatic');
    setInfoError(null);
    setEditingInfo(true);
  };

  const handleSaveInfo = async (e: FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setSavingInfo(true);
    setInfoError(null);
    try {
      await updateTournamentInfo(bundle.tournament.id, {
        start_date: editStartDate ? new Date(editStartDate).toISOString() : null,
        reward_text: editReward.trim() || null,
        rules_text: editRules.trim() || null,
        registration_mode: editRegMode,
      });
      setEditingInfo(false);
      await handleRefresh();
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : 'Impossible d’enregistrer les informations.');
    } finally {
      setSavingInfo(false);
    }
  };

  const handleSaveRoundDeadline = async (
    round: number,
    groupLabel: string,
    key: string
  ) => {
    if (!bundle) return;
    const val = deadlineInputs[key];
    if (!val) return;
    setSavingDeadlineKey(key);
    setDeadlineMsg(null);
    setError(null);
    try {
      await setRoundDeadline({
        tournamentId: bundle.tournament.id,
        round,
        groupLabel,
        deadlineAt: val,
      });
      setDeadlineMsg('Date limite enregistrée pour ce tour.');
      await handleRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la date limite.'
      );
    } finally {
      setSavingDeadlineKey(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-32 rounded-xl hud-card animate-pulse" />
        <div className="h-36 rounded-2xl hud-card animate-pulse" />
        <div className="h-64 rounded-2xl hud-card animate-pulse" />
      </div>
    );
  }

  if (error && !bundle) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4E0] hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour aux tournois</span>
        </button>
        <div className="hud-card rounded-2xl p-6 border-[#EF4444]/40 text-sm text-[#FCA5A5]">
          {error}
        </div>
      </div>
    );
  }

  if (!bundle) return null;

  const { tournament, players, matches, standings } = bundle;
  const isAdmin = hasTournamentAdminAccess(user, tournament.created_by);

  // Page de match dédiée
  const selectedMatch = selectedMatchId
    ? matches.find((m) => m.id === selectedMatchId) ?? null
    : null;

  if (selectedMatch) {
    return (
      <MatchDetailView
        match={selectedMatch}
        tournament={tournament}
        allMatches={matches}
        player1={selectedMatch.player1_id ? playersMap.get(selectedMatch.player1_id) ?? null : null}
        player2={selectedMatch.player2_id ? playersMap.get(selectedMatch.player2_id) ?? null : null}
        currentUserId={user?.id ?? null}
        currentUserEmail={user?.email ?? null}
        currentUserProfile={profile}
        onBack={() => setSelectedMatchId(null)}
        onUpdated={handleRefresh}
        onSelectPlayer={(pid) => {
          setSelectedMatchId(null);
          setSelectedPlayerId(pid);
        }}
      />
    );
  }

  // Page joueur dédiée (ou profil public si user_id lié)
  if (selectedPlayerId && playersMap.has(selectedPlayerId)) {
    const selectedPlayer = playersMap.get(selectedPlayerId)!;
    return (
      <PlayerDetailView
        player={selectedPlayer}
        tournamentName={tournament.name}
        matches={matches}
        playersMap={playersMap}
        onBack={() => setSelectedPlayerId(null)}
        onSelectMatch={(m) => setSelectedMatchId(m.id)}
        onOpenPublicProfile={
          selectedPlayer.user_id && onSelectPublicProfile
            ? () => onSelectPublicProfile(selectedPlayer.user_id!)
            : undefined
        }
      />
    );
  }

  const approvedPlayers = players.filter(
    (p) => !p.registration_status || p.registration_status === 'approved'
  );
  const myPlayer = user ? players.find((p) => p.user_id === user.id) ?? null : null;
  const isFull = approvedPlayers.length >= tournament.max_players;
  const registrationMode = tournament.registration_mode ?? 'automatic';

  // Lien d'invitation contenant l'ID du joueur connecté qui partage (Étape E)
  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?tournoi=${tournament.id}${
          user ? `&ref=${encodeURIComponent(user.id)}` : ''
        }`
      : '';
  const whatsappText = `Rejoins le tournoi eFootball Mobile "${tournament.name}" (${approvedPlayers.length}/${tournament.max_players} places) : ${shareUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const allMatchesFinished =
    matches.length > 0 && matches.every((m) => m.status === 'finished' || m.status === 'cancelled');

  // Liste des tours distincts pour le calendrier des dates limites (Étape B)
  const koMatches = matches.filter(
    (m) => tournament.format === 'knockout' || (tournament.format === 'groups_knockout' && !m.group_label)
  );
  const maxKoRound =
    koMatches.length > 0 ? Math.max(...koMatches.map((m) => m.round)) : 1;

  const roundSlots: { key: string; round: number; groupLabel: string; label: string }[] = [];
  const seenKeys = new Set<string>();
  matches.forEach((m) => {
    const groupLabel = m.group_label || '';
    const key = `${groupLabel}::${m.round}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    let label = '';
    if (tournament.format === 'league') {
      label = `Journée ${m.round}`;
    } else if (tournament.format === 'groups_knockout' && m.group_label) {
      label = `Groupe ${m.group_label} · Journée ${m.round}`;
    } else {
      label = getKnockoutRoundLabel(Math.max(0, maxKoRound - m.round));
    }
    roundSlots.push({ key, round: m.round, groupLabel, label });
  });

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'info', label: 'Infos et règlement' },
    { id: 'participants', label: `Participants (${approvedPlayers.length})` },
    { id: 'matches', label: 'Matchs' },
    { id: 'bracket', label: 'Bracket' },
    { id: 'standings', label: 'Classement' },
  ];

  return (
    <div className="space-y-5 animate-enter">
      {/* Barre retour + clôturer */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4E0] hover:text-white pr-3"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Tournois</span>
        </button>

        {isAdmin && tournament.status === 'ongoing' && (
          <button
            type="button"
            disabled={finishing}
            onClick={handleFinishTournament}
            className={`min-h-[48px] px-4 rounded-xl text-sm flex items-center gap-1.5 transition-colors ${
              allMatchesFinished
                ? 'hud-btn-primary text-[#050B24] font-bold'
                : 'bg-[#091540]/85 hover:bg-[#0D1B4C] text-[#E2E8F0] font-semibold border border-white/10'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{finishing ? 'Clôture...' : 'Clôturer le tournoi'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* En-tête complet du tournoi */}
      <section className="hud-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold mb-1.5">
              <span
                className={
                  tournament.status === 'ongoing'
                    ? 'text-[#34D399]'
                    : tournament.status === 'draft'
                    ? 'text-[#FFE600]'
                    : 'text-[#94A3B8]'
                }
              >
                {formatTournamentStatus(tournament.status)}
              </span>
              <span aria-hidden="true" className="text-[#94A3B8]">·</span>
              <span className="text-[#CBD5E1]">{formatTournamentType(tournament.format)}</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-wide uppercase">
              {tournament.name}
            </h1>
          </div>

          {/* Boutons de partage + Image promo */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopyLink(shareUrl)}
              className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/80 hover:bg-[#0D1B4C] border border-white/10 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-[#34D399]" />
                  <span className="text-[#34D399]">Lien copié</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#B8C4E0]" />
                  <span>Copier le lien</span>
                </>
              )}
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-3.5 rounded-xl bg-[#34D399]/12 hover:bg-[#34D399]/22 border border-[#34D399]/35 text-xs sm:text-sm font-semibold text-[#34D399] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Partager sur WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/80 hover:bg-[#0D1B4C] border border-[#FFE600]/30 text-xs sm:text-sm font-semibold text-[#FFE600] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ImageIcon className="w-4 h-4" />
              <span>Image promo</span>
            </button>
          </div>
        </div>

        {/* Métadonnées clés */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Gamepad2 className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>Jeu</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1 truncate">
              eFootball Mobile
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>Places</span>
            </div>
            <div className="font-mono-num text-xs sm:text-sm font-semibold text-white mt-1">
              {approvedPlayers.length}/{tournament.max_players}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>Date de début</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1 truncate">
              {formatTournamentDate(tournament.start_date)}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>Lieu</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1">En ligne</div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Ticket className="w-3.5 h-3.5 text-[#34D399]" />
              <span>Entrée</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#34D399] mt-1">
              Entrée gratuite
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>Récompense</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1 truncate">
              {tournament.reward_text?.trim() || 'Titre de champion'}
            </div>
          </div>
        </div>

        {/* Bloc d'inscription joueur lorsque les inscriptions sont ouvertes */}
        {tournament.status === 'draft' && (
          <div className="pt-2 border-t border-white/[0.08] space-y-3">
            {regError && (
              <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-xs sm:text-sm text-[#FCA5A5]">
                {regError}
              </div>
            )}
            {regSuccess && (
              <div className="p-3 rounded-xl bg-[#34D399]/15 border border-[#34D399]/35 text-xs sm:text-sm text-[#86EFAC]">
                {regSuccess}
              </div>
            )}

            {myPlayer ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#050B24]/80 rounded-xl p-3.5 border border-white/[0.08]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserCheck
                    className={`w-5 h-5 shrink-0 ${
                      myPlayer.registration_status === 'rejected'
                        ? 'text-[#F87171]'
                        : myPlayer.registration_status === 'pending'
                        ? 'text-[#FFE600]'
                        : 'text-[#34D399]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {myPlayer.pseudo} ({myPlayer.team_name})
                    </div>
                    <div className="text-xs text-[#B8C4E0]">
                      {myPlayer.registration_status === 'pending'
                        ? 'Demande en attente de validation par l’administrateur'
                        : myPlayer.registration_status === 'rejected'
                        ? 'Votre demande d’inscription a été refusée'
                        : 'Inscrit · Votre place est réservée'}
                    </div>
                  </div>
                </div>

                {myPlayer.registration_status !== 'rejected' && (
                  <button
                    type="button"
                    disabled={regLoading}
                    onClick={() => handleWithdraw(myPlayer.id)}
                    className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#FCA5A5] shrink-0 transition-colors"
                  >
                    {regLoading ? 'Annulation...' : 'Annuler mon inscription'}
                  </button>
                )}
              </div>
            ) : !user ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#050B24]/80 rounded-xl p-3.5 border border-white/[0.08]">
                <div className="text-xs sm:text-sm text-[#CBD5E1]">
                  Mode d’inscription :{' '}
                  <span className="font-semibold text-white">
                    {formatRegistrationMode(registrationMode)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="min-h-[48px] px-5 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Se connecter pour s’inscrire</span>
                </button>
              </div>
            ) : profile?.is_banned ? (
              <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5] text-center">
                Votre compte est suspendu ({profile.banned_reason || 'décision admin'}). Inscription impossible.
              </div>
            ) : isFull && registrationMode === 'automatic' ? (
              <div className="p-3.5 rounded-xl bg-[#050B24]/80 border border-white/[0.08] text-sm text-[#B8C4E0] text-center">
                Tournoi complet ({approvedPlayers.length}/{tournament.max_players} places occupées).
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#B8C4E0]">
                  <span>
                    Inscription :{' '}
                    <span className="text-white font-medium">
                      {formatRegistrationMode(registrationMode)}
                    </span>
                  </span>
                  <span className="font-mono-num">
                    {Math.max(0, tournament.max_players - approvedPlayers.length)} place(s) restante(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5">
                  <input
                    type="text"
                    required
                    value={regPseudo}
                    onChange={(e) => setRegPseudo(e.target.value)}
                    placeholder="Pseudo eFootball"
                    aria-label="Pseudo eFootball"
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                  <input
                    type="text"
                    required
                    value={regTeam}
                    onChange={(e) => setRegTeam(e.target.value)}
                    placeholder="Équipe / Club (ex. Real Madrid)"
                    aria-label="Équipe ou club"
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                  <button
                    type="submit"
                    disabled={regLoading}
                    className="min-h-[48px] px-5 rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap transition-all"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>
                      {regLoading
                        ? 'Envoi...'
                        : registrationMode === 'on_request'
                        ? 'Demander à m’inscrire'
                        : 'M’inscrire'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </section>

      {/* 5 onglets horizontaux */}
      <div className="hud-card rounded-xl p-1 overflow-x-auto no-scrollbar">
        <div className="flex sm:grid sm:grid-cols-5 gap-1 min-w-max sm:min-w-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[48px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Onglet 1 : Infos et règlement */}
      {activeTab === 'info' && (
        <div className="space-y-4 animate-enter">
          <div className="hud-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white uppercase tracking-wide">
                Informations générales
              </h2>
              {isAdmin && !editingInfo && (
                <button
                  type="button"
                  onClick={openInfoEditor}
                  className="min-h-[48px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Modifier</span>
                </button>
              )}
            </div>

            {editingInfo ? (
              <form onSubmit={handleSaveInfo} className="space-y-4">
                {infoError && (
                  <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
                    {infoError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                      Date et heure de début
                    </label>
                    <input
                      type="datetime-local"
                      value={editStartDate}
                      onChange={(e) => setEditStartDate(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                      Mode d’inscription
                    </label>
                    <select
                      value={editRegMode}
                      onChange={(e) => setEditRegMode(e.target.value as RegistrationMode)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                    >
                      <option value="automatic">Automatique (place réservée)</option>
                      <option value="on_request">Sur demande (validation admin)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                    Récompense du champion
                  </label>
                  <input
                    type="text"
                    value={editReward}
                    onChange={(e) => setEditReward(e.target.value)}
                    placeholder="Ex. Carte cadeau / Titre de champion"
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                    Règlement du tournoi
                  </label>
                  <textarea
                    rows={5}
                    value={editRules}
                    onChange={(e) => setEditRules(e.target.value)}
                    placeholder="Durée des matchs, conditions, fair-play..."
                    className="w-full p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingInfo(false)}
                    className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-[#E2E8F0]"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={savingInfo}
                    className="min-h-[48px] px-5 rounded-xl hud-btn-primary text-sm font-bold text-[#050B24]"
                  >
                    {savingInfo ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </form>
            ) : (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">Jeu & plateforme</dt>
                  <dd className="font-semibold text-white mt-0.5">eFootball Mobile · En ligne</dd>
                </div>
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">Format & inscriptions</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {formatTournamentType(tournament.format)} ·{' '}
                    {formatRegistrationMode(registrationMode)}
                  </dd>
                </div>
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">Date de début</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {formatTournamentDate(tournament.start_date)}
                  </dd>
                </div>
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">Entrée & récompense</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    Entrée gratuite · {tournament.reward_text?.trim() || 'Titre de champion'}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="hud-card rounded-2xl p-5 space-y-2.5">
            <h2 className="text-base font-bold text-white uppercase tracking-wide">Règlement</h2>
            <p className="text-sm text-[#CBD5E1] whitespace-pre-line leading-relaxed">
              {tournament.rules_text?.trim() ||
                'Matchs en ligne 1 contre 1 sur eFootball Mobile. Chaque joueur déclare son score avec capture d’écran obligatoire. Respect des dates limites par tour (possibilité de demander +48 h ou de signaler un adversaire inactif).'}
            </p>
          </div>
        </div>
      )}

      {/* Onglet 2 : Participants */}
      {activeTab === 'participants' &&
        (tournament.status === 'draft' ? (
          <DraftLobbySection
            tournament={tournament}
            players={players}
            profiles={profiles}
            isAdmin={isAdmin}
            onUpdated={handleRefresh}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
          />
        ) : (
          <div className="hud-card rounded-2xl overflow-hidden animate-enter">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
                <Users className="w-4 h-4 text-[#FFE600]" />
                <span>
                  Participants ({approvedPlayers.length}/{tournament.max_players})
                </span>
              </h2>
            </div>

            {approvedPlayers.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#B8C4E0]">
                Aucun participant enregistré.
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.08]">
                {approvedPlayers.map((p, index) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedPlayerId(p.id)}
                      className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 min-h-[60px] text-left hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono-num text-xs text-[#94A3B8] w-5 shrink-0">
                          {index + 1}.
                        </span>
                        <Avatar name={p.pseudo} src={p.photo_url} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {p.pseudo}
                          </div>
                          <div className="text-xs text-[#B8C4E0] truncate">{p.team_name}</div>
                        </div>
                      </div>
                      <span className="text-xs text-[#FFE600] font-semibold shrink-0">
                        Fiche joueur
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}

      {/* Onglet 3 : Matchs & Calendrier avec dates limites (Étape B) */}
      {activeTab === 'matches' &&
        (tournament.status === 'draft' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            Les matchs et dates limites seront générés dès le lancement du tournoi.
          </div>
        ) : (
          <div className="space-y-5 animate-enter">
            {isAdmin && roundSlots.length > 0 && (
              <section className="hud-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#FFE600]" />
                    <span>Dates limites par tour (Admin)</span>
                  </h2>
                </div>

                {deadlineMsg && (
                  <div className="p-3 rounded-xl bg-[#34D399]/15 border border-[#34D399]/35 text-xs text-[#86EFAC]">
                    {deadlineMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {roundSlots.map((slot) => (
                    <div
                      key={slot.key}
                      className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08] space-y-2"
                    >
                      <div className="text-xs font-semibold text-[#E2E8F0]">{slot.label}</div>
                      <div className="flex items-center gap-2">
                        <input
                          type="datetime-local"
                          value={deadlineInputs[slot.key] ?? ''}
                          onChange={(e) =>
                            setDeadlineInputs((prev) => ({
                              ...prev,
                              [slot.key]: e.target.value,
                            }))
                          }
                          className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl bg-[#091540] border border-white/10 text-white text-xs focus:outline-none focus:border-[#FFE600]"
                        />
                        <button
                          type="button"
                          disabled={!deadlineInputs[slot.key] || savingDeadlineKey === slot.key}
                          onClick={() =>
                            handleSaveRoundDeadline(slot.round, slot.groupLabel, slot.key)
                          }
                          className="min-h-[48px] px-3.5 rounded-xl hud-btn-primary disabled:opacity-40 text-[#050B24] text-xs font-bold shrink-0"
                        >
                          {savingDeadlineKey === slot.key ? '...' : 'Appliquer'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <MatchesList
              format={tournament.format}
              matches={matches}
              playersMap={playersMap}
              onSelectMatch={(m) => setSelectedMatchId(m.id)}
            />
          </div>
        ))}

      {/* Onglet 4 : Bracket */}
      {activeTab === 'bracket' &&
        (tournament.status === 'draft' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            Le bracket sera disponible dès le lancement du tournoi.
          </div>
        ) : tournament.format === 'league' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            Ce tournoi se joue au format Championnat : consultez l’onglet Classement et l’onglet Matchs.
          </div>
        ) : (
          <BracketView
            matches={matches}
            playersMap={playersMap}
            onSelectMatch={(m) => setSelectedMatchId(m.id)}
          />
        ))}

      {/* Onglet 5 : Classement */}
      {activeTab === 'standings' &&
        (tournament.status === 'draft' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            Le classement sera initialisé au lancement du tournoi.
          </div>
        ) : tournament.format === 'knockout' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            Ce tournoi se joue en élimination directe : consultez l’onglet Bracket.
          </div>
        ) : (
          <StandingsTable
            format={tournament.format}
            standings={standings}
            matches={matches}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
          />
        ))}

      <ShareCardModal
        open={shareModalOpen}
        tournament={tournament}
        approvedCount={approvedPlayers.length}
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}
