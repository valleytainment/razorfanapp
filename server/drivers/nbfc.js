import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";

const execFileAsync = promisify(execFile);

const NBFC_PATHS = [
  "C:\\Program Files (x86)\\NoteBook FanControl\\nbfc.exe",
  "C:\\Program Files\\NoteBook FanControl\\nbfc.exe",
];

const EC_PROBE = "C:\\Program Files (x86)\\NoteBook FanControl\\ec-probe.exe";

// Razer Blade Stealth 2017 — probed EC map (Blade 14 register layout, Stealth inverted scale)
const EC_MANUAL_REG = 85;
const EC_MANUAL_VAL = 255;
const EC_FAN1_WRITE = 196;
const EC_FAN2_WRITE = 198;
const EC_FAN1_READ = 200;
const EC_FAN2_READ = 202;
const EC_FAN2_WRITE_ALT = 199; // secondary candidate (Stealth — reg 198 alone did not spin fan 2)

export function findNbfcExe() {
  return NBFC_PATHS.find(existsSync) ?? null;
}

export function dutyToEcValue(dutyPct) {
  const duty = Math.max(0, Math.min(100, Math.round(dutyPct)));
  if (duty >= 100) return 0;
  if (duty <= 0) return 100;
  return Math.round(100 - duty);
}

/** Fan 2 on Stealth uses Blade-14-style 0–20 write scale (reg 198). */
export function dutyToEcValueFan2(dutyPct) {
  const duty = Math.max(0, Math.min(100, Math.round(dutyPct)));
  return Math.round((duty / 100) * 20);
}

export function ecWriteToDutyFan2(ecVal) {
  if (ecVal <= 0) return 100;
  if (ecVal >= 100) return 0;
  return 100 - ecVal;
}

export function ecReadToDuty(readVal, minRead = 60, maxRead = 120) {
  if (readVal <= 0) return 0;
  const v = Math.max(minRead, Math.min(maxRead, readVal));
  return Math.round(((maxRead - v) / (maxRead - minRead)) * 100);
}

export class NbfcDriver {
  constructor(exePath) {
    this.exe = exePath;
    this.lastEc1 = null;
    this.lastEc2 = null;
    this.lastEc2Alt = null;
    this.useDirectEc = existsSync(EC_PROBE);
  }

  static async create() {
    const exe = findNbfcExe();
    if (!exe) return null;
    const driver = new NbfcDriver(exe);
    await driver.ensureRunning();
    return driver;
  }

  async run(args) {
    const { stdout, stderr } = await execFileAsync(this.exe, args, { timeout: 15000 });
    return (stdout || stderr || "").trim();
  }

  async ecWrite(reg, val) {
    if (!existsSync(EC_PROBE)) throw new Error("ec-probe.exe not found");
    await execFileAsync(EC_PROBE, ["write", String(reg), String(val)], { timeout: 10000 });
  }

  async ecRead(reg) {
    if (!existsSync(EC_PROBE)) return 0;
    const { stdout, stderr } = await execFileAsync(EC_PROBE, ["read", String(reg)], {
      timeout: 10000,
    });
    const text = (stdout || stderr || "").trim();
    const m = text.match(/(\d+)\s*\(/);
    return m ? parseInt(m[1], 10) : parseInt(text, 10) || 0;
  }

  async readFansEc() {
    const [fan1, fan2] = await Promise.all([
      this.ecRead(EC_FAN1_READ),
      this.ecRead(EC_FAN2_READ),
    ]);
    return { fan1, fan2 };
  }

  async setDutiesDirect(fan1Duty, fan2Duty) {
    const ec1 = dutyToEcValue(fan1Duty);
    const ec2Inv = dutyToEcValue(fan2Duty);
    const ec2Alt = dutyToEcValueFan2(fan2Duty);
    const key = `${ec1}|${ec2Inv}|${ec2Alt}`;
    if (this.lastEc1 === ec1 && this.lastEc2 === ec2Inv && this.lastEc2Alt === ec2Alt) return;

    await this.ecWrite(EC_MANUAL_REG, EC_MANUAL_VAL);
    if (this.lastEc1 !== ec1) {
      await this.ecWrite(EC_FAN1_WRITE, ec1);
      this.lastEc1 = ec1;
    }
    if (this.lastEc2 !== ec2Inv) {
      await this.ecWrite(EC_FAN2_WRITE, ec2Inv);
      this.lastEc2 = ec2Inv;
    }
    if (this.lastEc2Alt !== ec2Alt) {
      await this.ecWrite(EC_FAN2_WRITE_ALT, ec2Alt);
      this.lastEc2Alt = ec2Alt;
    }
  }

  async ensureRunning() {
    if (this.useDirectEc) {
      try {
        await this.run(["stop"]);
      } catch {
        /* exclusive EC manual control */
      }
      return;
    }
    try {
      await this.run(["start"]);
    } catch {
      /* may already run */
    }
  }

  async setDuty(dutyPct) {
    const duty = Math.max(0, Math.min(100, Math.round(dutyPct)));
    if (this.useDirectEc) {
      await this.setDutiesDirect(duty, duty);
      return;
    }
    if (duty <= 0) {
      await this.run(["set", "-a"]);
      return;
    }
    await this.run(["set", "-s", String(duty)]);
  }

  async setDuties(fan1Duty, fan2Duty) {
    if (this.useDirectEc) {
      await this.setDutiesDirect(fan1Duty, fan2Duty);
      return;
    }
    await this.setDuty(fan1Duty);
  }

  async getStatus() {
    return this.run(["status", "-a"]);
  }

  parseStatus(text) {
    const blocks = text.split(/Fan display name/i).slice(1);
    const fans = blocks.map((block) => {
      const rpmMatch = block.match(/Current fan speed\s*:\s*([\d.]+)/i);
      const targetMatch = block.match(/Target fan speed\s*:\s*([\d.]+)/i);
      return {
        rpm: rpmMatch ? Math.round(parseFloat(rpmMatch[1])) : 0,
        target: targetMatch ? Math.round(parseFloat(targetMatch[1])) : 0,
      };
    });
    const tempMatch = text.match(/Temperature\s*:\s*([\d.]+)/i);
    return {
      rpm: fans[0]?.rpm ?? 0,
      target: fans[0]?.target ?? 0,
      fans,
      temp_c: tempMatch ? parseFloat(tempMatch[1]) : 0,
      raw: text,
    };
  }
}

export async function applyNbfcConfig(configName) {
  const exe = findNbfcExe();
  if (!exe) throw new Error("NBFC not installed — run setup-nbfc.ps1 as Administrator");
  const driver = new NbfcDriver(exe);
  await driver.run(["config", "-a", configName]);
  await driver.ensureRunning();
}
