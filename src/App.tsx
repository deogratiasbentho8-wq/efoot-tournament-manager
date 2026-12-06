import { useCallback, useEffect, useState } from 'react';
import { Calendar, Plus, Trophy, User as UserIcon } from 'lucide-react';
import { CreateTournamentModal } from './components/CreateTournamentModal';
import { HomeView } from './components/HomeView';
import { MatchScoreModal } from './components/MatchScoreModal';
import { MyMatchesView } from './components/MyMatchesView';
import { ProfileView } from './components/ProfileView';
import { SupabaseSetupNotice } from './components/SupabaseSetupNotice';
import { TournamentDetailView } from './components/TournamentDetailView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchMyMatches,
  fetchTournaments,
  type UserMatchItem,
} from './lib/tournamentApi';
import type { Tournament } from './types/database';

type NavTab = 'tournaments' | 'my_matches' | 'profile';

function MainApp() {
  const { user } = useAuth();
  const [activeNav, setActiveNav] = useState<NavTab>('tournaments');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loadingTournaments, setLoadingTournaments] = useState(true);
  const [tournamentsError, setTournamentsError] = useState<string | null>(null);

  const [myMatches, setMyMatches] = useState<UserMatchItem[]>([]);
  const [loadingMyMatches, setLoadingMyMatches] = useState(false);
  const [selectedMyMatch, setSelectedMyMatch] = useState<UserMatchItem | null>(null);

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
  }, [loadTournaments]);

  useEffect(() => {
    loadMyMatches();
  }, [loadMyMatches]);

  const handleOpenCreate = () => {
    if (!user) {
      setSelectedTournamentId(null);
      setActiveNav('profile');
      return;
    }
    setCreateModalOpen(true);
  };

  const handleTabChange = (tab: NavTab) => {
    setActiveNav(tab);
    if (tab !== 'tournaments') {
      setSelectedTournamentId(null);
    }
  };

  const pendingActionCount = myMatches.filter(
    (i) => i.match.status === 'pending_confirmation' && i.match.submitted_by !== user?.id
  ).length;

  return (
    <div className="min-h-screen arena-canvas text-[#F5F5F7] flex flex-col">
      {/* Barre supérieure compacte (3 zones sur desktop, titre simple sur mobile) */}
      <header className="sticky top-0 z-30 h-12 md:h-16 bg-[#121212]/80 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveNav('tournaments');
              setSelectedTournamentId(null);
            }}
            className="text-base md:text-lg font-display font-bold tracking-wider uppercase text-white whitespace-nowrap shrink-0 min-h-[48px] flex items-center"
          >
            eFoot Tournament Manager
          </button>

          {/* Navigation desktop */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => handleTabChange('tournaments')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'tournaments'
                  ? 'text-[#00A651] font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              Tournois
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('my_matches')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'my_matches'
                  ? 'text-[#00A651] font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              Mes matchs{pendingActionCount > 0 ? ` (${pendingActionCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('profile')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'profile'
                  ? 'text-[#00A651] font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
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
              className="min-h-[40px] px-4 rounded-xl hud-btn-primary text-white text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Créer un tournoi</span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-5 pb-24 md:pb-12">
        {!isSupabaseConfigured && <SupabaseSetupNotice />}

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
            onBack={() => {
              setSelectedTournamentId(null);
              loadTournaments();
            }}
            onTournamentUpdated={() => {
              loadTournaments();
              loadMyMatches();
            }}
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

        {activeNav === 'profile' && <ProfileView myMatches={myMatches} />}
      </main>

      {/* Barre de navigation mobile en bas (zones tactiles >= 48px) */}
      <nav
        aria-label="Navigation principale"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#16181D]/90 backdrop-blur-xl border-t border-white/[0.1] flex items-center"
      >
        <button
          type="button"
          onClick={() => handleTabChange('tournaments')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'tournaments' ? 'text-[#00A651]' : 'text-[#A1A1AA]'
          }`}
        >
          {activeNav === 'tournaments' && (
            <span className="absolute top-0 w-10 h-0.5 bg-[#00A651] rounded-full shadow-[0_0_10px_#00A651]" />
          )}
          <Trophy className="w-5 h-5" />
          <span className="text-[11px] font-medium">Tournois</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('my_matches')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'my_matches' ? 'text-[#00A651]' : 'text-[#A1A1AA]'
          }`}
        >
          {activeNav === 'my_matches' && (
            <span className="absolute top-0 w-10 h-0.5 bg-[#00A651] rounded-full shadow-[0_0_10px_#00A651]" />
          )}
          <div className="relative">
            <Calendar className="w-5 h-5" />
            {pendingActionCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#00A651] text-white font-mono-num text-[10px] font-bold flex items-center justify-center">
                {pendingActionCount}
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium">Mes matchs</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('profile')}
          className={`flex-1 min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'profile' ? 'text-[#00A651]' : 'text-[#A1A1AA]'
          }`}
        >
          {activeNav === 'profile' && (
            <span className="absolute top-0 w-10 h-0.5 bg-[#00A651] rounded-full shadow-[0_0_10px_#00A651]" />
          )}
          <UserIcon className="w-5 h-5" />
          <span className="text-[11px] font-medium">Profil</span>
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
        onClose={() => setSelectedMyMatch(null)}
        onUpdated={async () => {
          await loadMyMatches();
          await loadTournaments();
        }}
      />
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
