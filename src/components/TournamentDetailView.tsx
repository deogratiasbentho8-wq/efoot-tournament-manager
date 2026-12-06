import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatTournamentStatus, formatTournamentType } from '../lib/formatters';
import {
  fetchProfiles,
  fetchTournamentDetail,
  finishTournament,
  type TournamentBundle,
} from '../lib/tournamentApi';
import type { Match, Player, Profile } from '../types/database';
import { BracketView } from './BracketView';
import { DraftLobbySection } from './DraftLobbySection';
import { MatchesList } from './MatchesList';
import { MatchScoreModal } from './MatchScoreModal';
import { PlayerDetailView } from './PlayerDetailView';
import { StandingsTable } from './StandingsTable';

interface TournamentDetailViewProps {
  tournamentId: string;
  onBack: () => void;
  onTournamentUpdated?: () => void;
}

type DetailTab = 'standings' | 'matches' | 'bracket';

export function TournamentDetailView({
  tournamentId,
  onBack,
  onTournamentUpdated,
}: TournamentDetailViewProps) {
  const { user } = useAuth();
  const [bundle, setBundle] = useState<TournamentBundle | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('standings');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<Match | null>(null);
  const [finishing, setFinishing] = useState(false);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [detail, profs] = await Promise.all([
        fetchTournamentDetail(tournamentId),
        fetchProfiles().catch(() => []),
      ]);
      setBundle(detail);
      setProfiles(profs);

      // Onglet par défaut adapté au format
      setActiveTab((prev) => {
        if (detail.tournament.format === 'knockout' && prev === 'standings') {
          return 'bracket';
        }
        return prev;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le tournoi.');
    } finally {
      setLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    setLoading(true);
    setSelectedPlayerId(null);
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

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-32 rounded-xl bg-[#1E1E1E] animate-pulse" />
        <div className="h-28 rounded-2xl bg-[#1E1E1E] animate-pulse" />
        <div className="h-64 rounded-2xl bg-[#1E1E1E] animate-pulse" />
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#D4D4D8] hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour aux tournois</span>
        </button>
        <div className="bg-[#1E1E1E] rounded-2xl p-6 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
          {error ?? 'Tournoi introuvable.'}
        </div>
      </div>
    );
  }

  const { tournament, players, matches, standings } = bundle;
  const isAdmin = Boolean(user && user.id === tournament.created_by);

  // Vue fiche joueur dédiée
  if (selectedPlayerId && playersMap.has(selectedPlayerId)) {
    return (
      <>
        <PlayerDetailView
          player={playersMap.get(selectedPlayerId)!}
          tournamentName={tournament.name}
          matches={matches}
          playersMap={playersMap}
          onBack={() => setSelectedPlayerId(null)}
          onSelectMatch={(m) => setActiveMatch(m)}
        />
        <MatchScoreModal
          open={Boolean(activeMatch)}
          match={activeMatch}
          tournament={tournament}
          player1={activeMatch?.player1_id ? playersMap.get(activeMatch.player1_id) ?? null : null}
          player2={activeMatch?.player2_id ? playersMap.get(activeMatch.player2_id) ?? null : null}
          currentUserId={user?.id ?? null}
          onClose={() => setActiveMatch(null)}
          onUpdated={handleRefresh}
        />
      </>
    );
  }

  const availableTabs: { id: DetailTab; label: string }[] =
    tournament.format === 'league'
      ? [
          { id: 'standings', label: 'Classement' },
          { id: 'matches', label: 'Matchs' },
        ]
      : tournament.format === 'knockout'
      ? [
          { id: 'bracket', label: 'Bracket' },
          { id: 'matches', label: 'Matchs' },
        ]
      : [
          { id: 'standings', label: 'Classement' },
          { id: 'matches', label: 'Matchs' },
          { id: 'bracket', label: 'Bracket' },
        ];

  const allMatchesFinished =
    matches.length > 0 && matches.every((m) => m.status === 'finished');

  return (
    <div className="space-y-5 animate-enter">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] inline-flex items-center gap-2 text-sm font-semibold text-[#D4D4D8] hover:text-white pr-3"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Tournois</span>
        </button>

        {isAdmin && tournament.status === 'ongoing' && (
          <button
            type="button"
            disabled={finishing}
            onClick={handleFinishTournament}
            className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition-colors ${
              allMatchesFinished
                ? 'bg-[#00A651] hover:bg-[#009147] text-white'
                : 'bg-[#1E1E1E] hover:bg-[#2A2A2E] text-[#D4D4D8] border border-white/[0.08]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{finishing ? 'Clôture...' : 'Clôturer le tournoi'}</span>
          </button>
        )}
      </div>

      {/* En-tête du tournoi */}
      <div className="hud-card rounded-2xl p-5">
        <h1 className="text-xl sm:text-2xl font-bold text-white tracking-wide uppercase">
          {tournament.name}
        </h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#A1A1AA] mt-1.5">
          <span>{formatTournamentType(tournament.format)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{players.length} / {tournament.max_players} joueurs</span>
          <span aria-hidden="true">·</span>
          <span
            className={
              tournament.status === 'ongoing'
                ? 'text-[#00A651] font-medium'
                : tournament.status === 'draft'
                ? 'text-[#FBBF24] font-medium'
                : 'text-[#A1A1AA]'
            }
          >
            {formatTournamentStatus(tournament.status)}
          </span>
        </div>
      </div>

      {/* Lobby brouillon vs Tournoi lancé */}
      {tournament.status === 'draft' ? (
        <DraftLobbySection
          tournament={tournament}
          players={players}
          profiles={profiles}
          isAdmin={isAdmin}
          onUpdated={handleRefresh}
        />
      ) : (
        <>
          {/* Onglets Classement / Matchs / Bracket */}
          <div
            className={`grid gap-1 p-1 hud-card rounded-xl ${
              availableTabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {availableTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[48px] px-3 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[#00A651] text-white shadow-[0_0_16px_-4px_rgba(0,166,81,0.6)]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'standings' && (
            <StandingsTable
              format={tournament.format}
              standings={standings}
              matches={matches}
              onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
            />
          )}

          {activeTab === 'matches' && (
            <MatchesList
              format={tournament.format}
              matches={matches}
              playersMap={playersMap}
              onSelectMatch={(m) => setActiveMatch(m)}
            />
          )}

          {activeTab === 'bracket' && (
            <BracketView
              matches={matches}
              playersMap={playersMap}
              onSelectMatch={(m) => setActiveMatch(m)}
            />
          )}
        </>
      )}

      <MatchScoreModal
        open={Boolean(activeMatch)}
        match={activeMatch}
        tournament={tournament}
        player1={activeMatch?.player1_id ? playersMap.get(activeMatch.player1_id) ?? null : null}
        player2={activeMatch?.player2_id ? playersMap.get(activeMatch.player2_id) ?? null : null}
        currentUserId={user?.id ?? null}
        onClose={() => setActiveMatch(null)}
        onUpdated={handleRefresh}
      />
    </div>
  );
}
