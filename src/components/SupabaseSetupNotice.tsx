import { Database } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';

export function SupabaseSetupNotice() {
  const { t } = useTranslation();

  return (
    <div className="hud-card rounded-2xl p-5 mb-5 animate-enter">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#FFE600]/15 text-[#FFE600] flex items-center justify-center shrink-0">
          <Database className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">{t.setup.title}</h2>
          <p className="text-sm text-[#B8C4E0] mt-1 leading-relaxed">
            {t.setup.descriptionPrefix}{' '}
            <code className="font-mono-num text-white bg-[#050B24] px-1.5 py-0.5 rounded">
              VITE_SUPABASE_URL
            </code>{' '}
            &amp;{' '}
            <code className="font-mono-num text-white bg-[#050B24] px-1.5 py-0.5 rounded">
              VITE_SUPABASE_ANON_KEY
            </code>{' '}
            {t.setup.descriptionMiddle}{' '}
            <code className="font-mono-num text-[#FFE600] bg-[#050B24] px-1.5 py-0.5 rounded">
              supabase/schema.sql
            </code>{' '}
            {t.setup.descriptionSuffix}
          </p>
        </div>
      </div>
    </div>
  );
}
