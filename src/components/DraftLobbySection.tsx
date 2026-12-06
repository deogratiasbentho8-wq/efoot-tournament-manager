import { useState, type FormEvent } from 'react';
import { Play, Trash2, UserPlus, Users } from 'lucide-react';
import type { Player, Profile, Tournament } from '../types/database';
import { addPlayerToTournament, launchTournament, removePlayerFromTournament } from '../lib/tournamentApi';
import { Avatar } from './ui/Avatar';

interface DraftLobbySectionProps {
  tournament: Tournament;
  players: Player[];
  profiles: Profile[];
  isAdmin: boolean;
  onUpdated: () => Promise<void>;
}

export function DraftLobbySection({
  tournament,
  players,
  profiles,
  isAdmin,
  onUpdated,
}: DraftLobbySectionProps) {
  const [pseudo, setPseudo] = useState('');
  const [teamName, setTeamName] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [adding, setAdding] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFull = players.length >= tournament.max_players;
  const minRequired = tournament.format === 'groups_knockout' ? 4 : 2;
  const canLaunch = players.length >= minRequired;

  const handleSelectProfile = (profileId: string) => {
    setSelectedUserId(profileId);
    const found = profiles.find((p) => p.id === profileId);
    if (found && !pseudo.trim()) {
      setPseudo(found.pseudo);
    }
  };

  const handleAddPlayer = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isFull) {
      setError('Le nombre maximal de joueurs est atteint.');
      return;
    }

    if (!pseudo.trim() || !teamName.trim()) {
      setError('Veuillez renseigner le pseudo eFootball et le nom de l’équipe.');
      return;
    }

    setAdding(true);
    try {
      await addPlayerToTournament({
        tournament_id: tournament.id,
        pseudo,
        team_name: teamName,
        user_id: selectedUserId || null,
      });
      setPseudo('');
      setTeamName('');
      setSelectedUserId('');
      await onUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l’ajout.';
      if (msg.includes('players_tournament_pseudo_unique') || msg.includes('duplicate')) {
        setError('Ce pseudo eFootball est déjà inscrit dans ce tournoi.');
      } else {
        setError(msg);
      }
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (playerId: string) => {
    setError(null);
    try {
      await removePlayerFromTournament(playerId);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de retirer ce joueur.');
    }
  };

  const handleLaunch = async () => {
    setError(null);
    if (!canLaunch) {
      setError(`Ajoutez au moins ${minRequired} joueurs pour lancer le tournoi.`);
      return;
    }

    setLaunching(true);
    try {
      await launchTournament(tournament, players);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du lancement du tournoi.');
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="space-y-5 animate-enter">
      {error && (
        <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleAddPlayer}
          className="hud-card rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#00A651]" />
              <span>Ajouter un joueur</span>
            </h2>
            <span className="font-mono-num text-xs text-[#A1A1AA]">
              {players.length} / {tournament.max_players}
            </span>
          </div>

          {profiles.length > 0 && (
            <div>
              <label htmlFor="link-profile" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Associer un compte inscrit (optionnel, permet la saisie de score)
              </label>
              <select
                id="link-profile"
                value={selectedUserId}
                onChange={(e) => handleSelectProfile(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#101216] border border-white/10 text-white text-sm focus:outline-none focus:border-[#00A651]"
              >
                <option value="">Joueur invité (géré par l’admin)</option>
                {profiles.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.pseudo}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="p-pseudo" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Pseudo eFootball
              </label>
              <input
                id="p-pseudo"
                type="text"
                required
                disabled={isFull}
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
                placeholder="Ex. LeoMessi_10"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#101216] border border-white/10 text-white placeholder-[#71717A] text-sm focus:outline-none focus:border-[#00A651] disabled:opacity-50"
              />
            </div>

            <div>
              <label htmlFor="p-team" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Équipe / Club
              </label>
              <input
                id="p-team"
                type="text"
                required
                disabled={isFull}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Ex. FC Barcelone"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#101216] border border-white/10 text-white placeholder-[#71717A] text-sm focus:outline-none focus:border-[#00A651] disabled:opacity-50"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={adding || isFull}
            className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-[#2A2A2E] hover:bg-[#343438] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {adding ? 'Ajout...' : isFull ? 'Tournoi complet' : 'Ajouter le participant'}
          </button>
        </form>
      )}

      {/* Liste des participants inscrits */}
      <div className="hud-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
            <Users className="w-4 h-4 text-[#00A651]" />
            <span>Participants ({players.length}/{tournament.max_players})</span>
          </h2>
        </div>

        {players.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">
            Aucun joueur inscrit pour le moment.
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {players.map((p, index) => (
              <li
                key={p.id}
                className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 min-h-[60px]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-num text-xs text-[#71717A] w-5 shrink-0">
                    {index + 1}.
                  </span>
                  <Avatar name={p.pseudo} src={p.photo_url} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{p.pseudo}</div>
                    <div className="text-xs text-[#A1A1AA] truncate">
                      {p.team_name}
                      {p.user_id ? ' · Compte lié' : ''}
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleRemove(p.id)}
                    aria-label={`Retirer ${p.pseudo}`}
                    className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {isAdmin && (
        <div className="pt-1">
          <button
            type="button"
            disabled={!canLaunch || launching}
            onClick={handleLaunch}
            className="w-full min-h-[52px] rounded-xl hud-btn-primary disabled:opacity-40 text-white font-bold text-base flex items-center justify-center gap-2 transition-all"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>
              {launching
                ? 'Génération des matchs...'
                : canLaunch
                ? 'Lancer le tournoi'
                : `Lancer le tournoi (${minRequired} joueurs min.)`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
