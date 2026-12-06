import { useEffect, useState, type FormEvent } from 'react';
import { Check, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { updateMyProfile, type UserMatchItem } from '../lib/tournamentApi';
import { AuthView } from './AuthView';
import { Avatar } from './ui/Avatar';

interface ProfileViewProps {
  myMatches: UserMatchItem[];
}

export function ProfileView({ myMatches }: ProfileViewProps) {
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
  let losses = 0;
  let goalsFor = 0;

  finishedMatches.forEach(({ match, player1 }) => {
    const isP1 = player1?.user_id === user.id;
    const gf = isP1 ? match.score1! : match.score2!;
    const ga = isP1 ? match.score2! : match.score1!;
    goalsFor += gf;
    if (gf > ga) wins++;
    else if (gf < ga) losses++;
    else if (match.penalties1 !== null && match.penalties2 !== null) {
      const pf = isP1 ? match.penalties1 : match.penalties2;
      const pa = isP1 ? match.penalties2 : match.penalties1;
      if (pf > pa) wins++;
      else if (pf < pa) losses++;
      else draws++;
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
      <div className="hud-card rounded-2xl p-6 flex items-center gap-4">
        <Avatar name={profile?.pseudo || user.email || 'Joueur'} src={profile?.avatar_url} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-white truncate uppercase tracking-wide">
            {profile?.pseudo || 'Joueur eFootball'}
          </h1>
          <p className="text-sm text-[#A1A1AA] truncate">{user.email}</p>
        </div>
      </div>

      {/* Bilan global */}
      <div className="grid grid-cols-4 gap-2.5">
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-white">{finishedMatches.length}</div>
          <div className="text-xs text-[#A1A1AA] mt-0.5">Matchs</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-[#00A651]">{wins}</div>
          <div className="text-xs text-[#A1A1AA] mt-0.5">Victoires</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-[#D4D4D8]">{draws}</div>
          <div className="text-xs text-[#A1A1AA] mt-0.5">Nuls</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-white">{goalsFor}</div>
          <div className="text-xs text-[#A1A1AA] mt-0.5">Buts</div>
        </div>
      </div>

      {/* Édition du pseudo */}
      <form
        onSubmit={handleSave}
        className="hud-card rounded-2xl p-5 space-y-4"
      >
        <h2 className="text-base font-bold text-white uppercase tracking-wide">Informations joueur</h2>

        {error && (
          <div className="p-3 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="p-3 rounded-xl bg-[#00A651]/15 border border-[#00A651]/30 text-sm text-[#86EFAC] flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div>
          <label htmlFor="profile-pseudo" className="block text-sm font-medium text-[#D4D4D8] mb-1.5">
            Pseudo eFootball
          </label>
          <input
            id="profile-pseudo"
            type="text"
            required
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#121212] border border-white/10 text-white text-sm focus:outline-none focus:border-[#00A651]"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-xl bg-[#00A651] hover:bg-[#009147] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </form>

      <button
        type="button"
        onClick={signOut}
        className="w-full min-h-[48px] rounded-xl bg-[#1E1E1E] hover:bg-[#2A2A2E] border border-white/[0.06] text-[#F87171] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>Se déconnecter</span>
      </button>
    </div>
  );
}
