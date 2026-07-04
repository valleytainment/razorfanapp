import express from "express";
import { createServer } from "http";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { existsSync } from "fs";
import { WebSocketServer } from "ws";
import { HardwareMonitor } from "./hardware.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distPath = join(__dirname, "..", "frontend", "dist");

const PORT = Number(process.env.PORT) || 8765;
const monitor = new HardwareMonitor();
const app = express();
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json());

app.get("/api/status", (_req, res) => res.json(monitor.snapshot()));

app.post("/api/mode", (req, res) => {
  monitor.setMode(req.body.mode);
  res.json({ ok: true, data: monitor.snapshot() });
});

app.post("/api/global-duty", (req, res) => {
  monitor.setGlobalDuty(req.body.duty);
  res.json({ ok: true, data: monitor.snapshot() });
});

app.post("/api/fan-duty", (req, res) => {
  monitor.setFanDuty(req.body.fan_id, req.body.duty);
  res.json({ ok: true, data: monitor.snapshot() });
});

app.post("/api/fan-enabled", (req, res) => {
  monitor.setFanEnabled(req.body.fan_id, req.body.enabled);
  res.json({ ok: true, data: monitor.snapshot() });
});

app.post("/api/curve", (req, res) => {
  monitor.setCurve(req.body.points);
  res.json({ ok: true, data: monitor.snapshot() });
});

if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("*", (_req, res) => res.sendFile(join(distPath, "index.html")));
}

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

function handleMessage(msg) {
  switch (msg.action) {
    case "mode":
      monitor.setMode(msg.mode);
      break;
    case "global_duty":
      monitor.setGlobalDuty(Number(msg.duty));
      break;
    case "fan_duty":
      monitor.setFanDuty(msg.fan_id, Number(msg.duty));
      break;
    case "fan_enabled":
      monitor.setFanEnabled(msg.fan_id, Boolean(msg.enabled));
      break;
    case "curve":
      monitor.setCurve(msg.points);
      break;
    default:
      return null;
  }
  return monitor.snapshot();
}

wss.on("connection", (ws) => {
  ws.send(JSON.stringify(monitor.snapshot()));
  ws.on("message", (raw) => {
    try {
      const snapshot = handleMessage(JSON.parse(raw.toString()));
      if (snapshot) ws.send(JSON.stringify(snapshot));
    } catch {
      /* ignore */
    }
  });
});

setInterval(async () => {
  try {
    const payload = JSON.stringify(await monitor.tick());
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(payload);
    }
  } catch (err) {
    console.error("Tick error:", err.message);
  }
}, 1000);

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Elite Fan Control backend → http://127.0.0.1:${PORT}`);
  console.log(`Run as Administrator for real fan control on Razer Blade Stealth`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Close the other backend window or run:`);
    console.error(`  netstat -ano | findstr :${PORT}`);
    console.error(`  taskkill /F /PID <pid>`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
