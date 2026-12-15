interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'w-9 h-9' }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sa-shield-grad" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16286B" />
          <stop offset="55%" stopColor="#091338" />
          <stop offset="100%" stopColor="#2A1459" />
        </linearGradient>
        <linearGradient id="sa-gold-grad" x1="14" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF066" />
          <stop offset="50%" stopColor="#FFE600" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>

      {/* Outer hexagonal crest */}
      <path
        d="M32 3L56 13.5V31.5C56 46.2 45.6 56.8 32 61C18.4 56.8 8 46.2 8 31.5V13.5L32 3Z"
        fill="url(#sa-shield-grad)"
        stroke="url(#sa-gold-grad)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />

      {/* Inner stadium tactical ring */}
      <path
        d="M32 9L50 17V31C50 42.3 42.1 50.7 32 54.4C21.9 50.7 14 42.3 14 31V17L32 9Z"
        stroke="#A855F7"
        strokeOpacity="0.45"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Pitch center line & circle */}
      <line x1="16" y1="32" x2="48" y2="32" stroke="#38BDF8" strokeOpacity="0.32" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="9.5" stroke="#38BDF8" strokeOpacity="0.38" strokeWidth="1.2" />

      {/* Dynamic striker bolt / trophy apex */}
      <path
        d="M35.5 14.5L21.5 33.5H31L27.5 49.5L43 29.5H33L35.5 14.5Z"
        fill="url(#sa-gold-grad)"
        stroke="#050B24"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
