import React, { useId } from 'react';
import { useSnow } from './SnowContext';

export type SnowCapVariant = 'header' | 'card' | 'compact' | 'pill';

interface SnowCapProps {
  className?: string;
  enabled?: boolean;
  variant?: SnowCapVariant;
  seed?: number;
}

interface SilhouettePaths {
  shadow: string;
  top: string;
}

const SILHOUETTES: SilhouettePaths[] = [
  {
    shadow:
      'M0,18 C32,10 64,2 108,7 C146,11 172,4 222,5 C270,6 298,13 346,7 C394,1 428,3 476,8 C524,13 564,5 600,15 L600,22 C540,21 480,23 410,20 C340,17 280,23 200,20 C120,17 60,23 0,21 Z',
    top:
      'M6,16 C40,7 72,1 114,5 C154,9 180,2 228,4 C276,6 306,11 352,5 C400,0 434,2 480,7 C522,12 558,4 594,14 C548,18 492,19 422,17 C348,15 282,19 208,17 C130,15 62,19 6,16 Z',
  },
  {
    shadow:
      'M0,16 C45,4 88,9 138,4 C188,0 236,12 288,6 C340,1 384,11 436,5 C488,0 538,8 600,14 L600,22 C535,23 472,18 398,21 C325,24 252,18 180,21 C110,23 50,19 0,21 Z',
    top:
      'M6,15 C48,3 92,8 142,3 C192,0 240,10 292,5 C344,0 388,9 440,4 C492,0 542,7 594,13 C545,18 478,16 404,18 C330,20 256,16 184,18 C114,20 54,17 6,15 Z',
  },
  {
    shadow:
      'M0,17 C28,11 66,4 120,8 C174,12 214,2 268,6 C318,10 356,3 414,8 C468,12 522,2 566,8 C584,11 594,13 600,16 L600,22 C548,20 486,23 424,20 C354,17 288,23 216,20 C142,17 72,22 0,21 Z',
    top:
      'M6,16 C34,9 70,3 124,7 C178,11 218,1 272,5 C322,9 360,2 418,7 C472,11 526,1 570,7 C585,9 590,11 594,14 C544,17 482,19 420,17 C350,15 284,19 212,17 C138,15 68,19 6,16 Z',
  },
];

const SnowCap: React.FC<SnowCapProps> = ({
  className = '',
  enabled,
  variant = 'card',
  seed = 0,
}) => {
  const { snowEnabled } = useSnow();
  const isActive = enabled ?? snowEnabled;
  const uid = useId().replace(/:/g, '');

  if (!isActive) return null;

  const normalizedVariant = variant === 'pill' ? 'header' : variant;
  const shape = SILHOUETTES[Math.abs(seed) % SILHOUETTES.length];

  const wrapperClasses =
    normalizedVariant === 'header'
      ? 'left-6 right-6 -top-[7px] h-[14px]'
      : normalizedVariant === 'compact'
        ? 'left-3 right-3 -top-[6px] h-[12px]'
        : 'left-4 right-4 -top-[9px] h-[18px]';

  const topGradId = `snow-top-${uid}`;
  const shadowGradId = `snow-shadow-${uid}`;

  return (
    <div
      aria-hidden="true"
      className={`absolute pointer-events-none select-none z-20 ${wrapperClasses} ${className}`}
    >
      <svg
        viewBox="0 0 600 24"
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible drop-shadow-[0_1px_2px_rgba(100,116,139,0.22)] dark:drop-shadow-[0_1px_3px_rgba(15,23,42,0.45)]"
      >
        <defs>
          <linearGradient id={shadowGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={topGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.92" />
          </linearGradient>
        </defs>

        {/* Soft lower frost/shadow drift */}
        <path
          d={shape.shadow}
          fill={`url(#${shadowGradId})`}
          className="text-slate-300/85 dark:text-slate-400/70"
        />

        {/* Crisp upper snow mound */}
        <path
          d={shape.top}
          fill={`url(#${topGradId})`}
          className="opacity-95 dark:opacity-95"
        />
      </svg>
    </div>
  );
};

export default SnowCap;
