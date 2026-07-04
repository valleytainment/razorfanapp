import HID from "node-hid";
import { buildPacket, parsePacket, CMD, PerfMode, FanMode, ThermalZone, FanZone, MaxFanSpeed } from "./razer-packet.js";

const RAZER_VID = 0x1532;
const BLADE_STEALTH_PID = 0x0232;
const REPORT_LEN = 91; // report id + 90 byte packet

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export class RazerDevice {
  constructor(path, productId) {
    this.path = path;
    this.productId = productId;
    this.device = new HID.HID(path);
    this._queue = Promise.resolve();
  }

  static listCandidates() {
    return HID.devices().filter(
      (d) => d.vendorId === RAZER_VID && d.productId === BLADE_STEALTH_PID && d.interface === 2
    );
  }

  static async connect() {
    const candidates = RazerDevice.listCandidates();
    if (!candidates.length) {
      throw new Error("No Razer Blade Stealth USB device found (VID 1532 / PID 0232)");
    }

    let lastErr = null;
    for (const info of candidates) {
      try {
        const dev = new RazerDevice(info.path, info.productId);
        await dev.send(CMD.GET_PERF_MODE, [0, ThermalZone.Zone1, 0, 0]);
        return dev;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr ?? new Error("Could not open Razer HID interface");
  }

  _run(fn) {
    this._queue = this._queue.then(fn, fn);
    return this._queue;
  }

  async send(command, args = []) {
    return this._run(async () => {
      const packet = buildPacket(command, args);
      const report = Buffer.alloc(REPORT_LEN);
      report[0] = 0x00;
      Buffer.from(packet).copy(report, 1);

      await sleep(1);
      this.device.sendFeatureReport(report);

      await sleep(3);
      const response = this.device.getFeatureReport(0x00, REPORT_LEN);
      const parsed = parsePacket(response.slice(1));

      if (parsed.status === 0x05) throw new Error("Command not supported by this device");
      if (parsed.status === 0x03) throw new Error("Fan command rejected — run as Administrator");
      if (parsed.status !== 0x02) {
        throw new Error(`Device returned status 0x${parsed.status.toString(16)}`);
      }
      return parsed;
    });
  }

  async getPerfMode() {
    const zones = [];
    for (const zone of [ThermalZone.Zone1, ThermalZone.Zone2]) {
      const res = await this.send(CMD.GET_PERF_MODE, [0, zone, 0, 0]);
      zones.push({ perf: res.args[2], fan: res.args[3] });
    }
    return zones[0];
  }

  async setPerfMode(perfMode, fanMode) {
    for (const zone of [ThermalZone.Zone1, ThermalZone.Zone2]) {
      await this.send(CMD.SET_PERF_MODE, [0x01, zone, perfMode, fanMode]);
    }
  }

  async getFanRpm(zone = FanZone.Zone1) {
    const res = await this.send(CMD.GET_FAN_RPM, [0, zone, 0]);
    return (res.args[2] ?? 0) * 100;
  }

  async setFanRpm(rpm, zone = FanZone.Zone1) {
    const clamped = Math.max(2000, Math.min(5000, rpm));
    await this.send(CMD.SET_FAN_RPM, [0, zone, Math.round(clamped / 100)]);
  }

  async setAllFanRpm(rpm) {
    await this.setFanRpm(rpm, FanZone.Zone1);
    await this.setFanRpm(rpm, FanZone.Zone2);
  }

  async setFanAuto() {
    await this.setPerfMode(PerfMode.Balanced, FanMode.Auto);
  }

  async setMaxFanSpeed(enable) {
    await this.setPerfMode(PerfMode.Custom, FanMode.Auto);
    await this.send(CMD.SET_MAX_FAN_SPEED, [enable ? MaxFanSpeed.Enable : MaxFanSpeed.Disable]);
  }

  async applyDuty(duty) {
    // Blade Stealth 2017 (PID 0232) rejects HID fan writes — NBFC only.
    throw new Error("HID fan write not supported on this model — use NBFC");
  }

  close() {
    try {
      this.device.close();
    } catch {
      /* ignore */
    }
  }
}

export { PerfMode, FanMode, FanZone };
