import { RazerDevice } from "./drivers/razer-device.js";
import { NbfcDriver, findNbfcExe, ecReadToDuty } from "./drivers/nbfc.js";
import { rpmToDuty } from "./drivers/razer-packet.js";
import { readCpuLoadPct, readThermalZones, readSystemSku, isAdmin } from "./drivers/telemetry.js";

const MODES = {
  silent: 35,
  balanced: 55,
  performance: 75,
  turbo: 100,
};

const DEFAULT_CURVE = [
  { temp_c: 30, duty_pct: 20 },
  { temp_c: 40, duty_pct: 35 },
  { temp_c: 50, duty_pct: 50 },
  { temp_c: 60, duty_pct: 65 },
  { temp_c: 70, duty_pct: 80 },
  { temp_c: 80, duty_pct: 100 },
];

function ecReadToRpm(readVal) {
  const duty = ecReadToDuty(readVal);
  return dutyToEstimatedRpm(duty);
}

function dutyToEstimatedRpm(duty) {
  return 3200 + Math.round((Math.max(0, Math.min(100, duty)) / 100) * 800);
}

class HardwareMonitor {
  constructor() {
    this.mode = "balanced";
    this.manualOverride = false;
    this.requestedDuty = MODES.balanced;
    this.fanDuties = { "cpu-fan": MODES.balanced, "aux-fan": MODES.balanced };
    this.curve = [...DEFAULT_CURVE];
    this.boot = Date.now();
    this.cpuLoad = null;
    this.razer = null;
    this.nbfc = null;
    this.fans = [];
    this.temps = [];
    this._pendingDuty = null;
    this.hardware = {
      connected: false,
      driver: "none",
      model: null,
      admin: isAdmin(),
      last_error: null,
      control_enabled: false,
      read_source: null,
      write_source: null,
      nbfc_installed: !!findNbfcExe(),
      fan_count: null,
      physical_fan_count: 2,
      fan_note: null,
    };
    this._initPromise = this._initHardware();
  }

  async ready() {
    await this._initPromise;
  }

  async _initHardware() {
    const sku = await readSystemSku();
    if (sku) this.hardware.model = sku;

    this.nbfc = await NbfcDriver.create();
    if (this.nbfc) {
      this.hardware.write_source = this.nbfc.useDirectEc ? "nbfc-ec-direct" : "nbfc-ec";
      console.log(`✓ NBFC EC driver available${this.nbfc.useDirectEc ? " (direct register control)" : ""}`);
    }

    try {
      this.razer = await RazerDevice.connect();
      this.hardware.read_source = "razer-hid";
      this.hardware.connected = true;
      console.log(`✓ Razer HID read connected${sku ? ` — ${sku}` : ""}`);
    } catch (err) {
      this.hardware.last_error = err.message;
      console.error(`✗ Razer HID: ${err.message}`);
    }

    if (this.nbfc && this.razer) {
      this.hardware.driver = "nbfc+razer";
      this.hardware.connected = true;
    } else if (this.razer) {
      this.hardware.driver = "razer-hid-readonly";
      this.hardware.connected = true;
    } else if (this.nbfc) {
      this.hardware.driver = "nbfc";
      this.hardware.connected = true;
    }

    if (!this.nbfc) {
      this.hardware.control_enabled = false;
      this.hardware.last_error =
        "NBFC required for fan writes on this laptop — run setup-nbfc.ps1 as Admin";
    } else if (!this.hardware.admin && !this.nbfc.useDirectEc) {
      this.hardware.control_enabled = false;
      this.hardware.last_error =
        "Administrator required — use start-admin.bat";
    } else {
      this.hardware.control_enabled = true;
      this.hardware.last_error = null;
    }
  }

  curveDuty(temp) {
    if (temp == null) return this.requestedDuty;
    const pts = [...this.curve].sort((a, b) => a.temp_c - b.temp_c);
    if (temp <= pts[0].temp_c) return pts[0].duty_pct;
    if (temp >= pts[pts.length - 1].temp_c) return pts[pts.length - 1].duty_pct;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (temp >= a.temp_c && temp <= b.temp_c) {
        const span = b.temp_c - a.temp_c || 1;
        return Math.round(a.duty_pct + ((temp - a.temp_c) / span) * (b.duty_pct - a.duty_pct));
      }
    }
    return pts[pts.length - 1].duty_pct;
  }

  _targetDuty() {
    const primaryTemp = this.temps[0]?.temp_c ?? null;
    if (this.manualOverride) return this.requestedDuty;
    if (this.mode === "custom") return this.curveDuty(primaryTemp);
    const base = MODES[this.mode] ?? MODES.balanced;
    if (primaryTemp == null) return base;
    return Math.min(100, base + Math.max(0, Math.round((primaryTemp - 55) * 1.8)));
  }

  async _applyHardware(fan1Duty, fan2Duty = fan1Duty) {
    if (!this.hardware.control_enabled || !this.nbfc) return;
    const d1 = Math.max(0, Math.min(100, Math.round(fan1Duty)));
    const d2 = Math.max(0, Math.min(100, Math.round(fan2Duty)));
    const key = `${d1}|${d2}`;
    if (this._pendingDuty === key) return;
    this._pendingDuty = key;
    try {
      await this.nbfc.setDuties(d1, d2);
      this.hardware.last_error = null;
    } catch (err) {
      this.hardware.last_error = err.message;
      console.error(`Fan write error: ${err.message}`);
    }
  }

  async _readSensors() {
    this.cpuLoad = await readCpuLoadPct();
    const zones = await readThermalZones();

    this.temps = zones.map((temp_c, i) => {
      const prev = this.temps.find((t) => t.id === `acpi-${i}`);
      const history = [...(prev?.history ?? []), temp_c];
      if (history.length > 60) history.shift();
      return {
        id: `acpi-${i}`,
        name: i === 0 ? "ACPI Thermal (Primary)" : `ACPI Thermal Zone ${i + 1}`,
        temp_c,
        critical_c: 95,
        history,
        source: "acpi",
      };
    });

    const fans = [];
    let ecFans = null;

    if (this.nbfc?.useDirectEc) {
      try {
        ecFans = await this.nbfc.readFansEc();
      } catch {
        /* EC read may fail without admin */
      }
    } else if (this.nbfc) {
      try {
        const parsed = this.nbfc.parseStatus(await this.nbfc.getStatus());
        for (const [i, fan] of (parsed.fans ?? []).entries()) {
          if (fan.rpm > 0) {
            fans.push({
              id: i === 0 ? "cpu-fan" : "aux-fan",
              name: i === 0 ? "CPU Fan" : "Aux Fan",
              rpm: fan.rpm,
              max_rpm: 5000,
              duty: fan.target > 0 ? fan.target : rpmToDuty(fan.rpm),
              enabled: true,
              source: "nbfc",
            });
          }
        }
        if (parsed.temp_c > 0) {
          const existing = this.temps.find((t) => t.id === "nbfc-temp");
          const history = [...(existing?.history ?? []), parsed.temp_c];
          if (history.length > 60) history.shift();
          const nbfcTemp = {
            id: "nbfc-temp",
            name: "NBFC EC Temperature",
            temp_c: parsed.temp_c,
            critical_c: 95,
            history,
            source: "nbfc",
          };
          const idx = this.temps.findIndex((t) => t.id === "nbfc-temp");
          if (idx >= 0) this.temps[idx] = nbfcTemp;
          else this.temps.unshift(nbfcTemp);
        }
      } catch (err) {
        if (!this.razer) this.hardware.last_error = err.message;
      }
    }

    if (this.razer) {
      let primaryRpm = 0;
      let auxRpmHid = 0;
      try {
        primaryRpm = await this.razer.getFanRpm(0x01);
      } catch (err) {
        if (!this.nbfc) this.hardware.last_error = err.message;
      }
      try {
        auxRpmHid = await this.razer.getFanRpm(0x02);
      } catch {
        /* zone 2 often reports 0 on Stealth */
      }

      const writeTag = this.nbfc?.useDirectEc ? "ec-direct" : "nbfc-ec";
      const dualEc = this.nbfc?.useDirectEc;

      if (primaryRpm > 0 || dualEc) {
        const cpuDuty = this.manualOverride
          ? (this.fanDuties["cpu-fan"] ?? this.requestedDuty)
          : ecFans?.fan1
            ? ecReadToDuty(ecFans.fan1)
            : rpmToDuty(primaryRpm);
        fans.push({
          id: "cpu-fan",
          name: "Intake Fan",
          rpm: primaryRpm || (ecFans?.fan1 ? ecReadToRpm(ecFans.fan1) : 0),
          max_rpm: 5000,
          duty: cpuDuty,
          enabled: true,
          has_tach: primaryRpm > 0,
          source: `hid+${writeTag}`,
        });
      }

      const auxVerified = auxRpmHid > 0 || (ecFans?.fan2 ?? 0) > 0;
      if (auxVerified) {
        const auxDuty = this.manualOverride
          ? (this.fanDuties["aux-fan"] ?? this.requestedDuty)
          : auxRpmHid > 0
            ? rpmToDuty(auxRpmHid)
            : ecReadToDuty(ecFans.fan2);
        fans.push({
          id: "aux-fan",
          name: "Exhaust Fan",
          rpm: auxRpmHid || ecReadToRpm(ecFans.fan2),
          max_rpm: 5000,
          duty: auxDuty,
          enabled: true,
          has_tach: true,
          source: auxRpmHid > 0 ? `hid+${writeTag}` : `ec+${writeTag}`,
        });
      } else if (dualEc) {
        // Chassis has 2 fans but only intake reports RPM — still command reg 198
        const auxDuty = this.manualOverride
          ? (this.fanDuties["aux-fan"] ?? this.requestedDuty)
          : (this.fanDuties["aux-fan"] ?? this.requestedDuty);
        fans.push({
          id: "aux-fan",
          name: "Exhaust Fan",
          rpm: 0,
          max_rpm: 5000,
          duty: auxDuty,
          enabled: true,
          has_tach: false,
          source: "ec-reg198/199 · not spinning",
        });
        this.hardware.fan_note =
          "Exhaust fan: no RPM sensor and EC registers 198/199 do not spin it (probed). Intake fan works via reg 196. Likely hardware — reseat or replace the exhaust fan (iFixit guide).";
      }

      this.hardware.fan_count = fans.filter((f) => f.has_tach !== false).length || fans.length;
    }

    this.fans = fans;
  }

  async tick() {
    await this.ready();
    await this._readSensors();

    const target = this._targetDuty();
    if (!this.manualOverride) {
      this.requestedDuty = target;
      this.fanDuties["cpu-fan"] = target;
      this.fanDuties["aux-fan"] = target;
    }

    const cpuFan = this.fans.find((f) => f.id === "cpu-fan");
    const auxFan = this.fans.find((f) => f.id === "aux-fan");
    const d1 = cpuFan?.enabled === false ? 0 : (this.fanDuties["cpu-fan"] ?? target);
    const d2 = auxFan?.enabled === false ? 0 : (this.fanDuties["aux-fan"] ?? target);
    if (this.hardware.control_enabled) {
      await this._applyHardware(d1, d2);
    }

    return this.snapshot();
  }

  snapshot() {
    const activeTemps = this.temps.filter((t) => t.temp_c > 0);
    const enabledFans = this.fans.filter((f) => f.enabled);
    const sensorDuty =
      enabledFans.length > 0
        ? Math.round(enabledFans.reduce((s, f) => s + f.duty, 0) / enabledFans.length)
        : null;
    const displayDuty = this.manualOverride ? this.requestedDuty : sensorDuty;

    return {
      mode: this.mode,
      manual_override: this.manualOverride,
      requested_duty: this.requestedDuty,
      actual_duty: sensorDuty,
      global_duty: displayDuty,
      avg_temp_c:
        activeTemps.length > 0
          ? Math.round((activeTemps.reduce((s, t) => s + t.temp_c, 0) / activeTemps.length) * 10) / 10
          : null,
      total_rpm: enabledFans.filter((f) => f.rpm > 0).reduce((s, f) => s + f.rpm, 0),
      cpu_load_pct: this.cpuLoad,
      uptime_s: Math.floor((Date.now() - this.boot) / 1000),
      hardware: { ...this.hardware, nbfc_installed: !!findNbfcExe(), fan_count: this.hardware.fan_count ?? this.fans.length },
      fans: this.fans.map(({ id, name, rpm, max_rpm, duty, enabled, source, has_tach }) => ({
        id,
        name,
        rpm,
        max_rpm,
        duty: this.manualOverride ? (this.fanDuties[id] ?? this.requestedDuty) : duty,
        enabled,
        has_tach: has_tach !== false,
        source,
      })),
      temps: activeTemps.map(({ id, name, temp_c, critical_c, history, source }) => ({
        id,
        name,
        temp_c,
        critical_c,
        history: history.slice(-30),
        source,
      })),
      curve: this.curve.map(({ temp_c, duty_pct }) => ({ temp_c, duty_pct })),
    };
  }

  setMode(mode) {
    if (!this.hardware.control_enabled) return;
    if (MODES[mode] !== undefined || mode === "custom") {
      this.mode = mode;
      this.manualOverride = false;
      if (MODES[mode] !== undefined) {
        this.requestedDuty = MODES[mode];
        this.fanDuties["cpu-fan"] = MODES[mode];
        this.fanDuties["aux-fan"] = MODES[mode];
      }
      this._pendingDuty = null;
      const t = this._targetDuty();
      void this._applyHardware(t, t);
    }
  }

  setGlobalDuty(duty) {
    if (!this.hardware.control_enabled) return;
    const d = Math.max(0, Math.min(100, duty));
    this.manualOverride = true;
    this.mode = "custom";
    this.requestedDuty = d;
    this.fanDuties["cpu-fan"] = d;
    this.fanDuties["aux-fan"] = d;
    this._pendingDuty = null;
    void this._applyHardware(d, d);
  }

  setFanDuty(fanId, duty) {
    if (!this.hardware.control_enabled) return;
    const fan = this.fans.find((f) => f.id === fanId);
    if (!fan) return;
    const d = Math.max(0, Math.min(100, duty));
    this.manualOverride = true;
    this.mode = "custom";
    this.fanDuties[fanId] = d;
    this.requestedDuty = d;
    this._pendingDuty = null;
    const d1 = this.fanDuties["cpu-fan"] ?? d;
    const d2 = this.fanDuties["aux-fan"] ?? d;
    void this._applyHardware(d1, d2);
  }

  setFanEnabled(fanId, enabled) {
    const fan = this.fans.find((f) => f.id === fanId);
    if (fan) fan.enabled = enabled;
    this._pendingDuty = null;
  }

  setCurve(points) {
    if (!this.hardware.control_enabled) return;
    this.curve = [...points].sort((a, b) => a.temp_c - b.temp_c);
    this.mode = "custom";
    this.manualOverride = false;
    this._pendingDuty = null;
  }
}

export { HardwareMonitor };
