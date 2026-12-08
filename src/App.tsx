import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Plus, Shield, Trophy, User as UserIcon, Users } from 'lucide-react';
import { AdminSpaceView } from './components/AdminSpaceView';
import { CreateTournamentModal } from './components/CreateTournamentModal';
import { HomeView } from './components/HomeView';
import { MatchScoreModal } from './components/MatchScoreModal';
import { MyMatchesView } from './components/MyMatchesView';
import { PlatformGuideModal } from './components/PlatformGuideModal';
import { PlayersDirectoryView } from './components/PlayersDirectoryView';
import { ProfileView } from './components/ProfileView';
import { PublicProfileView } from './components/PublicProfileView';
import { SupabaseSetupNotice } from './components/SupabaseSetupNotice';
import { TournamentDetailView } from './components/TournamentDetailView';
import { GameplayBackdrop } from './components/ui/GameplayBackdrop';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { isSuperAdminEmail } from './lib/admin';
import { computeGlobalLeaderboard } from './lib/leaderboard';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchLeaderboardBundle,
  fetchMyMatches,
  fetchTournaments,
  type AdminDashboardData,
  type UserMatchItem,
} from './lib/tournamentApi';
import type { Tournament } from './types/database';
import messiNeymarWide from './assets/images/efootball_messi_neymar_wide_1796681353433.jpg';
import messiNeymarMobile from './assets/images/efootball_messi_neymar_mobile_1796681353904.jpg';

type NavTab = 'tournaments' | 'players' | 'my_matches' | 'admin' | 'profile';

const REF_STORAGE_KEY = 'efoot_referrer_user_id';

function getInitialTournamentIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  if (ref && ref.trim()) {
    try {
      window.sessionStorage.setItem(REF_STORAGE_KEY, ref.trim());
    } catch {
      // ignore storage errors
    }
  }
  const val = params.get('tournoi');
  return val && val.trim() ? val.trim() : null;
}

function getStoredReferrerId(): string | null {
  if (typeof window === 'undefined') return null;
  const fromUrl = new URLSearchParams(window.location.search).get('ref');
  if (fromUrl && fromUrl.trim()) return fromUrl.trim();
  try {
    return window.sessionStorage.getItem(REF_STORAGE_KEY);
  } catch {
    return null;
  }
}

function MainApp() {
  const { user } = useAuth();
  const isSuperAdmin = isSuperAdminEmail(user?.email);
  const [activeNav, setActiveNav] = useState<NavTab>('tournaments');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(() =>
    getInitialTournamentIdFromUrl()
  );
  const [selectedPublicProfileUserId, setSelectedPublicProfileUserId] = useState<string | null>(
    null
  );
  const [referredBy] = useState<string | null>(() => getStoredReferrerId());
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loadingTournaments, setLoadingTournaments] = useState(true);
  const [tournamentsError, setTournamentsError] = useState<string | null>(null);

  const [leaderboardBundle, setLeaderboardBundle] = useState<AdminDashboardData | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  const [myMatches, setMyMatches] = useState<UserMatchItem[]>([]);
  const [loadingMyMatches, setLoadingMyMatches] = useState(false);
  const [selectedMyMatch, setSelectedMyMatch] = useState<UserMatchItem | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (activeNav === 'tournaments' && selectedTournamentId) {
      url.searchParams.set('tournoi', selectedTournamentId);
    } else {
      url.searchParams.delete('tournoi');
    }
    window.history.replaceState({}, '', url.toString());
  }, [activeNav, selectedTournamentId]);

  const loadTournaments = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoadingTournaments(false);
      return;
    }
    setLoadingTournaments(true);
    setTournamentsError(null);
    try {
      const list = await fetchTournaments();
      setTournaments(list);
    } catch (err) {
      setTournamentsError(
        err instanceof Error ? err.message : 'Erreur lors du chargement des tournois.'
      );
    } finally {
      setLoadingTournaments(false);
    }
  }, []);

  const loadLeaderboard = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoadingLeaderboard(true);
    try {
      const bundle = await fetchLeaderboardBundle();
      setLeaderboardBundle(bundle);
    } catch {
      // non bloquant
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  const loadMyMatches = useCallback(async () => {
    if (!isSupabaseConfigured || !user) {
      setMyMatches([]);
      return;
    }
    setLoadingMyMatches(true);
    try {
      const list = await fetchMyMatches(user.id);
      setMyMatches(list);
    } catch {
      setMyMatches([]);
    } finally {
      setLoadingMyMatches(false);
    }
  }, [user]);

  useEffect(() => {
    loadTournaments();
    loadLeaderboard();
  }, [loadTournaments, loadLeaderboard]);

  useEffect(() => {
    loadMyMatches();
  }, [loadMyMatches]);

  const globalPlayersStats = useMemo(() => {
    if (!leaderboardBundle) return [];
    return computeGlobalLeaderboard(leaderboardBundle);
  }, [leaderboardBundle]);

  const myGlobalStats = useMemo(() => {
    if (!user) return null;
    return globalPlayersStats.find((s) => s.profile.id === user.id) ?? null;
  }, [globalPlayersStats, user]);

  const selectedPublicProfileStats = useMemo(() => {
    if (!selectedPublicProfileUserId) return null;
    return globalPlayersStats.find((s) => s.profile.id === selectedPublicProfileUserId) ?? null;
  }, [globalPlayersStats, selectedPublicProfileUserId]);

  const handleOpenCreate = () => {
    if (!user) {
      setSelectedTournamentId(null);
      setSelectedPublicProfileUserId(null);
      setActiveNav('profile');
      return;
    }
    setCreateModalOpen(true);
  };

  const handleTabChange = (tab: NavTab) => {
    setActiveNav(tab);
    setSelectedPublicProfileUserId(null);
    if (tab !== 'tournaments') {
      setSelectedTournamentId(null);
    }
  };

  const pendingActionCount = myMatches.filter(
    (i) =>
      (i.match.status === 'pending_confirmation' && i.match.submitted_by !== user?.id) ||
      (i.match.extension_status === 'pending' && i.match.extension_requested_by !== user?.id) ||
      (i.match.cancel_status === 'pending' && i.match.cancel_requested_by !== user?.id)
  ).length;

  return (
    <div className="min-h-screen arena-canvas text-[#F8FAFC] flex flex-col relative">
      {/* Arrière-plan officiel épuré eFootball avec Messi et Neymar */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      >
        <img
          src={messiNeymarWide}
          alt=""
          referrerPolicy="no-referrer"
          className="hidden sm:block w-full h-full object-cover object-top opacity-35 arena-hero-pan"
        />
        <img
          src={messiNeymarMobile}
          alt=""
          referrerPolicy="no-referrer"
          className="sm:hidden w-full h-full object-cover object-top opacity-40 arena-hero-pan"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#04091E]/45 via-[#050B24]/78 to-[#04091E]/95" />
      </div>

      {/* Animations tactiques de jeu et faisceaux de stade */}
      <GameplayBackdrop />

      {/* Barre supérieure épurée */}
      <header className="sticky top-0 z-30 h-12 md:h-16 bg-[#050B24]/80 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleTabChange('tournaments')}
            className="text-base md:text-lg font-display font-bold tracking-wider uppercase text-white whitespace-nowrap shrink-0 min-h-[48px] flex items-center"
          >
            eFoot <span className="text-[#FFE600] ml-1.5">Manager</span>
          </button>

          {/* Navigation desktop (5 liens simples) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => handleTabChange('tournaments')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'tournaments'
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              Tournois
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('players')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'players'
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              Joueurs
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('my_matches')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'my_matches'
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              Mes matchs{pendingActionCount > 0 ? ` (${pendingActionCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('admin')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'admin'
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('profile')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'profile'
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              Profil
            </button>
          </nav>

          {/* Action principale desktop */}
          <div className="hidden md:flex items-center shrink-0">
            <button
              type="button"
              onClick={handleOpenCreate}
              className="min-h-[40px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Créer un tournoi</span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 pt-5 pb-24 md:pb-12">
        {!isSupabaseConfigured && <SupabaseSetupNotice />}

        {selectedPublicProfileStats ? (
          <PublicProfileView
            stats={selectedPublicProfileStats}
            onBack={() => setSelectedPublicProfileUserId(null)}
            onOpenTournament={(id) => {
              setSelectedPublicProfileUserId(null);
              setActiveNav('tournaments');
              setSelectedTournamentId(id);
            }}
          />
        ) : (
          <>
            {activeNav === 'tournaments' && !selectedTournamentId && (
              <HomeView
                tournaments={tournaments}
                loading={loadingTournaments}
                error={tournamentsError}
                onSelectTournament={(id) => setSelectedTournamentId(id)}
                onOpenCreate={handleOpenCreate}
                onRefresh={loadTournaments}
              />
            )}

            {activeNav === 'tournaments' && selectedTournamentId && (
              <TournamentDetailView
                tournamentId={selectedTournamentId}
                referredBy={referredBy}
                onBack={() => {
                  setSelectedTournamentId(null);
                  loadTournaments();
                  loadLeaderboard();
                }}
                onTournamentUpdated={() => {
                  loadTournaments();
                  loadMyMatches();
                  loadLeaderboard();
                }}
                onRequireAuth={() => {
                  setSelectedTournamentId(null);
                  setActiveNav('profile');
                }}
                onSelectPublicProfile={(uid) => {
                  loadLeaderboard();
                  setSelectedPublicProfileUserId(uid);
                }}
              />
            )}

            {activeNav === 'players' && (
              <PlayersDirectoryView
                playersStats={globalPlayersStats}
                loading={loadingLeaderboard && !leaderboardBundle}
                onSelectProfile={(uid) => setSelectedPublicProfileUserId(uid)}
              />
            )}

            {activeNav === 'my_matches' && (
              <MyMatchesView
                userId={user?.id ?? null}
                items={myMatches}
                loading={loadingMyMatches}
                onSelectMatch={(item) => setSelectedMyMatch(item)}
                onGoToProfile={() => setActiveNav('profile')}
              />
            )}

            {activeNav === 'admin' && (
              <AdminSpaceView
                onOpenTournament={(id) => {
                  setSelectedTournamentId(id);
                  setActiveNav('tournaments');
                }}
                onOpenCreate={handleOpenCreate}
                onDataChanged={() => {
                  loadTournaments();
                  loadMyMatches();
                  loadLeaderboard();
                }}
                onGoToProfile={() => setActiveNav('profile')}
              />
            )}

            {activeNav === 'profile' && (
              <ProfileView
                myMatches={myMatches}
                globalStats={myGlobalStats}
                onOpenAdmin={isSuperAdmin ? () => handleTabChange('admin') : undefined}
                onOpenPublicProfile={
                  user && myGlobalStats
                    ? () => setSelectedPublicProfileUserId(user.id)
                    : undefined
                }
                onOpenGuide={() => setGuideModalOpen(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Barre de navigation mobile en bas (zones tactiles >= 48px) */}
      <nav
        aria-label="Navigation principale"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#050B24]/92 backdrop-blur-xl border-t border-white/[0.1] flex items-center"
      >
        <button
          type="button"
          onClick={() => handleTabChange('tournaments')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'tournaments' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'tournaments' && (
            <span className="absolute top-0 w-9 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Trophy className="w-5 h-5" />
          <span className="text-[10px] font-medium">Tournois</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('players')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'players' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'players' && (
            <span className="absolute top-0 w-9 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Users className="w-5 h-5" />
          <span className="text-[10px] font-medium">Joueurs</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('my_matches')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'my_matches' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'my_matches' && (
            <span className="absolute top-0 w-9 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <div className="relative">
            <Calendar className="w-5 h-5" />
            {pendingActionCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#FFE600] text-[#050B24] font-mono-num text-[10px] font-bold flex items-center justify-center">
                {pendingActionCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium">Matchs</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('admin')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'admin' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'admin' && (
            <span className="absolute top-0 w-9 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Shield className="w-5 h-5" />
          <span className="text-[10px] font-medium">Admin</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('profile')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'profile' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'profile' && (
            <span className="absolute top-0 w-9 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <UserIcon className="w-5 h-5" />
          <span className="text-[10px] font-medium">Profil</span>
        </button>
      </nav>

      {/* Modale création de tournoi */}
      {user && (
        <CreateTournamentModal
          open={createModalOpen}
          userId={user.id}
          onClose={() => setCreateModalOpen(false)}
          onCreated={(created) => {
            setCreateModalOpen(false);
            setTournaments((prev) => [created, ...prev]);
            setActiveNav('tournaments');
            setSelectedTournamentId(created.id);
            loadLeaderboard();
          }}
        />
      )}

      {/* Modale de score depuis Mes matchs */}
      <MatchScoreModal
        open={Boolean(selectedMyMatch)}
        match={selectedMyMatch?.match ?? null}
        tournament={selectedMyMatch?.tournament ?? null}
        player1={selectedMyMatch?.player1 ?? null}
        player2={selectedMyMatch?.player2 ?? null}
        currentUserId={user?.id ?? null}
        currentUserEmail={user?.email ?? null}
        onClose={() => setSelectedMyMatch(null)}
        onUpdated={async () => {
          await Promise.all([loadMyMatches(), loadTournaments(), loadLeaderboard()]);
        }}
      />

      {/* Modale guide & règlement */}
      <PlatformGuideModal open={guideModalOpen} onClose={() => setGuideModalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
