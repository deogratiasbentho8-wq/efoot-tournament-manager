import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Home,
  Newspaper,
  Plus,
  Shield,
  Swords,
  Trophy,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { AdminSpaceView } from './components/AdminSpaceView';
import { CreateTournamentModal } from './components/CreateTournamentModal';
import { FriendlyLeagueView } from './components/FriendlyLeagueView';
import { HomeView } from './components/HomeView';
import { MatchScoreModal } from './components/MatchScoreModal';
import { MyMatchesView } from './components/MyMatchesView';
import { NewsView } from './components/NewsView';
import { PlatformGuideModal } from './components/PlatformGuideModal';
import { PlayersDirectoryView } from './components/PlayersDirectoryView';
import { ProfileView } from './components/ProfileView';
import { PublicProfileView } from './components/PublicProfileView';
import { SeasonOneView } from './components/SeasonOneView';
import { SupabaseSetupNotice } from './components/SupabaseSetupNotice';
import { TournamentDetailView } from './components/TournamentDetailView';
import { TournamentsView } from './components/TournamentsView';
import { BrandLogo } from './components/ui/BrandLogo';
import { GameplayBackdrop } from './components/ui/GameplayBackdrop';
import { SpaceArenaCanvas } from './components/ui/SpaceArenaCanvas';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { GameProvider, useSelectedGame } from './contexts/GameContext';
import { LanguageProvider, translateErrorMessage, useTranslation } from './contexts/LanguageContext';
import { isSuperAdminEmail } from './lib/admin';
import { fetchFriendlyLeagueBundle, type FriendlyLeagueBundle } from './lib/friendlyLeagueApi';
import { GAME_IDS, getRecordGame, type GameId } from './lib/games';
import { computeGlobalLeaderboard } from './lib/leaderboard';
import { fetchEfootballNews } from './lib/newsApi';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchLeaderboardBundle,
  fetchMyMatches,
  fetchTournaments,
  type AdminDashboardData,
  type UserMatchItem,
} from './lib/tournamentApi';
import type { EfootballNewsItem, Tournament } from './types/database';
import arenaSilhouettesWide from './assets/images/arena_silhouettes_wide_1797201585112.jpg';
import arenaSilhouettesMobile from './assets/images/arena_silhouettes_mobile_1797201583986.jpg';

type NavTab =
  | 'home'
  | 'tournaments'
  | 'seasons'
  | 'friendly_league'
  | 'news'
  | 'players'
  | 'my_matches'
  | 'admin'
  | 'profile';

const REF_STORAGE_KEY = 'efoot_referrer_user_id';

function getInitialRouteState(): {
  tournamentId: string | null;
  seasonNumber: number | null;
} {
  if (typeof window === 'undefined') {
    return { tournamentId: null, seasonNumber: null };
  }
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  if (ref && ref.trim()) {
    try {
      window.sessionStorage.setItem(REF_STORAGE_KEY, ref.trim());
    } catch {
      // ignore storage errors
    }
  }
  const tournoi = params.get('tournoi');
  const saison = params.get('saison');
  const parsedSaison = saison && /^\d+$/.test(saison.trim()) ? Number(saison.trim()) : null;
  return {
    tournamentId: tournoi && tournoi.trim() ? tournoi.trim() : null,
    seasonNumber: parsedSaison && parsedSaison >= 1 ? parsedSaison : null,
  };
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
  const { lang, setLang, t } = useTranslation();
  const { selectedGame, setSelectedGame } = useSelectedGame();
  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const initialRoute = useMemo(() => getInitialRouteState(), []);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(
    initialRoute.tournamentId
  );
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number | null>(
    initialRoute.seasonNumber
  );
  const [activeNav, setActiveNav] = useState<NavTab>(() => {
    if (initialRoute.tournamentId) return 'tournaments';
    if (initialRoute.seasonNumber !== null) return 'seasons';
    return 'home';
  });
  const [allowAdminDirectLogin] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('admin') === '1';
  });
  const canAccessAdmin = isSuperAdmin || allowAdminDirectLogin;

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

  const [newsItems, setNewsItems] = useState<EfootballNewsItem[]>([]);
  const [loadingNews, setLoadingNews] = useState(false);

  const [myMatches, setMyMatches] = useState<UserMatchItem[]>([]);
  const [loadingMyMatches, setLoadingMyMatches] = useState(false);
  const [selectedMyMatch, setSelectedMyMatch] = useState<UserMatchItem | null>(null);
  const [friendlyBundle, setFriendlyBundle] = useState<FriendlyLeagueBundle | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (activeNav === 'tournaments' && selectedTournamentId) {
      url.searchParams.set('tournoi', selectedTournamentId);
      url.searchParams.delete('saison');
    } else if (activeNav === 'seasons') {
      url.searchParams.set('saison', String(selectedSeasonNumber ?? 1));
      url.searchParams.delete('tournoi');
    } else {
      url.searchParams.delete('tournoi');
      url.searchParams.delete('saison');
    }
    window.history.replaceState({}, '', url.toString());
  }, [activeNav, selectedTournamentId, selectedSeasonNumber]);

  useEffect(() => {
    if (activeNav === 'admin' && !canAccessAdmin) {
      setActiveNav('home');
    }
  }, [activeNav, canAccessAdmin]);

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
      setTournamentsError(translateErrorMessage(err, t, t.errors.tournamentsLoad));
    } finally {
      setLoadingTournaments(false);
    }
  }, [t]);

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

  const loadNews = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoadingNews(true);
    try {
      const list = await fetchEfootballNews(40);
      setNewsItems(list);
    } catch {
      // conserve les anciennes actus si l'appel échoue
    } finally {
      setLoadingNews(false);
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

  const loadFriendlyLeague = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const data = await fetchFriendlyLeagueBundle();
      setFriendlyBundle(data);
    } catch {
      // non bloquant
    }
  }, []);

  useEffect(() => {
    loadTournaments();
    loadLeaderboard();
    loadNews();
    loadFriendlyLeague();
  }, [loadTournaments, loadLeaderboard, loadNews, loadFriendlyLeague]);

  useEffect(() => {
    loadMyMatches();
  }, [loadMyMatches]);

  const filteredTournaments = useMemo(
    () => tournaments.filter((tr) => getRecordGame(tr) === selectedGame),
    [tournaments, selectedGame]
  );

  const filteredNews = useMemo(
    () => newsItems.filter((item) => getRecordGame(item) === selectedGame),
    [newsItems, selectedGame]
  );

  const globalPlayersStats = useMemo(() => {
    if (!leaderboardBundle) return [];
    return computeGlobalLeaderboard(leaderboardBundle, lang, 'all', selectedGame);
  }, [leaderboardBundle, lang, selectedGame]);

  const playerCountsByTournament = useMemo(() => {
    const map = new Map<string, number>();
    leaderboardBundle?.players.forEach((p) => {
      if (!p.registration_status || p.registration_status === 'approved') {
        map.set(p.tournament_id, (map.get(p.tournament_id) ?? 0) + 1);
      }
    });
    return map;
  }, [leaderboardBundle]);

  const myGlobalStats = useMemo(() => {
    if (!user) return null;
    return globalPlayersStats.find((s) => s.profile.id === user.id) ?? null;
  }, [globalPlayersStats, user]);

  const selectedPublicProfileStats = useMemo(() => {
    if (!selectedPublicProfileUserId) return null;
    const found =
      globalPlayersStats.find((s) => s.profile.id === selectedPublicProfileUserId) ?? null;
    if (found) return found;
    const fallbackProfile = friendlyBundle?.profiles.find(
      (p) => p.id === selectedPublicProfileUserId
    );
    if (!fallbackProfile) return null;
    return {
      profile: fallbackProfile,
      rank: globalPlayersStats.length + 1,
      points: 0,
      titles: 0,
      runnerUps: 0,
      thirds: 0,
      tournamentsPlayed: 0,
      matchesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      winRate: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDiff: 0,
      recentForm: [],
      referralsCount: 0,
      history: [],
      matchHistory: [],
    };
  }, [globalPlayersStats, selectedPublicProfileUserId, friendlyBundle]);

  const myFriendlyPlayer = useMemo(() => {
    if (!user || !friendlyBundle) return null;
    return (
      friendlyBundle.players.find(
        (p) => p.user_id === user.id && getRecordGame(p) === selectedGame
      ) ?? null
    );
  }, [friendlyBundle, user, selectedGame]);

  const selectedPublicProfileFriendlyPlayer = useMemo(() => {
    if (!selectedPublicProfileUserId || !friendlyBundle) return null;
    return (
      friendlyBundle.players.find(
        (p) => p.user_id === selectedPublicProfileUserId && getRecordGame(p) === selectedGame
      ) ?? null
    );
  }, [friendlyBundle, selectedPublicProfileUserId, selectedGame]);

  const friendlyPendingCount = useMemo(() => {
    if (!user || !friendlyBundle) return 0;
    return friendlyBundle.matches.filter((m) => {
      if (getRecordGame(m) !== selectedGame) return false;
      if (m.status === 'pending_acceptance' && m.challenged_id === user.id) return true;
      if (m.status === 'accepted' && (m.challenger_id === user.id || m.challenged_id === user.id))
        return true;
      if (m.status === 'pending_confirmation') {
        if (m.challenger_id === user.id && !m.p1_submitted_at) return true;
        if (m.challenged_id === user.id && !m.p2_submitted_at) return true;
      }
      return false;
    }).length;
  }, [friendlyBundle, user, selectedGame]);

  const handleSelectGame = (nextGame: GameId) => {
    setSelectedGame(nextGame);
    if (activeNav === 'tournaments') {
      setSelectedTournamentId(null);
    }
  };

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

  const isHomeView = activeNav === 'home' && !selectedPublicProfileStats;

  return (
    <div className="min-h-screen arena-canvas text-[#F8FAFC] flex flex-col relative">
      <SpaceArenaCanvas />
      <GameplayBackdrop />

      {!isHomeView && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none opacity-45"
        >
          <img
            src={arenaSilhouettesWide}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="hidden sm:block w-full h-full object-cover object-center opacity-35 arena-hero-pan"
          />
          <img
            src={arenaSilhouettesMobile}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="sm:hidden w-full h-full object-cover object-center opacity-40 arena-hero-pan"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#04091E]/35 via-[#050B24]/70 to-[#04091E]/90" />
        </div>
      )}

      {/* Menu flottant aux bords arrondis */}
      <header className="sticky top-2.5 sm:top-3 z-30 px-3 sm:px-4">
        <div className="max-w-6xl mx-auto h-14 sm:h-16 px-3 sm:px-5 rounded-full bg-[#070B1E]/82 backdrop-blur-xl border border-white/[0.11] shadow-[0_14px_40px_-14px_rgba(2,5,18,0.9),0_0_24px_-12px_rgba(139,92,246,0.28)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleTabChange('home')}
            className="text-xs sm:text-sm lg:text-base font-display font-bold tracking-wider uppercase text-white whitespace-nowrap shrink-0 min-h-[48px] flex items-center gap-2"
          >
            <BrandLogo className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 drop-shadow-[0_0_12px_rgba(255,230,0,0.28)]" />
            <span>
              {t.common.brandTop}{' '}
              <span className="text-[#FFE600] ml-1">{t.common.brandBottom}</span>
            </span>
          </button>

          {/* Navigation desktop */}
          <nav className="hidden lg:flex items-center gap-2.5 xl:gap-4 text-xs xl:text-sm font-medium">
            <button
              type="button"
              onClick={() => handleTabChange('home')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'home' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.home}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('tournaments')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'tournaments' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.tournaments}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('seasons')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'seasons' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.seasons}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('friendly_league')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'friendly_league' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.friendlyLeague}
              {friendlyPendingCount > 0 ? ` (${friendlyPendingCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('news')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'news' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.news}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('players')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'players' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.players}
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('my_matches')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'my_matches' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.myMatches}
              {pendingActionCount > 0 ? ` (${pendingActionCount})` : ''}
            </button>
            {canAccessAdmin && (
              <button
                type="button"
                onClick={() => handleTabChange('admin')}
                className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeNav === 'admin' && !selectedPublicProfileStats
                    ? 'text-[#FFE600] font-semibold'
                    : 'text-[#B8C4E0] hover:text-white'
                }`}
              >
                {t.nav.admin}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleTabChange('profile')}
              className={`min-h-[48px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeNav === 'profile' && !selectedPublicProfileStats
                  ? 'text-[#FFE600] font-semibold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {t.nav.profile}
            </button>
          </nav>

          {/* Bouton FR | EN (visible sur mobile et desktop) + Créer un tournoi */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label={t.nav.languageToggleAria}
              className="flex items-center rounded-full bg-[#0D1538] border border-white/15 p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setLang('fr')}
                aria-pressed={lang === 'fr'}
                className={`min-h-[36px] min-w-[34px] px-2 rounded-full text-[11px] font-bold transition-colors ${
                  lang === 'fr'
                    ? 'bg-[#FFE600] text-[#050B24]'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`min-h-[36px] min-w-[34px] px-2 rounded-full text-[11px] font-bold transition-colors ${
                  lang === 'en'
                    ? 'bg-[#FFE600] text-[#050B24]'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenCreate}
              className="min-h-[40px] px-3 sm:px-4 rounded-full hud-btn-primary text-[#050B24] text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">{t.nav.createTournament}</span>
              <span className="sm:hidden">{t.common.create}</span>
            </button>
          </div>
        </div>

        {/* Sélecteur de jeu mémorisé (eFootball | DLS | FC Mobile) */}
        <div className="max-w-6xl mx-auto mt-2 flex justify-center">
          <div
            role="group"
            aria-label={t.games.selectorAria}
            className="inline-flex items-center gap-1 rounded-full bg-[#070B1E]/88 backdrop-blur-xl border border-white/[0.11] p-1 shadow-[0_10px_28px_-12px_rgba(2,5,18,0.85)] overflow-x-auto no-scrollbar max-w-full"
          >
            {GAME_IDS.map((gId) => {
              const active = selectedGame === gId;
              return (
                <button
                  key={gId}
                  type="button"
                  onClick={() => handleSelectGame(gId)}
                  aria-pressed={active}
                  className={`min-h-[36px] px-3.5 sm:px-4 rounded-full text-[11px] sm:text-xs font-bold tracking-wide transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#FFE600] text-[#050B24] shadow-[0_0_16px_-2px_rgba(255,230,0,0.45)]'
                      : 'text-[#B8C4E0] hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {t.games.short[gId]}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 pt-6 pb-24 lg:pb-14">
        {!isSupabaseConfigured && <SupabaseSetupNotice />}

        {selectedPublicProfileStats ? (
          <PublicProfileView
            stats={selectedPublicProfileStats}
            friendlyPlayer={selectedPublicProfileFriendlyPlayer}
            onBack={() => setSelectedPublicProfileUserId(null)}
            onOpenTournament={(id) => {
              setSelectedPublicProfileUserId(null);
              setActiveNav('tournaments');
              setSelectedTournamentId(id);
            }}
            onOpenSeason={(seasonNum) => {
              setSelectedPublicProfileUserId(null);
              if (seasonNum) setSelectedSeasonNumber(seasonNum);
              setActiveNav('seasons');
            }}
            onSelectProfile={(uid) => setSelectedPublicProfileUserId(uid)}
          />
        ) : (
          <>
            {activeNav === 'home' && (
              <HomeView
                tournaments={filteredTournaments}
                playerCountsByTournament={playerCountsByTournament}
                topPlayers={globalPlayersStats.slice(0, 3)}
                latestNews={filteredNews}
                loadingTournaments={loadingTournaments}
                loadingLeaderboard={loadingLeaderboard && !leaderboardBundle}
                loadingNews={loadingNews && newsItems.length === 0}
                error={tournamentsError}
                onSelectTournament={(id) => {
                  setActiveNav('tournaments');
                  setSelectedTournamentId(id);
                }}
                onViewTournaments={() => {
                  setSelectedTournamentId(null);
                  setActiveNav('tournaments');
                }}
                onViewPlayers={() => setActiveNav('players')}
                onViewNews={() => setActiveNav('news')}
                onViewSeasonOne={() => setActiveNav('seasons')}
                onSelectProfile={(uid) => setSelectedPublicProfileUserId(uid)}
                onOpenCreate={handleOpenCreate}
                onRefresh={loadTournaments}
              />
            )}

            {activeNav === 'tournaments' && !selectedTournamentId && (
              <TournamentsView
                tournaments={filteredTournaments}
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
                onGoToProfile={() => {
                  setSelectedTournamentId(null);
                  setActiveNav('profile');
                }}
                onSelectPublicProfile={(uid) => {
                  loadLeaderboard();
                  setSelectedPublicProfileUserId(uid);
                }}
              />
            )}

            {activeNav === 'seasons' && (
              <SeasonOneView
                initialSeasonNumber={selectedSeasonNumber}
                onSeasonNumberChange={(num) => setSelectedSeasonNumber(num)}
                onRequireAuth={() => handleTabChange('profile')}
                onGoToProfile={() => handleTabChange('profile')}
              />
            )}

            {activeNav === 'friendly_league' && (
              <FriendlyLeagueView
                onRequireAuth={() => handleTabChange('profile')}
                onSelectPublicProfile={(uid) => {
                  loadLeaderboard();
                  setSelectedPublicProfileUserId(uid);
                }}
                onDataChanged={loadFriendlyLeague}
              />
            )}

            {activeNav === 'news' && (
              <NewsView
                items={filteredNews}
                loading={loadingNews && newsItems.length === 0}
                onRefreshNews={loadNews}
              />
            )}

            {activeNav === 'players' && (
              <PlayersDirectoryView
                leaderboardBundle={leaderboardBundle}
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

            {activeNav === 'admin' && canAccessAdmin && (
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
                friendlyPlayer={myFriendlyPlayer}
                onOpenAdmin={isSuperAdmin ? () => handleTabChange('admin') : undefined}
                onOpenPublicProfile={
                  user && myGlobalStats
                    ? () => setSelectedPublicProfileUserId(user.id)
                    : undefined
                }
                onOpenFriendlyLeague={() => handleTabChange('friendly_league')}
                onOpenGuide={() => setGuideModalOpen(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Barre de navigation flottante mobile en bas */}
      <nav
        aria-label={t.nav.mainAria}
        className="lg:hidden fixed bottom-2.5 left-2.5 right-2.5 z-40 h-14 rounded-2xl bg-[#070B1E]/92 backdrop-blur-xl border border-white/[0.12] shadow-[0_12px_32px_rgba(2,4,14,0.9)] flex items-center overflow-x-auto no-scrollbar px-1"
      >
        <button
          type="button"
          onClick={() => handleTabChange('home')}
          className={`flex-1 min-w-[58px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'home' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'home' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Home className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.home}</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('tournaments')}
          className={`flex-1 min-w-[58px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'tournaments' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'tournaments' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Trophy className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.tournaments}</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('seasons')}
          className={`flex-1 min-w-[58px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'seasons' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'seasons' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Award className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.seasons}</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('friendly_league')}
          className={`flex-1 min-w-[58px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'friendly_league' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'friendly_league' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <div className="relative">
            <Swords className="w-[18px] h-[18px]" />
            {friendlyPendingCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[15px] h-3.5 px-1 rounded-full bg-[#FFE600] text-[#050B24] font-mono-num text-[9px] font-bold flex items-center justify-center">
                {friendlyPendingCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium whitespace-nowrap">
            {t.nav.friendlyLeagueMobile}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('news')}
          className={`flex-1 min-w-[56px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'news' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'news' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Newspaper className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.news}</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('players')}
          className={`flex-1 min-w-[58px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'players' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'players' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <Users className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.players}</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('my_matches')}
          className={`flex-1 min-w-[58px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'my_matches' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'my_matches' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <div className="relative">
            <Calendar className="w-[18px] h-[18px]" />
            {pendingActionCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[15px] h-3.5 px-1 rounded-full bg-[#FFE600] text-[#050B24] font-mono-num text-[9px] font-bold flex items-center justify-center">
                {pendingActionCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.matchesMobile}</span>
        </button>

        {canAccessAdmin && (
          <button
            type="button"
            onClick={() => handleTabChange('admin')}
            className={`flex-1 min-w-[56px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeNav === 'admin' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
            }`}
          >
            {activeNav === 'admin' && (
              <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
            )}
            <Shield className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.admin}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => handleTabChange('profile')}
          className={`flex-1 min-w-[56px] min-h-[48px] h-full relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeNav === 'profile' ? 'text-[#FFE600]' : 'text-[#94A3B8]'
          }`}
        >
          {activeNav === 'profile' && (
            <span className="absolute top-0 w-7 h-0.5 bg-[#FFE600] rounded-full shadow-[0_0_10px_#FFE600]" />
          )}
          <UserIcon className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-medium whitespace-nowrap">{t.nav.profile}</span>
        </button>
      </nav>

      {/* Modale création de tournoi */}
      {user && (
        <CreateTournamentModal
          open={createModalOpen}
          userId={user.id}
          isSuperAdmin={isSuperAdmin}
          defaultGame={selectedGame}
          onClose={() => setCreateModalOpen(false)}
          onCreated={(created) => {
            setCreateModalOpen(false);
            setTournaments((prev) => [created, ...prev]);
            setSelectedGame(getRecordGame(created));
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
    <LanguageProvider>
      <AuthProvider>
        <GameProvider>
          <MainApp />
        </GameProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
