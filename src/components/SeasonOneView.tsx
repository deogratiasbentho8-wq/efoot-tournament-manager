import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  Gavel,
  MapPin,
  Medal,
  Play,
  Share2,
  Shield,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSuperAdminEmail } from '../lib/admin';
import { formatFormLetter, formatMatchStatus } from '../lib/formatters';
import { sanitizeExternalHttpUrl } from '../lib/newsApi';
import {
  adminResolveSeasonMatch,
  fetchSeasonOneBundle,
  finishSeasonOne,
  launchSeasonOne,
  openSeasonDispute,
  registerForSeason,
  removeSeasonPlayer,
  submitSeasonPlayerScore,
  type SeasonBundle,
} from '../lib/seasonApi';
import {
  computeGroupRankings,
  computeSeasonPlayerStandings,
  resolveSeasonPalmares,
} from '../lib/seasonStats';
import type { SeasonMatch, SeasonPlayer } from '../types/database';
import { Avatar } from './ui/Avatar';

interface SeasonOneViewProps {
  onRequireAuth: () => void;
}

type SeasonTab = 'standings' | 'calendar' | 'cities' | 'universities' | 'palmares';

export function SeasonOneView({ onRequireAuth }: SeasonOneViewProps) {
  const { user, profile } = useAuth();
  const { lang, t } = useTranslation();
  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const [bundle, setBundle] = useState<SeasonBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SeasonTab>('standings');
  const [copiedLink, setCopiedLink] = useState(false);

  // Registration form state
  const [pseudo, setPseudo] = useState('');
  const [teamName, setTeamName] = useState('');
  const [city, setCity] = useState('');
  const [university, setUniversity] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Admin add player state
  const [adminPseudo, setAdminPseudo] = useState('');
  const [adminTeam, setAdminTeam] = useState('');
  const [adminCity, setAdminCity] = useState('');
  const [adminUni, setAdminUni] = useState('');
  const [adminAdding, setAdminAdding] = useState(false);

  // Calendar filter & match modal/inline action state
  const [calendarFilter, setCalendarFilter] = useState<'all' | 'disputed'>('all');
  const [activeMatch, setActiveMatch] = useState<SeasonMatch | null>(null);
  const [score1Input, setScore1Input] = useState(0);
  const [score2Input, setScore2Input] = useState(0);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeMode, setDisputeMode] = useState(false);
  const [matchBusy, setMatchBusy] = useState(false);

  useEffect(() => {
    if (profile) {
      if (!pseudo && profile.pseudo) setPseudo(profile.pseudo);
      if (!city && profile.city) setCity(profile.city);
      if (!university && profile.university) setUniversity(profile.university);
    }
  }, [profile, pseudo, city, university]);

  const loadSeason = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchSeasonOneBundle();
      setBundle(res);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.seasonLoadFailed));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadSeason();
  }, [loadSeason]);

  const season = bundle?.season ?? null;
  const players = bundle?.players ?? [];
  const matches = bundle?.matches ?? [];
  const approvedPlayers = useMemo(
    () => players.filter((p) => p.registration_status === 'approved'),
    [players]
  );

  const playersMap = useMemo(() => {
    const map = new Map<string, SeasonPlayer>();
    players.forEach((p) => map.set(p.id, p));
    return map;
  }, [players]);

  const standings = useMemo(
    () => computeSeasonPlayerStandings(players, matches),
    [players, matches]
  );
  const cityRankings = useMemo(
    () => computeGroupRankings(standings, 'city'),
    [standings]
  );
  const universityRankings = useMemo(
    () => computeGroupRankings(standings, 'university'),
    [standings]
  );
  const palmares = useMemo(
    () => resolveSeasonPalmares(season, standings, cityRankings, universityRankings),
    [season, standings, cityRankings, universityRankings]
  );

  const disputedMatches = useMemo(
    () => matches.filter((m) => m.status === 'disputed'),
    [matches]
  );

  const mySeasonPlayer = useMemo(
    () => (user ? players.find((p) => p.user_id === user.id) ?? null : null),
    [players, user]
  );

  const publicShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?saison=1` : '';
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    interpolate(t.season.whatsappShareText, { url: publicShareUrl })
  )}`;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(publicShareUrl);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setError(t.errors.copyFailed);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!season || !user) return;
    setError(null);
    setFeedback(null);

    if (!pseudo.trim() || !teamName.trim() || !city.trim() || !university.trim()) {
      setError(t.errors.seasonRegisterFieldsRequired);
      return;
    }
    if (approvedPlayers.length >= season.max_players) {
      setError(t.errors.seasonMaxPlayersExceeded);
      return;
    }

    setRegBusy(true);
    try {
      await registerForSeason({
        seasonId: season.id,
        userId: user.id,
        pseudo,
        team_name: teamName,
        city,
        university,
      });
      await loadSeason();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.registrationFailed));
    } finally {
      setRegBusy(false);
    }
  };

  const handleAdminAddPlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!season) return;
    setError(null);
    if (!adminPseudo.trim() || !adminTeam.trim() || !adminCity.trim() || !adminUni.trim()) {
      setError(t.errors.seasonRegisterFieldsRequired);
      return;
    }
    if (approvedPlayers.length >= season.max_players) {
      setError(t.errors.seasonMaxPlayersExceeded);
      return;
    }
    setAdminAdding(true);
    try {
      await registerForSeason({
        seasonId: season.id,
        userId: null,
        pseudo: adminPseudo,
        team_name: adminTeam,
        city: adminCity,
        university: adminUni,
      });
      setAdminPseudo('');
      setAdminTeam('');
      setAdminCity('');
      setAdminUni('');
      await loadSeason();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.addPlayerFailed));
    } finally {
      setAdminAdding(false);
    }
  };

  const handleRemovePlayer = async (playerId: string) => {
    setRemovingId(playerId);
    setError(null);
    try {
      await removeSeasonPlayer(playerId);
      await loadSeason();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.removePlayerFailed));
    } finally {
      setRemovingId(null);
    }
  };

  const handleLaunchSeason = async () => {
    if (!season) return;
    setError(null);
    if (
      approvedPlayers.length < season.min_players ||
      approvedPlayers.length > season.max_players
    ) {
      setError(t.errors.seasonMinPlayersLaunch);
      return;
    }
    setLaunching(true);
    try {
      await launchSeasonOne(season, approvedPlayers);
      await loadSeason();
      setActiveTab('calendar');
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.launchFailed));
    } finally {
      setLaunching(false);
    }
  };

  const handleFinishSeason = async () => {
    if (!season) return;
    setFinishing(true);
    setError(null);
    try {
      await finishSeasonOne({
        seasonId: season.id,
        championPlayerId: standings[0]?.player.id ?? null,
        runnerUpPlayerId: standings[1]?.player.id ?? null,
        thirdPlayerId: standings[2]?.player.id ?? null,
      });
      await loadSeason();
      setActiveTab('palmares');
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.tournamentClose));
    } finally {
      setFinishing(false);
    }
  };

  const openMatchModal = (m: SeasonMatch, openAsDispute = false) => {
    setActiveMatch(m);
    setScore1Input(m.score1 ?? 0);
    setScore2Input(m.score2 ?? 0);
    setProofFile(null);
    setModalError(null);
    setAdminNote(m.admin_resolution_note ?? '');
    setDisputeReason('');
    setDisputeMode(openAsDispute);
  };

  const modalP1 = activeMatch ? playersMap.get(activeMatch.player1_id) : undefined;
  const modalP2 = activeMatch ? playersMap.get(activeMatch.player2_id) : undefined;
  const modalIsP1 = Boolean(user && modalP1?.user_id === user.id);
  const modalIsP2 = Boolean(user && modalP2?.user_id === user.id);
  const modalIsAdminResolution = Boolean(
    isSuperAdmin &&
      activeMatch &&
      ((!modalIsP1 && !modalIsP2) ||
        activeMatch.status === 'disputed' ||
        activeMatch.status === 'finished')
  );

  const handleMatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !user) return;
    setMatchBusy(true);
    setModalError(null);
    setError(null);
    setFeedback(null);

    try {
      if (disputeMode) {
        if (!disputeReason.trim()) {
          setModalError(t.errors.appealReasonRequired);
          setMatchBusy(false);
          return;
        }
        await openSeasonDispute({
          matchId: activeMatch.id,
          userId: user.id,
          reason: disputeReason,
        });
        setFeedback(t.matchDetail.disputeOpenedMsg);
      } else if (modalIsAdminResolution) {
        await adminResolveSeasonMatch({
          matchId: activeMatch.id,
          score1: score1Input,
          score2: score2Input,
          note: adminNote,
          adminUserId: user.id,
        });
        setFeedback(t.season.disputeResolvedMsg);
      } else if (modalIsP1 || modalIsP2) {
        if (score1Input < 0 || score2Input < 0) {
          setModalError(t.errors.negativeScores);
          setMatchBusy(false);
          return;
        }
        if (!proofFile) {
          setModalError(t.errors.screenshotRequired);
          setMatchBusy(false);
          return;
        }
        const res = await submitSeasonPlayerScore({
          match: activeMatch,
          slot: modalIsP1 ? 'p1' : 'p2',
          score1: score1Input,
          score2: score2Input,
          proofFile,
          userId: user.id,
        });
        setFeedback(
          res === 'finished'
            ? t.matchDetail.scoresMatchImmediate
            : res === 'disputed'
            ? t.matchDetail.disputeOpenedMsg
            : t.matchDetail.scoreSavedWaitOpponent
        );
      }

      setActiveMatch(null);
      setProofFile(null);
      await loadSeason();
    } catch (err) {
      setModalError(translateErrorMessage(err, t, t.errors.saveScoreFailed));
    } finally {
      setMatchBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-2xl hud-card animate-pulse" />
        <div className="h-64 rounded-2xl hud-card animate-pulse" />
      </div>
    );
  }

  if (bundle?.setupMissing) {
    return (
      <div className="hud-card rounded-2xl p-8 text-center space-y-3">
        <Trophy className="w-10 h-10 text-[#FFE600] mx-auto" />
        <h1 className="font-display text-xl font-bold text-white uppercase">{t.season.title}</h1>
        <p className="text-sm text-[#FCA5A5] max-w-lg mx-auto">{t.season.setupMissingNotice}</p>
      </div>
    );
  }

  const tabs: { id: SeasonTab; label: string }[] = [
    { id: 'standings', label: t.season.tabs.standings },
    { id: 'calendar', label: t.season.tabs.calendar },
    { id: 'cities', label: t.season.tabs.cities },
    { id: 'universities', label: t.season.tabs.universities },
    { id: 'palmares', label: t.season.tabs.palmares },
  ];

  const roundsMap = new Map<number, SeasonMatch[]>();
  const filteredMatches =
    calendarFilter === 'disputed' ? disputedMatches : matches;
  filteredMatches.forEach((m) => {
    const arr = roundsMap.get(m.round) ?? [];
    arr.push(m);
    roundsMap.set(m.round, arr);
  });
  const roundNumbers = Array.from(roundsMap.keys()).sort((a, b) => a - b);

  const canLaunchSeason =
    isSuperAdmin &&
    season?.status === 'registration' &&
    approvedPlayers.length >= (season?.min_players ?? 16) &&
    approvedPlayers.length <= (season?.max_players ?? 32);

  return (
    <div className="space-y-6 animate-enter">
      {/* En-tête Saison 1 + Partage WhatsApp public */}
      <section className="hud-card rounded-2xl p-5 sm:p-6 space-y-5 border-[#A855F7]/30">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center px-3 py-1 rounded-md border border-[#A855F7]/40 bg-[#A855F7]/15 text-[11px] font-display font-bold uppercase tracking-widest text-[#E9D5FF]">
              {t.season.badge}
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wider text-white">
              {t.season.title}
            </h1>
            <p className="text-sm text-[#B8C4E0] max-w-2xl">{t.season.subtitle}</p>
            <p className="text-xs text-[#34D399] font-medium">{t.season.publicShareBanner}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 hover:bg-[#0D1B4C] border border-white/10 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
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
              className="min-h-[48px] px-4 rounded-xl bg-[#34D399]/15 hover:bg-[#34D399]/25 border border-[#34D399]/40 text-xs sm:text-sm font-bold text-[#34D399] inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.common.shareWhatsapp}</span>
            </a>
          </div>
        </div>

        {/* KPIs Saison 1 */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8]">{t.season.kpiPlayers}</div>
            <div className="font-mono-num text-lg font-bold text-white mt-0.5">
              {approvedPlayers.length} / {season?.max_players ?? 32}
            </div>
          </div>
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8]">{t.season.kpiFormat}</div>
            <div className="font-mono-num text-lg font-bold text-[#FFE600] mt-0.5">
              16 – 32
            </div>
          </div>
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8]">{t.season.kpiCities}</div>
            <div className="font-mono-num text-lg font-bold text-white mt-0.5">
              {cityRankings.length}
            </div>
          </div>
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08]">
            <div className="text-[11px] text-[#94A3B8]">{t.season.kpiUniversities}</div>
            <div className="font-mono-num text-lg font-bold text-white mt-0.5">
              {universityRankings.length}
            </div>
          </div>
          <div className="bg-[#050B24]/75 rounded-xl p-3 border border-white/[0.08] col-span-2 sm:col-span-1">
            <div className="text-[11px] text-[#94A3B8]">{t.season.kpiDisputes}</div>
            <div
              className={`font-mono-num text-lg font-bold mt-0.5 ${
                disputedMatches.length > 0 ? 'text-[#F87171]' : 'text-[#34D399]'
              }`}
            >
              {disputedMatches.length}
            </div>
          </div>
        </div>

        {/* Statut & Inscription Saison 1 */}
        {season && (
          <div className="pt-2 border-t border-white/[0.08] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  season.status === 'ongoing'
                    ? 'text-[#34D399]'
                    : season.status === 'finished'
                    ? 'text-[#94A3B8]'
                    : 'text-[#FFE600]'
                }`}
              >
                {t.season.status[season.status]}
              </span>

              {isSuperAdmin && season.status === 'registration' && (
                <button
                  type="button"
                  disabled={!canLaunchSeason || launching}
                  onClick={handleLaunchSeason}
                  className="min-h-[48px] px-4 rounded-xl hud-btn-primary disabled:opacity-40 text-[#050B24] text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {launching
                      ? t.season.launchingBtn
                      : interpolate(t.season.launchSeasonBtn, {
                          count: approvedPlayers.length,
                        })}
                  </span>
                </button>
              )}

              {isSuperAdmin && season.status === 'ongoing' && (
                <button
                  type="button"
                  disabled={finishing}
                  onClick={handleFinishSeason}
                  className="min-h-[48px] px-4 rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{finishing ? t.season.finishingBtn : t.season.finishSeasonBtn}</span>
                </button>
              )}
            </div>

            {season.status === 'registration' && approvedPlayers.length < (season.min_players ?? 16) && (
              <div className="text-xs text-[#FFE600]">
                {interpolate(t.season.minPlayersNotice, { current: approvedPlayers.length })}
              </div>
            )}

            {season.status === 'registration' && (
              <>
                {mySeasonPlayer ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#050B24]/80 rounded-xl p-3.5 border border-white/[0.08]">
                    <div className="text-xs sm:text-sm text-[#34D399] font-medium">
                      {interpolate(t.season.registeredBanner, {
                        pseudo: mySeasonPlayer.pseudo,
                        team: mySeasonPlayer.team_name,
                        city: mySeasonPlayer.city,
                        university: mySeasonPlayer.university,
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={removingId === mySeasonPlayer.id}
                      onClick={() => handleRemovePlayer(mySeasonPlayer.id)}
                      className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#FCA5A5] shrink-0"
                    >
                      {t.season.withdrawBtn}
                    </button>
                  </div>
                ) : !user ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#050B24]/80 rounded-xl p-3.5 border border-white/[0.08]">
                    <div className="text-xs sm:text-sm text-[#CBD5E1]">
                      {t.season.registrationSubtitle}
                    </div>
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="min-h-[48px] px-5 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold inline-flex items-center gap-2 shrink-0"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{t.season.signInToJoin}</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRegister} className="space-y-3 bg-[#050B24]/60 rounded-xl p-4 border border-white/[0.08]">
                    <div>
                      <h2 className="text-sm font-bold text-white">{t.season.registrationTitle}</h2>
                      <p className="text-xs text-[#94A3B8]">{t.season.registrationSubtitle}</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        required
                        value={pseudo}
                        onChange={(e) => setPseudo(e.target.value)}
                        placeholder={t.season.pseudoLabel}
                        className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                      />
                      <input
                        type="text"
                        required
                        value={teamName}
                        onChange={(e) => setTeamName(e.target.value)}
                        placeholder={t.season.teamLabel}
                        className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                      />
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder={t.season.cityPlaceholder}
                        className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                      />
                      <input
                        type="text"
                        required
                        value={university}
                        onChange={(e) => setUniversity(e.target.value)}
                        placeholder={t.season.universityPlaceholder}
                        className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={regBusy || approvedPlayers.length >= (season.max_players ?? 32)}
                      className="min-h-[48px] px-6 rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold inline-flex items-center gap-2"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{regBusy ? t.tournaments.sending : t.season.joinSeasonBtn}</span>
                    </button>
                  </form>
                )}

                {/* Formulaire ajout rapide par l'admin */}
                {isSuperAdmin && (
                  <form onSubmit={handleAdminAddPlayer} className="space-y-3 bg-[#050B24]/45 rounded-xl p-4 border border-white/[0.06]">
                    <div className="text-xs font-bold uppercase tracking-wide text-[#FFE600] flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" />
                      <span>{t.season.adminAddPlayerTitle}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                      <input
                        type="text"
                        required
                        value={adminPseudo}
                        onChange={(e) => setAdminPseudo(e.target.value)}
                        placeholder={t.season.pseudoLabel}
                        className="min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={adminTeam}
                        onChange={(e) => setAdminTeam(e.target.value)}
                        placeholder={t.season.teamLabel}
                        className="min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={adminCity}
                        onChange={(e) => setAdminCity(e.target.value)}
                        placeholder={t.season.cityLabel}
                        className="min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={adminUni}
                        onChange={(e) => setAdminUni(e.target.value)}
                        placeholder={t.season.universityLabel}
                        className="min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-xs"
                      />
                      <button
                        type="submit"
                        disabled={adminAdding}
                        className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
                      >
                        {adminAdding ? t.draftLobby.adding : t.common.create}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl bg-[#34D399]/15 border border-[#34D399]/35 text-sm text-[#86EFAC]">
          {feedback}
        </div>
      )}

      {/* Onglets Saison 1 */}
      <div className="hud-card rounded-xl p-1 overflow-x-auto no-scrollbar">
        <div className="flex sm:grid sm:grid-cols-5 gap-1 min-w-max sm:min-w-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[48px] px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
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

      {/* Onglet 1 : Classement général Saison 1 */}
      {activeTab === 'standings' && (
        <div className="hud-card rounded-2xl overflow-hidden animate-enter">
          {standings.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#94A3B8]">
              <Users className="w-8 h-8 text-[#FFE600] mx-auto mb-2" />
              {t.season.noParticipantsYet}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    <th className="py-3 pl-4 pr-2 w-10">#</th>
                    <th className="py-3 px-2">{t.matches.table.player}</th>
                    <th className="py-3 px-2">{t.season.colCity}</th>
                    <th className="py-3 px-2">{t.season.colUniversity}</th>
                    <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.playedTitle}</th>
                    <th className="py-3 px-2 text-center font-mono-num">{t.common.winsShort}</th>
                    <th className="py-3 px-2 text-center font-mono-num">{t.common.drawsShort}</th>
                    <th className="py-3 px-2 text-center font-mono-num">{t.common.lossesShort}</th>
                    <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.gdTitle}</th>
                    <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.ptsTitle}</th>
                    <th className="py-3 pl-2 pr-4 text-right">{t.matches.table.form}</th>
                    {isSuperAdmin && season?.status === 'registration' && <th className="py-3 pr-3" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {standings.map((row) => (
                    <tr key={row.player.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 pl-4 pr-2 font-mono-num font-bold text-[#FFE600]">
                        {row.rank}
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={row.player.pseudo} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{row.player.pseudo}</div>
                            <div className="text-xs text-[#94A3B8] truncate">{row.player.team_name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-xs text-[#CBD5E1]">{row.player.city}</td>
                      <td className="py-3 px-2 text-xs text-[#CBD5E1]">{row.player.university}</td>
                      <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">{row.mj}</td>
                      <td className="py-3 px-2 text-center font-mono-num text-[#34D399]">{row.wins}</td>
                      <td className="py-3 px-2 text-center font-mono-num text-[#B8C4E0]">{row.draws}</td>
                      <td className="py-3 px-2 text-center font-mono-num text-[#F87171]">{row.losses}</td>
                      <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                        {row.gd > 0 ? `+${row.gd}` : row.gd}
                      </td>
                      <td className="py-3 px-2 text-center font-mono-num font-bold text-[#FFE600]">
                        {row.pts}
                      </td>
                      <td className="py-3 pl-2 pr-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {row.form.map((f, idx) => (
                            <span
                              key={idx}
                              className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${
                                f === 'V'
                                  ? 'bg-[#34D399]/20 text-[#34D399]'
                                  : f === 'N'
                                  ? 'bg-white/10 text-[#CBD5E1]'
                                  : 'bg-[#EF4444]/20 text-[#FCA5A5]'
                              }`}
                            >
                              {formatFormLetter(f, lang)}
                            </span>
                          ))}
                        </div>
                      </td>
                      {isSuperAdmin && season?.status === 'registration' && (
                        <td className="py-3 pr-3 text-right">
                          <button
                            type="button"
                            disabled={removingId === row.player.id}
                            onClick={() => handleRemovePlayer(row.player.id)}
                            aria-label={interpolate(t.draftLobby.removeAria, {
                              pseudo: row.player.pseudo,
                            })}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#94A3B8] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Onglet 2 : Calendrier & Litiges */}
      {activeTab === 'calendar' && (
        <div className="space-y-5 animate-enter">
          {matches.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              <Calendar className="w-8 h-8 text-[#FFE600] mx-auto mb-2" />
              {t.season.noCalendarYet}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCalendarFilter('all')}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold ${
                      calendarFilter === 'all'
                        ? 'bg-[#FFE600] text-[#050B24] font-bold'
                        : 'hud-card text-[#CBD5E1]'
                    }`}
                  >
                    {interpolate(t.season.filterAllMatches, { count: matches.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarFilter('disputed')}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold ${
                      calendarFilter === 'disputed'
                        ? 'bg-[#EF4444] text-white font-bold'
                        : 'hud-card text-[#FCA5A5]'
                    }`}
                  >
                    {interpolate(t.season.filterDisputedOnly, { count: disputedMatches.length })}
                  </button>
                </div>
              </div>

              {isSuperAdmin && disputedMatches.length > 0 && calendarFilter === 'all' && (
                <div className="hud-card rounded-2xl p-4 border-[#EF4444]/40 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" />
                    <span>
                      {interpolate(t.season.disputesQueueTitle, { count: disputedMatches.length })}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-5">
                {roundNumbers.map((roundNum) => (
                  <section key={roundNum} className="space-y-2.5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[#B8C4E0]">
                      {interpolate(t.statuses.rounds.matchday, { n: roundNum })}
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {roundsMap.get(roundNum)!.map((m) => {
                        const p1 = playersMap.get(m.player1_id);
                        const p2 = playersMap.get(m.player2_id);
                        const isP1 = Boolean(user && p1?.user_id === user.id);
                        const isP2 = Boolean(user && p2?.user_id === user.id);
                        const isParticipant = isP1 || isP2;
                        const mySubmitted = Boolean(
                          (isP1 && m.p1_submitted_at) || (isP2 && m.p2_submitted_at)
                        );
                        const safeP1Proof = sanitizeExternalHttpUrl(m.p1_proof_url);
                        const safeP2Proof = sanitizeExternalHttpUrl(m.p2_proof_url);

                        return (
                          <div
                            key={m.id}
                            className="hud-card rounded-2xl p-4 space-y-3 border border-white/[0.08]"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span
                                className={`font-semibold ${
                                  m.status === 'finished'
                                    ? 'text-[#34D399]'
                                    : m.status === 'disputed'
                                    ? 'text-[#F87171]'
                                    : m.status === 'pending_confirmation'
                                    ? 'text-[#FFE600]'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {formatMatchStatus(m.status, lang)}
                              </span>
                              <span className="text-[11px] text-[#94A3B8] truncate">
                                {p1?.city} · {p2?.city}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-bold text-white truncate">
                                  {p1?.pseudo}
                                </div>
                                <div className="text-[11px] text-[#94A3B8] truncate">
                                  {p1?.university}
                                </div>
                              </div>

                              <div className="hud-score-box px-3 py-1.5 rounded-xl font-mono-num text-sm font-bold text-white shrink-0">
                                {m.score1 !== null && m.score2 !== null
                                  ? `${m.score1} - ${m.score2}`
                                  : t.common.vs}
                              </div>

                              <div className="min-w-0 flex-1 text-right">
                                <div className="text-sm font-bold text-white truncate">
                                  {p2?.pseudo}
                                </div>
                                <div className="text-[11px] text-[#94A3B8] truncate">
                                  {p2?.university}
                                </div>
                              </div>
                            </div>

                            {(safeP1Proof || safeP2Proof) && (
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#B8C4E0]">
                                {safeP1Proof && (
                                  <a
                                    href={safeP1Proof}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#FFE600] hover:underline"
                                  >
                                    <Camera className="w-3 h-3" />
                                    <span>{t.season.proof1Label}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                {safeP2Proof && (
                                  <a
                                    href={safeP2Proof}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#FFE600] hover:underline"
                                  >
                                    <Camera className="w-3 h-3" />
                                    <span>{t.season.proof2Label}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            )}

                            {m.dispute_reason && m.status === 'disputed' && (
                              <div className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 rounded-lg px-3 py-2">
                                {m.dispute_reason}
                              </div>
                            )}

                            {m.admin_resolution_note && m.status === 'finished' && (
                              <div className="text-xs text-[#34D399] bg-[#34D399]/10 rounded-lg px-3 py-2">
                                {m.admin_resolution_note}
                              </div>
                            )}

                            {(isSuperAdmin || (isParticipant && m.status !== 'finished')) && (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {(isSuperAdmin ||
                                  (isParticipant &&
                                    !mySubmitted &&
                                    (m.status === 'scheduled' ||
                                      m.status === 'pending_confirmation'))) && (
                                  <button
                                    type="button"
                                    onClick={() => openMatchModal(m, false)}
                                    className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                                  >
                                    {isSuperAdmin &&
                                    ((!isP1 && !isP2) ||
                                      m.status === 'disputed' ||
                                      m.status === 'finished' ||
                                      mySubmitted) ? (
                                      <>
                                        <Gavel className="w-3.5 h-3.5 text-[#FFE600]" />
                                        <span>{t.season.resolveDisputeTitle}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Camera className="w-3.5 h-3.5 text-[#FFE600]" />
                                        <span>{t.matchDetail.declareWithProof}</span>
                                      </>
                                    )}
                                  </button>
                                )}

                                {isParticipant && mySubmitted && m.status === 'pending_confirmation' && (
                                  <span className="text-xs text-[#FFE600] font-medium">
                                    {t.season.waitingOpponentLabel}
                                  </span>
                                )}

                                {isParticipant &&
                                  m.status !== 'finished' &&
                                  m.status !== 'disputed' && (
                                    <button
                                      type="button"
                                      onClick={() => openMatchModal(m, true)}
                                      className="min-h-[40px] px-3 rounded-xl bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-xs font-semibold text-[#FCA5A5] inline-flex items-center gap-1.5"
                                    >
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      <span>{t.season.openDisputeBtn}</span>
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Onglet 3 : Classement par Ville */}
      {activeTab === 'cities' && (
        <div className="space-y-4 animate-enter">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#FFE600]" />
              <span>{t.season.cityRankingTitle}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">{t.season.cityRankingSub}</p>
          </div>

          {cityRankings.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              {t.season.noCityStatsYet}
            </div>
          ) : (
            <div className="hud-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[560px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#94A3B8]">
                      <th className="py-3 pl-4 pr-2 w-10">#</th>
                      <th className="py-3 px-2">{t.season.colCity}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.season.colPlayers}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.playedTitle}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.common.winsShort}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.gdTitle}</th>
                      <th className="py-3 pl-2 pr-4 text-right font-mono-num">{t.matches.table.ptsTitle}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {cityRankings.map((c) => (
                      <tr key={c.name} className="hover:bg-white/[0.03]">
                        <td className="py-3 pl-4 pr-2 font-mono-num font-bold text-[#FFE600]">
                          {c.rank}
                        </td>
                        <td className="py-3 px-2 font-semibold text-white">{c.name}</td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                          {c.playersCount}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                          {c.mj}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#34D399]">
                          {c.wins}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                          {c.gd > 0 ? `+${c.gd}` : c.gd}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right font-mono-num font-bold text-[#FFE600]">
                          {c.pts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Onglet 4 : Classement par Université */}
      {activeTab === 'universities' && (
        <div className="space-y-4 animate-enter">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#A855F7]" />
              <span>{t.season.universityRankingTitle}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
              {t.season.universityRankingSub}
            </p>
          </div>

          {universityRankings.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              {t.season.noUniversityStatsYet}
            </div>
          ) : (
            <div className="hud-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[560px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#94A3B8]">
                      <th className="py-3 pl-4 pr-2 w-10">#</th>
                      <th className="py-3 px-2">{t.season.colUniversity}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.season.colPlayers}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.playedTitle}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.common.winsShort}</th>
                      <th className="py-3 px-2 text-center font-mono-num">{t.matches.table.gdTitle}</th>
                      <th className="py-3 pl-2 pr-4 text-right font-mono-num">{t.matches.table.ptsTitle}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {universityRankings.map((u) => (
                      <tr key={u.name} className="hover:bg-white/[0.03]">
                        <td className="py-3 pl-4 pr-2 font-mono-num font-bold text-[#FFE600]">
                          {u.rank}
                        </td>
                        <td className="py-3 px-2 font-semibold text-white">{u.name}</td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                          {u.playersCount}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                          {u.mj}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#34D399]">
                          {u.wins}
                        </td>
                        <td className="py-3 px-2 text-center font-mono-num text-[#CBD5E1]">
                          {u.gd > 0 ? `+${u.gd}` : u.gd}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right font-mono-num font-bold text-[#FFE600]">
                          {u.pts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Onglet 5 : Palmarès officiel */}
      {activeTab === 'palmares' && (
        <div className="space-y-5 animate-enter">
          <div className="hud-card rounded-2xl p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-[#FFE600]" />
              <span>{t.season.palmaresTitle}</span>
            </h2>

            {season?.status !== 'finished' && (
              <p className="text-xs sm:text-sm text-[#B8C4E0]">{t.season.palmaresEmpty}</p>
            )}

            {standings.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    label: t.season.championLabel,
                    entry: palmares.champion,
                    tone: 'border-[#FFE600]/50 bg-[#FFE600]/10 text-[#FFE600]',
                    icon: Crown,
                  },
                  {
                    label: t.season.runnerUpLabel,
                    entry: palmares.runnerUp,
                    tone: 'border-white/25 bg-white/[0.04] text-[#E2E8F0]',
                    icon: Medal,
                  },
                  {
                    label: t.season.thirdLabel,
                    entry: palmares.third,
                    tone: 'border-[#CD7F32]/45 bg-[#CD7F32]/10 text-[#E59866]',
                    icon: Trophy,
                  },
                ].map((slot) => {
                  const Icon = slot.icon;
                  return (
                    <div
                      key={slot.label}
                      className={`rounded-2xl border p-5 flex flex-col items-center text-center gap-2.5 ${slot.tone}`}
                    >
                      <Icon className="w-6 h-6" />
                      <div className="text-[11px] font-bold uppercase tracking-widest">
                        {slot.label}
                      </div>
                      {slot.entry ? (
                        <>
                          <Avatar name={slot.entry.player.pseudo} size="md" />
                          <div className="text-base font-bold text-white">
                            {slot.entry.player.pseudo}
                          </div>
                          <div className="text-xs text-[#CBD5E1]">
                            {slot.entry.player.city} · {slot.entry.player.university}
                          </div>
                          <div className="font-mono-num text-xs font-bold text-[#FFE600]">
                            {slot.entry.pts} {t.common.pts} · {slot.entry.wins} {t.common.winsShort}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-[#94A3B8]">—</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#050B24]/75 rounded-2xl p-5 border border-white/[0.08]">
                <div className="text-xs font-bold uppercase tracking-wider text-[#FFE600] flex items-center gap-1.5">
                  <MapPin className="w-4 h-4" />
                  <span>{t.season.bestCityLabel}</span>
                </div>
                <div className="text-xl font-bold text-white mt-2">
                  {palmares.bestCity?.name ?? '—'}
                </div>
                {palmares.bestCity && (
                  <div className="text-xs text-[#B8C4E0] font-mono-num mt-1">
                    {palmares.bestCity.pts} {t.common.pts} · {palmares.bestCity.playersCount}{' '}
                    {t.season.colPlayers.toLowerCase()}
                  </div>
                )}
              </div>

              <div className="bg-[#050B24]/75 rounded-2xl p-5 border border-white/[0.08]">
                <div className="text-xs font-bold uppercase tracking-wider text-[#A855F7] flex items-center gap-1.5">
                  <Building2 className="w-4 h-4" />
                  <span>{t.season.bestUniversityLabel}</span>
                </div>
                <div className="text-xl font-bold text-white mt-2">
                  {palmares.bestUniversity?.name ?? '—'}
                </div>
                {palmares.bestUniversity && (
                  <div className="text-xs text-[#B8C4E0] font-mono-num mt-1">
                    {palmares.bestUniversity.pts} {t.common.pts} ·{' '}
                    {palmares.bestUniversity.playersCount} {t.season.colPlayers.toLowerCase()}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modale Score / Litige / Arbitrage */}
      {activeMatch && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#020617]/80 backdrop-blur-md p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleMatchSubmit}
            className="w-full sm:max-w-md bg-[#091540] rounded-t-3xl sm:rounded-2xl border border-white/12 p-5 space-y-4 animate-enter"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                {disputeMode
                  ? t.season.openDisputeBtn
                  : modalIsAdminResolution
                  ? t.season.resolveDisputeTitle
                  : t.matchDetail.declareScorePrompt}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setActiveMatch(null);
                  setProofFile(null);
                  setModalError(null);
                }}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#B8C4E0] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-xs sm:text-sm text-[#FCA5A5]">
                {modalError}
              </div>
            )}

            <div className="text-xs text-[#CBD5E1] text-center">
              {playersMap.get(activeMatch.player1_id)?.pseudo} {t.common.vs}{' '}
              {playersMap.get(activeMatch.player2_id)?.pseudo}
            </div>

            {disputeMode ? (
              <div>
                <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                  {t.season.disputeReasonLabel}
                </label>
                <textarea
                  rows={3}
                  required
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder={t.season.disputeReasonPlaceholder}
                  className="w-full p-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm"
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#B8C4E0] mb-1 truncate">
                      {playersMap.get(activeMatch.player1_id)?.pseudo}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      required
                      value={score1Input}
                      onChange={(e) => setScore1Input(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[48px] rounded-xl bg-[#050B24]/85 border border-white/10 text-center font-mono-num text-xl font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#B8C4E0] mb-1 truncate">
                      {playersMap.get(activeMatch.player2_id)?.pseudo}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      required
                      value={score2Input}
                      onChange={(e) => setScore2Input(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[48px] rounded-xl bg-[#050B24]/85 border border-white/10 text-center font-mono-num text-xl font-bold text-white"
                    />
                  </div>
                </div>

                {!modalIsAdminResolution && (
                  <div>
                    <label
                      htmlFor="season-proof-input"
                      className="flex items-center gap-2 text-xs font-medium text-[#FFE600] mb-1.5"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>{t.matchDetail.screenshotRequiredLabel}</span>
                    </label>
                    <input
                      id="season-proof-input"
                      type="file"
                      required
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        setProofFile(e.target.files?.[0] ?? null);
                        setModalError(null);
                      }}
                      className="w-full text-xs text-[#CBD5E1] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#FFE600] file:text-[#050B24] hover:file:brightness-105 cursor-pointer bg-[#050B24]/85 border border-white/10 rounded-xl p-2"
                    />
                  </div>
                )}

                {modalIsAdminResolution && (
                  <div>
                    <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                      {t.season.adminNoteLabel}
                    </label>
                    <input
                      type="text"
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder={t.season.adminNotePlaceholder}
                      className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm"
                    />
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={matchBusy}
              className="w-full min-h-[48px] rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold"
            >
              {matchBusy
                ? t.common.saving
                : disputeMode
                ? t.season.submitDisputeBtn
                : modalIsAdminResolution
                ? t.season.resolveDisputeBtn
                : t.matchDetail.declareWithProof}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
