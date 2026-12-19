import { useEffect, useState, type FormEvent } from 'react';
import { Award, BookOpen, Check, ChevronRight, LogOut, Shield, ShieldAlert, Swords, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSuperAdminEmail } from '../lib/admin';
import { getSortedCountries } from '../lib/countries';
import {
  formatFriendlyCity,
  formatFriendlyUniversity,
  FRIENDLY_CITIES,
  FRIENDLY_UNIVERSITIES,
  getDivisionBadgeStyle,
  getFriendlyDivision,
  NO_UNIVERSITY_VALUE,
} from '../lib/friendlyLeagueData';
import { GAMES } from '../lib/games';
import type { GlobalPlayerStats } from '../lib/leaderboard';
import { updateMyProfile, type UserMatchItem } from '../lib/tournamentApi';
import type { FriendlyLeaguePlayer } from '../types/database';
import { AuthView } from './AuthView';
import { Avatar } from './ui/Avatar';

interface ProfileViewProps {
  myMatches: UserMatchItem[];
  globalStats?: GlobalPlayerStats | null;
  friendlyPlayer?: FriendlyLeaguePlayer | null;
  onOpenAdmin?: () => void;
  onOpenPublicProfile?: () => void;
  onOpenFriendlyLeague?: () => void;
  onOpenGuide?: () => void;
}

export function ProfileView({
  myMatches,
  globalStats,
  friendlyPlayer,
  onOpenAdmin,
  onOpenPublicProfile,
  onOpenFriendlyLeague,
  onOpenGuide,
}: ProfileViewProps) {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { selectedGame } = useSelectedGame();
  const { lang, t } = useTranslation();
  const [pseudo, setPseudo] = useState(
    profile?.pseudo ?? (user?.user_metadata?.pseudo as string | undefined) ?? ''
  );
  const [country, setCountry] = useState(profile?.country ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [university, setUniversity] = useState(profile?.university ?? '');
  const [pseudoEfootball, setPseudoEfootball] = useState(profile?.pseudo_efootball ?? '');
  const [pseudoDls, setPseudoDls] = useState(profile?.pseudo_dls ?? '');
  const [pseudoFcMobile, setPseudoFcMobile] = useState(profile?.pseudo_fc_mobile ?? '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setPseudo(profile.pseudo ?? '');
      setCountry(profile.country ?? '');
      setCity(profile.city ?? '');
      setUniversity(profile.university ?? '');
      setPseudoEfootball(profile.pseudo_efootball ?? '');
      setPseudoDls(profile.pseudo_dls ?? '');
      setPseudoFcMobile(profile.pseudo_fc_mobile ?? '');
    } else if (user && !pseudo) {
      const metaPseudo = user.user_metadata?.pseudo;
      if (typeof metaPseudo === 'string' && metaPseudo.trim()) {
        setPseudo(metaPseudo.trim());
      }
    }
  }, [profile, user]);

  const sortedCountries = getSortedCountries(lang);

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
      // loss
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
      setError(t.errors.pseudoMinLength);
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await updateMyProfile(user.id, pseudo, {
        country,
        city,
        university,
        pseudo_efootball: pseudoEfootball,
        pseudo_dls: pseudoDls,
        pseudo_fc_mobile: pseudoFcMobile,
      });
      await refreshProfile();
      setSavedMsg(t.profile.profileUpdated);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.updateProfileFailed));
    } finally {
      setSaving(false);
    }
  };

  const titlesText = globalStats
    ? `${globalStats.titles} ${
        globalStats.titles > 1 ? t.common.titlePlural : t.common.titleSingular
      }`
    : '';

  return (
    <div className="max-w-xl mx-auto space-y-5 animate-enter">
      {profile?.is_banned && (
        <div className="hud-card rounded-2xl p-4 border-[#DC2626]/50 bg-[#DC2626]/10 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
          <div className="text-sm text-[#FCA5A5]">
            <div className="font-bold">{t.profile.suspendedTitle}</div>
            <p className="text-xs mt-0.5">
              {t.profile.suspendedReasonPrefix}{' '}
              {profile.banned_reason || t.profile.adminSanctionFallback}.
            </p>
          </div>
        </div>
      )}

      <div className="hud-card rounded-2xl p-6 flex items-center gap-4">
        <Avatar
          name={profile?.pseudo || user.email || t.matches.table.player}
          src={profile?.avatar_url}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-white truncate uppercase tracking-wide">
            {profile?.pseudo || user.email}
          </h1>
          <p className="text-sm text-[#B8C4E0] truncate">{user.email}</p>
          {globalStats && (
            <p className="text-xs text-[#FFE600] font-semibold mt-1">
              {t.games.short[selectedGame]} ·{' '}
              {interpolate(t.profile.generalRankLine, {
                rank: globalStats.rank,
                points: globalStats.points,
                titles: titlesText,
              })}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-white">
            {finishedMatches.length}
          </div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">{t.profile.matchesLabel}</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-[#34D399]">{wins}</div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">{t.profile.winsLabel}</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-[#E2E8F0]">{draws}</div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">{t.profile.drawsLabel}</div>
        </div>
        <div className="hud-card rounded-2xl p-3.5 text-center">
          <div className="font-mono-num text-xl font-bold text-white">{goalsFor}</div>
          <div className="text-xs text-[#B8C4E0] mt-0.5">{t.profile.goalsLabel}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="hud-card rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-[#B8C4E0]">{t.profile.referralsLabel}</div>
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
                <div className="text-sm font-bold text-white">{t.profile.publicProfileTitle}</div>
                <div className="text-xs text-[#B8C4E0] truncate">{t.profile.publicProfileSub}</div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#FFE600] shrink-0" />
          </button>
        )}
      </div>

      {/* Carte Ligue Amicale : Division & Points Elo */}
      <div className="hud-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 border border-[#FFE600]/35 text-[#FFE600] flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">
                {interpolate(t.friendlyLeague.profileCardTitleGame, {
                  game: t.games.short[selectedGame],
                })}
              </div>
              {friendlyPlayer ? (
                <div className="text-xs text-[#B8C4E0] truncate">
                  {formatFriendlyCity(friendlyPlayer.city, lang)} ·{' '}
                  {formatFriendlyUniversity(friendlyPlayer.university, lang)}
                </div>
              ) : (
                <div className="text-xs text-[#94A3B8]">{t.friendlyLeague.profileNotJoined}</div>
              )}
            </div>
          </div>

          {friendlyPlayer && (
            <div className="text-right shrink-0">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-lg border text-xs font-bold ${getDivisionBadgeStyle(
                  getFriendlyDivision(friendlyPlayer.elo_rating)
                )}`}
              >
                {interpolate(t.friendlyLeague.divisionLabel, {
                  div: getFriendlyDivision(friendlyPlayer.elo_rating),
                })}
              </span>
              <div className="font-mono-num text-sm font-bold text-[#FFE600] mt-1">
                {interpolate(t.friendlyLeague.eloPts, { pts: friendlyPlayer.elo_rating })} ·{' '}
                <span className="text-xs text-[#CBD5E1] font-normal">
                  {friendlyPlayer.wins}
                  {t.common.winsShort}/{friendlyPlayer.draws}
                  {t.common.drawsShort}/{friendlyPlayer.losses}
                  {t.common.lossesShort}
                </span>
              </div>
            </div>
          )}
        </div>

        {onOpenFriendlyLeague && (
          <button
            type="button"
            onClick={onOpenFriendlyLeague}
            className="w-full min-h-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-bold text-[#FFE600] flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>
              {friendlyPlayer
                ? t.friendlyLeague.profileViewLeague
                : t.friendlyLeague.profileJoinCta}
            </span>
            <ChevronRight className="w-4 h-4" />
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
              <div className="text-sm font-bold text-white">{t.profile.adminSpaceTitle}</div>
              <div className="text-xs text-[#B8C4E0] truncate">{t.profile.adminSpaceSub}</div>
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
            <span className="text-sm font-semibold text-white">{t.profile.guideTitle}</span>
          </div>
          <ChevronRight className="w-4 h-4 text-[#B8C4E0] shrink-0" />
        </button>
      )}

      <form onSubmit={handleSave} className="hud-card rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-bold text-white uppercase tracking-wide">
          {t.profile.playerInfoTitle}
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
            {t.profile.pseudoLabel}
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

        <div>
          <label htmlFor="profile-country" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
            {t.profile.countryLabel}
          </label>
          <select
            id="profile-country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
          >
            <option value="" className="bg-[#050B24] text-[#94A3B8]">
              {t.profile.countryPlaceholder}
            </option>
            {sortedCountries.map((c) => (
              <option key={c.code} value={c.code} className="bg-[#050B24] text-white">
                {lang === 'en' ? c.en : c.fr}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="profile-city" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
              {t.profile.cityLabel}
            </label>
            <input
              id="profile-city"
              type="text"
              list="profile-city-suggestions"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t.profile.cityPlaceholder}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
            />
            <datalist id="profile-city-suggestions">
              {FRIENDLY_CITIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="profile-university" className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
              {t.profile.universityLabel}
            </label>
            <input
              id="profile-university"
              type="text"
              list="profile-university-suggestions"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder={t.profile.universityPlaceholder}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
            />
            <datalist id="profile-university-suggestions">
              {FRIENDLY_UNIVERSITIES.filter((u) => u !== NO_UNIVERSITY_VALUE).map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.08] space-y-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FFE600]">
              {t.profile.gamePseudosTitle}
            </h3>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">{t.profile.gamePseudosHint}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="profile-pseudo-efootball"
                className="block text-xs font-medium text-[#B8C4E0] mb-1.5"
              >
                {t.profile.pseudoEfootballLabel}
              </label>
              <input
                id="profile-pseudo-efootball"
                type="text"
                value={pseudoEfootball}
                onChange={(e) => setPseudoEfootball(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? GAMES.efootball.pseudoPlaceholderEn
                    : GAMES.efootball.pseudoPlaceholderFr
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-pseudo-dls"
                className="block text-xs font-medium text-[#B8C4E0] mb-1.5"
              >
                {t.profile.pseudoDlsLabel}
              </label>
              <input
                id="profile-pseudo-dls"
                type="text"
                value={pseudoDls}
                onChange={(e) => setPseudoDls(e.target.value)}
                placeholder={
                  lang === 'en' ? GAMES.dls.pseudoPlaceholderEn : GAMES.dls.pseudoPlaceholderFr
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-pseudo-fc-mobile"
                className="block text-xs font-medium text-[#B8C4E0] mb-1.5"
              >
                {t.profile.pseudoFcMobileLabel}
              </label>
              <input
                id="profile-pseudo-fc-mobile"
                type="text"
                value={pseudoFcMobile}
                onChange={(e) => setPseudoFcMobile(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? GAMES.fc_mobile.pseudoPlaceholderEn
                    : GAMES.fc_mobile.pseudoPlaceholderFr
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold transition-colors"
        >
          {saving ? t.common.saving : t.common.save}
        </button>
      </form>

      <button
        type="button"
        onClick={signOut}
        className="w-full min-h-[48px] rounded-xl hud-card hover:border-[#F87171]/40 text-[#F87171] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>{t.profile.signOut}</span>
      </button>
    </div>
  );
}
