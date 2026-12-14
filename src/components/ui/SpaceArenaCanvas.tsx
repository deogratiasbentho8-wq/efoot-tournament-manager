import { useEffect, useRef } from 'react';

interface StarParticle {
  x: number;
  y: number;
  z: number;
  pz: number;
  speed: number;
  tint: 'white' | 'blue' | 'yellow' | 'violet';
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

  if (roll > 0.93) {
    tint = 'yellow';
    isStreak = true;
  } else if (roll > 0.85) {
    tint = 'violet';
    isStreak = Math.random() > 0.35;
  } else if (roll > 0.65) {
    tint = 'blue';
  }

  return {
    x,
    y,
    z,
    pz: z,
    speed: (isMobile ? 1.15 : 1.35) + Math.random() * 1.15,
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
        const alpha = Math.min(0.95, 0.16 + depthFactor * 0.8);
        const radius = 0.55 + depthFactor * (star.isStreak ? 1.75 : 1.45);

        const pk = focal / Math.max(star.pz, 12);
        const px = cx + star.x * pk;
        const py = cy + star.y * pk;

        if (star.tint === 'yellow') {
          ctx.strokeStyle = `rgba(255, 230, 0, ${alpha * 0.72})`;
          ctx.fillStyle = `rgba(255, 235, 80, ${alpha})`;
        } else if (star.tint === 'violet') {
          ctx.strokeStyle = `rgba(168, 85, 247, ${alpha * 0.68})`;
          ctx.fillStyle = `rgba(192, 132, 252, ${alpha * 0.92})`;
        } else if (star.tint === 'blue') {
          ctx.strokeStyle = `rgba(96, 165, 250, ${alpha * 0.5})`;
          ctx.fillStyle = `rgba(147, 197, 253, ${alpha * 0.85})`;
        } else {
          ctx.strokeStyle = `rgba(226, 232, 240, ${alpha * 0.45})`;
          ctx.fillStyle = `rgba(248, 250, 252, ${alpha * 0.85})`;
        }

        if (animate && (star.isStreak || depthFactor > 0.55)) {
          const trailScale = star.isStreak ? 3.4 : 1.5;
          const tx = sx - (sx - px) * trailScale;
          const ty = sy - (sy - py) * trailScale;
          ctx.lineWidth = star.isStreak ? Math.max(1, radius * 0.95) : Math.max(0.7, radius * 0.65);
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
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#030614]"
    >
      {/* Halos bleus discrets et touches de violet */}
      <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[92vw] max-w-[980px] h-[520px] rounded-full opacity-55 bg-[radial-gradient(circle,rgba(29,78,216,0.26)_0%,rgba(124,58,237,0.12)_48%,transparent_74%)]" />
      <div className="absolute -bottom-40 -right-[10%] w-[70vw] max-w-[680px] h-[440px] rounded-full opacity-45 bg-[radial-gradient(circle,rgba(139,92,246,0.16)_0%,rgba(30,58,138,0.12)_52%,transparent_74%)]" />
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
