import { Database } from 'lucide-react';

export function SupabaseSetupNotice() {
  return (
    <div className="bg-[#1E1E1E] rounded-2xl p-5 border border-white/[0.08] mb-5 animate-enter">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#00A651]/15 text-[#00A651] flex items-center justify-center shrink-0">
          <Database className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">Connexion Supabase requise</h2>
          <p className="text-sm text-[#A1A1AA] mt-1 leading-relaxed">
            Ajoutez <code className="font-mono-num text-white bg-[#121212] px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> et{' '}
            <code className="font-mono-num text-white bg-[#121212] px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> dans les variables d’environnement, puis exécutez le fichier{' '}
            <code className="font-mono-num text-[#00A651] bg-[#121212] px-1.5 py-0.5 rounded">supabase/schema.sql</code> dans l’éditeur SQL Supabase.
          </p>
        </div>
      </div>
    </div>
  );
}
