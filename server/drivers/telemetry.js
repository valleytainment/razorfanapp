import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";

const execFileAsync = promisify(execFile);

let lastCpu = os.cpus();

export async function readCpuLoadPct() {
  const now = os.cpus();
  let idleDelta = 0;
  let totalDelta = 0;
  for (let i = 0; i < now.length; i++) {
    const a = lastCpu[i]?.times ?? now[i].times;
    const b = now[i].times;
    idleDelta += b.idle - a.idle;
    totalDelta +=
      b.user - a.user +
      b.nice - a.nice +
      b.sys - a.sys +
      b.idle - a.idle +
      (b.irq - a.irq);
  }
  lastCpu = now;
  if (totalDelta <= 0) return null;
  return Math.round((1 - idleDelta / totalDelta) * 1000) / 10;
}

/** Returns only real ACPI thermal zone readings — no defaults or synthesis. */
export async function readThermalZones() {
  if (process.platform !== "win32") return [];
  try {
    const ps = `Get-WmiObject -Namespace root/wmi -Class MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | ForEach-Object { [math]::Round(($_.CurrentTemperature/10)-273.15,1) }`;
    const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      timeout: 8000,
    });
    return stdout
      .split(/\r?\n/)
      .map((l) => parseFloat(l.trim()))
      .filter((n) => Number.isFinite(n) && n > 0 && n < 120);
  } catch {
    return [];
  }
}

export async function readSystemSku() {
  if (process.platform !== "win32") return null;
  try {
    const ps = `(Get-ItemProperty 'HKLM:\\HARDWARE\\DESCRIPTION\\System\\BIOS').SystemSKU`;
    const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      timeout: 5000,
    });
    const sku = stdout.trim();
    return sku || null;
  } catch {
    return null;
  }
}

export function isAdmin() {
  if (process.platform !== "win32") return process.getuid?.() === 0;
  try {
    execFileSync("net", ["session"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
