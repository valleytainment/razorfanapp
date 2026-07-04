import { FanGauge } from "./FanGauge";
import type { FanData } from "../types";

interface FanCardProps {
  fan: FanData;
  disabled?: boolean;
  onDutyChange: (id: string, duty: number) => void;
  onToggle: (id: string, enabled: boolean) => void;
}

export function FanCard({ fan, disabled, onDutyChange, onToggle }: FanCardProps) {
  return (
    <div className={`fan-card ${fan.enabled ? "" : "disabled"}`}>
      <div className="fan-card-header">
        <span className="fan-name">{fan.name}</span>
        <button
          className={`fan-toggle ${fan.enabled ? "on" : ""}`}
          disabled={disabled}
          onClick={() => onToggle(fan.id, !fan.enabled)}
          aria-label={`Toggle ${fan.name}`}
        />
      </div>

      <div className="fan-gauge-wrap">
        <FanGauge
          duty={fan.duty}
          rpm={fan.rpm}
          maxRpm={fan.max_rpm}
          enabled={fan.enabled}
        />
      </div>

      <div className="fan-rpm">
        {fan.enabled && fan.rpm > 0
          ? fan.rpm.toLocaleString()
          : fan.has_tach === false
            ? "Not spinning"
            : "—"}
        <div className="fan-rpm-unit">
          {fan.has_tach === false ? "No sensor · " : ""}
          {fan.source ? fan.source : "RPM"}
        </div>
      </div>

      <div className="fan-duty-row">
        <span>{fan.duty > 0 ? `${fan.duty}%` : "—"}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={fan.duty}
          disabled={disabled || !fan.enabled}
          onChange={(e) => onDutyChange(fan.id, Number(e.target.value))}
        />
      </div>
    </div>
  );
}
