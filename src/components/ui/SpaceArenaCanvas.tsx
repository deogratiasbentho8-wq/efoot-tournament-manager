import { useEffect, useRef } from 'react';

interface StarParticle {
  x: number;
  y: number;
  z: number;
  pz: number;
  speed: number;
  tint: 'white' | 'blue' | 'yellow' | 'violet' | 'cyan';
  isStreak: boolean;
}

const MAX_DEPTH = 1000;

function createStar(width: number, height: number, initialRandomZ: boolean, isMobile: boolean): StarParticle {
  const spread = Math.max(width, height) * 0.95;
  const x = (Math.random() - 0.5) * spread * 2;
  const y = (Math.random() - 0.5) * spread * 2;
  const z = initialRandomZ ? 80 + Math.random() * (MAX_DEPTH - 80) : MAX_DEPTH;

  const roll = Math.random();
  let tint: StarParticle['tint'] = 'white';
  let isStreak = false;

  if (roll > 0.88) {
    tint = 'yellow';
    isStreak = true;
  } else if (roll > 0.72) {
    tint = 'cyan';
    isStreak = Math.random() > 0.25;
  } else if (roll > 0.56) {
    tint = 'violet';
    isStreak = Math.random() > 0.35;
  } else if (roll > 0.36) {
    tint = 'blue';
  }

  return {
    x,
    y,
    z,
    pz: z,
    speed: (isMobile ? 1.35 : 1.6) + Math.random() * 1.35,
    tint,
    isStreak,
  };
}

export function SpaceArenaCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let isMobile = width < 768;
    let stars: StarParticle[] = [];
    let rafId = 0;
    let lastTime = performance.now();

    const setupCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      isMobile = width < 768;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = isMobile ? 48 : 115;
      stars = Array.from({ length: targetCount }, () =>
        createStar(width, height, true, isMobile)
      );
    };

    const drawFrame = (deltaScale: number, animate: boolean) => {
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.44;
      const focal = Math.min(width, height) * 0.65;

      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];

        if (animate) {
          star.pz = star.z;
          star.z -= star.speed * deltaScale * 1.45;
          if (star.z <= 12) {
            stars[i] = createStar(width, height, false, isMobile);
            continue;
          }
        }

        const k = focal / star.z;
        const sx = cx + star.x * k;
        const sy = cy + star.y * k;

        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) {
          if (animate) {
            stars[i] = createStar(width, height, false, isMobile);
          }
          continue;
        }

        const depthFactor = 1 - star.z / MAX_DEPTH;
        const alpha = Math.min(1, 0.28 + depthFactor * 0.72);
        const radius = 0.75 + depthFactor * (star.isStreak ? 2.15 : 1.75);

        const pk = focal / Math.max(star.pz, 12);
        const px = cx + star.x * pk;
        const py = cy + star.y * pk;

        if (star.tint === 'yellow') {
          ctx.strokeStyle = `rgba(255, 230, 0, ${alpha * 0.88})`;
          ctx.fillStyle = `rgba(255, 240, 96, ${alpha})`;
        } else if (star.tint === 'cyan') {
          ctx.strokeStyle = `rgba(34, 211, 238, ${alpha * 0.85})`;
          ctx.fillStyle = `rgba(103, 232, 249, ${alpha})`;
        } else if (star.tint === 'violet') {
          ctx.strokeStyle = `rgba(217, 70, 239, ${alpha * 0.8})`;
          ctx.fillStyle = `rgba(232, 121, 249, ${alpha * 0.96})`;
        } else if (star.tint === 'blue') {
          ctx.strokeStyle = `rgba(96, 165, 250, ${alpha * 0.72})`;
          ctx.fillStyle = `rgba(147, 197, 253, ${alpha * 0.92})`;
        } else {
          ctx.strokeStyle = `rgba(241, 245, 249, ${alpha * 0.62})`;
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.92})`;
        }

        if (animate && (star.isStreak || depthFactor > 0.45)) {
          const trailScale = star.isStreak ? 4.2 : 1.85;
          const tx = sx - (sx - px) * trailScale;
          const ty = sy - (sy - py) * trailScale;
          ctx.lineWidth = star.isStreak ? Math.max(1.2, radius * 1.05) : Math.max(0.85, radius * 0.75);
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      if (reducedMotion || document.hidden) return;
      const dt = Math.min(48, now - lastTime);
      lastTime = now;
      drawFrame(dt / 16.6667, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      window.cancelAnimationFrame(rafId);
      if (reducedMotion) {
        drawFrame(1, false);
        return;
      }
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      setupCanvas();
      if (reducedMotion) {
        drawFrame(1, false);
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startLoop();
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && !reducedMotion) {
        startLoop();
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    setupCanvas();
    startLoop();

    window.addEventListener('resize', handleResize, { passive: true });
    motionQuery.addEventListener('change', handleMotionChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      motionQuery.removeEventListener('change', handleMotionChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-gradient-to-br from-[#071138] via-[#0B103A] to-[#130C38]"
    >
      {/* Grille tactique vive en mouvement continu */}
      <div className="arena-moving-grid absolute -inset-[64px] opacity-60" />

      {/* Orbes lumineux dynamiques en mouvement */}
      <div className="arena-orb arena-orb-primary" />
      <div className="arena-orb arena-orb-secondary" />
      <div className="arena-orb arena-orb-cyan" />
      <div className="arena-orb arena-orb-gold" />

      <canvas ref={canvasRef} className="relative z-[1] block w-full h-full" />
    </div>
  );
}
