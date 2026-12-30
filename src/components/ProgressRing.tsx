interface ProgressRingProps {
  value: number; // 0..1
  size?: number;
  strokeWidth?: number;
  color?: string;
  label: string;
  sublabel: string;
  centerText: string;
}

export function ProgressRing({
  value,
  size = 112,
  strokeWidth = 9,
  color = '#a3d1fa',
  label,
  sublabel,
  centerText,
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(1, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);
  const gradId = `ring-${label.replace(/\s+/g, '-').toLowerCase()}`;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={color} />
              <stop offset="100%" stopColor="#b3dca2" />
            </linearGradient>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(172, 191, 214, 0.16)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)',
              filter: `drop-shadow(0 0 8px ${color}66)`,
            }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-tabular text-xl font-bold text-white leading-none">
            {centerText}
          </span>
        </div>
      </div>
      <div className="text-center">
        <div className="text-xs font-semibold tracking-wide text-[var(--alpine-text)] uppercase">
          {label}
        </div>
        <div className="font-tabular text-[11px] text-[var(--alpine-muted)] mt-0.5">
          {sublabel}
        </div>
      </div>
    </div>
  );
}
