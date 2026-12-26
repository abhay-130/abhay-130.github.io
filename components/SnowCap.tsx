import React from 'react';
import { useSnow } from './SnowContext';

interface SnowCapProps {
  className?: string;
  enabled?: boolean;
  variant?: 'pill' | 'card';
}

const SnowCap: React.FC<SnowCapProps> = ({
  className = '',
  enabled,
  variant = 'card',
}) => {
  const { snowEnabled } = useSnow();
  const isActive = enabled ?? snowEnabled;

  if (!isActive) return null;

  const positionClasses =
    variant === 'pill'
      ? 'left-6 right-6 -top-[7px] h-[14px]'
      : 'left-4 right-4 -top-[9px] h-[18px]';

  return (
    <div
      aria-hidden="true"
      className={`absolute pointer-events-none select-none z-20 ${positionClasses} ${className}`}
    >
      <svg
        viewBox="0 0 600 24"
        preserveAspectRatio="none"
        className="w-full h-full drop-shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
      >
        {/* Soft lower shadow drift */}
        <path
          d="M0,18 C32,10 64,2 108,7 C146,11 172,4 222,5 C270,6 298,13 346,7 C394,1 428,3 476,8 C524,13 564,5 600,15 L600,22 C540,21 480,23 410,20 C340,17 280,23 200,20 C120,17 60,23 0,21 Z"
          className="fill-slate-200/80 dark:fill-slate-300/75"
        />
        {/* Crisp upper snow mound */}
        <path
          d="M8,16 C40,7 72,1 114,5 C154,9 180,2 228,4 C276,6 306,11 352,5 C400,0 434,2 480,7 C522,12 558,4 592,14 C548,18 492,19 422,17 C348,15 282,19 208,17 C130,15 62,19 8,16 Z"
          className="fill-white/95 dark:fill-slate-100/95"
        />
      </svg>
    </div>
  );
};

export default SnowCap;
