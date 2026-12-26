import React, { useEffect, useRef } from 'react';
import { SnowCapVariant, SnowSettings, SnowSurfaceEntry } from './SnowContext';
import {
  buildCornerSurfaceProfile,
  getSurfaceRadii,
  relaxSnowSlope,
} from './snowGeometry';

interface SnowEffectProps {
  enabled: boolean;
  isDarkMode?: boolean;
  settings: SnowSettings;
  surfacesRef: React.MutableRefObject<Map<string, SnowSurfaceEntry>>;
  fillSignal: number;
  clearSignal: number;
}

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speed: number;
  opacity: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
  wx: number;
  wy: number;
}

interface SurfaceState {
  id: string;
  el: HTMLElement | null; // null for viewport ground
  variant: SnowCapVariant | 'ground';
  seed: number;
  binCount: number;
  heights: Float32Array;
  baseY: Float32Array; // exact downward arc drop from rect.top along rounded corners
  baseRatio: Float32Array;
  slopeFactor: Float32Array; // angle-of-repose flatness in [0, 1]
  rLeft: number;
  rRight: number;
  x: number;
  y: number;
  width: number;
  visible: boolean;
  skipDraw: boolean; // Header draws its own cap at z-50 above falling snow
}

interface Snowball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rotation: number;
  restingOn: string | null;
  isGrabbed: boolean;
  idleTime: number;
}

interface SnowChunk {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  volume: number;
}

interface HistorySnapshot {
  groundHeights: Float32Array;
  surfaceHeights: Array<{ id: string; heights: Float32Array }>;
  balls: Array<Omit<Snowball, 'isGrabbed'>>;
}

const GROUND_ID = '__ground__';
const REPULSION_RADIUS = 80;
const REPULSION_RADIUS_SQ = REPULSION_RADIUS * REPULSION_RADIUS;
const MIN_BALL_RADIUS = 5.5;
const MAX_BALL_RADIUS = 32;
const GRAVITY = 0.42;
const MELT_DELAY_MS = 18000;
const MAX_HISTORY = 20;

const getVariantScale = (variant: SnowCapVariant | 'ground', settings: SnowSettings): number => {
  const normalized = variant === 'pill' ? 'header' : variant;
  switch (normalized) {
    case 'ground':
      return settings.groundDepth;
    case 'header':
      return settings.pileHeight * 0.85;
    case 'compact':
      return settings.pileHeight * 0.62;
    case 'card':
    default:
      return settings.pileHeight;
  }
};

const createFlake = (width: number, height: number, randomY: boolean): Snowflake => ({
  x: Math.random() * width,
  y: randomY ? Math.random() * height : -4 - Math.random() * 24,
  radius: 0.75 + Math.random() * 1.25,
  speed: 0.4 + Math.random() * 0.85,
  opacity: 0.32 + Math.random() * 0.53,
  driftAmp: 0.15 + Math.random() * 0.38,
  driftSpeed: 0.0005 + Math.random() * 0.0009,
  phase: Math.random() * Math.PI * 2,
  wx: 0,
  wy: 0,
});

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
};

const SnowEffect: React.FC<SnowEffectProps> = ({
  enabled,
  isDarkMode,
  settings,
  surfacesRef,
  fillSignal,
  clearSignal,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkModeRef = useRef<boolean>(isDarkMode ?? false);
  const settingsRef = useRef<SnowSettings>(settings);

  const fillActionRef = useRef<(() => void) | null>(null);
  const clearActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (typeof isDarkMode === 'boolean') {
      darkModeRef.current = isDarkMode;
    } else if (typeof document !== 'undefined') {
      darkModeRef.current = document.documentElement.classList.contains('dark');
    }
  }, [isDarkMode]);

  useEffect(() => {
    if (fillSignal > 0) fillActionRef.current?.();
  }, [fillSignal]);

  useEffect(() => {
    if (clearSignal > 0) clearActionRef.current?.();
  }, [clearSignal]);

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
      document.body.style.cursor = '';
      return;
    }

    const reducedMotion = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let flakes: Snowflake[] = [];
    const surfaceStates = new Map<string, SurfaceState>();
    let balls: Snowball[] = [];
    let chunks: SnowChunk[] = [];
    let nextBallId = 1;

    const undoStack: HistorySnapshot[] = [];
    const redoStack: HistorySnapshot[] = [];
    let lastInteractionWasSnow = false;

    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      down: false,
      active: false,
      lastTime: 0,
      recentVelocities: [] as Array<{ vx: number; vy: number }>,
    };

    let grabbedBallId: number | null = null;
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    let rollAccumulator = 0;
    let activeRollSurfaceId: string | null = null;
    let cursorMode: '' | 'grab' | 'grabbing' = '';

    const setCursor = (mode: '' | 'grab' | 'grabbing') => {
      if (cursorMode !== mode) {
        cursorMode = mode;
        document.body.style.cursor = mode;
      }
    };

    const makeSnapshot = (): HistorySnapshot => {
      const ground = surfaceStates.get(GROUND_ID);
      const surfaceHeights: Array<{ id: string; heights: Float32Array }> = [];
      surfaceStates.forEach((st, id) => {
        if (id !== GROUND_ID) {
          surfaceHeights.push({ id, heights: new Float32Array(st.heights) });
        }
      });
      return {
        groundHeights: ground ? new Float32Array(ground.heights) : new Float32Array(0),
        surfaceHeights,
        balls: balls.map(({ isGrabbed: _g, ...rest }) => ({ ...rest })),
      };
    };

    const pushHistory = () => {
      undoStack.push(makeSnapshot());
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
      lastInteractionWasSnow = true;
    };

    const applySnapshot = (snap: HistorySnapshot) => {
      const ground = surfaceStates.get(GROUND_ID);
      if (ground && snap.groundHeights.length === ground.heights.length) {
        ground.heights.set(snap.groundHeights);
      }
      snap.surfaceHeights.forEach(({ id, heights: saved }) => {
        const st = surfaceStates.get(id);
        if (st && st.heights.length === saved.length) {
          st.heights.set(saved);
        }
      });
      balls = snap.balls.map((b) => ({ ...b, isGrabbed: false }));
      grabbedBallId = null;
      chunks = [];
    };

    const ensureGroundSurface = () => {
      const binCount = Math.max(48, Math.min(240, Math.ceil(width / 6)));
      const existing = surfaceStates.get(GROUND_ID);
      const maxDepth = getVariantScale('ground', settingsRef.current);

      if (!existing || existing.binCount !== binCount) {
        const profile = buildCornerSurfaceProfile(binCount, width, 0, 0, 3, true);
        const heights = new Float32Array(binCount);
        for (let i = 0; i < binCount; i++) {
          heights[i] = maxDepth * profile.baseRatio[i];
        }
        surfaceStates.set(GROUND_ID, {
          id: GROUND_ID,
          el: null,
          variant: 'ground',
          seed: 3,
          binCount,
          heights,
          baseY: profile.baseY,
          baseRatio: profile.baseRatio,
          slopeFactor: profile.slopeFactor,
          rLeft: 0,
          rRight: 0,
          x: 0,
          y: height,
          width,
          visible: maxDepth > 0.2,
          skipDraw: false,
        });
      } else {
        existing.x = 0;
        existing.y = height;
        existing.width = width;
        existing.visible = maxDepth > 0.2;
      }
    };

    const syncSurfaces = () => {
      ensureGroundSurface();

      const liveEntries = surfacesRef.current;

      surfaceStates.forEach((st, id) => {
        if (id !== GROUND_ID && !liveEntries.has(id)) {
          surfaceStates.delete(id);
        }
      });

      liveEntries.forEach((entry, id) => {
        const rect = entry.el.getBoundingClientRect();
        const isVisible =
          rect.width > 12 &&
          rect.bottom >= -40 &&
          rect.top <= height + 60 &&
          rect.right >= -20 &&
          rect.left <= width + 20;

        let st = surfaceStates.get(id);
        const binCount = Math.max(24, Math.min(160, Math.ceil(Math.max(rect.width, 40) / 5)));

        const needRebuild =
          !st || (isVisible && (Math.abs(st.binCount - binCount) > 4 || Math.abs(st.width - rect.width) > 4));

        if (needRebuild) {
          const radii = getSurfaceRadii(entry.el);
          const profile = buildCornerSurfaceProfile(
            binCount,
            rect.width,
            radii.left,
            radii.right,
            entry.seed,
            false
          );
          const heights = new Float32Array(binCount);
          const targetH = getVariantScale(entry.variant, settingsRef.current);
          for (let i = 0; i < binCount; i++) {
            heights[i] = targetH * profile.baseRatio[i];
          }
          st = {
            id,
            el: entry.el,
            variant: entry.variant,
            seed: entry.seed,
            binCount,
            heights,
            baseY: profile.baseY,
            baseRatio: profile.baseRatio,
            slopeFactor: profile.slopeFactor,
            rLeft: radii.left,
            rRight: radii.right,
            x: rect.left,
            y: rect.top,
            width: rect.width,
            visible: isVisible,
            skipDraw: entry.variant === 'header' || entry.variant === 'pill',
          };
          surfaceStates.set(id, st);
        } else if (st) {
          st.x = rect.left;
          st.y = rect.top;
          st.width = rect.width;
          st.visible = isVisible;
        }
      });
    };

    const fillAllNow = () => {
      pushHistory();
      surfaceStates.forEach((st) => {
        const targetH = getVariantScale(st.variant, settingsRef.current);
        for (let i = 0; i < st.binCount; i++) {
          st.heights[i] = targetH * st.baseRatio[i];
        }
      });
    };

    const clearAllNow = () => {
      pushHistory();
      surfaceStates.forEach((st) => st.heights.fill(0));
      balls = [];
      chunks = [];
      grabbedBallId = null;
      setCursor('');
    };

    fillActionRef.current = fillAllNow;
    clearActionRef.current = clearAllNow;

    const getSampleAt = (st: SurfaceState, arr: Float32Array, worldX: number): number => {
      if (st.width <= 0 || st.binCount < 2) return 0;
      const t = Math.max(0, Math.min(1, (worldX - st.x) / st.width));
      const fIdx = t * (st.binCount - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(st.binCount - 1, i0 + 1);
      const frac = fIdx - i0;
      return arr[i0] * (1 - frac) + arr[i1] * frac;
    };

    /** Exact world Y of the physical snow surface top (border + baseY(x) - height(x)). */
    const getSurfaceTopY = (st: SurfaceState, worldX: number): number =>
      st.y + getSampleAt(st, st.baseY, worldX) - getSampleAt(st, st.heights, worldX);

    /** Local downward slope d(baseY)/dx at worldX so snowballs accelerate off rounded corners. */
    const getCornerSlopeAt = (st: SurfaceState, worldX: number): number => {
      if (st.id === GROUND_ID || st.width <= 0) return 0;
      const dx = 4;
      const yL = getSampleAt(st, st.baseY, worldX - dx);
      const yR = getSampleAt(st, st.baseY, worldX + dx);
      return (yR - yL) / (dx * 2);
    };

    const addSnowAt = (st: SurfaceState, worldX: number, amount: number, spread = 2) => {
      if (st.width <= 0 || st.binCount < 2) return;
      const t = (worldX - st.x) / st.width;
      if (t < 0 || t > 1) return;
      const maxH = getVariantScale(st.variant, settingsRef.current) * 1.45;
      if (maxH <= 0.1) return;

      const center = Math.round(t * (st.binCount - 1));
      for (let offset = -spread; offset <= spread; offset++) {
        const idx = center + offset;
        if (idx < 0 || idx >= st.binCount) continue;
        const falloff = 1 - Math.abs(offset) / (spread + 1);
        const cap = maxH * (st.id === GROUND_ID ? 1.15 : 1.45 * st.slopeFactor[idx]);
        if (cap <= 0.05) continue;
        st.heights[idx] = Math.min(cap, st.heights[idx] + amount * falloff);
      }
    };

    const spawnChunks = (
      x: number,
      y: number,
      count: number,
      baseVx: number,
      baseVy: number,
      speedSpread: number,
      totalVolume = 0
    ) => {
      if (chunks.length > 90) return;
      const perVol = count > 0 ? totalVolume / count : 0;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const mag = 0.6 + Math.random() * speedSpread;
        chunks.push({
          x: x + (Math.random() - 0.5) * 10,
          y: y + (Math.random() - 0.5) * 6,
          vx: baseVx * 0.35 + Math.cos(angle) * mag,
          vy: baseVy * 0.25 - Math.abs(Math.sin(angle)) * mag - 0.8,
          r: 1.4 + Math.random() * 2.8,
          alpha: 0.88 + Math.random() * 0.12,
          volume: perVol || 0.6,
        });
      }
    };

    const findSnowballAt = (x: number, y: number): Snowball | null => {
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        const hitR = b.r + 6;
        const dx = x - b.x;
        const dy = y - b.y;
        if (dx * dx + dy * dy <= hitR * hitR) return b;
      }
      return null;
    };

    const findSurfaceUnderPointer = (x: number, y: number): SurfaceState | null => {
      let best: SurfaceState | null = null;
      surfaceStates.forEach((st) => {
        if (!st.visible || st.width <= 0) return;
        if (x < st.x - 10 || x > st.x + st.width + 10) return;
        const topY = getSurfaceTopY(st, x);
        const edgeY = st.y + getSampleAt(st, st.baseY, x);
        const isGround = st.id === GROUND_ID;
        if (y >= topY - (isGround ? 26 : 22) && y <= edgeY + (isGround ? 8 : 14)) {
          if (!best || st.id !== GROUND_ID) best = st;
        }
      });
      return best;
    };

    const plowSurface = (st: SurfaceState, x: number, vx: number, speed: number) => {
      if (st.binCount < 2 || st.width <= 0) return 0;
      const stepX = st.width / (st.binCount - 1);
      const radius = st.id === GROUND_ID ? 34 : 26;
      const maxH = getVariantScale(st.variant, settingsRef.current) * 1.6;
      let removed = 0;

      for (let i = 0; i < st.binCount; i++) {
        const px = st.x + i * stepX;
        const dist = Math.abs(px - x);
        if (dist < radius) {
          const factor = Math.cos((dist / radius) * Math.PI * 0.5);
          const take = Math.min(st.heights[i], factor * Math.min(3.4, 0.7 + speed * 0.14));
          st.heights[i] -= take;
          removed += take;
        }
      }

      if (removed > 0.05) {
        const dir = vx >= 0 ? 1 : -1;
        const leadX = x + dir * radius * 0.95;
        const leadIdx = Math.round(((leadX - st.x) / st.width) * (st.binCount - 1));
        for (let off = -2; off <= 2; off++) {
          const idx = leadIdx + off;
          if (idx >= 0 && idx < st.binCount) {
            const share = (1 - Math.abs(off) / 3) * 0.28;
            const cap = maxH * (st.id === GROUND_ID ? 1 : 1.45 * st.slopeFactor[idx]);
            st.heights[idx] = Math.min(cap, st.heights[idx] + removed * share);
          }
        }

        if (speed > 4.2 && Math.random() < 0.55) {
          spawnChunks(x, getSurfaceTopY(st, x) - 2, 2 + Math.floor(Math.random() * 3), vx * 0.35, -1.6, 1.8, 0.2);
        }
      }

      return removed;
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      syncSurfaces();
    };

    const adjustFlakeCount = () => {
      const target = Math.max(0, Math.min(220, Math.round(settingsRef.current.flakeAmount)));
      while (flakes.length < target) flakes.push(createFlake(width, height, true));
      if (flakes.length > target) flakes.length = target;
    };

    resize();
    adjustFlakeCount();

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      let vx = 0;
      let vy = 0;
      if (pointer.active) {
        const dt = Math.max(8, now - pointer.lastTime);
        vx = Math.max(-28, Math.min(28, ((e.clientX - pointer.x) / dt) * 16));
        vy = Math.max(-28, Math.min(28, ((e.clientY - pointer.y) / dt) * 16));
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.vx = vx;
      pointer.vy = vy;
      pointer.active = true;
      pointer.lastTime = now;

      pointer.recentVelocities.push({ vx, vy });
      if (pointer.recentVelocities.length > 5) pointer.recentVelocities.shift();

      if (reducedMotion) return;

      if (grabbedBallId !== null) {
        const ball = balls.find((b) => b.id === grabbedBallId);
        if (ball) {
          ball.x = e.clientX + grabOffsetX;
          ball.y = e.clientY + grabOffsetY;
          ball.vx = vx;
          ball.vy = vy;
          ball.rotation += vx * 0.04;
          ball.restingOn = null;
          ball.idleTime = 0;
          lastInteractionWasSnow = true;
        }
        setCursor('grabbing');
        return;
      }

      const hovered = findSnowballAt(e.clientX, e.clientY);
      if (hovered) {
        setCursor('grab');
        return;
      }
      setCursor('');

      const speed = Math.hypot(vx, vy);
      if (speed < 0.25) return;

      const surface = findSurfaceUnderPointer(e.clientX, e.clientY);
      if (!surface) {
        rollAccumulator = 0;
        activeRollSurfaceId = null;
        return;
      }

      const snowH = getSampleAt(surface, surface.heights, e.clientX);
      if (snowH < 1.2) return;

      lastInteractionWasSnow = true;
      const removed = plowSurface(surface, e.clientX, vx, speed);

      if (speed >= 0.7 && speed <= 11.5 && removed > 0.25) {
        if (activeRollSurfaceId !== surface.id) {
          activeRollSurfaceId = surface.id;
          rollAccumulator = 0;
        }
        rollAccumulator += Math.abs(vx) + removed * 1.4;

        const rollingBall = balls.find(
          (b) =>
            b.restingOn === surface.id &&
            Math.abs(b.x - e.clientX) < b.r + 22 &&
            b.r < MAX_BALL_RADIUS
        );

        if (rollingBall) {
          rollingBall.r = Math.min(MAX_BALL_RADIUS, rollingBall.r + removed * 0.28);
          rollingBall.vx += vx * 0.14;
          rollingBall.rotation += vx * 0.06;
          rollingBall.idleTime = 0;
        } else if (rollAccumulator > 22 && balls.length < 18) {
          pushHistory();
          const newR = MIN_BALL_RADIUS + 1.5;
          balls.push({
            id: nextBallId++,
            x: e.clientX,
            y: getSurfaceTopY(surface, e.clientX) - newR,
            vx: vx * 0.45,
            vy: -0.5,
            r: newR,
            rotation: 0,
            restingOn: surface.id,
            isGrabbed: false,
            idleTime: 0,
          });
          rollAccumulator = 0;
        }
      } else {
        rollAccumulator = 0;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (reducedMotion || e.button !== 0) return;

      if (isEditableElement(e.target)) {
        lastInteractionWasSnow = false;
        return;
      }

      const ball = findSnowballAt(e.clientX, e.clientY);
      if (ball) {
        e.preventDefault();
        e.stopPropagation();
        pushHistory();
        grabbedBallId = ball.id;
        grabOffsetX = ball.x - e.clientX;
        grabOffsetY = ball.y - e.clientY;
        ball.isGrabbed = true;
        ball.restingOn = null;
        ball.idleTime = 0;
        pointer.down = true;
        pointer.recentVelocities = [];
        setCursor('grabbing');
      } else {
        lastInteractionWasSnow = false;
      }
    };

    const handlePointerUp = () => {
      pointer.down = false;
      if (grabbedBallId !== null) {
        const ball = balls.find((b) => b.id === grabbedBallId);
        if (ball) {
          ball.isGrabbed = false;
          if (pointer.recentVelocities.length > 0) {
            let sumVx = 0;
            let sumVy = 0;
            for (const v of pointer.recentVelocities) {
              sumVx += v.vx;
              sumVy += v.vy;
            }
            const len = pointer.recentVelocities.length;
            ball.vx = Math.max(-26, Math.min(26, sumVx / len));
            ball.vy = Math.max(-26, Math.min(26, sumVy / len));
          }
          ball.idleTime = 0;
        }
        grabbedBallId = null;
        const hovered = findSnowballAt(pointer.x, pointer.y);
        setCursor(hovered ? 'grab' : '');
      }
    };

    const handlePointerLeave = () => {
      pointer.active = false;
      pointer.x = -9999;
      pointer.y = -9999;
      pointer.vx = 0;
      pointer.vy = 0;
      if (grabbedBallId === null) setCursor('');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      if (!lastInteractionWasSnow) return;

      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod || e.key.toLowerCase() !== 'z') return;

      if (e.shiftKey) {
        if (redoStack.length > 0) {
          e.preventDefault();
          const next = redoStack.pop()!;
          undoStack.push(makeSnapshot());
          applySnapshot(next);
        }
      } else {
        if (undoStack.length > 0) {
          e.preventDefault();
          const prev = undoStack.pop()!;
          redoStack.push(makeSnapshot());
          applySnapshot(prev);
        }
      }
    };

    const drawSurfaceDrift = (st: SurfaceState, isDark: boolean) => {
      if (st.skipDraw || !st.visible || st.width <= 0 || st.binCount < 2) return;

      let maxFound = 0;
      for (let i = 0; i < st.binCount; i++) {
        if (st.heights[i] > maxFound) maxFound = st.heights[i];
      }
      if (maxFound < 0.35) return;

      const stepX = st.width / (st.binCount - 1);
      const isGround = st.id === GROUND_ID;

      const traceCap = (extraY: number) => {
        ctx.beginPath();
        // Top contour: hugs exact rounded corners + piled snow height
        ctx.moveTo(st.x, st.y + st.baseY[0] + extraY - st.heights[0]);
        for (let i = 1; i < st.binCount; i++) {
          const px = st.x + i * stepX;
          const py = st.y + st.baseY[i] + extraY - st.heights[i];
          const prevPx = st.x + (i - 1) * stepX;
          const prevPy = st.y + st.baseY[i - 1] + extraY - st.heights[i - 1];
          ctx.quadraticCurveTo(prevPx, prevPy, (prevPx + px) * 0.5, (prevPy + py) * 0.5);
        }
        ctx.lineTo(st.x + st.width, st.y + st.baseY[st.binCount - 1] + extraY - st.heights[st.binCount - 1]);

        if (isGround) {
          ctx.lineTo(st.x + st.width, st.y + extraY + 2);
          ctx.lineTo(st.x, st.y + extraY + 2);
        } else {
          // Bottom contour follows the exact border-radius arc (zero overhang/floating)
          for (let i = st.binCount - 1; i >= 0; i--) {
            ctx.lineTo(st.x + i * stepX, st.y + st.baseY[i] + extraY);
          }
        }
        ctx.closePath();
      };

      ctx.save();
      ctx.shadowColor = isDark ? 'rgba(15, 23, 42, 0.45)' : 'rgba(100, 116, 139, 0.25)';
      ctx.shadowBlur = isDark ? 4 : 3;
      ctx.shadowOffsetY = 1;
      traceCap(isGround ? 0 : 1.6);
      ctx.fillStyle = isDark ? 'rgba(203, 213, 225, 0.62)' : 'rgba(203, 213, 225, 0.8)';
      ctx.fill();
      ctx.restore();

      const maxArcDrop = isGround ? 0 : Math.max(st.rLeft, st.rRight) * 0.35;
      const grad = ctx.createLinearGradient(0, st.y - maxFound - 2, 0, st.y + maxArcDrop + 4);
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

    const drawSnowball = (b: Snowball, isDark: boolean) => {
      ctx.save();
      ctx.translate(b.x, b.y);

      ctx.beginPath();
      ctx.ellipse(0, b.r * 0.88, b.r * 0.82, Math.max(2.2, b.r * 0.22), 0, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.32)' : 'rgba(100, 116, 139, 0.24)';
      ctx.fill();

      ctx.rotate(b.rotation);
      const grad = ctx.createRadialGradient(-b.r * 0.32, -b.r * 0.34, b.r * 0.12, 0, 0, b.r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.65, isDark ? '#e2e8f0' : '#f1f5f9');
      grad.addColorStop(1, isDark ? '#94a3b8' : '#cbd5e1');

      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      if (!isDark) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.arc(b.r * 0.25, -b.r * 0.18, Math.max(1, b.r * 0.11), 0, Math.PI * 2);
      ctx.arc(-b.r * 0.2, b.r * 0.26, Math.max(1, b.r * 0.09), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const renderStatic = () => {
      syncSurfaces();
      ctx.clearRect(0, 0, width, height);
      const isDark = darkModeRef.current;
      surfaceStates.forEach((st) => {
        if (st.id !== GROUND_ID) drawSurfaceDrift(st, isDark);
      });
      const ground = surfaceStates.get(GROUND_ID);
      if (ground) drawSurfaceDrift(ground, isDark);
    };

    if (reducedMotion) {
      renderStatic();
      const onResizeStatic = () => {
        resize();
        renderStatic();
      };
      window.addEventListener('resize', onResizeStatic, { passive: true });
      window.addEventListener('scroll', renderStatic, { passive: true });
      return () => {
        window.removeEventListener('resize', onResizeStatic);
        window.removeEventListener('scroll', renderStatic);
        clearCanvas();
      };
    }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { capture: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('blur', handlePointerLeave);
    window.addEventListener('keydown', handleKeyDown);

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

    let animFrameId = 0;
    let lastTime = performance.now();
    let idleHandle: number | null = null;
    let idleTimeout: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const frame = (now: number) => {
      const dtMs = Math.min(34, now - lastTime);
      const dt = dtMs / 16.6667;
      lastTime = now;

      adjustFlakeCount();
      syncSurfaces();
      ctx.clearRect(0, 0, width, height);

      const isDark = darkModeRef.current;
      const buildup = settingsRef.current.buildupSpeed;
      const wakeDecay = Math.pow(0.92, dt);

      pointer.vx *= wakeDecay;
      pointer.vy *= wakeDecay;

      // 1. Falling snowflakes + accumulation along exact corner-hugging surfaceTop
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];

        if (pointer.active) {
          const dx = f.x - pointer.x;
          const dy = f.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < REPULSION_RADIUS_SQ && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const strength = 1 - dist / REPULSION_RADIUS;
            f.wx += ((dx / dist) * strength * 0.45 + pointer.vx * strength * 0.035) * dt;
            f.wy += ((dy / dist) * strength * 0.16 + pointer.vy * strength * 0.015) * dt;
          }
        }

        f.wx *= wakeDecay;
        f.wy *= wakeDecay;
        const prevY = f.y;
        f.y += (f.speed + f.wy) * dt;
        f.x += (Math.sin(now * f.driftSpeed + f.phase) * f.driftAmp + f.wx) * dt;

        let landed = false;
        if (f.speed + f.wy > 0) {
          surfaceStates.forEach((st) => {
            if (landed || !st.visible || st.id === GROUND_ID || st.skipDraw) return;
            if (f.x < st.x || f.x > st.x + st.width) return;
            const surfaceTop = getSurfaceTopY(st, f.x);
            if (prevY <= surfaceTop + 2 && f.y >= surfaceTop) {
              addSnowAt(st, f.x, 0.22 * buildup, 2);
              // Only absorb a fraction of flakes so snow keeps falling steadily underneath cards
              if (Math.random() < 0.2) {
                flakes[i] = createFlake(width, height, false);
                landed = true;
              }
            }
          });
        }

        if (!landed) {
          const ground = surfaceStates.get(GROUND_ID);
          if (ground && ground.visible) {
            const gTop = getSurfaceTopY(ground, f.x);
            if (f.y >= gTop) {
              addSnowAt(ground, f.x, 0.28 * buildup, 3);
              flakes[i] = createFlake(width, height, false);
              landed = true;
            }
          }
        }

        if (!landed) {
          if (f.y - f.radius > height) {
            flakes[i] = createFlake(width, height, false);
            continue;
          }
          if (f.x < -8) f.x = width + 4;
          else if (f.x > width + 8) f.x = -4;

          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
          ctx.fillStyle = isDark
            ? `rgba(241, 245, 249, ${f.opacity.toFixed(3)})`
            : `rgba(148, 163, 184, ${(f.opacity * 0.85).toFixed(3)})`;
          ctx.fill();
        }
      }

      // 2. Refill grooves + angle-of-repose relaxation pass on every visible surface
      surfaceStates.forEach((st) => {
        if (!st.visible || st.binCount < 2) return;
        const targetMax = getVariantScale(st.variant, settingsRef.current);
        if (targetMax <= 0.1) return;
        const isGround = st.id === GROUND_ID;
        const stepX = st.width / (st.binCount - 1);

        for (let i = 0; i < st.binCount; i++) {
          const desired = targetMax * st.baseRatio[i];
          if (st.heights[i] < desired) {
            st.heights[i] = Math.min(desired, st.heights[i] + 0.008 * buildup * dt);
          }
        }

        const shed = relaxSnowSlope(st.heights, st.baseY, st.slopeFactor, targetMax, stepX, isGround);
        // Shed tiny falling snow particles off steep rounded corners
        if (!isGround && !st.skipDraw && shed > 0.35 && Math.random() < 0.28) {
          const sideLeft = Math.random() < 0.5;
          const sx = sideLeft ? st.x + st.rLeft * 0.35 : st.x + st.width - st.rRight * 0.35;
          spawnChunks(sx, getSurfaceTopY(st, sx), 1, sideLeft ? -0.9 : 0.9, 0.2, 0.8, 0.2);
        }
      });

      // 3. Draw rounded container snow caps (behind Header z-50)
      surfaceStates.forEach((st) => {
        if (st.id !== GROUND_ID) drawSurfaceDrift(st, isDark);
      });

      // 4. Snowball physics following exact baseY(x) corner curves
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        if (b.isGrabbed) continue;

        b.idleTime += dtMs;
        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.x - b.r < 0) {
          b.x = b.r;
          b.vx = Math.abs(b.vx) * 0.55;
        } else if (b.x + b.r > width) {
          b.x = width - b.r;
          b.vx = -Math.abs(b.vx) * 0.55;
        }

        let landedOn: SurfaceState | null = null;
        let landedY = height;

        surfaceStates.forEach((st) => {
          if (!st.visible || st.width <= 0) return;
          if (b.x < st.x - b.r * 0.25 || b.x > st.x + st.width + b.r * 0.25) return;
          const surfaceTop = getSurfaceTopY(st, b.x);
          const isGround = st.id === GROUND_ID;
          if (b.vy >= 0 && b.y + b.r >= surfaceTop && b.y - b.vy + b.r <= surfaceTop + (isGround ? 999 : 26)) {
            if (!landedOn || surfaceTop < landedY) {
              landedOn = st;
              landedY = surfaceTop;
            }
          }
        });

        if (landedOn) {
          const targetSurface = landedOn as SurfaceState;
          const impactSpeed = b.vy;
          b.y = landedY - b.r;
          b.restingOn = targetSurface.id;

          if (impactSpeed > 15.5) {
            spawnChunks(b.x, b.y, 12 + Math.floor(b.r * 0.4), b.vx, -impactSpeed * 0.25, 3.8, b.r * 0.45);
            balls.splice(i, 1);
            continue;
          } else if (impactSpeed > 5.5) {
            spawnChunks(b.x, b.y + b.r * 0.5, 4 + Math.floor(impactSpeed * 0.3), b.vx * 0.4, -2.0, 2.2, 0.9);
            b.vy = -impactSpeed * 0.32;
            b.vx *= 0.85;
          } else {
            b.vy = 0;
            b.vx *= Math.pow(0.95, dt);
          }

          // Roll acceleration along curved rounded corners so balls roll off cleanly
          if (targetSurface.id !== GROUND_ID) {
            const slope = getCornerSlopeAt(targetSurface, b.x);
            if (Math.abs(slope) > 0.08) {
              b.vx += slope * 0.52 * dt;
              b.idleTime = 0;
            }
          }

          if (Math.abs(b.vx) > 0.35) {
            b.rotation += (b.vx / Math.max(b.r, 6)) * dt;
            b.idleTime = 0;
            const collected = plowSurface(targetSurface, b.x, b.vx, Math.abs(b.vx));
            if (collected > 0.1 && b.r < MAX_BALL_RADIUS) {
              b.r = Math.min(MAX_BALL_RADIUS, b.r + collected * 0.12);
            }
          }
        } else {
          b.restingOn = null;
          b.rotation += b.vx * 0.025 * dt;
        }

        if (b.idleTime > MELT_DELAY_MS) {
          b.r -= 0.022 * dt;
          if (b.restingOn) {
            const st = surfaceStates.get(b.restingOn);
            if (st) addSnowAt(st, b.x, 0.04 * dt, 3);
          }
          if (b.r < MIN_BALL_RADIUS * 0.7) {
            balls.splice(i, 1);
          }
        }
      }

      // 5. Ball-to-ball collisions (no overlapping)
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < balls.length; j++) {
          const a = balls[i];
          const b = balls[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.r + b.r;
          const distSq = dx * dx + dy * dy;

          if (distSq < minDist * minDist && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;

            if (!a.isGrabbed && !b.isGrabbed) {
              a.x -= nx * overlap * 0.5;
              a.y -= ny * overlap * 0.5;
              b.x += nx * overlap * 0.5;
              b.y += ny * overlap * 0.5;
            } else if (a.isGrabbed) {
              b.x += nx * overlap;
              b.y += ny * overlap;
            } else {
              a.x -= nx * overlap;
              a.y -= ny * overlap;
            }

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              const impulse = -velAlongNormal * 0.72;
              if (!a.isGrabbed) {
                a.vx -= impulse * nx;
                a.vy -= impulse * ny;
              }
              if (!b.isGrabbed) {
                b.vx += impulse * nx;
                b.vy += impulse * ny;
              }
              a.idleTime = 0;
              b.idleTime = 0;
            }
          }
        }
      }

      // 6. Chunks settling back into the ground snow
      for (let i = chunks.length - 1; i >= 0; i--) {
        const c = chunks[i];
        c.vy += GRAVITY * 0.72 * dt;
        c.vx *= Math.pow(0.985, dt);
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.alpha -= 0.006 * dt;

        let settled = false;
        const ground = surfaceStates.get(GROUND_ID);
        if (ground && ground.visible && c.y >= getSurfaceTopY(ground, c.x)) {
          addSnowAt(ground, c.x, c.volume, 2);
          settled = true;
        }

        if (settled || c.alpha <= 0.03 || c.y > height + 10) {
          chunks.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(248, 250, 252, ${c.alpha.toFixed(3)})`
          : `rgba(226, 232, 240, ${c.alpha.toFixed(3)})`;
        ctx.fill();
      }

      // 7. Ground snow layer & snowballs
      const ground = surfaceStates.get(GROUND_ID);
      if (ground) drawSurfaceDrift(ground, isDark);

      for (let i = 0; i < balls.length; i++) {
        drawSnowball(balls[i], isDark);
      }

      animFrameId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (cancelled) return;
      lastTime = performance.now();
      animFrameId = requestAnimationFrame(frame);
    };

    // Defer starting the snow physics loop slightly after first paint so Hero renders immediately
    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof winWithIdle.requestIdleCallback === 'function') {
      idleHandle = winWithIdle.requestIdleCallback(startLoop, { timeout: 250 });
    } else {
      idleTimeout = setTimeout(startLoop, 120);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null && typeof winWithIdle.cancelIdleCallback === 'function') {
        winWithIdle.cancelIdleCallback(idleHandle);
      }
      if (idleTimeout !== null) {
        clearTimeout(idleTimeout);
      }
      cancelAnimationFrame(animFrameId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
      window.removeEventListener('keydown', handleKeyDown);
      darkObserver?.disconnect();
      setCursor('');
      clearCanvas();
    };
  }, [enabled, isDarkMode, surfacesRef]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-20"
    />
  );
};

export default SnowEffect;
