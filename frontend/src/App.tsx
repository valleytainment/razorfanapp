import { FanCard } from "./components/FanCard";
import { FanCurveEditor } from "./components/FanCurveEditor";
import { TempCard } from "./components/TempCard";
import { useFanControl } from "./hooks/useFanControl";
import { MODES } from "./types";

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s}s`;
}

function fmt(value: number | null | undefined, suffix = ""): string {
  if (value == null) return "—";
  return `${value}${suffix}`;
}

export default function App() {
  const {
    status,
    connected,
    setMode,
    setGlobalDuty,
    setFanDuty,
    setFanEnabled,
    setCurve,
  } = useFanControl();

  if (!status) {
    return (
      <>
        <div className="app-bg" />
        <div className="loading-screen">
          <div className="loading-spinner" />
          <p className="loading-text">Connecting to hardware…</p>
        </div>
      </>
    );
  }

  const canControl = status.hardware?.control_enabled === true;
  const sliderDuty = status.requested_duty ?? 0;

  return (
    <>
      <div className="app-bg" />
      <div className="app">
        <header className="header">
          <div className="header-brand">
            <div className="header-logo">❄</div>
            <div>
              <div className="header-title">Elite Fan Control</div>
              <div className="header-subtitle">
                {status.hardware?.model ?? "Hardware-linked only"}
              </div>
            </div>
          </div>

          <div className="header-stats">
            <div className="stat-pill">
              <div className="stat-value">{fmt(status.avg_temp_c, "°")}</div>
              <div className="stat-label">Avg Temp</div>
            </div>
            <div className="stat-pill">
              <div className="stat-value">
                {status.total_rpm > 0 ? (status.total_rpm / 1000).toFixed(1) + "k" : "—"}
              </div>
              <div className="stat-label">Total RPM</div>
            </div>
            <div className="stat-pill">
              <div className="stat-value">{fmt(status.cpu_load_pct, "%")}</div>
              <div className="stat-label">CPU Load</div>
            </div>
            <div className="stat-pill">
              <div className="stat-value">{fmt(status.actual_duty, "%")}</div>
              <div className="stat-label">Actual Duty</div>
            </div>
            <div className="stat-pill">
              <div className="stat-value">{formatUptime(status.uptime_s)}</div>
              <div className="stat-label">Uptime</div>
            </div>
          </div>

          <div className={`connection-dot ${connected ? "live" : ""}`}>
            <span className="dot" />
            {connected ? "Live" : "Reconnecting…"}
          </div>
          {status.hardware && (
            <div
              className={`hw-badge ${canControl ? "hw-real" : "hw-warn"}`}
              title={status.hardware.last_error ?? undefined}
            >
              {canControl
                ? `● LIVE ${status.hardware.write_source?.toUpperCase() ?? "HW"}`
                : status.hardware.connected
                  ? "● READ ONLY"
                  : "● NO HARDWARE"}
            </div>
          )}
          {status.hardware?.last_error && !canControl && (
            <div className="hw-error" title={status.hardware.last_error}>
              {status.hardware.nbfc_installed === false
                ? "Run setup-nbfc.ps1 as Admin"
                : "Run start-admin.bat"}
            </div>
          )}
        </header>

        <div className="main-grid">
          <div className="panel">
            <div className="panel-header">
              <span className="icon">🎚</span> Control Mode
              {!canControl && <span className="panel-note">Read-only</span>}
            </div>
            <div className="panel-body">
              <div className="mode-list">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    className={`mode-btn ${status.mode === m.id ? "active" : ""}`}
                    disabled={!canControl}
                    onClick={() => setMode(m.id)}
                  >
                    <span className="mode-icon">{m.icon}</span>
                    <div>
                      <div className="mode-label">{m.label}</div>
                      <div className="mode-desc">{m.desc}</div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="global-control">
                <label>
                  <span>{canControl ? "Target Fan Speed" : "Target (disabled)"}</span>
                  <span>{sliderDuty}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderDuty}
                  disabled={!canControl}
                  onChange={(e) => setGlobalDuty(Number(e.target.value))}
                />
              </div>

              <FanCurveEditor
                points={status.curve}
                disabled={!canControl}
                onChange={(pts) => setCurve(pts)}
              />
            </div>
          </div>

          <div className="panel">
            <div className="center-header">
              <span className="center-title">
                Fan Zones — {status.fans.length} active
                {(status.hardware?.fan_count ?? 0) < (status.hardware?.physical_fan_count ?? 2) && (
                  <span className="center-note"> · 1 of 2 fans detected</span>
                )}
              </span>
              {status.hardware?.fan_note && (
                <div className="center-note fan-warning">{status.hardware.fan_note}</div>
              )}
              <span className="center-meta">
                {status.hardware?.read_source ?? "no source"}
              </span>
            </div>
            <div className="fans-grid">
              {status.fans.length === 0 ? (
                <div className="empty-state">No fan sensors detected yet</div>
              ) : (
                status.fans.map((fan) => (
                  <FanCard
                    key={fan.id}
                    fan={fan}
                    disabled={!canControl}
                    onDutyChange={setFanDuty}
                    onToggle={setFanEnabled}
                  />
                ))
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <span className="icon">🌡</span> Temperature Sensors
            </div>
            <div className="panel-body">
              {status.temps.length === 0 ? (
                <div className="empty-state">No temperature sensors reporting</div>
              ) : (
                <div className="temp-list">
                  {status.temps.map((t) => (
                    <TempCard
                      key={t.id}
                      name={t.name}
                      temp={t.temp_c}
                      critical={t.critical_c}
                      history={t.history}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
