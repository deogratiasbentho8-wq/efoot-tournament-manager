import { useEffect, useState, type FormEvent } from 'react';
import { Award, BookOpen, Check, ChevronRight, LogOut, Shield, ShieldAlert, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isSuperAdminEmail } from '../lib/admin';
import type { GlobalPlayerStats } from '../lib/leaderboard';
import { updateMyProfile, type UserMatchItem } from '../lib/tournamentApi';
import { AuthView } from './AuthView';
import { Avatar } from './ui/Avatar';

interface ProfileViewProps {
  myMatches: UserMatchItem[];
  globalStats?: GlobalPlayerStats | null;
  onOpenAdmin?: () => void;
  onOpenPublicProfile?: () => void;
  onOpenGuide?: () => void;
}

export function ProfileView({
  myMatches,
  globalStats,
  onOpenAdmin,
  onOpenPublicProfile,
  onOpenGuide,
}: ProfileViewProps) {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const [pseudo, setPseudo] = useState(profile?.pseudo ?? '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPseudo(profile?.pseudo ?? '');
  }, [profile]);

  if (!user) {
    return <AuthView />;
  }

  const finishedMatches = myMatches.filter(
    (item) =>
      item.match.status === 'finished' &&
      item.match.score1 !== null &&
      item.match.score2 !== null
  );

  let wins = 0;
  let draws = 0;
  let goalsFor = 0;

  finishedMatches.forEach(({ match, player1 }) => {
    const isP1 = player1?.user_id === user.id;
    const gf = isP1 ? match.score1! : match.score2!;
    const ga = isP1 ? match.score2! : match.score1!;
    goalsFor += gf;
    if (gf > ga) wins++;
    else if (gf < ga) {
      // défaite
    } else if (match.penalties1 !== null && match.penalties2 !== null) {
      const pf = isP1 ? match.penalties1 : match.penalties2;
      const pa = isP1 ? match.penalties2 : match.penalties1;
      if (pf > pa) wins++;
      else if (pf === pa) draws++;
    } else {
      draws++;
    }
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (pseudo.trim().length < 2) {
      setError('Le pseudo doit contenir au moins 2 caractères.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await updateMyProfile(user.id, pseudo);
      await refreshProfile();
      setSavedMsg('Profil mis à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-5 animate-enter">
      {profile?.is_banned && (
        <div className="hud-card rounded-2xl p-4 border-[#DC2626]/50 bg-[#DC2626]/10 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
          <div className="text-sm text-[#FCA5A5]">
            <div className="font-bold">Compte suspendu</div>
            <p className="text-xs mt-0.5">
              Motif : {profile.banned_reason || 'Sanction administrative'}.
            </p>
          </div>
        </div>
      )}

      <div className="hud-card rounded-2xl p-6 flex items-center gap-4">
        <Avatar
          name={profile?.pseudo || user.email || 'Joueur'}
          src={profile?.avatar_url}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-white truncate uppercase tracking-wide">
            {profile?.pseudo || 'Joueur eFootball'}
          </h1>
          <p className="text-sm text-[#B8C4E0] truncate">{user.email}</p>
          {globalStats && (
            <p className="text-xs text-[#FFE600] font-semibold mt-1">
              Classement général : #{globalStats.rank} · {globalStats.points} pts ·{' '}
              {globalStats.titles} titre{globalStats.titles > 1 ? 's' : ''}
            </p>
          )}
        </div>
      </div>

      {/* Bilan global */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-white">
            {finishedMatches.length}
          </div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">Matchs</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-[#34D399]">{wins}</div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">Victoires</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-[#E2E8F0]">{draws}</div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">Nuls</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-white">{goalsFor}</div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">Buts</div>
        </div>
      </div>

      {/* Parrainage & Profil public */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="hud-card rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-[#B8C4E0]">Joueurs parrainés</div>
            <div className="font-mono-num text-lg font-bold text-white">
              {globalStats?.referralsCount ?? 0}
            </div>
          </div>
        </div>

        {onOpenPublicProfile && (
          <button
            type="button"
            onClick={onOpenPublicProfile}
            className="text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all min-h-[68px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Mon profil public</div>
                <div className="text-xs text-[#B8C4E0] truncate">Palmarès & historique</div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#FFE600] shrink-0" />
          </button>
        )}
      </div>

      {isSuperAdminEmail(user.email) && onOpenAdmin && (
        <button
          type="button"
          onClick={onOpenAdmin}
          className="w-full text-left hud-card hover:border-[#FFE600]/45 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 transition-all min-h-[68px]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Espace Administrateur</div>
              <div className="text-xs text-[#B8C4E0] truncate">
                Arbitrage des litiges, gestion globale des tournois et comptes
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#FFE600] shrink-0" />
        </button>
      )}

      {onOpenGuide && (
        <button
          type="button"
          onClick={onOpenGuide}
          className="w-full text-left hud-card hover:border-white/25 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all min-h-[60px]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-5 h-5 text-[#FFE600] shrink-0" />
            <span className="text-sm font-semibold text-white">
              Règlement & fonctionnement de la plateforme
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-[#B8C4E0] shrink-0" />
        </button>
      )}

      {/* Édition du pseudo */}
      <form onSubmit={handleSave} className="hud-card rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-bold text-white uppercase tracking-wide">
          Informations joueur
        </h2>

        {error && (
          <div className="p-3 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="p-3 rounded-xl bg-[#34D399]/15 border border-[#34D399]/30 text-sm text-[#86EFAC] flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div>
          <label htmlFor="profile-pseudo" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
            Pseudo eFootball
          </label>
          <input
            id="profile-pseudo"
            type="text"
            required
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold transition-colors"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </form>

      <button
        type="button"
        onClick={signOut}
        className="w-full min-h-[48px] rounded-xl hud-card hover:border-[#F87171]/40 text-[#F87171] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>Se déconnecter</span>
      </button>
    </div>
  );
}
