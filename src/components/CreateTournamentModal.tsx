import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { createTournament } from '../lib/tournamentApi';
import type { Tournament, TournamentFormat } from '../types/database';

interface CreateTournamentModalProps {
  open: boolean;
  userId: string;
  onClose: () => void;
  onCreated: (tournament: Tournament) => void;
}

const FORMAT_OPTIONS: { value: TournamentFormat; label: string; desc: string }[] = [
  {
    value: 'league',
    label: 'Championnat',
    desc: 'Tout le monde s’affronte en aller simple (classement aux points)',
  },
  {
    value: 'knockout',
    label: 'Élimination directe',
    desc: 'Tableau à élimination directe avec gestion des exemptés (byes)',
  },
  {
    value: 'groups_knockout',
    label: 'Groupes + Phase finale',
    desc: 'Poules de 4 joueurs suivies d’un tableau final',
  },
];

const PLAYER_PRESETS = [4, 8, 12, 16, 24, 32];

export function CreateTournamentModal({
  open,
  userId,
  onClose,
  onCreated,
}: CreateTournamentModalProps) {
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('league');
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Veuillez saisir un nom de tournoi (2 caractères min.).');
      return;
    }

    if (maxPlayers < 4 || maxPlayers > 32) {
      setError('Le nombre de joueurs doit être compris entre 4 et 32.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createTournament({
        name,
        format,
        max_players: maxPlayers,
        created_by: userId,
      });
      setName('');
      setFormat('league');
      setMaxPlayers(8);
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer le tournoi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-tournament-title"
    >
      <div className="w-full sm:max-w-lg bg-[#1E1E1E] rounded-t-3xl sm:rounded-2xl border border-white/10 max-h-[92vh] flex flex-col animate-enter">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <h2 id="create-tournament-title" className="text-lg font-bold text-white">
            Nouveau tournoi
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white hover:bg-white/5 -mr-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto">
          {error && (
            <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="t-name" className="block text-sm font-medium text-[#D4D4D8] mb-1.5">
              Nom du tournoi
            </label>
            <input
              id="t-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Ligue des Champions du Vendredi"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#121212] border border-white/10 text-white placeholder-[#71717A] text-sm focus:outline-none focus:border-[#00A651]"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-[#D4D4D8] mb-2">Format</span>
            <div className="space-y-2">
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormat(opt.value)}
                    className={`w-full min-h-[56px] text-left p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#00A651]/15 border-[#00A651] text-white'
                        : 'bg-[#121212] border-white/[0.08] text-[#D4D4D8] hover:border-white/20'
                    }`}
                  >
                    <div className="font-semibold text-sm">{opt.label}</div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="t-max" className="text-sm font-medium text-[#D4D4D8]">
                Nombre de joueurs (4 à 32)
              </label>
              <span className="font-mono-num text-sm font-bold text-[#00A651]">
                {maxPlayers} joueurs
              </span>
            </div>

            <div className="grid grid-cols-6 gap-1.5 mb-3">
              {PLAYER_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMaxPlayers(preset)}
                  className={`min-h-[48px] rounded-xl font-mono-num text-sm font-semibold transition-colors ${
                    maxPlayers === preset
                      ? 'bg-[#00A651] text-white'
                      : 'bg-[#121212] border border-white/[0.08] text-[#D4D4D8] hover:border-white/20'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              id="t-max"
              type="range"
              min={4}
              max={32}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              className="w-full accent-[#00A651] h-2 bg-[#121212] rounded-lg cursor-pointer"
            />
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] rounded-xl bg-[#2A2A2E] hover:bg-[#343438] text-white text-sm font-semibold transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[48px] rounded-xl bg-[#00A651] hover:bg-[#009147] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? 'Création...' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
