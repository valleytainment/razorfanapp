interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
}

export function Sparkline({
  data,
  width = 200,
  height = 32,
  color = "#00d4ff",
}: SparklineProps) {
  if (data.length < 2) {
    return <svg width={width} height={height} className="temp-sparkline" />;
  }

  const min = Math.min(...data) - 2;
  const max = Math.max(...data) + 2;
  const range = max - min || 1;

  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * height;
      return `${x},${y}`;
    })
    .join(" ");

  const areaPoints = `0,${height} ${points} ${width},${height}`;

  return (
    <svg width={width} height={height} className="temp-sparkline" viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={areaPoints}
        fill={`url(#spark-${color.replace("#", "")})`}
      />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function tempColor(temp: number, critical: number): string {
  const ratio = temp / critical;
  if (ratio >= 0.9) return "#ff1744";
  if (ratio >= 0.75) return "#ff9100";
  if (ratio >= 0.6) return "#ffea00";
  return "#00d4ff";
}

function tempClass(temp: number, critical: number): string {
  const ratio = temp / critical;
  if (ratio >= 0.9) return "critical";
  if (ratio >= 0.75) return "hot";
  if (ratio >= 0.6) return "warm";
  return "cool";
}

interface TempCardProps {
  name: string;
  temp: number;
  critical: number;
  history: number[];
}

export function TempCard({ name, temp, critical, history }: TempCardProps) {
  const color = tempColor(temp, critical);
  return (
    <div className="temp-card">
      <div className="temp-card-header">
        <span className="temp-name">{name}</span>
        <span className={`temp-value ${tempClass(temp, critical)}`}>
          {temp.toFixed(1)}°C
        </span>
      </div>
      <Sparkline data={history} color={color} />
    </div>
  );
}
