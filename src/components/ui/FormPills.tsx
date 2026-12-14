import { useTranslation } from '../../contexts/LanguageContext';
import { formatFormLetter } from '../../lib/formatters';
import type { FormResult } from '../../types/database';

interface FormPillsProps {
  form: FormResult[];
  compact?: boolean;
}

export function FormPills({ form, compact = false }: FormPillsProps) {
  const { lang, t } = useTranslation();

  if (form.length === 0) {
    return <span className="text-xs text-[#94A3B8] font-mono-num">—</span>;
  }

  const getStyle = (res: FormResult) => {
    if (res === 'V') return { bg: 'bg-[#34D399] text-[#050B24]', label: t.statuses.form.win };
    if (res === 'N') return { bg: 'bg-[#334155] text-white', label: t.statuses.form.draw };
    return { bg: 'bg-[#DC2626] text-white', label: t.statuses.form.loss };
  };

  return (
    <div className="flex items-center gap-1" aria-label={t.statuses.form.recentAria}>
      {form.map((res, idx) => {
        const style = getStyle(res);
        return (
          <span
            key={idx}
            title={style.label}
            aria-label={style.label}
            className={`${style.bg} ${
              compact ? 'w-5 h-5 text-[10px]' : 'w-6 h-6 text-[11px]'
            } rounded-md font-mono-num font-bold inline-flex items-center justify-center shrink-0`}
          >
            {formatFormLetter(res, lang)}
          </span>
        );
      })}
    </div>
  );
}
