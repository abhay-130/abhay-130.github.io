import React, { useEffect, useId, useRef } from 'react';
import { SnowCapVariant, useSnow } from './SnowContext';
import {
  buildCornerSurfaceProfile,
  getSurfaceRadii,
  relaxSnowSlope,
} from './snowGeometry';

export type { SnowCapVariant };

interface SnowCapProps {
  className?: string;
  enabled?: boolean;
  variant?: SnowCapVariant;
  seed?: number;
}

/**
 * HeaderSnowCap renders directly inside the z-50 <header> stacking context
 * so the Header pill's own corner-hugging snow cap stays visible along its
 * rounded ends while falling snow passes behind the header (z-20).
 */
const HeaderSnowCapCanvas: React.FC<{
  seed: number;
  className?: string;
}> = ({ seed, className = '' }) => {
  const { settings, fillSignal, clearSignal } = useSnow();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pileHeightRef = useRef<number>(settings.pileHeight);
  const buildupRef = useRef<number>(settings.buildupSpeed);
  const fillActionRef = useRef<(() => void) | null>(null);
  const clearActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    pileHeightRef.current = settings.pileHeight;
    buildupRef.current = settings.buildupSpeed;
  }, [settings.pileHeight, settings.buildupSpeed]);

  useEffect(() => {
    if (fillSignal > 0) fillActionRef.current?.();
  }, [fillSignal]);

  useEffect(() => {
    if (clearSignal > 0) clearActionRef.current?.();
  }, [clearSignal]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const topPad = 24;
    let width = 0;
    let canvasHeight = 48;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rLeft = 0;
    let rRight = 0;
    let binCount = 0;
    let baseY = new Float32Array(0);
    let baseRatio = new Float32Array(0);
    let slopeFactor = new Float32Array(0);
    let heights = new Float32Array(0);
    let isDark = document.documentElement.classList.contains('dark');
    let animFrame = 0;
    let lastTime = performance.now();
    let prevX: number | null = null;
    let prevTime = 0;

    const getMaxH = () => pileHeightRef.current * 0.85;

    const draw = () => {
      if (width <= 0 || binCount < 2) return;
      ctx.clearRect(0, 0, width, canvasHeight);

      const stepX = width / (binCount - 1);
      let maxFound = 0;
      for (let i = 0; i < binCount; i++) {
        if (heights[i] > maxFound) maxFound = heights[i];
      }
      if (maxFound < 0.35) return;

      const traceCap = (extraY: number) => {
        ctx.beginPath();
        // Top contour: exact arc + piled snow height
        ctx.moveTo(0, topPad + baseY[0] + extraY - heights[0]);
        for (let i = 1; i < binCount; i++) {
          const px = i * stepX;
          const py = topPad + baseY[i] + extraY - heights[i];
          const prevPx = (i - 1) * stepX;
          const prevPy = topPad + baseY[i - 1] + extraY - heights[i - 1];
          ctx.quadraticCurveTo(prevPx, prevPy, (prevPx + px) * 0.5, (prevPy + py) * 0.5);
        }
        ctx.lineTo(width, topPad + baseY[binCount - 1] + extraY - heights[binCount - 1]);

        // Bottom contour hugs the exact computed rounded pill top curve
        for (let i = binCount - 1; i >= 0; i--) {
          const px = i * stepX;
          const py = topPad + baseY[i] + extraY;
          ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      // Subtle layered frost/shadow base
      ctx.save();
      ctx.shadowColor = isDark ? 'rgba(15, 23, 42, 0.45)' : 'rgba(100, 116, 139, 0.25)';
      ctx.shadowBlur = isDark ? 4 : 3;
      ctx.shadowOffsetY = 1;
      traceCap(1.6);
      ctx.fillStyle = isDark ? 'rgba(203, 213, 225, 0.62)' : 'rgba(203, 213, 225, 0.8)';
      ctx.fill();
      ctx.restore();

      // Primary crisp snow gradient
      const grad = ctx.createLinearGradient(0, topPad - maxFound - 2, 0, topPad + Math.max(rLeft, rRight) * 0.35 + 4);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      grad.addColorStop(0.68, 'rgba(241, 245, 249, 0.95)');
      grad.addColorStop(1, 'rgba(226, 232, 240, 0.9)');

      traceCap(0);
      ctx.fillStyle = grad;
      ctx.fill();

      if (!isDark) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    };

    const rebuild = () => {
      const radii = getSurfaceRadii(wrapper);
      if (radii.width <= 0) return;

      width = radii.width;
      rLeft = radii.left;
      rRight = radii.right;
      const maxArcDrop = Math.max(rLeft, rRight, 12);
      canvasHeight = Math.ceil(topPad + maxArcDrop + 6);
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(canvasHeight * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${canvasHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      binCount = Math.max(48, Math.min(180, Math.ceil(width / 5)));
      const profile = buildCornerSurfaceProfile(binCount, width, rLeft, rRight, seed, false);
      baseY = profile.baseY;
      baseRatio = profile.baseRatio;
      slopeFactor = profile.slopeFactor;
      heights = new Float32Array(binCount);

      const maxH = getMaxH();
      for (let i = 0; i < binCount; i++) {
        heights[i] = maxH * baseRatio[i];
      }
      draw();
    };

    fillActionRef.current = () => {
      const maxH = getMaxH();
      for (let i = 0; i < binCount; i++) {
        heights[i] = maxH * baseRatio[i];
      }
      draw();
    };

    clearActionRef.current = () => {
      heights.fill(0);
      draw();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (width <= 0 || binCount < 2) return;
      const now = performance.now();
      const dt = Math.max(8, now - prevTime);
      const vx = prevX !== null ? ((e.clientX - prevX) / dt) * 16 : 0;
      prevX = e.clientX;
      prevTime = now;

      const rect = canvas.getBoundingClientRect();
      if (e.clientX < rect.left - 24 || e.clientX > rect.right + 24) return;
      if (e.clientY < rect.top - 10 || e.clientY > rect.bottom + 8) return;

      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const stepX = width / (binCount - 1);
      const idx = Math.max(0, Math.min(binCount - 1, Math.round(localX / stepX)));
      const surfaceLocalY = topPad + baseY[idx] - heights[idx];
      if (localY < surfaceLocalY - 18 || localY > topPad + baseY[idx] + 10) return;

      const speed = Math.min(24, Math.abs(vx));
      if (speed < 0.25) return;

      const brushR = 28;
      let removed = 0;
      for (let i = 0; i < binCount; i++) {
        const px = i * stepX;
        const dist = Math.abs(px - localX);
        if (dist < brushR) {
          const f = Math.cos((dist / brushR) * Math.PI * 0.5);
          const take = Math.min(heights[i], f * Math.min(3.2, 0.7 + speed * 0.14));
          heights[i] -= take;
          removed += take;
        }
      }

      if (removed > 0.05) {
        const dir = vx >= 0 ? 1 : -1;
        const leadIdx = Math.round((localX + dir * brushR * 0.9) / stepX);
        const maxH = getMaxH();
        for (let off = -2; off <= 2; off++) {
          const k = leadIdx + off;
          if (k >= 0 && k < binCount) {
            const share = (1 - Math.abs(off) / 3) * 0.26;
            const cap = maxH * (1.45 * slopeFactor[k]);
            heights[k] = Math.min(cap, heights[k] + removed * share);
          }
        }
        draw();
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(2, (now - lastTime) / 16.6667);
      lastTime = now;

      if (width > 0 && binCount >= 2) {
        const maxH = getMaxH();
        const stepX = width / (binCount - 1);
        const buildup = buildupRef.current;

        for (let i = 0; i < binCount; i++) {
          const desired = maxH * baseRatio[i];
          if (heights[i] < desired) {
            heights[i] = Math.min(desired, heights[i] + 0.012 * buildup * dt);
          }
        }

        relaxSnowSlope(heights, baseY, slopeFactor, maxH, stepX, false);
        draw();
      }

      animFrame = requestAnimationFrame(tick);
    };

    rebuild();
    const ro = new ResizeObserver(rebuild);
    ro.observe(wrapper);

    const darkObserver = new MutationObserver(() => {
      const next = document.documentElement.classList.contains('dark');
      if (next !== isDark) {
        isDark = next;
        draw();
      }
    });
    darkObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    animFrame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animFrame);
      ro.disconnect();
      darkObserver.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [seed]);

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      className={`absolute left-0 right-0 -top-[24px] pointer-events-none select-none z-20 ${className}`}
    >
      <canvas ref={canvasRef} className="block w-full pointer-events-none" />
    </div>
  );
};

/**
 * Lightweight marker that registers a container's rounded top edge with the
 * unified SnowEffect physics canvas. The Header pill renders its own cap at
 * z-50 so falling snow (z-20) passes cleanly behind the floating Header.
 */
const SnowCap: React.FC<SnowCapProps> = ({
  className = '',
  enabled,
  variant = 'card',
  seed = 0,
}) => {
  const { snowEnabled, registerSurface, unregisterSurface } = useSnow();
  const isActive = enabled ?? snowEnabled;
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
  const isHeader = variant === 'header' || variant === 'pill';

  useEffect(() => {
    const el = ref.current;
    if (!isActive || !el) return;

    registerSurface({ id, el, variant, seed });
    return () => {
      unregisterSurface(id);
    };
  }, [id, isActive, variant, seed, registerSurface, unregisterSurface]);

  if (!isActive) return null;

  return (
    <>
      <div
        ref={ref}
        aria-hidden="true"
        className={`absolute left-0 right-0 top-0 h-[1px] pointer-events-none select-none ${className}`}
      />
      {isHeader && <HeaderSnowCapCanvas seed={seed} className={className} />}
    </>
  );
};

export default SnowCap;
