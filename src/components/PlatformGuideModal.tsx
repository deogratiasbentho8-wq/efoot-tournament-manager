import { BookOpen, X } from 'lucide-react';

interface PlatformGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function PlatformGuideModal({ open, onClose }: PlatformGuideModalProps) {
  if (!open) return null;

  const sections = [
    {
      title: '1. Inscriptions et formats',
      body: 'Les tournois se jouent sur eFootball Mobile en ligne. Selon le tournoi, votre place est réservée immédiatement (mode Automatique) ou après validation de l’organisateur (mode Sur demande).',
    },
    {
      title: '2. Dates limites et prolongations',
      body: 'Chaque tour possède une date limite affichée sur la feuille de match. Vous pouvez signaler que vous êtes prêt si votre adversaire ne répond pas, demander +48 h (soumis à son accord) ou proposer une annulation.',
    },
    {
      title: '3. Scores avec capture obligatoire',
      body: 'Chaque joueur déclare son score en joignant une capture d’écran du résultat final. Si les deux scores correspondent, le match est validé tout de suite. S’ils diffèrent, un litige s’ouvre pour arbitrage admin.',
    },
    {
      title: '4. Recours et fair-play',
      body: 'Après une décision administrative, un joueur dispose de 48 h pour déposer un recours unique. Toute capture truquée entraîne un bannissement du compte.',
    },
    {
      title: '5. Classement général et parrainage',
      body: 'Chaque tournoi terminé rapporte 50 pts au champion, 30 pts au finaliste et 15 pts au 3e. Partagez votre lien d’invitation personnalisé pour comptabiliser les joueurs que vous faites venir.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-[#091540] rounded-t-3xl sm:rounded-2xl border border-white/15 max-h-[90vh] flex flex-col animate-enter">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#FFE600]" />
            <h2 id="guide-modal-title" className="text-base font-bold text-white">
              Règlement & fonctionnement
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#B8C4E0] hover:text-white -mr-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {sections.map((s) => (
            <div
              key={s.title}
              className="bg-[#050B24]/80 rounded-2xl p-4 border border-white/[0.08] space-y-1.5"
            >
              <h3 className="text-sm font-bold text-white">{s.title}</h3>
              <p className="text-xs sm:text-sm text-[#B8C4E0] leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
