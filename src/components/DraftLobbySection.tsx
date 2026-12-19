import { useState, type FormEvent } from 'react';
import { Check, Clock, Play, Trash2, UserPlus, Users, X } from 'lucide-react';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import type { Player, Profile, Tournament } from '../types/database';
import { getProfileGamePseudo, getRecordGame } from '../lib/games';
import { getTournamentCategory } from '../lib/leaderboard';
import {
  addPlayerToTournament,
  launchTournament,
  removePlayerFromTournament,
  updatePlayerRegistrationStatus,
} from '../lib/tournamentApi';
import { Avatar } from './ui/Avatar';

interface DraftLobbySectionProps {
  tournament: Tournament;
  players: Player[];
  profiles: Profile[];
  isAdmin: boolean;
  onUpdated: () => Promise<void>;
  onSelectPlayer?: (playerId: string) => void;
}

export function DraftLobbySection({
  tournament,
  players,
  profiles,
  isAdmin,
  onUpdated,
  onSelectPlayer,
}: DraftLobbySectionProps) {
  const { t } = useTranslation();
  const [pseudo, setPseudo] = useState('');
  const [teamName, setTeamName] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [adding, setAdding] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const approvedPlayers = players.filter(
    (p) => !p.registration_status || p.registration_status === 'approved'
  );
  const pendingPlayers = players.filter((p) => p.registration_status === 'pending');
  const rejectedPlayers = players.filter((p) => p.registration_status === 'rejected');

  const isFull = approvedPlayers.length >= tournament.max_players;
  const minRequired = tournament.format === 'groups_knockout' ? 4 : 2;
  const canLaunch = approvedPlayers.length >= minRequired;
  const isDraft = tournament.status === 'draft';

  const handleSelectProfile = (profileId: string) => {
    setSelectedUserId(profileId);
    const found = profiles.find((p) => p.id === profileId);
    if (found && !pseudo.trim()) {
      setPseudo(getProfileGamePseudo(found, getRecordGame(tournament)));
    }
  };

  const handleAddPlayer = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isFull) {
      setError(t.errors.tournamentFull);
      return;
    }

    if (!pseudo.trim() || !teamName.trim()) {
      setError(t.errors.missingPseudoAndTeam);
      return;
    }

    const tCat = getTournamentCategory(tournament);
    if (selectedUserId && tCat !== 'friendly') {
      const selectedProf = profiles.find((p) => p.id === selectedUserId);
      if (tCat === 'university' && !selectedProf?.university?.trim()) {
        setError(t.errors.universityRequiredProfile);
        return;
      }
      if (tCat === 'inter_state' && !selectedProf?.country?.trim()) {
        setError(t.errors.countryRequiredProfile);
        return;
      }
    }

    setAdding(true);
    try {
      await addPlayerToTournament({
        tournament_id: tournament.id,
        pseudo,
        team_name: teamName,
        user_id: selectedUserId || null,
        registration_status: 'approved',
      });
      setPseudo('');
      setTeamName('');
      setSelectedUserId('');
      await onUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('players_tournament_pseudo_unique') || msg.includes('duplicate')) {
        setError(t.errors.pseudoTakenInTournament);
      } else {
        setError(translateErrorMessage(err, t, t.errors.addPlayerFailed));
      }
    } finally {
      setAdding(false);
    }
  };

  const handleRegistrationDecision = async (
    playerId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setError(null);
    if (decision === 'approved' && isFull) {
      setError(t.errors.tournamentFull);
      return;
    }
    setProcessingId(playerId);
    try {
      await updatePlayerRegistrationStatus(playerId, decision);
      await onUpdated();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.updateRequestFailed));
    } finally {
      setProcessingId(null);
    }
  };

  const handleRemove = async (playerId: string) => {
    setError(null);
    setProcessingId(playerId);
    try {
      await removePlayerFromTournament(playerId);
      await onUpdated();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.removePlayerFailed));
    } finally {
      setProcessingId(null);
    }
  };

  const handleLaunch = async () => {
    setError(null);
    if (!canLaunch) {
      setError(interpolate(t.errors.launchMinPlayers, { min: minRequired }));
      return;
    }

    setLaunching(true);
    try {
      await launchTournament(tournament, approvedPlayers);
      await onUpdated();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.launchFailed));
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

      {/* Demandes d'inscription en attente (mode sur demande, visible pour l'admin) */}
      {isAdmin && pendingPlayers.length > 0 && (
        <div className="hud-card rounded-2xl overflow-hidden border-[#FBBF24]/40">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#FBBF24]" />
              <span>
                {interpolate(t.draftLobby.pendingRequests, { count: pendingPlayers.length })}
              </span>
            </h2>
            <span className="font-mono-num text-xs text-[#A1A1AA]">
              {interpolate(t.draftLobby.spotsCounter, {
                current: approvedPlayers.length,
                max: tournament.max_players,
              })}
            </span>
          </div>

          <ul className="divide-y divide-white/[0.06]">
            {pendingPlayers.map((p) => (
              <li
                key={p.id}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={p.pseudo} src={p.photo_url} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{p.pseudo}</div>
                    <div className="text-xs text-[#A1A1AA] truncate">
                      {p.team_name} · {t.draftLobby.waitingLabel}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={processingId === p.id}
                    onClick={() => handleRegistrationDecision(p.id, 'rejected')}
                    className="min-h-[48px] px-4 rounded-xl bg-[#DC2626]/20 hover:bg-[#DC2626]/30 disabled:opacity-50 text-[#FCA5A5] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span>{t.common.reject}</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingId === p.id || isFull}
                    onClick={() => handleRegistrationDecision(p.id, 'approved')}
                    className="min-h-[48px] px-4 rounded-xl hud-btn-primary disabled:opacity-40 text-[#050B24] text-xs font-bold flex items-center gap-1.5 transition-all"
                  >
                    <Check className="w-4 h-4" />
                    <span>{t.common.accept}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Formulaire ajout manuel par l'admin pendant la phase d'inscriptions */}
      {isAdmin && isDraft && (
        <form onSubmit={handleAddPlayer} className="hud-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#FFE600]" />
              <span>{t.draftLobby.addPlayerTitle}</span>
            </h2>
            <span className="font-mono-num text-xs text-[#B8C4E0]">
              {approvedPlayers.length} / {tournament.max_players}
            </span>
          </div>

          {profiles.length > 0 && (
            <div>
              <label htmlFor="link-profile" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.draftLobby.linkAccountLabel}
              </label>
              <select
                id="link-profile"
                value={selectedUserId}
                onChange={(e) => handleSelectProfile(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              >
                <option value="">{t.draftLobby.guestPlayerOption}</option>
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
              <label htmlFor="p-pseudo" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.draftLobby.pseudoLabel}
              </label>
              <input
                id="p-pseudo"
                type="text"
                required
                disabled={isFull}
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
                placeholder={t.draftLobby.pseudoExample}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600] disabled:opacity-50"
              />
            </div>

            <div>
              <label htmlFor="p-team" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.draftLobby.teamLabel}
              </label>
              <input
                id="p-team"
                type="text"
                required
                disabled={isFull}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder={t.draftLobby.teamExample}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600] disabled:opacity-50"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={adding || isFull}
            className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {adding
              ? t.draftLobby.adding
              : isFull
              ? t.draftLobby.tournamentFullBtn
              : t.draftLobby.addParticipant}
          </button>
        </form>
      )}

      {/* Liste des participants validés */}
      <div className="hud-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
            <Users className="w-4 h-4 text-[#FFE600]" />
            <span>
              {interpolate(t.tournaments.tabs.participants, {
                count: `${approvedPlayers.length}/${tournament.max_players}`,
              })}
            </span>
          </h2>
          {pendingPlayers.length > 0 && !isAdmin && (
            <span className="text-xs text-[#FBBF24]">
              {interpolate(t.draftLobby.pendingCount, { count: pendingPlayers.length })}
            </span>
          )}
        </div>

        {approvedPlayers.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">
            {t.draftLobby.noApprovedPlayers}
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {approvedPlayers.map((p, index) => (
              <li
                key={p.id}
                className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 min-h-[60px]"
              >
                <button
                  type="button"
                  disabled={!onSelectPlayer}
                  onClick={() => onSelectPlayer?.(p.id)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px] disabled:cursor-default group"
                >
                  <span className="font-mono-num text-xs text-[#71717A] w-5 shrink-0">
                    {index + 1}.
                  </span>
                  <Avatar name={p.pseudo} src={p.photo_url} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate group-hover:text-[#FFE600] transition-colors">
                      {p.pseudo}
                    </div>
                    <div className="text-xs text-[#A1A1AA] truncate">
                      {p.team_name}
                      {p.user_id ? ` · ${t.draftLobby.linkedAccount}` : ''}
                    </div>
                  </div>
                </button>

                {isAdmin && isDraft && (
                  <button
                    type="button"
                    disabled={processingId === p.id}
                    onClick={() => handleRemove(p.id)}
                    aria-label={interpolate(t.draftLobby.removeAria, { pseudo: p.pseudo })}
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

      {/* Demandes refusées */}
      {isAdmin && isDraft && rejectedPlayers.length > 0 && (
        <div className="hud-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-white/[0.06] text-xs font-semibold text-[#A1A1AA] uppercase tracking-wide">
            {interpolate(t.draftLobby.rejectedRequests, { count: rejectedPlayers.length })}
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {rejectedPlayers.map((p) => (
              <li
                key={p.id}
                className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#A1A1AA] truncate">{p.pseudo}</div>
                  <div className="text-xs text-[#71717A] truncate">{p.team_name}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={processingId === p.id || isFull}
                    onClick={() => handleRegistrationDecision(p.id, 'approved')}
                    className="min-h-[48px] px-3 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-semibold text-white"
                  >
                    {t.common.accept}
                  </button>
                  <button
                    type="button"
                    disabled={processingId === p.id}
                    onClick={() => handleRemove(p.id)}
                    aria-label={interpolate(t.draftLobby.deleteAria, { pseudo: p.pseudo })}
                    className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-[#F87171]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isAdmin && isDraft && (
        <div className="pt-1">
          <button
            type="button"
            disabled={!canLaunch || launching}
            onClick={handleLaunch}
            className="w-full min-h-[52px] rounded-xl hud-btn-primary disabled:opacity-40 text-[#050B24] font-bold text-base flex items-center justify-center gap-2 transition-all"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>
              {launching
                ? t.draftLobby.generatingMatches
                : canLaunch
                ? t.draftLobby.launchTournament
                : interpolate(t.draftLobby.launchMinPlayersBtn, { min: minRequired })}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
