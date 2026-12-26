/**
 * Shared border-radius corner-hugging geometry and angle-of-repose physics
 * for both container snow caps (SnowEffect) and the floating Header cap (SnowCap).
 */

export interface SurfaceRadii {
  left: number;
  right: number;
  width: number;
  height: number;
}

const parseCornerRadius = (raw: string, maxR: number): number => {
  const value = parseFloat(raw);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, maxR);
};

/**
 * Finds the element that actually owns the rounded top corners.
 * Supports both:
 *  - <div className="rounded-[2rem]"><SnowCap /></div>
 *  - <div className="relative"><SnowCap /><div className="rounded-[2rem] ..."/></div>
 */
export const resolveCardElement = (anchorEl: HTMLElement): HTMLElement => {
  const parent = anchorEl.parentElement;
  if (!parent) return anchorEl;

  const parentStyle = window.getComputedStyle(parent);
  const pTL = parseFloat(parentStyle.borderTopLeftRadius) || 0;
  const pTR = parseFloat(parentStyle.borderTopRightRadius) || 0;
  if (pTL > 0 || pTR > 0) return parent;

  const sibling = anchorEl.nextElementSibling;
  if (sibling instanceof HTMLElement) {
    const sibStyle = window.getComputedStyle(sibling);
    const sTL = parseFloat(sibStyle.borderTopLeftRadius) || 0;
    const sTR = parseFloat(sibStyle.borderTopRightRadius) || 0;
    if (sTL > 0 || sTR > 0) return sibling;
  }

  return parent;
};

export const getSurfaceRadii = (anchorEl: HTMLElement): SurfaceRadii => {
  const target = resolveCardElement(anchorEl);
  const rect = target.getBoundingClientRect();
  const cs = window.getComputedStyle(target);
  const maxR = Math.max(0, Math.min(rect.width * 0.5, rect.height * 0.5));

  return {
    left: parseCornerRadius(cs.borderTopLeftRadius, maxR),
    right: parseCornerRadius(cs.borderTopRightRadius, maxR),
    width: rect.width,
    height: rect.height,
  };
};

/**
 * Exact downward arc drop from rect.top along rounded top corners:
 *   - Flat middle span: 0
 *   - Left / right arc: r - sqrt(max(0, r^2 - dx^2))
 */
export const computeBaseY = (x: number, width: number, rLeft: number, rRight: number): number => {
  if (x < rLeft && rLeft > 0) {
    const dx = rLeft - x;
    return rLeft - Math.sqrt(Math.max(0, rLeft * rLeft - dx * dx));
  }
  if (x > width - rRight && rRight > 0) {
    const dx = x - (width - rRight);
    return rRight - Math.sqrt(Math.max(0, rRight * rRight - dx * dx));
  }
  return 0;
};

/**
 * Surface flatness factor in [0, 1] used to clamp maximum snow height near
 * steep rounded corners (angle of repose). Tapers smoothly to 0 at tangent points.
 */
export const computeSlopeFactor = (x: number, width: number, rLeft: number, rRight: number): number => {
  if (x < rLeft && rLeft > 0) {
    const dx = rLeft - x;
    const cosTheta = Math.sqrt(Math.max(0, rLeft * rLeft - dx * dx)) / rLeft;
    return Math.pow(cosTheta, 1.15);
  }
  if (x > width - rRight && rRight > 0) {
    const dx = x - (width - rRight);
    const cosTheta = Math.sqrt(Math.max(0, rRight * rRight - dx * dx)) / rRight;
    return Math.pow(cosTheta, 1.15);
  }
  return 1;
};

/**
 * Builds both baseY[] (downward drop along top border) and baseRatio[]
 * (organic mound profile already tapered by the corner slope factor).
 */
export const buildCornerSurfaceProfile = (
  binCount: number,
  width: number,
  rLeft: number,
  rRight: number,
  seed: number,
  isGround: boolean
): { baseY: Float32Array; baseRatio: Float32Array; slopeFactor: Float32Array } => {
  const baseY = new Float32Array(binCount);
  const baseRatio = new Float32Array(binCount);
  const slopeFactor = new Float32Array(binCount);
  const s = seed * 1.91 + 0.4;
  const stepX = binCount > 1 ? width / (binCount - 1) : 0;

  for (let i = 0; i < binCount; i++) {
    const t = binCount > 1 ? i / (binCount - 1) : 0.5;
    const x = i * stepX;

    if (isGround) {
      baseY[i] = 0;
      slopeFactor[i] = 1;
      const env = 0.85 + 0.15 * Math.sin(t * Math.PI);
      const wave =
        0.62 +
        0.22 * Math.sin(t * Math.PI * 4.3 + s) +
        0.11 * Math.sin(t * Math.PI * 9.1 + s * 1.7) +
        0.05 * Math.cos(t * Math.PI * 13.3 + s * 0.6);
      baseRatio[i] = Math.max(0.2, Math.min(1.15, wave)) * env;
    } else {
      baseY[i] = computeBaseY(x, width, rLeft, rRight);
      const flatness = computeSlopeFactor(x, width, rLeft, rRight);
      slopeFactor[i] = flatness;
      const wave =
        0.62 +
        0.22 * Math.sin(t * Math.PI * 3.1 + s) +
        0.11 * Math.sin(t * Math.PI * 7.3 + s * 1.7) +
        0.05 * Math.cos(t * Math.PI * 11.7 + s * 0.6);
      // Natural taper on steep corners via flatness + tiny soft edge falloff
      baseRatio[i] = Math.max(0, Math.min(1.12, wave)) * flatness;
    }
  }

  return { baseY, baseRatio, slopeFactor };
};

/**
 * Angle-of-repose relaxation pass:
 * Slides excess snow downhill when the world surface slope between adjacent bins
 * exceeds the maximum stable angle, and returns snow shed off the left/right edges.
 */
export const relaxSnowSlope = (
  heights: Float32Array,
  baseY: Float32Array,
  slopeFactor: Float32Array,
  maxH: number,
  stepX: number,
  isGround: boolean
): number => {
  const n = heights.length;
  if (n < 2) return 0;

  // Max vertical difference allowed per bin (~36-40 degree angle of repose)
  const maxDiff = Math.max(1.1, stepX * 0.72);
  let shed = 0;

  for (let i = 0; i < n - 1; i++) {
    const yA = baseY[i] - heights[i];
    const yB = baseY[i + 1] - heights[i + 1];
    // Smaller y means higher up visually
    const diff = yB - yA; // positive => A is higher than B
    if (diff > maxDiff) {
      const transfer = (diff - maxDiff) * 0.24;
      const actual = Math.min(heights[i], transfer);
      heights[i] -= actual;
      heights[i + 1] += actual * 0.88;
      shed += actual * 0.12;
    } else if (-diff > maxDiff) {
      const transfer = (-diff - maxDiff) * 0.24;
      const actual = Math.min(heights[i + 1], transfer);
      heights[i + 1] -= actual;
      heights[i] += actual * 0.88;
      shed += actual * 0.12;
    }
  }

  // Clamp strictly to corner flatness envelope so snow never overhangs steep edges
  if (!isGround) {
    for (let i = 0; i < n; i++) {
      const cap = maxH * (1.45 * slopeFactor[i]);
      if (heights[i] > cap) {
        shed += heights[i] - cap;
        heights[i] = cap;
      }
    }
  }

  return shed;
};
