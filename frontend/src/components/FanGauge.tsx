interface FanGaugeProps {
  duty: number;
  rpm: number;
  maxRpm: number;
  enabled: boolean;
}

export function FanGauge({ duty, rpm, maxRpm: _maxRpm, enabled }: FanGaugeProps) {
  const size = 100;
  const cx = size / 2;
  const cy = size / 2;
  const r = 38;
  const circumference = 2 * Math.PI * r;
  const progress = enabled ? (duty / 100) * circumference : 0;
  const spinDuration = enabled && rpm > 0 ? Math.max(0.3, 60 / (rpm / 60)) : 0;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00d4ff" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <filter id="glow">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="rgba(255,255,255,0.06)"
        strokeWidth="6"
      />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="url(#gaugeGrad)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference - progress}
        transform={`rotate(-90 ${cx} ${cy})`}
        filter="url(#glow)"
        style={{ transition: "stroke-dashoffset 0.4s ease" }}
      />

      <g
        className={`fan-blades ${enabled ? "spinning" : ""}`}
        style={{
          transformOrigin: `${cx}px ${cy}px`,
          animationDuration: spinDuration ? `${spinDuration}s` : "0s",
        }}
      >
        {[0, 72, 144, 216, 288].map((angle) => (
          <ellipse
            key={angle}
            cx={cx}
            cy={cy - 18}
            rx="5"
            ry="16"
            fill="rgba(0,212,255,0.7)"
            transform={`rotate(${angle} ${cx} ${cy})`}
          />
        ))}
        <circle cx={cx} cy={cy} r="8" fill="#0a1020" stroke="rgba(0,212,255,0.5)" strokeWidth="1.5" />
      </g>
    </svg>
  );
}
