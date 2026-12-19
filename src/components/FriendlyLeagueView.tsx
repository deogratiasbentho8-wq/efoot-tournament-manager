import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Flag,
  Gavel,
  Globe,
  History,
  Lock,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  Send,
  Shield,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSuperAdminEmail } from '../lib/admin';
import { formatTournamentDate } from '../lib/formatters';
import {
  adminCancelFriendlyMatch,
  adminResolveFriendlyMatch,
  adminUpdateFriendlyLocation,
  computeFriendlyStandings,
  createFriendlyChallenge,
  fetchFriendlyLeagueBundle,
  getPairDailyMatchCount,
  openFriendlyDispute,
  respondFriendlyChallenge,
  saveMyFriendlyLocation,
  submitFriendlyMatchScore,
  type FriendlyLeagueBundle,
  type FriendlyRankingScope,
} from '../lib/friendlyLeagueApi';
import { getCountryLabel } from '../lib/countries';
import {
  formatFriendlyCity,
  formatFriendlyUniversity,
  FRIENDLY_CITIES,
  FRIENDLY_MAX_MATCHES_PER_DAY_PAIR,
  FRIENDLY_UNIVERSITIES,
  getDivisionBadgeStyle,
  getFriendlyDivision,
  NO_UNIVERSITY_VALUE,
} from '../lib/friendlyLeagueData';
import { getProfileGamePseudo, getRecordGame } from '../lib/games';
import { sanitizeExternalHttpUrl } from '../lib/newsApi';
import type { FriendlyLeagueMatch, FriendlyLeaguePlayer, Profile } from '../types/database';
import { ChatPanel } from './ChatPanel';
import { Avatar } from './ui/Avatar';
import { FormPills } from './ui/FormPills';

interface FriendlyLeagueViewProps {
  onRequireAuth: () => void;
  onSelectPublicProfile?: (userId: string) => void;
  onDataChanged?: () => void;
}

type FriendlyMainTab = 'rankings' | 'challenges' | 'history';

export function FriendlyLeagueView({
  onRequireAuth,
  onSelectPublicProfile,
  onDataChanged,
}: FriendlyLeagueViewProps) {
  const { user, profile } = useAuth();
  const { selectedGame } = useSelectedGame();
  const { lang, t } = useTranslation();
  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const [bundle, setBundle] = useState<FriendlyLeagueBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [mainTab, setMainTab] = useState<FriendlyMainTab>('rankings');
  const [scopeTab, setScopeTab] = useState<FriendlyRankingScope>('national');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [countryFilterTouched, setCountryFilterTouched] = useState(false);
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [universityFilter, setUniversityFilter] = useState<string>('ALL');
  const [historyFilter, setHistoryFilter] = useState<'mine' | 'all'>('mine');

  // Player City / University configuration
  const [cityInput, setCityInput] = useState<string>('');
  const [universityInput, setUniversityInput] = useState<string>(NO_UNIVERSITY_VALUE);
  const [savingLocation, setSavingLocation] = useState(false);

  // Challenge form
  const [selectedOpponentId, setSelectedOpponentId] = useState<string>('');
  const [challengingId, setChallengingId] = useState<string | null>(null);
  const [respondingMatchId, setRespondingMatchId] = useState<string | null>(null);

  // Score declaration / dispute / admin arbitration modal
  const [activeMatch, setActiveMatch] = useState<FriendlyLeagueMatch | null>(null);
  const [score1Input, setScore1Input] = useState(0);
  const [score2Input, setScore2Input] = useState(0);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [disputeMode, setDisputeMode] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [chatMatch, setChatMatch] = useState<FriendlyLeagueMatch | null>(null);

  // Super Admin edit player location modal
  const [editingPlayer, setEditingPlayer] = useState<{
    player: FriendlyLeaguePlayer;
    pseudo: string;
  } | null>(null);
  const [adminCityInput, setAdminCityInput] = useState('');
  const [adminUniInput, setAdminUniInput] = useState(NO_UNIVERSITY_VALUE);
  const [adminLocationBusy, setAdminLocationBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFriendlyLeagueBundle();
      setBundle(res);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.generic));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const profilesById = useMemo(() => {
    const map = new Map<string, Profile>();
    bundle?.profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [bundle]);

  const scopedPlayers = useMemo(
    () => (bundle?.players ?? []).filter((p) => getRecordGame(p) === selectedGame),
    [bundle, selectedGame]
  );

  const scopedMatches = useMemo(
    () => (bundle?.matches ?? []).filter((m) => getRecordGame(m) === selectedGame),
    [bundle, selectedGame]
  );

  const friendlyPlayersById = useMemo(() => {
    const map = new Map<string, FriendlyLeaguePlayer>();
    scopedPlayers.forEach((p) => map.set(p.user_id, p));
    return map;
  }, [scopedPlayers]);

  const myFriendlyPlayer = useMemo(() => {
    if (!user) return null;
    return friendlyPlayersById.get(user.id) ?? null;
  }, [friendlyPlayersById, user]);

  const anyGameLocationPlayer = useMemo(() => {
    if (!user || !bundle) return null;
    return bundle.players.find((p) => p.user_id === user.id) ?? null;
  }, [bundle, user]);

  const isLocationLocked = useMemo(
    () =>
      Boolean(
        user && bundle?.players.some((p) => p.user_id === user.id && p.matches_played > 0)
      ),
    [bundle, user]
  );

  useEffect(() => {
    setSelectedOpponentId('');
  }, [selectedGame]);

  useEffect(() => {
    const sourcePlayer = myFriendlyPlayer ?? anyGameLocationPlayer;
    if (sourcePlayer) {
      setCityInput(sourcePlayer.city);
      setUniversityInput(sourcePlayer.university);
    } else if (profile) {
      const matchedCity = FRIENDLY_CITIES.find(
        (c) => c.toLowerCase() === (profile.city ?? '').trim().toLowerCase()
      );
      const matchedUni = FRIENDLY_UNIVERSITIES.find(
        (u) => u.toLowerCase() === (profile.university ?? '').trim().toLowerCase()
      );
      setCityInput(matchedCity ?? '');
      setUniversityInput(matchedUni ?? NO_UNIVERSITY_VALUE);
    }
  }, [myFriendlyPlayer, anyGameLocationPlayer, profile]);

  useEffect(() => {
    if (!user) {
      setHistoryFilter('all');
    }
  }, [user]);

  useEffect(() => {
    if (!countryFilterTouched && profile?.country?.trim()) {
      setCountryFilter(profile.country.trim().toUpperCase());
    }
  }, [profile?.country, countryFilterTouched]);

  const availableCountries = useMemo(() => {
    const codes = new Set<string>();
    if (profile?.country?.trim()) {
      codes.add(profile.country.trim().toUpperCase());
    }
    scopedPlayers.forEach((pl) => {
      const code = profilesById.get(pl.user_id)?.country?.trim();
      if (code) codes.add(code.toUpperCase());
    });
    return Array.from(codes).sort((a, b) =>
      getCountryLabel(a, lang).localeCompare(getCountryLabel(b, lang), lang)
    );
  }, [scopedPlayers, profilesById, profile?.country, lang]);

  const standings = useMemo(() => {
    if (!bundle) return [];
    const filterVal =
      scopeTab === 'national'
        ? countryFilter
        : scopeTab === 'city'
        ? cityFilter
        : scopeTab === 'university'
        ? universityFilter
        : 'ALL';
    return computeFriendlyStandings(bundle, scopeTab, filterVal, selectedGame);
  }, [bundle, scopeTab, countryFilter, cityFilter, universityFilter, selectedGame]);

  const allFriendlyOpponents = useMemo(() => {
    if (!bundle) return [];
    return computeFriendlyStandings(bundle, 'city', 'ALL', selectedGame).filter(
      (entry) => entry.player.user_id !== user?.id
    );
  }, [bundle, user, selectedGame]);

  const receivedChallenges = useMemo(() => {
    if (!user) return [];
    return scopedMatches.filter(
      (m) => m.status === 'pending_acceptance' && m.challenged_id === user.id
    );
  }, [scopedMatches, user]);

  const sentChallenges = useMemo(() => {
    if (!user) return [];
    return scopedMatches.filter(
      (m) => m.status === 'pending_acceptance' && m.challenger_id === user.id
    );
  }, [scopedMatches, user]);

  const ongoingMatches = useMemo(() => {
    if (!user) return [];
    return scopedMatches.filter(
      (m) =>
        (m.challenger_id === user.id || m.challenged_id === user.id) &&
        (m.status === 'accepted' ||
          m.status === 'pending_confirmation' ||
          m.status === 'disputed')
    );
  }, [scopedMatches, user]);

  const disputedAdminQueue = useMemo(() => {
    if (!isSuperAdmin) return [];
    return scopedMatches.filter((m) => m.status === 'disputed');
  }, [scopedMatches, isSuperAdmin]);

  const challengesBadgeCount = useMemo(() => {
    if (!user) return 0;
    const actionOngoing = ongoingMatches.filter((m) => {
      const isP1 = m.challenger_id === user.id;
      const mySubmitted = isP1 ? m.p1_submitted_at != null : m.p2_submitted_at != null;
      return m.status === 'accepted' || (m.status === 'pending_confirmation' && !mySubmitted);
    }).length;
    return receivedChallenges.length + actionOngoing + (isSuperAdmin ? disputedAdminQueue.length : 0);
  }, [user, ongoingMatches, receivedChallenges.length, isSuperAdmin, disputedAdminQueue.length]);

  const finishedMatches = useMemo(() => {
    const list = scopedMatches.filter((m) => m.status === 'finished');
    if (historyFilter === 'mine' && user) {
      return list.filter((m) => m.challenger_id === user.id || m.challenged_id === user.id);
    }
    return list;
  }, [scopedMatches, historyFilter, user]);

  const refreshAll = async () => {
    await loadData();
    onDataChanged?.();
  };

  const handleSaveLocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!cityInput) {
      setError(t.friendlyLeague.cityPlaceholder);
      return;
    }
    setSavingLocation(true);
    setError(null);
    setFeedback(null);
    try {
      await saveMyFriendlyLocation({
        userId: user.id,
        game: selectedGame,
        city: cityInput,
        university: universityInput || NO_UNIVERSITY_VALUE,
        alreadyRegistered: Boolean(myFriendlyPlayer),
      });
      await refreshAll();
      setFeedback(t.friendlyLeague.locationSavedMsg);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.generic));
    } finally {
      setSavingLocation(false);
    }
  };

  const handleChallengePlayer = async (targetUserId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!myFriendlyPlayer) {
      setError(interpolate(t.errors.friendlySetupRequiredGame, { game: t.games[selectedGame] }));
      return;
    }
    setChallengingId(targetUserId);
    setError(null);
    setFeedback(null);
    try {
      await createFriendlyChallenge({
        challengerId: user.id,
        challengedId: targetUserId,
        game: selectedGame,
      });
      await refreshAll();
      setSelectedOpponentId('');
      setFeedback(t.friendlyLeague.challengeSentMsg);
      setMainTab('challenges');
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.generic));
    } finally {
      setChallengingId(null);
    }
  };

  const handleSendChallengeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOpponentId) return;
    await handleChallengePlayer(selectedOpponentId);
  };

  const handleRespondChallenge = async (
    matchId: string,
    action: 'accept' | 'decline' | 'cancel'
  ) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (action === 'accept' && !myFriendlyPlayer) {
      setError(t.friendlyLeague.setupFirstNotice);
      return;
    }
    setRespondingMatchId(matchId);
    setError(null);
    setFeedback(null);
    try {
      await respondFriendlyChallenge({ matchId, action });
      await refreshAll();
      setFeedback(
        action === 'accept'
          ? t.friendlyLeague.challengeAcceptedMsg
          : action === 'decline'
          ? t.friendlyLeague.challengeDeclinedMsg
          : t.friendlyLeague.challengeCancelledMsg
      );
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.generic));
    } finally {
      setRespondingMatchId(null);
    }
  };

  const openMatchModal = (match: FriendlyLeagueMatch, openInDisputeMode = false) => {
    setActiveMatch(match);
    setScore1Input(match.score1 ?? match.p1_score1 ?? 0);
    setScore2Input(match.score2 ?? match.p1_score2 ?? 0);
    setProofFile(null);
    setDisputeMode(openInDisputeMode);
    setDisputeReason('');
    setAdminNote('');
    setModalError(null);
  };

  const handleSubmitScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !user) return;
    if (score1Input < 0 || score2Input < 0) {
      setModalError(t.errors.negativeScores);
      return;
    }
    setModalBusy(true);
    setModalError(null);
    try {
      const result = await submitFriendlyMatchScore({
        match: activeMatch,
        userId: user.id,
        score1: score1Input,
        score2: score2Input,
        proofFile,
      });
      await refreshAll();
      setActiveMatch(null);
      if (result === 'finished') {
        setFeedback(t.matchDetail.scoresMatchImmediate);
      } else if (result === 'disputed') {
        setFeedback(t.matchDetail.disputeOpenedMsg);
      } else {
        setFeedback(t.friendlyLeague.waitingOpponentConfirm);
      }
    } catch (err) {
      setModalError(translateErrorMessage(err, t, t.errors.submitScoreFailed));
    } finally {
      setModalBusy(false);
    }
  };

  const handleOpenDisputeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !user) return;
    if (!disputeReason.trim()) {
      setModalError(t.errors.appealReasonRequired);
      return;
    }
    setModalBusy(true);
    setModalError(null);
    try {
      await openFriendlyDispute({
        matchId: activeMatch.id,
        userId: user.id,
        reason: disputeReason,
      });
      await refreshAll();
      setActiveMatch(null);
      setFeedback(t.matchDetail.disputeOpenedMsg);
    } catch (err) {
      setModalError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setModalBusy(false);
    }
  };

  const handleAdminResolveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !isSuperAdmin) return;
    if (score1Input < 0 || score2Input < 0) {
      setModalError(t.errors.negativeScores);
      return;
    }
    setModalBusy(true);
    setModalError(null);
    try {
      await adminResolveFriendlyMatch({
        matchId: activeMatch.id,
        score1: score1Input,
        score2: score2Input,
        note: adminNote,
      });
      await refreshAll();
      setActiveMatch(null);
      setFeedback(t.friendlyLeague.disputeResolvedMsg);
    } catch (err) {
      setModalError(translateErrorMessage(err, t, t.errors.saveScoreFailed));
    } finally {
      setModalBusy(false);
    }
  };

  const handleAdminVoidMatch = async () => {
    if (!activeMatch || !isSuperAdmin) return;
    setModalBusy(true);
    setModalError(null);
    try {
      await adminCancelFriendlyMatch(activeMatch.id);
      await refreshAll();
      setActiveMatch(null);
      setFeedback(t.friendlyLeague.matchVoidedMsg);
    } catch (err) {
      setModalError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setModalBusy(false);
    }
  };

  const handleAdminSavePlayerLocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPlayer || !isSuperAdmin || !adminCityInput) return;
    setAdminLocationBusy(true);
    setError(null);
    try {
      await adminUpdateFriendlyLocation({
        targetUserId: editingPlayer.player.user_id,
        city: adminCityInput,
        university: adminUniInput || NO_UNIVERSITY_VALUE,
      });
      await refreshAll();
      setEditingPlayer(null);
      setFeedback(t.friendlyLeague.locationSavedMsg);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.generic));
    } finally {
      setAdminLocationBusy(false);
    }
  };

  const getPlayerName = (userId: string): string => {
    const prof = profilesById.get(userId);
    return getProfileGamePseudo(prof, selectedGame) || prof?.pseudo || t.matches.table.player;
  };

  const getPlayerAvatar = (userId: string): string | null => {
    return profilesById.get(userId)?.avatar_url ?? null;
  };

  const getMatchStatusLabel = (status: FriendlyLeagueMatch['status']): string => {
    switch (status) {
      case 'pending_acceptance':
        return t.friendlyLeague.pendingAcceptStatusLabel;
      case 'accepted':
        return t.friendlyLeague.acceptedStatusLabel;
      case 'pending_confirmation':
        return t.friendlyLeague.pendingConfirmStatusLabel;
      case 'disputed':
        return t.friendlyLeague.disputedStatusLabel;
      case 'declined':
        return t.friendlyLeague.declinedStatusLabel;
      case 'cancelled':
        return t.friendlyLeague.cancelledStatusLabel;
      case 'finished':
        return t.friendlyLeague.finishedStatusLabel;
    }
  };

  if (loading && !bundle) {
    return (
      <div className="space-y-4 animate-enter">
        <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
          {t.common.loading}
        </div>
      </div>
    );
  }

  if (bundle?.setupMissing) {
    return (
      <div className="space-y-4 animate-enter">
        <div className="hud-card rounded-2xl p-6 border-[#FFE600]/35 bg-[#FFE600]/5 space-y-2">
          <div className="flex items-center gap-2 text-[#FFE600] font-bold">
            <AlertTriangle className="w-5 h-5" />
            <span>{t.friendlyLeague.title}</span>
          </div>
          <p className="text-sm text-[#E2E8F0]">{t.friendlyLeague.setupMissingNotice}</p>
        </div>
      </div>
    );
  }

  const myDivision = myFriendlyPlayer ? getFriendlyDivision(myFriendlyPlayer.elo_rating) : 10;

  return (
    <div className="space-y-5 animate-enter">
      {/* Header */}
      <section className="hud-panel rounded-3xl p-5 sm:p-7 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#FFE600]">
              <Swords className="w-4 h-4" />
              <span>{t.friendlyLeague.badge}</span>
              <span className="px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-bold text-white uppercase">
                {t.games[selectedGame]}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white uppercase tracking-wide">
              {t.friendlyLeague.title} · {t.games.short[selectedGame]}
            </h1>
            <p className="text-sm text-[#B8C4E0] max-w-2xl">{t.friendlyLeague.subtitle}</p>
            <p className="text-xs text-[#94A3B8]">{t.friendlyLeague.eloRulesLine}</p>
          </div>

          {myFriendlyPlayer && (
            <div className="grid grid-cols-3 gap-2.5 shrink-0">
              <div className="rounded-2xl bg-[#050B24]/80 border border-white/10 px-4 py-3 text-center">
                <div className="text-[11px] text-[#94A3B8]">{t.friendlyLeague.divisionShort.replace('{div}', '')}</div>
                <div className="font-display text-lg sm:text-xl font-bold text-[#FFE600] mt-0.5 whitespace-nowrap">
                  {interpolate(t.friendlyLeague.divisionShort, { div: myDivision })}
                </div>
              </div>
              <div className="rounded-2xl bg-[#050B24]/80 border border-white/10 px-4 py-3 text-center">
                <div className="text-[11px] text-[#94A3B8]">{t.friendlyLeague.eloLabel}</div>
                <div className="font-mono-num text-lg sm:text-xl font-bold text-white mt-0.5">
                  {myFriendlyPlayer.elo_rating}
                </div>
              </div>
              <div className="rounded-2xl bg-[#050B24]/80 border border-white/10 px-4 py-3 text-center">
                <div className="text-[11px] text-[#94A3B8]">{t.friendlyLeague.recordLabel}</div>
                <div className="font-mono-num text-sm sm:text-base font-bold text-white mt-1 whitespace-nowrap">
                  <span className="text-[#34D399]">{myFriendlyPlayer.wins}</span>
                  <span className="text-[#64748B]">/</span>
                  <span className="text-[#CBD5E1]">{myFriendlyPlayer.draws}</span>
                  <span className="text-[#64748B]">/</span>
                  <span className="text-[#F87171]">{myFriendlyPlayer.losses}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <p className="text-xs text-[#7DD3FC] pt-2 border-t border-white/[0.08]">
          {t.friendlyLeague.isolatedNotice}
        </p>
      </section>

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-2xl bg-[#34D399]/15 border border-[#34D399]/35 text-sm text-[#86EFAC] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Auth / Location Setup Card */}
      {!user ? (
        <div className="hud-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-[#CBD5E1]">{t.friendlyLeague.signInPrompt}</p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="min-h-[44px] px-5 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold whitespace-nowrap shrink-0"
          >
            {t.season.signInToJoin}
          </button>
        </div>
      ) : (
        <div className="hud-card rounded-2xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isLocationLocked && !isSuperAdmin ? (
                <Lock className="w-4 h-4 text-[#FFE600] shrink-0" />
              ) : (
                <MapPin className="w-4 h-4 text-[#FFE600] shrink-0" />
              )}
              <h2 className="text-sm sm:text-base font-bold text-white">
                {isLocationLocked && !isSuperAdmin
                  ? t.friendlyLeague.lockedCardTitle
                  : interpolate(t.friendlyLeague.setupCardTitleGame, { game: t.games[selectedGame] })}
              </h2>
            </div>
            {(myFriendlyPlayer ?? anyGameLocationPlayer) && (
              <span className="text-xs text-[#94A3B8]">
                {formatFriendlyCity((myFriendlyPlayer ?? anyGameLocationPlayer)!.city, lang)} ·{' '}
                {formatFriendlyUniversity((myFriendlyPlayer ?? anyGameLocationPlayer)!.university, lang)}
              </span>
            )}
          </div>

          <p className="text-xs text-[#B8C4E0]">
            {isLocationLocked && !isSuperAdmin
              ? t.friendlyLeague.lockedCardDesc
              : t.friendlyLeague.setupSharedLocationHint}
          </p>

          {(!isLocationLocked || isSuperAdmin) && (
            <form onSubmit={handleSaveLocation} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="fl-city" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  {t.friendlyLeague.cityLabel}
                </label>
                <select
                  id="fl-city"
                  required
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                >
                  <option value="" className="bg-[#050B24] text-[#94A3B8]">
                    {t.friendlyLeague.cityPlaceholder}
                  </option>
                  {FRIENDLY_CITIES.map((city) => (
                    <option key={city} value={city} className="bg-[#050B24] text-white">
                      {formatFriendlyCity(city, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="fl-uni" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  {t.friendlyLeague.universityLabel}
                </label>
                <select
                  id="fl-uni"
                  required
                  value={universityInput}
                  onChange={(e) => setUniversityInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
                >
                  {FRIENDLY_UNIVERSITIES.map((uni) => (
                    <option key={uni} value={uni} className="bg-[#050B24] text-white">
                      {formatFriendlyUniversity(uni, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingLocation}
                  className="w-full min-h-[44px] px-4 rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold whitespace-nowrap"
                >
                  {savingLocation ? t.common.saving : t.friendlyLeague.saveLocationBtn}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Main Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-[#070B1E]/80 border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setMainTab('rankings')}
          className={`flex-1 min-w-[110px] min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            mainTab === 'rankings'
              ? 'bg-[#FFE600] text-[#050B24] font-bold'
              : 'text-[#CBD5E1] hover:text-white hover:bg-white/5'
          }`}
        >
          <Trophy className="w-4 h-4 shrink-0" />
          <span>{t.friendlyLeague.tabs.rankings}</span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab('challenges')}
          className={`flex-1 min-w-[110px] min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            mainTab === 'challenges'
              ? 'bg-[#FFE600] text-[#050B24] font-bold'
              : 'text-[#CBD5E1] hover:text-white hover:bg-white/5'
          }`}
        >
          <Swords className="w-4 h-4 shrink-0" />
          <span>{t.friendlyLeague.tabs.challenges}</span>
          {challengesBadgeCount > 0 && (
            <span
              className={`min-w-[20px] h-5 px-1.5 rounded-full font-mono-num text-xs font-bold inline-flex items-center justify-center ${
                mainTab === 'challenges'
                  ? 'bg-[#050B24] text-[#FFE600]'
                  : 'bg-[#FFE600] text-[#050B24]'
              }`}
            >
              {challengesBadgeCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMainTab('history')}
          className={`flex-1 min-w-[110px] min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            mainTab === 'history'
              ? 'bg-[#FFE600] text-[#050B24] font-bold'
              : 'text-[#CBD5E1] hover:text-white hover:bg-white/5'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span>{t.friendlyLeague.tabs.history}</span>
        </button>
      </div>

      {/* TAB 1 : STANDINGS (National | Ville | Université) */}
      {mainTab === 'rankings' && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#070B1E]/75 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setScopeTab('national')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  scopeTab === 'national'
                    ? 'bg-[#FFE600]/20 text-[#FFE600] border border-[#FFE600]/45'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{t.friendlyLeague.scopeTabs.national}</span>
              </button>

              <button
                type="button"
                onClick={() => setScopeTab('city')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  scopeTab === 'city'
                    ? 'bg-[#FFE600]/20 text-[#FFE600] border border-[#FFE600]/45'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{t.friendlyLeague.scopeTabs.city}</span>
              </button>

              <button
                type="button"
                onClick={() => setScopeTab('university')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  scopeTab === 'university'
                    ? 'bg-[#FFE600]/20 text-[#FFE600] border border-[#FFE600]/45'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{t.friendlyLeague.scopeTabs.university}</span>
              </button>
            </div>

            {scopeTab === 'national' && (
              <select
                aria-label={t.players.countryLabel}
                value={countryFilter}
                onChange={(e) => {
                  setCountryFilterTouched(true);
                  setCountryFilter(e.target.value);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[#070B1E]/90 border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFE600]"
              >
                <option value="ALL" className="bg-[#050B24]">
                  {t.friendlyLeague.allCountriesOption}
                </option>
                {availableCountries.map((code) => (
                  <option key={code} value={code} className="bg-[#050B24]">
                    {getCountryLabel(code, lang)}
                  </option>
                ))}
              </select>
            )}

            {scopeTab === 'city' && (
              <select
                aria-label={t.friendlyLeague.cityLabel}
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-[#070B1E]/90 border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFE600]"
              >
                <option value="ALL" className="bg-[#050B24]">
                  {t.friendlyLeague.allCitiesOption}
                </option>
                {FRIENDLY_CITIES.map((city) => (
                  <option key={city} value={city} className="bg-[#050B24]">
                    {formatFriendlyCity(city, lang)}
                  </option>
                ))}
              </select>
            )}

            {scopeTab === 'university' && (
              <select
                aria-label={t.friendlyLeague.universityLabel}
                value={universityFilter}
                onChange={(e) => setUniversityFilter(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-[#070B1E]/90 border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFE600]"
              >
                <option value="ALL" className="bg-[#050B24]">
                  {t.friendlyLeague.allUniversitiesOption}
                </option>
                {FRIENDLY_UNIVERSITIES.map((uni) => (
                  <option key={uni} value={uni} className="bg-[#050B24]">
                    {formatFriendlyUniversity(uni, lang)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <span>
              {t.friendlyLeague.anyPlayerAllowedHint} ·{' '}
              {interpolate(t.friendlyLeague.sameGameChallengeHint, {
                game: t.games[selectedGame],
              })}
            </span>
            {scopeTab === 'national' && (
              <span className="text-[#CBD5E1]">{t.friendlyLeague.nationalProfileHint}</span>
            )}
          </div>

          {standings.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              {t.friendlyLeague.noRankedPlayersInFilter}
            </div>
          ) : (
            <div className="hud-card rounded-2xl overflow-hidden">
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-[#94A3B8]">
                      <th className="py-3.5 px-4 font-semibold">#</th>
                      <th className="py-3.5 px-4 font-semibold">{t.players.tablePlayer}</th>
                      <th className="py-3.5 px-4 font-semibold">
                        {t.friendlyLeague.divisionShort.replace('{div}', '')}
                      </th>
                      <th className="py-3.5 px-4 font-semibold text-right">
                        {t.friendlyLeague.eloLabel}
                      </th>
                      <th className="py-3.5 px-4 font-semibold text-center">
                        {t.friendlyLeague.recordLabel}
                      </th>
                      <th className="py-3.5 px-4 font-semibold">
                        {t.friendlyLeague.recentFormLabel}
                      </th>
                      <th className="py-3.5 px-4 font-semibold text-right">{t.common.open}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {standings.map((entry) => {
                      const isMe = user?.id === entry.player.user_id;
                      const pairStats =
                        user && !isMe
                          ? getPairDailyMatchCount(
                              scopedMatches,
                              user.id,
                              entry.player.user_id
                            )
                          : null;
                      const dailyCount =
                        (pairStats?.finishedToday ?? 0) + (pairStats?.activeInProgress ?? 0);
                      const capReached = dailyCount >= FRIENDLY_MAX_MATCHES_PER_DAY_PAIR;
                      const hasPending = Boolean(pairStats?.hasPendingAcceptance);

                      return (
                        <tr key={entry.player.user_id} className="hover:bg-white/[0.025] transition-colors">
                          <td className="py-3.5 px-4 font-mono-num text-sm font-bold text-[#FFE600]">
                            #{entry.rank}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar name={entry.pseudo} src={entry.avatarUrl} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {onSelectPublicProfile ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectPublicProfile(entry.player.user_id)}
                                      className="font-bold text-white hover:text-[#FFE600] truncate text-left"
                                    >
                                      {entry.pseudo}
                                    </button>
                                  ) : (
                                    <span className="font-bold text-white truncate">
                                      {entry.pseudo}
                                    </span>
                                  )}
                                  {isSuperAdmin && (
                                    <button
                                      type="button"
                                      title={t.friendlyLeague.adminEditLocationBtn}
                                      onClick={() => {
                                        setEditingPlayer({
                                          player: entry.player,
                                          pseudo: entry.pseudo,
                                        });
                                        setAdminCityInput(entry.player.city);
                                        setAdminUniInput(entry.player.university);
                                      }}
                                      className="p-1 rounded-lg text-[#94A3B8] hover:text-[#FFE600] hover:bg-white/5"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <div className="text-xs text-[#94A3B8] truncate">
                                  {formatFriendlyCity(entry.player.city, lang)} ·{' '}
                                  {formatFriendlyUniversity(entry.player.university, lang)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap ${getDivisionBadgeStyle(
                                entry.division
                              )}`}
                            >
                              {interpolate(t.friendlyLeague.divisionLabel, { div: entry.division })}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num text-base font-bold text-[#FFE600]">
                            {entry.player.elo_rating}
                          </td>
                          <td className="py-3.5 px-4 text-center font-mono-num text-sm">
                            <span className="text-[#34D399] font-semibold">{entry.player.wins}</span>
                            <span className="text-[#64748B]"> / </span>
                            <span className="text-[#CBD5E1]">{entry.player.draws}</span>
                            <span className="text-[#64748B]"> / </span>
                            <span className="text-[#F87171] font-semibold">
                              {entry.player.losses}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <FormPills form={entry.recentForm} />
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {!isMe && (
                              <button
                                type="button"
                                disabled={
                                  challengingId === entry.player.user_id ||
                                  capReached ||
                                  hasPending
                                }
                                onClick={() => handleChallengePlayer(entry.player.user_id)}
                                className="min-h-[38px] px-3.5 rounded-xl hud-btn-primary disabled:opacity-45 text-[#050B24] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Swords className="w-3.5 h-3.5" />
                                <span>
                                  {hasPending
                                    ? t.friendlyLeague.pendingBadge
                                    : capReached
                                    ? t.friendlyLeague.dailyCapReached
                                    : t.friendlyLeague.challengeBtn}
                                </span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-white/[0.06]">
                {standings.map((entry) => {
                  const isMe = user?.id === entry.player.user_id;
                  const pairStats =
                    user && !isMe
                      ? getPairDailyMatchCount(
                          scopedMatches,
                          user.id,
                          entry.player.user_id
                        )
                      : null;
                  const dailyCount =
                    (pairStats?.finishedToday ?? 0) + (pairStats?.activeInProgress ?? 0);
                  const capReached = dailyCount >= FRIENDLY_MAX_MATCHES_PER_DAY_PAIR;
                  const hasPending = Boolean(pairStats?.hasPendingAcceptance);

                  return (
                    <div key={entry.player.user_id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono-num text-sm font-bold text-[#FFE600] w-7 shrink-0">
                            #{entry.rank}
                          </span>
                          <Avatar name={entry.pseudo} src={entry.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {onSelectPublicProfile ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectPublicProfile(entry.player.user_id)}
                                  className="font-bold text-white hover:text-[#FFE600] truncate text-left"
                                >
                                  {entry.pseudo}
                                </button>
                              ) : (
                                <span className="font-bold text-white truncate">
                                  {entry.pseudo}
                                </span>
                              )}
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  title={t.friendlyLeague.adminEditLocationBtn}
                                  onClick={() => {
                                    setEditingPlayer({
                                      player: entry.player,
                                      pseudo: entry.pseudo,
                                    });
                                    setAdminCityInput(entry.player.city);
                                    setAdminUniInput(entry.player.university);
                                  }}
                                  className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#94A3B8] hover:text-[#FFE600]"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="text-xs text-[#94A3B8] truncate">
                              {formatFriendlyCity(entry.player.city, lang)} ·{' '}
                              {formatFriendlyUniversity(entry.player.university, lang)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono-num text-base font-bold text-[#FFE600]">
                            {interpolate(t.friendlyLeague.eloPts, {
                              pts: entry.player.elo_rating,
                            })}
                          </div>
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${getDivisionBadgeStyle(
                              entry.division
                            )}`}
                          >
                            {interpolate(t.friendlyLeague.divisionShort, { div: entry.division })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-3">
                          <span className="font-mono-num text-xs text-[#CBD5E1]">
                            <span className="text-[#34D399] font-semibold">
                              {entry.player.wins}
                            </span>
                            /{entry.player.draws}/
                            <span className="text-[#F87171] font-semibold">
                              {entry.player.losses}
                            </span>
                          </span>
                          <FormPills form={entry.recentForm} />
                        </div>

                        {!isMe && (
                          <button
                            type="button"
                            disabled={
                              challengingId === entry.player.user_id || capReached || hasPending
                            }
                            onClick={() => handleChallengePlayer(entry.player.user_id)}
                            className="min-h-[44px] px-3.5 rounded-xl hud-btn-primary disabled:opacity-45 text-[#050B24] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Swords className="w-3.5 h-3.5" />
                            <span>
                              {hasPending
                                ? t.friendlyLeague.pendingBadge
                                : capReached
                                ? t.friendlyLeague.dailyCapReached
                                : t.friendlyLeague.challengeBtn}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 2 : MES DÉFIS (Reçus, Envoyés, En cours, Litiges Admin) */}
      {mainTab === 'challenges' && (
        <section className="space-y-5">
          {!user ? (
            <div className="hud-card rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm text-[#CBD5E1]">{t.friendlyLeague.signInPrompt}</p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="min-h-[44px] px-5 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold"
              >
                {t.season.signInToJoin}
              </button>
            </div>
          ) : (
            <>
              {/* Quick Challenge Launcher */}
              <form
                onSubmit={handleSendChallengeSubmit}
                className="hud-card rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <Send className="w-4 h-4 text-[#FFE600]" />
                    <span>{t.friendlyLeague.newChallengeTitle}</span>
                  </h2>
                  <span className="text-xs text-[#94A3B8]">
                    {interpolate(t.friendlyLeague.sameGameChallengeHint, {
                      game: t.games[selectedGame],
                    })}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    value={selectedOpponentId}
                    onChange={(e) => setSelectedOpponentId(e.target.value)}
                    disabled={!myFriendlyPlayer}
                    className="flex-1 min-h-[46px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-sm text-white focus:outline-none focus:border-[#FFE600] disabled:opacity-50"
                  >
                    <option value="" className="bg-[#050B24] text-[#94A3B8]">
                      {t.friendlyLeague.selectOpponentPlaceholder}
                    </option>
                    {allFriendlyOpponents.map((entry) => {
                      const pairStats = getPairDailyMatchCount(
                        scopedMatches,
                        user.id,
                        entry.player.user_id
                      );
                      const countToday = pairStats.finishedToday + pairStats.activeInProgress;
                      return (
                        <option
                          key={entry.player.user_id}
                          value={entry.player.user_id}
                          className="bg-[#050B24] text-white"
                        >
                          {entry.pseudo} · {interpolate(t.friendlyLeague.divisionShort, { div: entry.division })} ({entry.player.elo_rating} pts) · {formatFriendlyCity(entry.player.city, lang)} ·{' '}
                          {interpolate(t.friendlyLeague.dailyCapProgress, { count: countToday })}
                        </option>
                      );
                    })}
                  </select>

                  <button
                    type="submit"
                    disabled={
                      !myFriendlyPlayer ||
                      !selectedOpponentId ||
                      challengingId === selectedOpponentId
                    }
                    className="min-h-[46px] px-5 rounded-xl hud-btn-primary disabled:opacity-45 text-[#050B24] text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <Swords className="w-4 h-4" />
                    <span>{t.friendlyLeague.sendChallengeBtn}</span>
                  </button>
                </div>
              </form>

              {/* Super Admin Disputes Arbitration Queue */}
              {isSuperAdmin && disputedAdminQueue.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-[#FCA5A5] uppercase tracking-wide flex items-center gap-2">
                    <Gavel className="w-4 h-4" />
                    <span>
                      {interpolate(t.friendlyLeague.disputesAdminTitle, {
                        count: disputedAdminQueue.length,
                      })}
                    </span>
                  </h2>

                  <div className="space-y-3">
                    {disputedAdminQueue.map((m) => (
                      <div
                        key={m.id}
                        className="hud-card rounded-2xl p-4 border-[#F87171]/40 bg-[#DC2626]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="font-bold text-white text-sm sm:text-base">
                            {getPlayerName(m.challenger_id)} <span className="text-[#94A3B8]">vs</span>{' '}
                            {getPlayerName(m.challenged_id)}
                          </div>
                          <div className="text-xs text-[#CBD5E1] space-y-0.5">
                            {m.p1_submitted_at && (
                              <div>
                                {getPlayerName(m.challenger_id)} :{' '}
                                <span className="font-mono-num font-bold text-white">
                                  {m.p1_score1} - {m.p1_score2}
                                </span>
                                {sanitizeExternalHttpUrl(m.p1_proof_url) && (
                                  <a
                                    href={sanitizeExternalHttpUrl(m.p1_proof_url)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ml-2 text-[#FFE600] underline inline-flex items-center gap-1"
                                  >
                                    <span>{t.friendlyLeague.proof1Label}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            )}
                            {m.p2_submitted_at && (
                              <div>
                                {getPlayerName(m.challenged_id)} :{' '}
                                <span className="font-mono-num font-bold text-white">
                                  {m.p2_score1} - {m.p2_score2}
                                </span>
                                {sanitizeExternalHttpUrl(m.p2_proof_url) && (
                                  <a
                                    href={sanitizeExternalHttpUrl(m.p2_proof_url)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ml-2 text-[#FFE600] underline inline-flex items-center gap-1"
                                  >
                                    <span>{t.friendlyLeague.proof2Label}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            )}
                            {m.dispute_reason && (
                              <div className="text-[#FCA5A5]">{m.dispute_reason}</div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openMatchModal(m, false)}
                          className="min-h-[44px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Gavel className="w-4 h-4" />
                          <span>{t.friendlyLeague.adminResolveBtn}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Received Challenges */}
              <div className="space-y-3">
                <h2 className="text-base font-bold text-white uppercase tracking-wide">
                  {interpolate(t.friendlyLeague.receivedTitle, {
                    count: receivedChallenges.length,
                  })}
                </h2>

                {receivedChallenges.length === 0 ? (
                  <div className="hud-card rounded-2xl p-5 text-sm text-[#94A3B8]">
                    {t.friendlyLeague.noReceived}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {receivedChallenges.map((m) => {
                      const challengerRating =
                        friendlyPlayersById.get(m.challenger_id)?.elo_rating ?? 1000;
                      const challengerDiv = getFriendlyDivision(challengerRating);
                      return (
                        <div
                          key={m.id}
                          className="hud-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar
                              name={getPlayerName(m.challenger_id)}
                              src={getPlayerAvatar(m.challenger_id)}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {getPlayerName(m.challenger_id)}
                              </div>
                              <div className="text-xs text-[#94A3B8]">
                                {interpolate(t.friendlyLeague.divisionShort, {
                                  div: challengerDiv,
                                })}{' '}
                                · {challengerRating} pts · {formatTournamentDate(m.created_at, lang)}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setChatMatch(m)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#38BDF8]/12 hover:bg-[#38BDF8]/20 border border-[#38BDF8]/30 text-[#7DD3FC] text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>{t.chat.openChatBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={respondingMatchId === m.id}
                              onClick={() => handleRespondChallenge(m.id, 'accept')}
                              className="min-h-[44px] px-4 rounded-xl bg-[#34D399] hover:bg-[#10B981] text-[#050B24] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Check className="w-4 h-4" />
                              <span>{t.friendlyLeague.acceptBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={respondingMatchId === m.id}
                              onClick={() => handleRespondChallenge(m.id, 'decline')}
                              className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-[#DC2626]/30 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <X className="w-4 h-4" />
                              <span>{t.friendlyLeague.declineBtn}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Sent Challenges */}
              <div className="space-y-3">
                <h2 className="text-base font-bold text-white uppercase tracking-wide">
                  {interpolate(t.friendlyLeague.sentTitle, { count: sentChallenges.length })}
                </h2>

                {sentChallenges.length === 0 ? (
                  <div className="hud-card rounded-2xl p-5 text-sm text-[#94A3B8]">
                    {t.friendlyLeague.noSent}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {sentChallenges.map((m) => {
                      const challengedRating =
                        friendlyPlayersById.get(m.challenged_id)?.elo_rating ?? 1000;
                      const challengedDiv = getFriendlyDivision(challengedRating);
                      return (
                        <div
                          key={m.id}
                          className="hud-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar
                              name={getPlayerName(m.challenged_id)}
                              src={getPlayerAvatar(m.challenged_id)}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {getPlayerName(m.challenged_id)}
                              </div>
                              <div className="text-xs text-[#94A3B8]">
                                {interpolate(t.friendlyLeague.divisionShort, {
                                  div: challengedDiv,
                                })}{' '}
                                · {challengedRating} pts · {getMatchStatusLabel(m.status)}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setChatMatch(m)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#38BDF8]/12 hover:bg-[#38BDF8]/20 border border-[#38BDF8]/30 text-[#7DD3FC] text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>{t.chat.openChatBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={respondingMatchId === m.id}
                              onClick={() => handleRespondChallenge(m.id, 'cancel')}
                              className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-[#CBD5E1] text-xs font-semibold shrink-0"
                            >
                              {t.friendlyLeague.cancelChallengeBtn}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Ongoing Matches */}
              <div className="space-y-3">
                <h2 className="text-base font-bold text-white uppercase tracking-wide">
                  {interpolate(t.friendlyLeague.ongoingTitle, { count: ongoingMatches.length })}
                </h2>

                {ongoingMatches.length === 0 ? (
                  <div className="hud-card rounded-2xl p-5 text-sm text-[#94A3B8]">
                    {t.friendlyLeague.noOngoing}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {ongoingMatches.map((m) => {
                      const isP1 = m.challenger_id === user.id;
                      const opponentId = isP1 ? m.challenged_id : m.challenger_id;
                      const mySubmitted = isP1
                        ? m.p1_submitted_at != null
                        : m.p2_submitted_at != null;
                      const oppSubmitted = isP1
                        ? m.p2_submitted_at != null
                        : m.p1_submitted_at != null;

                      return (
                        <div key={m.id} className="hud-card rounded-2xl p-4 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar
                                name={getPlayerName(opponentId)}
                                src={getPlayerAvatar(opponentId)}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">
                                  {getPlayerName(m.challenger_id)}{' '}
                                  <span className="text-[#94A3B8] font-normal">vs</span>{' '}
                                  {getPlayerName(m.challenged_id)}
                                </div>
                                <div className="text-xs text-[#94A3B8] mt-0.5">
                                  <span
                                    className={
                                      m.status === 'disputed'
                                        ? 'text-[#FCA5A5] font-semibold'
                                        : 'text-[#FFE600] font-semibold'
                                    }
                                  >
                                    {getMatchStatusLabel(m.status)}
                                  </span>
                                  <span> · {formatTournamentDate(m.created_at, lang)}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setChatMatch(m)}
                                className="min-h-[44px] px-3.5 rounded-xl bg-[#38BDF8]/12 hover:bg-[#38BDF8]/20 border border-[#38BDF8]/30 text-[#7DD3FC] text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>{t.chat.openChatBtn}</span>
                              </button>
                              {m.status !== 'disputed' && (
                                <>
                                  {!mySubmitted && (
                                    <button
                                      type="button"
                                      onClick={() => openMatchModal(m, false)}
                                      className="min-h-[44px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-xs font-bold inline-flex items-center gap-1.5"
                                    >
                                      <CheckCircle2 className="w-4 h-4" />
                                      <span>{t.friendlyLeague.declareScoreBtn}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openMatchModal(m, true)}
                                    className="min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-[#DC2626]/25 text-[#FCA5A5] text-xs font-semibold inline-flex items-center gap-1.5"
                                  >
                                    <Flag className="w-3.5 h-3.5" />
                                    <span>{t.friendlyLeague.reportDisputeBtn}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {(mySubmitted || oppSubmitted || m.dispute_reason) && (
                            <div className="pt-2.5 border-t border-white/[0.06] text-xs text-[#CBD5E1] space-y-1">
                              {mySubmitted && m.status !== 'disputed' && (
                                <div className="text-[#86EFAC]">
                                  {t.friendlyLeague.waitingOpponentConfirm}
                                </div>
                              )}
                              {m.p1_submitted_at && (
                                <div>
                                  {getPlayerName(m.challenger_id)} :{' '}
                                  <span className="font-mono-num font-bold text-white">
                                    {m.p1_score1} - {m.p1_score2}
                                  </span>
                                  {sanitizeExternalHttpUrl(m.p1_proof_url) && (
                                    <a
                                      href={sanitizeExternalHttpUrl(m.p1_proof_url)!}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="ml-2 text-[#FFE600] underline inline-flex items-center gap-1"
                                    >
                                      <span>{t.friendlyLeague.proof1Label}</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              )}
                              {m.p2_submitted_at && (
                                <div>
                                  {getPlayerName(m.challenged_id)} :{' '}
                                  <span className="font-mono-num font-bold text-white">
                                    {m.p2_score1} - {m.p2_score2}
                                  </span>
                                  {sanitizeExternalHttpUrl(m.p2_proof_url) && (
                                    <a
                                      href={sanitizeExternalHttpUrl(m.p2_proof_url)!}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="ml-2 text-[#FFE600] underline inline-flex items-center gap-1"
                                    >
                                      <span>{t.friendlyLeague.proof2Label}</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              )}
                              {m.dispute_reason && (
                                <div className="text-[#FCA5A5]">{m.dispute_reason}</div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 3 : HISTORIQUE (avec points Elo gagnés ou perdus) */}
      {mainTab === 'history' && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-[#B8C4E0]">{t.friendlyLeague.historySubtitle}</p>

            {user && (
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#070B1E]/80 border border-white/[0.08] self-start">
                <button
                  type="button"
                  onClick={() => setHistoryFilter('mine')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    historyFilter === 'mine'
                      ? 'bg-[#FFE600] text-[#050B24] font-bold'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {t.nav.myMatches}
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('all')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    historyFilter === 'all'
                      ? 'bg-[#FFE600] text-[#050B24] font-bold'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {t.common.all}
                </button>
              </div>
            )}
          </div>

          {finishedMatches.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              {t.friendlyLeague.historyEmpty}
            </div>
          ) : (
            <div className="hud-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
              {finishedMatches.map((m) => {
                const isUserP1 = user?.id === m.challenger_id;
                const isUserP2 = user?.id === m.challenged_id;
                const userDelta = isUserP1
                  ? m.p1_elo_delta ?? null
                  : isUserP2
                  ? m.p2_elo_delta ?? null
                  : null;
                const userBefore = isUserP1 ? m.p1_elo_before : isUserP2 ? m.p2_elo_before : null;
                const userAfter = isUserP1 ? m.p1_elo_after : isUserP2 ? m.p2_elo_after : null;

                const formatDelta = (delta: number | null | undefined) => {
                  if (delta === null || delta === undefined) return '—';
                  if (delta > 0) return interpolate(t.friendlyLeague.eloDeltaGain, { delta });
                  if (delta < 0) return interpolate(t.friendlyLeague.eloDeltaLoss, { delta });
                  return t.friendlyLeague.eloDeltaZero;
                };

                return (
                  <div
                    key={m.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.025]"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold text-white">
                          {getPlayerName(m.challenger_id)}
                        </span>
                        <span className="font-mono-num text-xs text-[#94A3B8]">
                          ({formatDelta(m.p1_elo_delta)})
                        </span>
                        <span className="hud-score-box px-2.5 py-0.5 rounded-lg font-mono-num text-sm font-bold text-[#FFE600]">
                          {m.score1} - {m.score2}
                        </span>
                        <span className="font-bold text-white">
                          {getPlayerName(m.challenged_id)}
                        </span>
                        <span className="font-mono-num text-xs text-[#94A3B8]">
                          ({formatDelta(m.p2_elo_delta)})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8]">
                        <span>
                          {formatTournamentDate(m.finished_at ?? m.updated_at ?? m.created_at, lang)}
                        </span>
                        {sanitizeExternalHttpUrl(m.p1_proof_url) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={sanitizeExternalHttpUrl(m.p1_proof_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#CBD5E1] hover:text-[#FFE600] underline inline-flex items-center gap-1"
                            >
                              <span>{t.friendlyLeague.proof1Label}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                        {sanitizeExternalHttpUrl(m.p2_proof_url) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={sanitizeExternalHttpUrl(m.p2_proof_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#CBD5E1] hover:text-[#FFE600] underline inline-flex items-center gap-1"
                            >
                              <span>{t.friendlyLeague.proof2Label}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                        {m.admin_resolution_note && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#7DD3FC]">{m.admin_resolution_note}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {userDelta !== null && (
                      <div className="self-end sm:self-center text-right shrink-0">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-xl font-mono-num text-xs font-bold border ${
                            userDelta > 0
                              ? 'bg-[#34D399]/15 text-[#34D399] border-[#34D399]/35'
                              : userDelta < 0
                              ? 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/35'
                              : 'bg-white/10 text-[#CBD5E1] border-white/15'
                          }`}
                        >
                          {formatDelta(userDelta)}
                        </span>
                        {userBefore != null && userAfter != null && (
                          <div className="font-mono-num text-[11px] text-[#94A3B8] mt-1">
                            {userBefore} → {userAfter}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* MODAL : Déclaration de score / Litige / Arbitrage Super Admin */}
      {activeMatch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="hud-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                {isSuperAdmin && activeMatch.status === 'disputed' ? (
                  <>
                    <Shield className="w-5 h-5 text-[#FFE600]" />
                    <span>{t.friendlyLeague.adminResolveTitle}</span>
                  </>
                ) : disputeMode ? (
                  <>
                    <Flag className="w-5 h-5 text-[#FCA5A5]" />
                    <span>{t.friendlyLeague.reportDisputeBtn}</span>
                  </>
                ) : (
                  <>
                    <Award className="w-5 h-5 text-[#FFE600]" />
                    <span>{t.friendlyLeague.declareModalTitle}</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setActiveMatch(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-white/10 flex items-center justify-center text-[#CBD5E1]"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-sm text-[#CBD5E1] text-center font-semibold">
              {getPlayerName(activeMatch.challenger_id)} <span className="text-[#94A3B8]">vs</span>{' '}
              {getPlayerName(activeMatch.challenged_id)}
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5]">
                {modalError}
              </div>
            )}

            {disputeMode ? (
              <form onSubmit={handleOpenDisputeSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    {t.friendlyLeague.disputeReasonLabel}
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                    placeholder={t.friendlyLeague.disputeReasonPlaceholder}
                    className="w-full p-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-sm text-white placeholder-[#94A3B8] focus:outline-none focus:border-[#FFE600]"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveMatch(null)}
                    className="flex-1 min-h-[44px] rounded-xl bg-white/10 text-white text-sm font-semibold"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={modalBusy}
                    className="flex-1 min-h-[44px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-bold disabled:opacity-50"
                  >
                    {modalBusy ? t.common.saving : t.friendlyLeague.submitDisputeBtn}
                  </button>
                </div>
              </form>
            ) : isSuperAdmin && activeMatch.status === 'disputed' ? (
              <form onSubmit={handleAdminResolveSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#050B24]/70 border border-white/10 p-3 text-center space-y-2">
                    <div className="text-xs text-[#CBD5E1] truncate">
                      {getPlayerName(activeMatch.challenger_id)}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setScore1Input((v) => Math.max(0, v - 1))}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.decreaseScoreAria}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono-num text-2xl font-bold text-white w-8 text-center">
                        {score1Input}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScore1Input((v) => v + 1)}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.increaseScoreAria}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#050B24]/70 border border-white/10 p-3 text-center space-y-2">
                    <div className="text-xs text-[#CBD5E1] truncate">
                      {getPlayerName(activeMatch.challenged_id)}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setScore2Input((v) => Math.max(0, v - 1))}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.decreaseScoreAria}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono-num text-2xl font-bold text-white w-8 text-center">
                        {score2Input}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScore2Input((v) => v + 1)}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.increaseScoreAria}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    {t.friendlyLeague.adminNoteLabel}
                  </label>
                  <input
                    type="text"
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder={t.friendlyLeague.adminNotePlaceholder}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-sm text-white placeholder-[#94A3B8]"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={handleAdminVoidMatch}
                    className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-[#DC2626]/30 text-[#FCA5A5] text-xs font-semibold"
                  >
                    {t.friendlyLeague.adminVoidMatchBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={modalBusy}
                    className="flex-1 min-h-[44px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold disabled:opacity-50"
                  >
                    {modalBusy ? t.common.saving : t.friendlyLeague.adminResolveBtn}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSubmitScore} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#050B24]/70 border border-white/10 p-3 text-center space-y-2">
                    <div className="text-xs text-[#CBD5E1] truncate">
                      {getPlayerName(activeMatch.challenger_id)}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setScore1Input((v) => Math.max(0, v - 1))}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.decreaseScoreAria}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono-num text-2xl font-bold text-white w-8 text-center">
                        {score1Input}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScore1Input((v) => v + 1)}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.increaseScoreAria}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#050B24]/70 border border-white/10 p-3 text-center space-y-2">
                    <div className="text-xs text-[#CBD5E1] truncate">
                      {getPlayerName(activeMatch.challenged_id)}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setScore2Input((v) => Math.max(0, v - 1))}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.decreaseScoreAria}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono-num text-2xl font-bold text-white w-8 text-center">
                        {score2Input}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScore2Input((v) => v + 1)}
                        className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center"
                        aria-label={t.matchDetail.increaseScoreAria}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    {t.friendlyLeague.proofOptionalLabel}
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs text-[#CBD5E1] file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#FFE600] file:text-[#050B24]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveMatch(null)}
                    className="flex-1 min-h-[44px] rounded-xl bg-white/10 text-white text-sm font-semibold"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={modalBusy}
                    className="flex-1 min-h-[44px] rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold disabled:opacity-50"
                  >
                    {modalBusy ? t.common.saving : t.friendlyLeague.submitScoreBtn}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL : Modification Super Admin Ville / Université */}
      {editingPlayer && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAdminSavePlayerLocation}
            className="hud-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-white">
                {t.friendlyLeague.adminEditLocationTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-white/10 flex items-center justify-center text-[#CBD5E1]"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-sm font-semibold text-[#FFE600]">{editingPlayer.pseudo}</div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                {t.friendlyLeague.cityLabel}
              </label>
              <select
                required
                value={adminCityInput}
                onChange={(e) => setAdminCityInput(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm"
              >
                {FRIENDLY_CITIES.map((city) => (
                  <option key={city} value={city} className="bg-[#050B24]">
                    {formatFriendlyCity(city, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                {t.friendlyLeague.universityLabel}
              </label>
              <select
                required
                value={adminUniInput}
                onChange={(e) => setAdminUniInput(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm"
              >
                {FRIENDLY_UNIVERSITIES.map((uni) => (
                  <option key={uni} value={uni} className="bg-[#050B24]">
                    {formatFriendlyUniversity(uni, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-white/10 text-white text-sm font-semibold"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={adminLocationBusy}
                className="flex-1 min-h-[44px] rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold disabled:opacity-50"
              >
                {adminLocationBusy ? t.common.saving : t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {chatMatch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="hud-panel w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-white truncate">
                {getPlayerName(chatMatch.challenger_id)} {t.common.vs}{' '}
                {getPlayerName(chatMatch.challenged_id)}
              </div>
              <button
                type="button"
                onClick={() => setChatMatch(null)}
                aria-label={t.common.close}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-white/10 flex items-center justify-center text-[#CBD5E1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ChatPanel
              target={{ scope: 'friendly_match', friendlyMatchId: chatMatch.id }}
              onRequireAuth={onRequireAuth}
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
}
