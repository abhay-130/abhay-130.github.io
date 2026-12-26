import React, { useEffect, useRef } from 'react';

interface SnowEffectProps {
  enabled: boolean;
  isDarkMode?: boolean;
}

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speed: number;
  opacity: number;
  driftAmplitude: number;
  driftSpeed: number;
  phase: number;
}

const createFlake = (width: number, height: number, randomY: boolean): Snowflake => ({
  x: Math.random() * width,
  y: randomY ? Math.random() * height : -4 - Math.random() * 20,
  radius: 0.7 + Math.random() * 1.1, // ~1.4px to ~3.6px diameter (minimalist & crisp)
  speed: 0.35 + Math.random() * 0.75,
  opacity: 0.3 + Math.random() * 0.55,
  driftAmplitude: 0.15 + Math.random() * 0.35,
  driftSpeed: 0.0005 + Math.random() * 0.0009,
  phase: Math.random() * Math.PI * 2,
});

const SnowEffect: React.FC<SnowEffectProps> = ({ enabled, isDarkMode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkModeRef = useRef<boolean>(isDarkMode ?? false);

  useEffect(() => {
    if (typeof isDarkMode === 'boolean') {
      darkModeRef.current = isDarkMode;
    } else if (typeof document !== 'undefined') {
      darkModeRef.current = document.documentElement.classList.contains('dark');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clearCanvas = () => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    };

    if (!enabled) {
      clearCanvas();
      return;
    }

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motionQuery?.matches) {
      clearCanvas();
      return;
    }

    let animationFrameId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let flakes: Snowflake[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(120, Math.max(80, Math.floor(width / 14)));
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () => createFlake(width, height, true));
      } else if (flakes.length < targetCount) {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length > targetCount) {
        flakes.length = targetCount;
      }
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    let darkObserver: MutationObserver | null = null;
    if (typeof isDarkMode !== 'boolean' && typeof MutationObserver !== 'undefined') {
      darkObserver = new MutationObserver(() => {
        darkModeRef.current = document.documentElement.classList.contains('dark');
      });
      darkObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        cancelAnimationFrame(animationFrameId);
        clearCanvas();
      }
    };
    motionQuery?.addEventListener('change', handleMotionChange);

    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(2, (now - lastTime) / 16.6667);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      const isDark = darkModeRef.current;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.speed * dt;
        f.x += Math.sin(now * f.driftSpeed + f.phase) * f.driftAmplitude * dt;

        if (f.y - f.radius > height) {
          flakes[i] = createFlake(width, height, false);
          continue;
        }
        if (f.x < -6) {
          f.x = width + 4;
        } else if (f.x > width + 6) {
          f.x = -4;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(241, 245, 249, ${f.opacity.toFixed(3)})`
          : `rgba(148, 163, 184, ${(f.opacity * 0.85).toFixed(3)})`;
        ctx.fill();
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
      motionQuery?.removeEventListener('change', handleMotionChange);
      darkObserver?.disconnect();
      clearCanvas();
    };
  }, [enabled, isDarkMode]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-40"
    />
  );
};

export default SnowEffect;
