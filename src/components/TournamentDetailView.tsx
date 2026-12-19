import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Award,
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
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { hasTournamentAdminAccess, isSuperAdminEmail } from '../lib/admin';
import {
  formatCompetitionCategory,
  formatMatchRoundLabel,
  formatRegistrationMode,
  formatTournamentDate,
  formatTournamentStatus,
  formatTournamentType,
} from '../lib/formatters';
import { getGameLabel, getProfileGamePseudo, getRecordGame } from '../lib/games';
import { getTournamentCategory } from '../lib/leaderboard';
import {
  fetchProfiles,
  fetchTournamentDetail,
  finishTournament,
  registerForTournament,
  removePlayerFromTournament,
  setRoundDeadline,
  setTournamentCategory,
  updateTournamentInfo,
  type TournamentBundle,
} from '../lib/tournamentApi';
import type { CompetitionCategory, Player, Profile, RegistrationMode } from '../types/database';
import { BracketView } from './BracketView';
import { ChatPanel } from './ChatPanel';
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
  onGoToProfile?: () => void;
  onSelectPublicProfile?: (userId: string) => void;
}

type DetailTab = 'info' | 'participants' | 'matches' | 'bracket' | 'standings' | 'chat';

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
  onGoToProfile,
  onSelectPublicProfile,
}: TournamentDetailViewProps) {
  const { user, profile } = useAuth();
  const { lang, t } = useTranslation();
  const [bundle, setBundle] = useState<TournamentBundle | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const initializedTabForId = useRef<string | null>(null);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [updatingCategory, setUpdatingCategory] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const [regPseudo, setRegPseudo] = useState('');
  const [regTeam, setRegTeam] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  const [editingInfo, setEditingInfo] = useState(false);
  const [editStartDate, setEditStartDate] = useState('');
  const [editReward, setEditReward] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editRegMode, setEditRegMode] = useState<RegistrationMode>('automatic');
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  const [deadlineInputs, setDeadlineInputs] = useState<Record<string, string>>({});
  const [savingDeadlineKey, setSavingDeadlineKey] = useState<string | null>(null);
  const [deadlineMsg, setDeadlineMsg] = useState<string | null>(null);

  const prefilledForId = useRef<string | null>(null);

  useEffect(() => {
    if (bundle?.tournament && profile) {
      if (prefilledForId.current !== bundle.tournament.id) {
        prefilledForId.current = bundle.tournament.id;
        setRegPseudo(getProfileGamePseudo(profile, getRecordGame(bundle.tournament)));
      }
    } else if (profile?.pseudo && !regPseudo) {
      setRegPseudo(profile.pseudo);
    }
  }, [bundle?.tournament, profile, regPseudo]);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [detail, profs] = await Promise.all([
        fetchTournamentDetail(tournamentId),
        fetchProfiles().catch(() => []),
      ]);
      setBundle(detail);
      setProfiles(profs);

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
      setError(translateErrorMessage(err, t, t.errors.tournamentLoad));
    } finally {
      setLoading(false);
    }
  }, [tournamentId, t]);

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
      setError(translateErrorMessage(err, t, t.errors.tournamentClose));
    } finally {
      setFinishing(false);
    }
  };

  const handleChangeCategory = async (nextCategory: CompetitionCategory) => {
    if (!bundle) return;
    setUpdatingCategory(true);
    setError(null);
    try {
      await setTournamentCategory(bundle.tournament.id, nextCategory);
      await handleRefresh();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setUpdatingCategory(false);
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
      setError(t.errors.copyFailed);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!bundle || !user) return;
    setRegError(null);
    setRegSuccess(null);

    if (profile?.is_banned) {
      setRegError(t.errors.accountBannedRegister);
      return;
    }

    const category = getTournamentCategory(bundle.tournament);
    if (category === 'university' && !profile?.university?.trim()) {
      setRegError(t.errors.universityRequiredProfile);
      return;
    }
    if (category === 'inter_state' && !profile?.country?.trim()) {
      setRegError(t.errors.countryRequiredProfile);
      return;
    }

    if (!regPseudo.trim() || !regTeam.trim()) {
      setRegError(t.errors.missingPseudoAndTeam);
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
          ? t.tournaments.regPending
          : t.tournaments.regConfirmed
      );
      setRegTeam('');
      await handleRefresh();
    } catch (err) {
      setRegError(translateErrorMessage(err, t, t.errors.registrationFailed));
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
      setRegSuccess(null);
      await handleRefresh();
    } catch (err) {
      setRegError(translateErrorMessage(err, t, t.errors.withdrawFailed));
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
      setInfoError(translateErrorMessage(err, t, t.errors.saveInfoFailed));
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
      setDeadlineMsg(t.tournaments.deadlineSaved);
      await handleRefresh();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.saveDeadlineFailed));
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
          <span>{t.tournaments.backToTournaments}</span>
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
  const isSuperAdmin = isSuperAdminEmail(user?.email);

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
  const tournamentCategory = getTournamentCategory(tournament);
  const missingUniversityForCategory =
    tournamentCategory === 'university' && !profile?.university?.trim();
  const missingCountryForCategory =
    tournamentCategory === 'inter_state' && !profile?.country?.trim();

  const tournamentGame = getRecordGame(tournament);
  const tournamentGameLabel = getGameLabel(tournamentGame);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?tournoi=${tournament.id}${
          user ? `&ref=${encodeURIComponent(user.id)}` : ''
        }`
      : '';
  const whatsappText = interpolate(t.tournaments.whatsappInviteText, {
    game: tournamentGameLabel,
    name: tournament.name,
    current: approvedPlayers.length,
    max: tournament.max_players,
    url: shareUrl,
  });
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const allMatchesFinished =
    matches.length > 0 && matches.every((m) => m.status === 'finished' || m.status === 'cancelled');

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

    const label = formatMatchRoundLabel(
      tournament.format,
      m.round,
      m.group_label,
      maxKoRound,
      lang
    );
    roundSlots.push({ key, round: m.round, groupLabel, label });
  });

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'info', label: t.tournaments.tabs.info },
    {
      id: 'participants',
      label: interpolate(t.tournaments.tabs.participants, { count: approvedPlayers.length }),
    },
    { id: 'matches', label: t.tournaments.tabs.matches },
    { id: 'bracket', label: t.tournaments.tabs.bracket },
    { id: 'standings', label: t.tournaments.tabs.standings },
    { id: 'chat', label: t.tournaments.tabs.chat },
  ];

  return (
    <div className="space-y-5 animate-enter">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4E0] hover:text-white pr-3"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.nav.tournaments}</span>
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
            <span>{finishing ? t.tournaments.closing : t.tournaments.closeTournament}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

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
                {formatTournamentStatus(tournament.status, lang)}
              </span>
              <span aria-hidden="true" className="text-[#94A3B8]">·</span>
              <span className="text-[#CBD5E1]">{formatTournamentType(tournament.format, lang)}</span>
              <span aria-hidden="true" className="text-[#94A3B8]">·</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wider ${
                  tournamentCategory === 'university'
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]'
                    : tournamentCategory === 'inter_state'
                    ? 'bg-[#A855F7]/15 border-[#A855F7]/45 text-[#D8B4FE]'
                    : 'bg-white/5 border-white/10 text-[#94A3B8]'
                }`}
              >
                <Award className="w-3 h-3" />
                <span>{formatCompetitionCategory(tournamentCategory, lang)}</span>
              </span>
              <span className="text-[11px] text-[#94A3B8]">
                {tournamentCategory !== 'friendly'
                  ? t.tournaments.officialPointsActive
                  : t.tournaments.unofficialNoPoints}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-wide uppercase">
              {tournament.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSuperAdmin && (
              <select
                aria-label={t.tournaments.changeCategoryLabel}
                disabled={updatingCategory}
                value={tournamentCategory}
                onChange={(e) => handleChangeCategory(e.target.value as CompetitionCategory)}
                className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-[#FFE600]/40 text-xs sm:text-sm font-semibold text-[#FFE600] focus:outline-none focus:border-[#FFE600] disabled:opacity-50"
              >
                <option value="university">{t.categories.university}</option>
                <option value="inter_state">{t.categories.inter_state}</option>
                <option value="friendly">{t.categories.friendly}</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => handleCopyLink(shareUrl)}
              className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/80 hover:bg-[#0D1B4C] border border-white/10 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-[#34D399]" />
                  <span className="text-[#34D399]">{t.common.linkCopied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#B8C4E0]" />
                  <span>{t.common.copyLink}</span>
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
              <span>{t.common.shareWhatsapp}</span>
            </a>

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/80 hover:bg-[#0D1B4C] border border-[#FFE600]/30 text-xs sm:text-sm font-semibold text-[#FFE600] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ImageIcon className="w-4 h-4" />
              <span>{t.tournaments.promoImage}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Gamepad2 className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>{t.tournaments.metaGame}</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1 truncate">
              {tournamentGameLabel}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>{t.tournaments.metaSpots}</span>
            </div>
            <div className="font-mono-num text-xs sm:text-sm font-semibold text-white mt-1">
              {approvedPlayers.length}/{tournament.max_players}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>{t.tournaments.metaStartDate}</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1 truncate">
              {formatTournamentDate(tournament.start_date, lang)}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>{t.tournaments.metaLocation}</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1">
              {t.common.online}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Ticket className="w-3.5 h-3.5 text-[#34D399]" />
              <span>{t.tournaments.metaEntry}</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#34D399] mt-1">
              {t.common.freeEntry}
            </div>
          </div>

          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>{t.tournaments.metaReward}</span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1 truncate">
              {tournament.reward_text?.trim() || t.common.championTitleDefault}
            </div>
          </div>
        </div>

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
                        ? t.tournaments.regPending
                        : myPlayer.registration_status === 'rejected'
                        ? t.tournaments.regRejected
                        : t.tournaments.regConfirmed}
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
                    {regLoading ? t.tournaments.cancelling : t.tournaments.withdraw}
                  </button>
                )}
              </div>
            ) : !user ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#050B24]/80 rounded-xl p-3.5 border border-white/[0.08]">
                <div className="text-xs sm:text-sm text-[#CBD5E1]">
                  {t.tournaments.regModeLabel}{' '}
                  <span className="font-semibold text-white">
                    {formatRegistrationMode(registrationMode, lang)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="min-h-[48px] px-5 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{t.tournaments.signInToRegister}</span>
                </button>
              </div>
            ) : profile?.is_banned ? (
              <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5] text-center">
                {interpolate(t.tournaments.bannedCannotRegister, {
                  reason: profile.banned_reason || t.tournaments.defaultBanReason,
                })}
              </div>
            ) : isFull && registrationMode === 'automatic' ? (
              <div className="p-3.5 rounded-xl bg-[#050B24]/80 border border-white/[0.08] text-sm text-[#B8C4E0] text-center">
                {interpolate(t.tournaments.fullBanner, {
                  current: approvedPlayers.length,
                  max: tournament.max_players,
                })}
              </div>
            ) : missingUniversityForCategory || missingCountryForCategory ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FFE600]/10 rounded-xl p-3.5 border border-[#FFE600]/35">
                <p className="text-xs sm:text-sm text-[#FFE600] font-medium">
                  {missingUniversityForCategory
                    ? t.tournaments.categoryRequiredUniversityBanner
                    : t.tournaments.categoryRequiredCountryBanner}
                </p>
                {(onGoToProfile || onRequireAuth) && (
                  <button
                    type="button"
                    onClick={onGoToProfile ?? onRequireAuth}
                    className="min-h-[44px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
                  >
                    {t.tournaments.completeProfileBtn}
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#B8C4E0]">
                  <span>
                    {t.tournaments.regModeLabel}{' '}
                    <span className="text-white font-medium">
                      {formatRegistrationMode(registrationMode, lang)}
                    </span>
                  </span>
                  <span className="font-mono-num">
                    {interpolate(t.tournaments.spotsRemaining, {
                      count: Math.max(0, tournament.max_players - approvedPlayers.length),
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5">
                  <input
                    type="text"
                    required
                    value={regPseudo}
                    onChange={(e) => setRegPseudo(e.target.value)}
                    placeholder={t.tournaments.pseudoPlaceholder}
                    aria-label={t.tournaments.pseudoPlaceholder}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                  <input
                    type="text"
                    required
                    value={regTeam}
                    onChange={(e) => setRegTeam(e.target.value)}
                    placeholder={t.tournaments.teamPlaceholder}
                    aria-label={t.tournaments.teamPlaceholder}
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
                        ? t.tournaments.sending
                        : registrationMode === 'on_request'
                        ? t.tournaments.requestJoin
                        : t.tournaments.joinNow}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </section>

      <div className="hud-card rounded-xl p-1 overflow-x-auto no-scrollbar">
        <div className="flex sm:grid sm:grid-cols-6 gap-1 min-w-max sm:min-w-0">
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

      {activeTab === 'info' && (
        <div className="space-y-4 animate-enter">
          <div className="hud-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white uppercase tracking-wide">
                {t.tournaments.generalInfo}
              </h2>
              {isAdmin && !editingInfo && (
                <button
                  type="button"
                  onClick={openInfoEditor}
                  className="min-h-[48px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>{t.common.edit}</span>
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
                      {t.tournaments.startDatetimeLabel}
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
                      {t.createTournament.regModeLabel}
                    </label>
                    <select
                      value={editRegMode}
                      onChange={(e) => setEditRegMode(e.target.value as RegistrationMode)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                    >
                      <option value="automatic">
                        {t.statuses.registration.automatic}
                      </option>
                      <option value="on_request">
                        {t.statuses.registration.on_requestFull}
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                    {t.tournaments.rewardLabel}
                  </label>
                  <input
                    type="text"
                    value={editReward}
                    onChange={(e) => setEditReward(e.target.value)}
                    placeholder={t.tournaments.rewardPlaceholder}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                    {t.tournaments.rulesLabel}
                  </label>
                  <textarea
                    rows={5}
                    value={editRules}
                    onChange={(e) => setEditRules(e.target.value)}
                    placeholder={t.tournaments.rulesPlaceholder}
                    className="w-full p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                  />
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingInfo(false)}
                    className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-[#E2E8F0]"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={savingInfo}
                    className="min-h-[48px] px-5 rounded-xl hud-btn-primary text-sm font-bold text-[#050B24]"
                  >
                    {savingInfo ? t.common.saving : t.common.save}
                  </button>
                </div>
              </form>
            ) : (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">{t.tournaments.gameAndPlatform}</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {interpolate(t.tournaments.gameAndPlatformDynamic, {
                      game: tournamentGameLabel,
                    })}
                  </dd>
                </div>
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">{t.tournaments.formatAndReg}</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {formatTournamentType(tournament.format, lang)} ·{' '}
                    {formatRegistrationMode(registrationMode, lang)}
                  </dd>
                </div>
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">{t.tournaments.metaStartDate}</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {formatTournamentDate(tournament.start_date, lang)}
                  </dd>
                </div>
                <div className="bg-[#050B24]/75 rounded-xl p-3.5 border border-white/[0.08]">
                  <dt className="text-xs text-[#94A3B8]">{t.tournaments.entryAndReward}</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {t.common.freeEntry} ·{' '}
                    {tournament.reward_text?.trim() || t.common.championTitleDefault}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="hud-card rounded-2xl p-5 space-y-2.5">
            <h2 className="text-base font-bold text-white uppercase tracking-wide">
              {t.tournaments.rulesTitle}
            </h2>
            <p className="text-sm text-[#CBD5E1] whitespace-pre-line leading-relaxed">
              {tournament.rules_text?.trim() || t.tournaments.defaultRules}
            </p>
          </div>
        </div>
      )}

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
                  {interpolate(t.tournaments.tabs.participants, {
                    count: `${approvedPlayers.length}/${tournament.max_players}`,
                  })}
                </span>
              </h2>
            </div>

            {approvedPlayers.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#B8C4E0]">
                {t.tournaments.noParticipants}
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
                        {t.tournaments.playerCard}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}

      {activeTab === 'matches' &&
        (tournament.status === 'draft' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            {t.tournaments.draftMatchesNotice}
          </div>
        ) : (
          <div className="space-y-5 animate-enter">
            {isAdmin && roundSlots.length > 0 && (
              <section className="hud-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#FFE600]" />
                    <span>{t.tournaments.roundDeadlinesAdmin}</span>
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
                          {savingDeadlineKey === slot.key ? '...' : t.common.apply}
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

      {activeTab === 'bracket' &&
        (tournament.status === 'draft' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            {t.tournaments.draftBracketNotice}
          </div>
        ) : tournament.format === 'league' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            {t.tournaments.leagueBracketNotice}
          </div>
        ) : (
          <BracketView
            matches={matches}
            playersMap={playersMap}
            onSelectMatch={(m) => setSelectedMatchId(m.id)}
          />
        ))}

      {activeTab === 'standings' &&
        (tournament.status === 'draft' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            {t.tournaments.draftStandingsNotice}
          </div>
        ) : tournament.format === 'knockout' ? (
          <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#B8C4E0] animate-enter">
            {t.tournaments.knockoutStandingsNotice}
          </div>
        ) : (
          <StandingsTable
            format={tournament.format}
            standings={standings}
            matches={matches}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
          />
        ))}

      {activeTab === 'chat' && (
        <div className="animate-enter">
          <ChatPanel
            target={{ scope: 'tournament', tournamentId: tournament.id }}
            organizerUserId={tournament.created_by}
            onRequireAuth={onRequireAuth}
          />
        </div>
      )}

      <ShareCardModal
        open={shareModalOpen}
        tournament={tournament}
        approvedCount={approvedPlayers.length}
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}
