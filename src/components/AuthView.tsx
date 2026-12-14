import { useState, type FormEvent } from 'react';
import { Lock, Mail, User as UserIcon } from 'lucide-react';
import { translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthViewProps {
  onSuccess?: () => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pseudo, setPseudo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!isSupabaseConfigured || !supabase) {
      setError(t.errors.supabaseNotConfigured);
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        onSuccess?.();
      } else {
        if (pseudo.trim().length < 2) {
          throw new Error(t.errors.pseudoMinLength);
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { pseudo: pseudo.trim() },
          },
        });
        if (signUpErr) throw signUpErr;

        if (data.session) {
          onSuccess?.();
        } else {
          setInfoMessage(t.profile.signupEmailCheck);
          setMode('login');
        }
      }
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.generic));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto w-full py-4 animate-enter">
      <div className="hud-card rounded-2xl p-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white tracking-wide uppercase">
            {mode === 'login' ? t.profile.loginTitle : t.profile.signupTitle}
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            {mode === 'login' ? t.profile.loginSubtitle : t.profile.signupSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#050B24] rounded-xl mb-5 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[48px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-[#FFE600] text-[#050B24] font-bold' : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {t.profile.tabSignIn}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`min-h-[48px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              mode === 'signup' ? 'bg-[#FFE600] text-[#050B24] font-bold' : 'text-[#B8C4E0] hover:text-white'
            }`}
          >
            {t.profile.tabSignUp}
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 p-3.5 rounded-xl bg-[#34D399]/15 border border-[#34D399]/30 text-sm text-[#86EFAC]">
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-pseudo" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
                {t.profile.pseudoLabel}
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-pseudo"
                  type="text"
                  required
                  value={pseudo}
                  onChange={(e) => setPseudo(e.target.value)}
                  placeholder={t.profile.pseudoPlaceholder}
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
              {t.profile.emailLabel}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.profile.emailPlaceholder}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-[#E2E8F0] mb-1.5">
              {t.profile.passwordLabel}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.profile.passwordPlaceholder}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#050B24]/85 border border-white/10 text-white placeholder-[#94A3B8] text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-xl hud-btn-primary active:scale-[0.99] disabled:opacity-50 text-[#050B24] font-bold text-sm transition-all flex items-center justify-center"
          >
            {loading
              ? t.common.loading
              : mode === 'login'
              ? t.profile.submitSignIn
              : t.profile.submitSignUp}
          </button>
        </form>
      </div>
    </div>
  );
}
