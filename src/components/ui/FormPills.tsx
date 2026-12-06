import type { FormResult } from '../../types/database';

interface FormPillsProps {
  form: FormResult[];
  compact?: boolean;
}

const FORM_STYLE: Record<FormResult, { bg: string; label: string }> = {
  V: { bg: 'bg-[#00A651] text-white', label: 'Victoire' },
  N: { bg: 'bg-[#52525B] text-white', label: 'Nul' },
  D: { bg: 'bg-[#DC2626] text-white', label: 'Défaite' },
};

export function FormPills({ form, compact = false }: FormPillsProps) {
  if (form.length === 0) {
    return <span className="text-xs text-[#71717A] font-mono-num">—</span>;
  }

  return (
    <div className="flex items-center gap-1" aria-label="Forme récente">
      {form.map((res, idx) => {
        const style = FORM_STYLE[res];
        return (
          <span
            key={idx}
            title={style.label}
            aria-label={style.label}
            className={`${style.bg} ${
              compact ? 'w-5 h-5 text-[10px]' : 'w-6 h-6 text-[11px]'
            } rounded-md font-mono-num font-bold inline-flex items-center justify-center shrink-0`}
          >
            {res}
          </span>
        );
      })}
    </div>
  );
}
