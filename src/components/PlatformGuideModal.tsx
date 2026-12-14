import { BookOpen, X } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';

interface PlatformGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function PlatformGuideModal({ open, onClose }: PlatformGuideModalProps) {
  const { t } = useTranslation();

  if (!open) return null;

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
              {t.guide.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#B8C4E0] hover:text-white -mr-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {t.guide.sections.map((s) => (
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
