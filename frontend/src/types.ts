export interface FanData {
  id: string;
  name: string;
  rpm: number;
  max_rpm: number;
  duty: number;
  enabled: boolean;
  has_tach?: boolean;
  source?: string;
}

export interface TempData {
  id: string;
  name: string;
  temp_c: number;
  critical_c: number;
  history: number[];
  source?: string;
}

export interface CurvePoint {
  temp_c: number;
  duty_pct: number;
}

export interface SystemStatus {
  mode: string;
  manual_override: boolean;
  requested_duty: number;
  actual_duty: number | null;
  global_duty: number | null;
  avg_temp_c: number | null;
  total_rpm: number;
  cpu_load_pct: number | null;
  uptime_s: number;
  hardware?: {
    connected: boolean;
    driver: string;
    model: string | null;
    admin: boolean;
    last_error: string | null;
    control_enabled: boolean;
    read_source: string | null;
    write_source: string | null;
    nbfc_installed?: boolean;
    fan_count?: number | null;
    physical_fan_count?: number | null;
    fan_note?: string | null;
  };
  fans: FanData[];
  temps: TempData[];
  curve: CurvePoint[];
}

export type FanMode = "silent" | "balanced" | "performance" | "turbo" | "custom";

export const MODES: { id: FanMode; label: string; icon: string; desc: string }[] = [
  { id: "silent", label: "Silent", icon: "🌙", desc: "Whisper-quiet operation" },
  { id: "balanced", label: "Balanced", icon: "⚖️", desc: "Optimal noise vs cooling" },
  { id: "performance", label: "Performance", icon: "⚡", desc: "Aggressive cooling" },
  { id: "turbo", label: "Turbo", icon: "🔥", desc: "Maximum airflow" },
  { id: "custom", label: "Custom", icon: "🎛️", desc: "Manual curve control" },
];
