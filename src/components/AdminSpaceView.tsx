import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSuperAdminEmail, SUPER_ADMIN_EMAIL } from '../lib/admin';
import {
  formatCompetitionCategory,
  formatMatchStatus,
  formatTournamentStatus,
  formatTournamentType,
} from '../lib/formatters';
import { getGameBadgeClass, getGameShortLabel, getRecordGame } from '../lib/games';
import { getTournamentCategory } from '../lib/leaderboard';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  banUserProfile,
  deleteTournament,
  fetchAdminDashboardData,
  finishTournament,
  reopenTournament,
  setTournamentCategory,
  unbanUserProfile,
  type AdminDashboardData,
} from '../lib/tournamentApi';
import type { CompetitionCategory, Match, Player, Tournament } from '../types/database';
import { MatchScoreModal } from './MatchScoreModal';
import { Avatar } from './ui/Avatar';

interface AdminSpaceViewProps {
  onOpenTournament: (tournamentId: string) => void;
  onOpenCreate: () => void;
  onDataChanged: () => void;
  onGoToProfile: () => void;
}

type AdminTab = 'moderation' | 'tournaments' | 'players';

export function AdminSpaceView({
  onOpenTournament,
  onOpenCreate,
  onDataChanged,
  onGoToProfile,
}: AdminSpaceViewProps) {
  const { user, signOut } = useAuth();
  const { lang, t } = useTranslation();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('moderation');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTournamentId, setBusyTournamentId] = useState<string | null>(null);
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);
  const [banningProfileId, setBanningProfileId] = useState<string | null>(null);
  const [banReasonInput, setBanReasonInput] = useState(t.matchDetail.defaultBanReason);
  const [selectedMatch, setSelectedMatch] = useState<{
    match: Match;
    tournament: Tournament;
    player1: Player | null;
    player2: Player | null;
  } | null>(null);

  const [adminPassword, setAdminPassword] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const authorized = isSuperAdminEmail(user?.email);

  const loadDashboard = useCallback(async () => {
    if (!authorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDashboardData();
      setData(res);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.adminLoadFailed));
    } finally {
      setLoading(false);
    }
  }, [authorized, t]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const tournamentsMap = useMemo(() => {
    const map = new Map<string, Tournament>();
    data?.tournaments.forEach((tr) => map.set(tr.id, tr));
    return map;
  }, [data]);

  const playersMap = useMemo(() => {
    const map = new Map<string, Player>();
    data?.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [data]);

  const playerCountByTournament = useMemo(() => {
    const map = new Map<string, number>();
    data?.players.forEach((p) => {
      map.set(p.tournament_id, (map.get(p.tournament_id) ?? 0) + 1);
    });
    return map;
  }, [data]);

  const tournamentCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    data?.players.forEach((p) => {
      if (p.user_id) {
        map.set(p.user_id, (map.get(p.user_id) ?? 0) + 1);
      }
    });
    return map;
  }, [data]);

  const handleAdminAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);

    if (!isSupabaseConfigured || !supabase) {
      setAuthError(t.errors.supabaseNotConfigured);
      return;
    }

    setAuthLoading(true);
    try {
      if (user && !authorized) {
        await signOut();
      }
      if (authMode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: SUPER_ADMIN_EMAIL,
          password: adminPassword,
        });
        if (err) throw err;
        setAdminPassword('');
      } else {
        const { data: signUpData, error: err } = await supabase.auth.signUp({
          email: SUPER_ADMIN_EMAIL,
          password: adminPassword,
          options: {
            data: { pseudo: 'Admin eFoot' },
          },
        });
        if (err) throw err;
        if (!signUpData.session) {
          setAuthInfo(interpolate(t.admin.adminCreatedCheckEmail, { email: SUPER_ADMIN_EMAIL }));
          setAuthMode('login');
        }
        setAdminPassword('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Invalid login credentials')) {
        setAuthError(t.admin.signupLoginFailedHint);
      } else {
        setAuthError(translateErrorMessage(err, t, t.errors.generic));
      }
    } finally {
      setAuthLoading(false);
    }
  };

  if (!authorized) {
    return (
      <div className="max-w-md mx-auto hud-card rounded-2xl p-6 animate-enter space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#FFE600]/15 border border-[#FFE600]/40 text-[#FFE600] flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white uppercase tracking-wide">
              {t.admin.title}
            </h1>
            <p className="text-xs text-[#B8C4E0] mt-0.5">
              {interpolate(t.admin.restrictedTo, { email: SUPER_ADMIN_EMAIL })}
            </p>
          </div>
        </div>

        {user && (
          <div className="p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-xs text-[#E2E8F0]">
            {interpolate(t.admin.currentlySignedInAs, { email: user.email ?? '' })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#050B24] rounded-xl border border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              setAuthError(null);
            }}
            className={`min-h-[48px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              authMode === 'login'
                ? 'bg-[#FFE600] text-[#050B24] font-bold'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {t.admin.tabLogin}
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signup');
              setAuthError(null);
            }}
            className={`min-h-[48px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              authMode === 'signup'
                ? 'bg-[#FFE600] text-[#050B24] font-bold'
                : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {t.admin.tabFirstTime}
          </button>
        </div>

        {authError && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
            {authError}
          </div>
        )}

        {authInfo && (
          <div className="p-3.5 rounded-xl bg-[#34D399]/15 border border-[#34D399]/30 text-sm text-[#86EFAC]">
            {authInfo}
          </div>
        )}

        <form onSubmit={handleAdminAuth} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
              {t.admin.authorizedEmail}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#FFE600] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                readOnly
                value={SUPER_ADMIN_EMAIL}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm font-medium focus:outline-none opacity-90"
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-pwd" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
              {t.admin.passwordLabel}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-pwd"
                type="password"
                required
                minLength={6}
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder={t.admin.passwordPlaceholder}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={authLoading}
            className="w-full min-h-[48px] rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold transition-all"
          >
            {authLoading
              ? t.admin.verifying
              : authMode === 'login'
              ? t.admin.accessAdmin
              : t.admin.createAdminAccount}
          </button>
        </form>

        <button
          type="button"
          onClick={onGoToProfile}
          className="w-full min-h-[48px] rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-white/25 text-xs font-semibold text-[#E2E8F0] transition-colors"
        >
          {t.admin.backToPlayerProfile}
        </button>
      </div>
    );
  }

  const disputedMatches = (data?.matches ?? []).filter((m) => m.status === 'disputed');
  const pendingMatches = (data?.matches ?? []).filter(
    (m) => m.status === 'pending_confirmation'
  );
  const moderationMatches = [...disputedMatches, ...pendingMatches];
  const ongoingCount = (data?.tournaments ?? []).filter(
    (tr) => tr.status === 'ongoing' || tr.status === 'draft'
  ).length;

  const handleToggleTournamentStatus = async (tr: Tournament) => {
    setBusyTournamentId(tr.id);
    setError(null);
    try {
      if (tr.status === 'finished') {
        await reopenTournament(tr.id);
      } else {
        await finishTournament(tr.id);
      }
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setBusyTournamentId(null);
    }
  };

  const handleChangeCategory = async (tr: Tournament, nextCategory: CompetitionCategory) => {
    setBusyTournamentId(tr.id);
    setError(null);
    try {
      await setTournamentCategory(tr.id, nextCategory);
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setBusyTournamentId(null);
    }
  };

  const handleDeleteTournament = async (tournamentId: string) => {
    setBusyTournamentId(tournamentId);
    setError(null);
    try {
      await deleteTournament(tournamentId);
      setConfirmDeleteId(null);
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.deleteTournamentFailed));
    } finally {
      setBusyTournamentId(null);
    }
  };

  const handleBanProfile = async (profileId: string) => {
    setBusyProfileId(profileId);
    setError(null);
    try {
      await banUserProfile(profileId, banReasonInput);
      setBanningProfileId(null);
      await loadDashboard();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.banFailed));
    } finally {
      setBusyProfileId(null);
    }
  };

  const handleUnbanProfile = async (profileId: string) => {
    setBusyProfileId(profileId);
    setError(null);
    try {
      await unbanUserProfile(profileId);
      await loadDashboard();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.unbanFailed));
    } finally {
      setBusyProfileId(null);
    }
  };

  return (
    <div className="space-y-5 animate-enter">
      <div className="hud-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[#FFE600]/15 border border-[#FFE600]/40 text-[#FFE600] flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-white uppercase tracking-wide truncate">
              {t.admin.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#B8C4E0] truncate">
              {t.admin.connectedAs} <span className="text-white font-medium">{user?.email}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            aria-label={t.admin.refreshAria}
            className="min-h-[48px] min-w-[48px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-white/25 text-[#E2E8F0] hover:text-white flex items-center justify-center transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenCreate}
            className="min-h-[48px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold flex items-center gap-1.5 transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.admin.newTournament}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="hud-card rounded-2xl p-4 border-[#DC2626]/40 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.admin.kpiActiveTournaments}</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {ongoingCount}{' '}
            <span className="text-xs font-normal text-[#94A3B8]">
              / {data?.tournaments.length ?? 0}
            </span>
          </div>
        </div>

        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.admin.kpiDisputes}</div>
          <div
            className={`font-mono-num text-2xl font-bold mt-1 ${
              disputedMatches.length > 0 ? 'text-[#F87171]' : 'text-[#34D399]'
            }`}
          >
            {disputedMatches.length}
          </div>
        </div>

        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.admin.kpiToConfirm}</div>
          <div className="font-mono-num text-2xl font-bold text-[#FFE600] mt-1">
            {pendingMatches.length}
          </div>
        </div>

        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">{t.admin.kpiRegisteredAccounts}</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {data?.profiles.length ?? 0}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 p-1 hud-card rounded-xl">
        <button
          type="button"
          onClick={() => setActiveTab('moderation')}
          className={`min-h-[48px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'moderation'
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          {interpolate(t.admin.tabModeration, { count: moderationMatches.length })}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tournaments')}
          className={`min-h-[48px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'tournaments'
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          {interpolate(t.admin.tabTournaments, { count: data?.tournaments.length ?? 0 })}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('players')}
          className={`min-h-[48px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'players'
              ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
              : 'text-[#B8C4E0] hover:text-white'
          }`}
        >
          {interpolate(t.admin.tabAccounts, { count: data?.profiles.length ?? 0 })}
        </button>
      </div>

      {activeTab === 'moderation' && (
        <div className="space-y-3">
          {loading ? (
            <div className="h-32 rounded-2xl hud-card animate-pulse" />
          ) : moderationMatches.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#34D399] mx-auto mb-3" />
              <h2 className="text-base font-bold text-white">{t.admin.noDisputesTitle}</h2>
              <p className="text-sm text-[#B8C4E0] mt-1">{t.admin.noDisputesSub}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {moderationMatches.map((m) => {
                const tr = tournamentsMap.get(m.tournament_id);
                if (!tr) return null;
                const p1 = m.player1_id ? playersMap.get(m.player1_id) ?? null : null;
                const p2 = m.player2_id ? playersMap.get(m.player2_id) ?? null : null;

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setSelectedMatch({ match: m, tournament: tr, player1: p1, player2: p2 })
                    }
                    className="w-full text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 transition-all min-h-[88px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] mb-3">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                            getRecordGame(tr)
                          )}`}
                        >
                          {getGameShortLabel(getRecordGame(tr))}
                        </span>
                        <span className="truncate font-medium text-[#D4D4D8]">{tr.name}</span>
                      </div>
                      <span
                        className={`shrink-0 flex items-center gap-1 font-medium ${
                          m.status === 'disputed' ? 'text-[#F87171]' : 'text-[#FBBF24]'
                        }`}
                      >
                        {m.status === 'disputed' ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {m.appeal_status === 'pending'
                          ? t.statuses.match.appealPending
                          : formatMatchStatus(m.status, lang)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-white truncate flex-1">
                        {p1?.pseudo ?? '—'}
                      </span>
                      <span className="hud-score-box px-3 py-1 rounded-xl font-mono-num text-sm font-bold text-white shrink-0">
                        {m.score1 ?? 0} - {m.score2 ?? 0}
                      </span>
                      <span className="text-sm font-semibold text-white truncate flex-1 text-right">
                        {p2?.pseudo ?? '—'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'tournaments' && (
        <div className="space-y-3">
          {loading ? (
            <div className="h-32 rounded-2xl hud-card animate-pulse" />
          ) : (data?.tournaments.length ?? 0) === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
              {t.admin.noTournamentsYet}
            </div>
          ) : (
            <div className="space-y-3">
              {data!.tournaments.map((tr) => {
                const count = playerCountByTournament.get(tr.id) ?? 0;
                const isBusy = busyTournamentId === tr.id;
                const confirmingDelete = confirmDeleteId === tr.id;

                return (
                  <div key={tr.id} className="hud-card rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-white truncate">{tr.name}</h3>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${getGameBadgeClass(
                              getRecordGame(tr)
                            )}`}
                          >
                            {getGameShortLabel(getRecordGame(tr))}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wider ${
                              getTournamentCategory(tr) === 'university'
                                ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]'
                                : getTournamentCategory(tr) === 'inter_state'
                                ? 'bg-[#A855F7]/15 border-[#A855F7]/45 text-[#D8B4FE]'
                                : 'bg-white/5 border-white/15 text-[#CBD5E1]'
                            }`}
                          >
                            <Award className="w-3 h-3" />
                            <span>{formatCompetitionCategory(getTournamentCategory(tr), lang)}</span>
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
                          {formatTournamentType(tr.format, lang)} ·{' '}
                          <span className="font-mono-num">
                            {interpolate(t.common.playersCount, {
                              count: `${count}/${tr.max_players}`,
                            })}
                          </span>{' '}
                          ·{' '}
                          <span
                            className={
                              tr.status === 'ongoing'
                                ? 'text-[#34D399]'
                                : tr.status === 'draft'
                                ? 'text-[#FFE600]'
                                : 'text-[#94A3B8]'
                            }
                          >
                            {formatTournamentStatus(tr.status, lang)}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={t.tournaments.categoryLabel}
                          disabled={isBusy}
                          value={getTournamentCategory(tr)}
                          onChange={(e) =>
                            handleChangeCategory(tr, e.target.value as CompetitionCategory)
                          }
                          className="min-h-[48px] px-3 rounded-xl bg-[#050B24]/85 border border-[#FFE600]/35 text-xs font-semibold text-[#FFE600] focus:outline-none focus:border-[#FFE600] disabled:opacity-50"
                        >
                          <option value="university">{t.categories.university}</option>
                          <option value="inter_state">{t.categories.inter_state}</option>
                          <option value="friendly">{t.categories.friendly}</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => onOpenTournament(tr.id)}
                          className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-[#FFE600]/50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t.common.open}</span>
                        </button>

                        {tr.status !== 'draft' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleTournamentStatus(tr)}
                            className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-white/25 text-[#E2E8F0] text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            {tr.status === 'finished' ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{t.admin.reopen}</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                                <span>{t.admin.closeAction}</span>
                              </>
                            )}
                          </button>
                        )}

                        {!confirmingDelete ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(tr.id)}
                            aria-label={interpolate(t.draftLobby.deleteAria, { pseudo: tr.name })}
                            className="min-h-[48px] min-w-[48px] px-3 rounded-xl bg-[#DC2626]/15 hover:bg-[#DC2626]/25 text-[#FCA5A5] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteTournament(tr.id)}
                              className="min-h-[48px] px-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
                            >
                              {isBusy ? t.common.deleting : t.common.confirm}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[48px] px-3 rounded-xl bg-white/10 text-white text-xs font-semibold"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'players' && (
        <div className="hud-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <Users className="w-4 h-4 text-[#FFE600]" />
              <span>
                {interpolate(t.admin.registeredAccounts, {
                  count: data?.profiles.length ?? 0,
                })}
              </span>
            </h2>
          </div>

          {(data?.profiles.length ?? 0) === 0 ? (
            <div className="p-8 text-center text-sm text-[#B8C4E0]">
              {t.admin.noAccountsYet}
            </div>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {data!.profiles.map((prof) => {
                const participations = tournamentCountByUser.get(prof.id) ?? 0;
                const isBusy = busyProfileId === prof.id;
                const isSelf = prof.id === user?.id;
                const showBanForm = banningProfileId === prof.id;

                return (
                  <li key={prof.id} className="px-4 sm:px-5 py-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={prof.pseudo} src={prof.avatar_url} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate flex items-center gap-2">
                            <span>{prof.pseudo}</span>
                            {prof.is_banned && (
                              <span className="text-[11px] font-semibold text-[#F87171]">
                                · {t.common.banned}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#94A3B8] truncate">
                            <span className="font-mono-num">
                              {participations}{' '}
                              {participations > 1
                                ? t.common.tournamentPlural
                                : t.common.tournamentSingular}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono-num">#{prof.id.slice(0, 4)}</span>
                            {prof.is_banned && prof.banned_reason ? ` · ${prof.banned_reason}` : ''}
                          </div>
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex items-center gap-2 shrink-0">
                          {prof.is_banned ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUnbanProfile(prof.id)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#34D399]/15 hover:bg-[#34D399]/25 text-[#34D399] text-xs font-semibold"
                            >
                              {isBusy ? '...' : t.admin.unban}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setBanningProfileId(showBanForm ? null : prof.id);
                                setBanReasonInput(t.matchDetail.defaultBanReason);
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#DC2626]/15 hover:bg-[#DC2626]/25 text-[#FCA5A5] text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{t.admin.ban}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {showBanForm && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={banReasonInput}
                          onChange={(e) => setBanReasonInput(e.target.value)}
                          placeholder={t.admin.banReasonPlaceholder}
                          className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleBanProfile(prof.id)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
                        >
                          {t.admin.confirmBan}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <MatchScoreModal
        open={Boolean(selectedMatch)}
        match={selectedMatch?.match ?? null}
        tournament={selectedMatch?.tournament ?? null}
        player1={selectedMatch?.player1 ?? null}
        player2={selectedMatch?.player2 ?? null}
        currentUserId={user?.id ?? null}
        currentUserEmail={user?.email ?? null}
        onClose={() => setSelectedMatch(null)}
        onUpdated={async () => {
          await loadDashboard();
          onDataChanged();
        }}
      />
    </div>
  );
}
