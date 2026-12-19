import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import type { Language, TranslationDictionary } from '../i18n/types';

const LANG_STORAGE_KEY = 'efoot_lang';

function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'fr';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // ignore storage errors
  }
  return 'fr';
}

interface LanguageContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: TranslationDictionary;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'fr',
  setLang: () => {},
  t: fr,
});

export function interpolate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`
  );
}

export function getDictionary(lang: Language): TranslationDictionary {
  return lang === 'en' ? en : fr;
}

export function translateErrorMessage(
  err: unknown,
  t: TranslationDictionary,
  fallback: string
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;
  if (raw.includes('Invalid login credentials')) return t.errors.invalidCredentials;
  if (raw.includes('Email not confirmed')) return t.errors.emailNotConfirmed;
  if (raw.includes('players_tournament_pseudo_unique')) return t.errors.pseudoTakenInTournament;
  if (raw.includes('idx_players_tournament_user_unique'))
    return t.errors.alreadyRegisteredInTournament;
  if (raw.includes('complet')) return t.errors.tournamentFull;
  if (raw.includes('La saison est complète')) return t.errors.seasonMaxPlayersExceeded;
  if (raw.includes('Score valide et capture de preuve obligatoires')) {
    return t.errors.screenshotRequired;
  }
  if (raw.includes('Une université doit être renseignée')) {
    return t.errors.universityRequiredProfile;
  }
  if (raw.includes('Un pays doit être renseigné')) {
    return t.errors.countryRequiredProfile;
  }
  if (raw.includes('catégorie') && raw.includes('super administrateur')) {
    return t.errors.superAdminOnlyCategory;
  }
  if (raw.includes('vous défier vous-même')) {
    return t.errors.friendlySelfChallenge;
  }
  if (raw.includes('maximum 3 matchs classés par jour') || raw.includes('3 matchs classés déjà validés')) {
    return t.errors.friendlyDailyLimit;
  }
  if (raw.includes('Après votre premier match classé')) {
    return t.errors.friendlyLocationLocked;
  }
  if (raw.includes('Un défi est déjà en attente')) {
    return t.errors.friendlyPendingExists;
  }
  if (raw.includes('Configurez d\'abord votre ville') && raw.includes('pour ce jeu')) {
    return t.errors.friendlySetupRequiredGame;
  }
  if (raw.includes('Configurez d\'abord votre ville')) {
    return t.errors.friendlySetupRequired;
  }
  if (raw.includes('pas encore inscrit sur ce jeu')) {
    return t.errors.friendlyOpponentNotRegisteredGame;
  }
  if (raw.includes('ne peut pas être modifié après création')) {
    return t.errors.gameImmutable;
  }
  if (raw.includes('Seul le super administrateur peut')) {
    return t.errors.superAdminOnlyOfficial;
  }
  if (raw.includes('Envoi bloqué') || raw.includes('numéro de téléphone')) {
    return t.errors.chatContactBlocked;
  }
  if (raw.includes('espace de discussion')) {
    return t.errors.chatAccessDenied;
  }
  if (raw.includes('row-level security') || raw.includes('42501')) {
    return t.errors.updateProfileFailed;
  }
  if (raw.includes('schema cache') || raw.includes('PGRST204')) {
    return t.errors.updateProfileFailed;
  }
  return raw;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => getInitialLanguage());

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      document.documentElement.lang = next;
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = getDictionary(lang);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  return useContext(LanguageContext);
}
