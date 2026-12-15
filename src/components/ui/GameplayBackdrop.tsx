export function GameplayBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Faisceaux lumineux dynamiques de stade */}
      <div className="stadium-beam stadium-beam-left" />
      <div className="stadium-beam stadium-beam-right" />

      {/* Schéma tactique animé : lignes de terrain, passes en mouvement et ballon */}
      <svg
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full opacity-[0.26] sm:opacity-[0.32]"
      >
        <defs>
          <linearGradient id="passGlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0" />
            <stop offset="48%" stopColor="#22D3EE" stopOpacity="0.88" />
            <stop offset="80%" stopColor="#FFE600" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
          </linearGradient>

          <path
            id="tacticalPlayPath"
            d="M 110 560 Q 340 430 560 440 T 940 245 Q 1030 205 1105 265"
            fill="none"
          />
          <path
            id="tacticalCounterPath"
            d="M 1050 610 Q 790 520 570 595 T 180 340"
            fill="none"
          />
        </defs>

        {/* Lignes épurées du terrain */}
        <g stroke="rgba(125,211,252,0.24)" strokeWidth="1.5" fill="none">
          <rect x="70" y="60" width="1060" height="680" rx="8" />
          <line x1="600" y1="60" x2="600" y2="740" />
          <circle cx="600" cy="400" r="95" />
          <circle cx="600" cy="400" r="3.5" fill="rgba(255,230,0,0.45)" />
          {/* Surfaces de réparation */}
          <rect x="70" y="235" width="140" height="330" />
          <rect x="990" y="235" width="140" height="330" />
        </g>

        {/* Trajectoires de passes animées */}
        <use
          href="#tacticalPlayPath"
          stroke="url(#passGlow)"
          strokeWidth="2.6"
          strokeDasharray="10 14"
          className="pitch-pass-flow"
        />
        <use
          href="#tacticalCounterPath"
          stroke="rgba(34, 211, 238, 0.44)"
          strokeWidth="1.8"
          strokeDasharray="6 14"
          className="pitch-pass-flow-slow"
        />

        {/* Points de relais tactiques (déplacements des joueurs) */}
        <g className="tactical-node-drift">
          <circle cx="560" cy="440" r="15" fill="none" stroke="#FFE600" strokeOpacity="0.65" strokeWidth="1.8" />
          <circle cx="560" cy="440" r="4.5" fill="#FFE600" fillOpacity="0.9" />
        </g>
        <g className="tactical-node-drift-alt">
          <circle cx="940" cy="245" r="15" fill="none" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="1.8" />
          <circle cx="940" cy="245" r="4.5" fill="#22D3EE" fillOpacity="0.9" />
        </g>

        {/* Ballon en circulation le long de l'action offensive */}
        <g className="ball-motion-group">
          <animateMotion dur="8.5s" repeatCount="indefinite" rotate="auto">
            <mpath href="#tacticalPlayPath" />
          </animateMotion>
          <circle r="15" fill="rgba(255,230,0,0.34)" />
          <circle r="8" fill="#FFFFFF" stroke="#050B24" strokeWidth="1.4" />
          <polygon points="0,-3.5 3.2,-1 2,2.8 -2,2.8 -3.2,-1" fill="#050B24" />
        </g>

        {/* Second ballon de contre-attaque */}
        <g className="ball-motion-group" opacity="0.85">
          <animateMotion dur="12s" repeatCount="indefinite">
            <mpath href="#tacticalCounterPath" />
          </animateMotion>
          <circle r="11" fill="rgba(34,211,238,0.32)" />
          <circle r="5.5" fill="#FFE600" stroke="#050B24" strokeWidth="1" />
        </g>
      </svg>
    </div>
  );
}
