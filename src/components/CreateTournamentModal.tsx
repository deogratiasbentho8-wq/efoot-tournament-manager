import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { GAME_IDS, type GameId } from '../lib/games';
import { createTournament } from '../lib/tournamentApi';
import type {
  CompetitionCategory,
  RegistrationMode,
  Tournament,
  TournamentFormat,
} from '../types/database';

interface CreateTournamentModalProps {
  open: boolean;
  userId: string;
  isSuperAdmin?: boolean;
  defaultGame?: GameId;
  onClose: () => void;
  onCreated: (tournament: Tournament) => void;
}

const PLAYER_PRESETS = [4, 8, 12, 16, 24, 32];

export function CreateTournamentModal({
  open,
  userId,
  isSuperAdmin = false,
  defaultGame,
  onClose,
  onCreated,
}: CreateTournamentModalProps) {
  const { t } = useTranslation();
  const { selectedGame } = useSelectedGame();
  const [game, setGame] = useState<GameId>(defaultGame ?? selectedGame);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('league');
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>('automatic');
  const [startDate, setStartDate] = useState('');
  const [rewardText, setRewardText] = useState('');
  const [rulesText, setRulesText] = useState('');
  const [category, setCategory] = useState<CompetitionCategory>('friendly');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setGame(defaultGame ?? selectedGame);
    }
  }, [open, defaultGame, selectedGame]);

  if (!open) return null;

  const formatOptions: { value: TournamentFormat; label: string; desc: string }[] = [
    { value: 'league', label: t.formats.league, desc: t.formats.leagueDesc },
    { value: 'knockout', label: t.formats.knockout, desc: t.formats.knockoutDesc },
    {
      value: 'groups_knockout',
      label: t.formats.groups_knockout,
      desc: t.formats.groupsKnockoutDesc,
    },
  ];

  const registrationOptions: { value: RegistrationMode; label: string; desc: string }[] = [
    {
      value: 'automatic',
      label: t.statuses.registration.automatic,
      desc: t.statuses.registration.automaticDesc,
    },
    {
      value: 'on_request',
      label: t.statuses.registration.on_request,
      desc: t.statuses.registration.on_requestDesc,
    },
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError(t.errors.tournamentNameMinLength);
      return;
    }

    if (maxPlayers < 4 || maxPlayers > 32) {
      setError(t.errors.maxPlayersRange);
      return;
    }

    setSubmitting(true);
    try {
      const finalCategory: CompetitionCategory = isSuperAdmin ? category : 'friendly';
      const created = await createTournament({
        name,
        game,
        format,
        max_players: maxPlayers,
        created_by: userId,
        registration_mode: registrationMode,
        start_date: startDate ? new Date(startDate).toISOString() : null,
        reward_text: rewardText.trim() || null,
        rules_text: rulesText.trim() || null,
        competition_category: finalCategory,
        is_official: finalCategory !== 'friendly',
      });
      setName('');
      setGame(defaultGame ?? selectedGame);
      setFormat('league');
      setMaxPlayers(8);
      setRegistrationMode('automatic');
      setStartDate('');
      setRewardText('');
      setRulesText('');
      setCategory('friendly');
      onCreated(created);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.createTournamentFailed));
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
      <div className="w-full sm:max-w-lg hud-card rounded-t-3xl sm:rounded-2xl border border-white/10 max-h-[92vh] flex flex-col animate-enter">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <h2
            id="create-tournament-title"
            className="text-lg font-bold text-white uppercase tracking-wide"
          >
            {t.createTournament.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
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
            <span className="block text-sm font-medium text-[#E2E8F0] mb-2">
              {t.createTournament.gameLabel}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {GAME_IDS.map((gId) => {
                const active = game === gId;
                return (
                  <button
                    key={gId}
                    type="button"
                    onClick={() => setGame(gId)}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#FFE600]/15 border-[#FFE600] text-[#FFE600]'
                        : 'bg-[#050B24]/85 border-white/[0.08] text-[#E2E8F0] hover:border-white/25'
                    }`}
                  >
                    {t.games[gId]}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#94A3B8] mt-1.5">
              {t.createTournament.gameImmutableHint}
            </p>
          </div>

          <div>
            <label htmlFor="t-name" className="block text-sm font-medium text-[#D4D4D8] mb-1.5">
              {t.createTournament.nameLabel}
            </label>
            <input
              id="t-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.createTournament.namePlaceholder}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-[#E2E8F0] mb-2">
              {t.createTournament.formatLabel}
            </span>
            <div className="space-y-2">
              {formatOptions.map((opt) => {
                const active = format === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormat(opt.value)}
                    className={`w-full min-h-[56px] text-left p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#FFE600]/15 border-[#FFE600] text-white'
                        : 'bg-[#050B24]/85 border-white/[0.08] text-[#E2E8F0] hover:border-white/25'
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
            <span className="block text-sm font-medium text-[#D4D4D8] mb-2">
              {t.createTournament.regModeLabel}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {registrationOptions.map((opt) => {
                const active = registrationMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRegistrationMode(opt.value)}
                    className={`min-h-[56px] text-left p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#FFE600]/15 border-[#FFE600] text-white'
                        : 'bg-[#050B24]/85 border-white/[0.08] text-[#E2E8F0] hover:border-white/25'
                    }`}
                  >
                    <div className="font-semibold text-sm">{opt.label}</div>
                    <div className="text-xs text-[#B8C4E0] mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="t-max" className="text-sm font-medium text-[#E2E8F0]">
                {t.createTournament.maxPlayersLabel}
              </label>
              <span className="font-mono-num text-sm font-bold text-[#FFE600]">
                {interpolate(t.common.playersCount, { count: maxPlayers })}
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
                      ? 'bg-[#FFE600] text-[#050B24] font-bold'
                      : 'bg-[#050B24]/85 border border-white/[0.08] text-[#E2E8F0] hover:border-white/25'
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
              className="w-full accent-[#FFE600] h-2 bg-[#050B24] rounded-lg cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-start" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
                {t.createTournament.startDateLabel}
              </label>
              <input
                id="t-start"
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>

            <div>
              <label htmlFor="t-reward" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
                {t.createTournament.rewardLabel}
              </label>
              <input
                id="t-reward"
                type="text"
                value={rewardText}
                onChange={(e) => setRewardText(e.target.value)}
                placeholder={t.createTournament.rewardPlaceholder}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="t-rules" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
              {t.createTournament.rulesLabel}
            </label>
            <textarea
              id="t-rules"
              rows={3}
              value={rulesText}
              onChange={(e) => setRulesText(e.target.value)}
              placeholder={t.createTournament.rulesPlaceholder}
              className="w-full p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
            />
          </div>

          {isSuperAdmin ? (
            <div>
              <span className="block text-sm font-medium text-[#FFE600] mb-1">
                {t.createTournament.categoryLabel}
              </span>
              <p className="text-xs text-[#B8C4E0] mb-2">{t.createTournament.categoryAdminHint}</p>
              <div className="space-y-2">
                {(
                  [
                    {
                      value: 'university' as const,
                      label: t.categories.university,
                      desc: t.categories.universityDesc,
                    },
                    {
                      value: 'inter_state' as const,
                      label: t.categories.inter_state,
                      desc: t.categories.inter_stateDesc,
                    },
                    {
                      value: 'friendly' as const,
                      label: t.categories.friendly,
                      desc: t.categories.friendlyDesc,
                    },
                  ]
                ).map((opt) => {
                  const active = category === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCategory(opt.value)}
                      className={`w-full min-h-[52px] text-left p-3 rounded-xl border transition-colors ${
                        active
                          ? 'bg-[#FFE600]/15 border-[#FFE600] text-white'
                          : 'bg-[#050B24]/85 border-white/[0.08] text-[#E2E8F0] hover:border-white/25'
                      }`}
                    >
                      <div className="font-semibold text-sm">{opt.label}</div>
                      <div className="text-xs text-[#B8C4E0] mt-0.5">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-xs text-[#B8C4E0] leading-relaxed">
              {t.createTournament.categoryFriendlyHint}
            </div>
          )}

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition-colors"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[48px] rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold transition-all"
            >
              {submitting ? t.common.creating : t.common.create}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
