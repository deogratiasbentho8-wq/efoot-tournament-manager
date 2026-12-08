import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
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
import { isSuperAdminEmail, SUPER_ADMIN_EMAIL } from '../lib/admin';
import {
  formatMatchStatus,
  formatTournamentStatus,
  formatTournamentType,
} from '../lib/formatters';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  banUserProfile,
  deleteTournament,
  fetchAdminDashboardData,
  finishTournament,
  reopenTournament,
  unbanUserProfile,
  type AdminDashboardData,
} from '../lib/tournamentApi';
import type { Match, Player, Tournament } from '../types/database';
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
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('moderation');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTournamentId, setBusyTournamentId] = useState<string | null>(null);
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);
  const [banningProfileId, setBanningProfileId] = useState<string | null>(null);
  const [banReasonInput, setBanReasonInput] = useState('Capture d’écran truquée');
  const [selectedMatch, setSelectedMatch] = useState<{
    match: Match;
    tournament: Tournament;
    player1: Player | null;
    player2: Player | null;
  } | null>(null);

  // Formulaire de connexion directe pour l'administrateur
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
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement admin.');
    } finally {
      setLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const tournamentsMap = useMemo(() => {
    const map = new Map<string, Tournament>();
    data?.tournaments.forEach((t) => map.set(t.id, t));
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
      setAuthError('Supabase n’est pas encore configuré.');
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
          setAuthInfo(
            'Compte administrateur créé ! Validez le lien reçu sur deogratiasbentho8@gmail.com puis connectez-vous.'
          );
          setAuthMode('login');
        }
        setAdminPassword('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de connexion.';
      if (msg.includes('Invalid login credentials')) {
        setAuthError(
          'Mot de passe incorrect ou compte non encore créé avec cette adresse. Utilisez « Première connexion ? » ci-dessous si besoin.'
        );
      } else {
        setAuthError(msg);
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
              Espace Administrateur
            </h1>
            <p className="text-xs text-[#B8C4E0] mt-0.5">
              Accès réservé à {SUPER_ADMIN_EMAIL}
            </p>
          </div>
        </div>

        {user && (
          <div className="p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-xs text-[#E2E8F0]">
            Vous êtes actuellement connecté avec <span className="text-white font-semibold">{user.email}</span>. Connectez-vous avec votre e-mail administrateur ci-dessous.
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
              authMode === 'login' ? 'bg-[#FFE600] text-[#050B24] font-bold' : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            Connexion Admin
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signup');
              setAuthError(null);
            }}
            className={`min-h-[48px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              authMode === 'signup' ? 'bg-[#FFE600] text-[#050B24] font-bold' : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            Première connexion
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
              Adresse e-mail autorisée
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
              Mot de passe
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
                placeholder="Votre mot de passe"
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
              ? 'Vérification...'
              : authMode === 'login'
              ? 'Accéder à mon espace admin'
              : 'Créer mon compte admin'}
          </button>
        </form>

        <button
          type="button"
          onClick={onGoToProfile}
          className="w-full min-h-[48px] rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-white/25 text-xs font-semibold text-[#E2E8F0] transition-colors"
        >
          Retour à mon profil joueur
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
    (t) => t.status === 'ongoing' || t.status === 'draft'
  ).length;

  const handleToggleTournamentStatus = async (t: Tournament) => {
    setBusyTournamentId(t.id);
    setError(null);
    try {
      if (t.status === 'finished') {
        await reopenTournament(t.id);
      } else {
        await finishTournament(t.id);
      }
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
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
      setError(
        err instanceof Error
          ? err.message
          : 'Suppression impossible. Vérifiez que le SQL super admin a bien été exécuté dans Supabase.'
      );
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
      setError(err instanceof Error ? err.message : 'Impossible de bannir ce compte.');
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
      setError(err instanceof Error ? err.message : 'Impossible de débannir ce compte.');
    } finally {
      setBusyProfileId(null);
    }
  };

  return (
    <div className="space-y-5 animate-enter">
      {/* En-tête Espace Admin */}
      <div className="hud-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[#FFE600]/15 border border-[#FFE600]/40 text-[#FFE600] flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-white uppercase tracking-wide truncate">
              Espace Administrateur
            </h1>
            <p className="text-xs sm:text-sm text-[#B8C4E0] truncate">
              Connecté en tant que <span className="text-white font-medium">{user?.email}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            aria-label="Actualiser"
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
            <span>Nouveau tournoi</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="hud-card rounded-2xl p-4 border-[#DC2626]/40 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* KPIs globaux */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">Tournois actifs</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {ongoingCount}{' '}
            <span className="text-xs font-normal text-[#94A3B8]">
              / {data?.tournaments.length ?? 0}
            </span>
          </div>
        </div>

        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">Litiges à trancher</div>
          <div
            className={`font-mono-num text-2xl font-bold mt-1 ${
              disputedMatches.length > 0 ? 'text-[#F87171]' : 'text-[#34D399]'
            }`}
          >
            {disputedMatches.length}
          </div>
        </div>

        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">À confirmer</div>
          <div className="font-mono-num text-2xl font-bold text-[#FFE600] mt-1">
            {pendingMatches.length}
          </div>
        </div>

        <div className="hud-card rounded-2xl p-4">
          <div className="text-xs text-[#B8C4E0]">Comptes inscrits</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {data?.profiles.length ?? 0}
          </div>
        </div>
      </div>

      {/* Onglets d'administration */}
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
          Arbitrage ({moderationMatches.length})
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
          Tournois ({data?.tournaments.length ?? 0})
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
          Comptes ({data?.profiles.length ?? 0})
        </button>
      </div>

      {/* Contenu Arbitrage */}
      {activeTab === 'moderation' && (
        <div className="space-y-3">
          {loading ? (
            <div className="h-32 rounded-2xl hud-card animate-pulse" />
          ) : moderationMatches.length === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#34D399] mx-auto mb-3" />
              <h2 className="text-base font-bold text-white">Aucun litige ni attente</h2>
              <p className="text-sm text-[#B8C4E0] mt-1">
                Tous les scores saisis sont à jour sur l’ensemble des tournois.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {moderationMatches.map((m) => {
                const t = tournamentsMap.get(m.tournament_id);
                if (!t) return null;
                const p1 = m.player1_id ? playersMap.get(m.player1_id) ?? null : null;
                const p2 = m.player2_id ? playersMap.get(m.player2_id) ?? null : null;

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setSelectedMatch({ match: m, tournament: t, player1: p1, player2: p2 })
                    }
                    className="w-full text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 transition-all min-h-[88px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] mb-3">
                      <span className="truncate font-medium text-[#D4D4D8]">{t.name}</span>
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
                          ? 'Recours en cours'
                          : formatMatchStatus(m.status)}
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

      {/* Contenu Gestion Tournois */}
      {activeTab === 'tournaments' && (
        <div className="space-y-3">
          {loading ? (
            <div className="h-32 rounded-2xl hud-card animate-pulse" />
          ) : (data?.tournaments.length ?? 0) === 0 ? (
            <div className="hud-card rounded-2xl p-8 text-center text-sm text-[#A1A1AA]">
              Aucun tournoi créé pour le moment.
            </div>
          ) : (
            <div className="space-y-3">
              {data!.tournaments.map((t) => {
                const count = playerCountByTournament.get(t.id) ?? 0;
                const isBusy = busyTournamentId === t.id;
                const confirmingDelete = confirmDeleteId === t.id;

                return (
                  <div key={t.id} className="hud-card rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-white truncate">{t.name}</h3>
                        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
                          {formatTournamentType(t.format)} ·{' '}
                          <span className="font-mono-num">
                            {count}/{t.max_players} joueurs
                          </span>{' '}
                          ·{' '}
                          <span
                            className={
                              t.status === 'ongoing'
                                ? 'text-[#34D399]'
                                : t.status === 'draft'
                                ? 'text-[#FFE600]'
                                : 'text-[#94A3B8]'
                            }
                          >
                            {formatTournamentStatus(t.status)}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenTournament(t.id)}
                          className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-[#FFE600]/50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Ouvrir</span>
                        </button>

                        {t.status !== 'draft' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleTournamentStatus(t)}
                            className="min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 hover:border-white/25 text-[#E2E8F0] text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            {t.status === 'finished' ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Réouvrir</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                                <span>Clôturer</span>
                              </>
                            )}
                          </button>
                        )}

                        {!confirmingDelete ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(t.id)}
                            aria-label={`Supprimer ${t.name}`}
                            className="min-h-[48px] min-w-[48px] px-3 rounded-xl bg-[#DC2626]/15 hover:bg-[#DC2626]/25 text-[#FCA5A5] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteTournament(t.id)}
                              className="min-h-[48px] px-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
                            >
                              {isBusy ? 'Suppression...' : 'Confirmer'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[48px] px-3 rounded-xl bg-white/10 text-white text-xs font-semibold"
                            >
                              Annuler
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

      {/* Contenu Comptes inscrits */}
      {activeTab === 'players' && (
        <div className="hud-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <Users className="w-4 h-4 text-[#FFE600]" />
              <span>Comptes enregistrés ({data?.profiles.length ?? 0})</span>
            </h2>
          </div>

          {(data?.profiles.length ?? 0) === 0 ? (
            <div className="p-8 text-center text-sm text-[#B8C4E0]">
              Aucun compte inscrit pour le moment.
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
                                · Banni
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#94A3B8] truncate">
                            <span className="font-mono-num">
                              {participations} tournoi{participations > 1 ? 's' : ''}
                            </span>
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
                              {isBusy ? '...' : 'Débannir'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setBanningProfileId(showBanForm ? null : prof.id);
                                setBanReasonInput('Capture d’écran truquée');
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#DC2626]/15 hover:bg-[#DC2626]/25 text-[#FCA5A5] text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Bannir</span>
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
                          placeholder="Motif (ex. capture truquée)"
                          className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleBanProfile(prof.id)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
                        >
                          Confirmer le ban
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
