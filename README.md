# Elite Fan Control Panel

Real hardware fan control for **Razer Blade Stealth (Late 2017, PID 0232)**.  
Every value in the UI comes from live sensor reads — nothing is simulated.

## Data sources (all real)

| Metric | Source |
|--------|--------|
| Fan RPM | Razer USB HID (`GET_FAN_RPM`) and/or NBFC EC |
| Temperature | Windows ACPI thermal zones + NBFC EC |
| CPU load | `os.cpus()` delta |
| Fan writes | NBFC embedded controller only |

If a sensor is unavailable, the UI shows **—** instead of fake numbers.

## Setup (one time)

1. Right-click **`setup-nbfc.ps1`** → **Run as Administrator**
2. Use **`start-admin.bat`** to launch the app

## Daily use

```bash
# Backend (Administrator required)
cd server && npm start

# Frontend
cd frontend && npm run dev
```

Open **http://127.0.0.1:5173**

## Header indicators

| Badge | Meaning |
|-------|---------|
| **LIVE NBFC-EC** | Real fan control active |
| **READ ONLY** | Telemetry works; run setup for writes |
| **NO HARDWARE** | Could not connect to Razer/NBFC |

## Stack

- **Backend:** Node.js, `node-hid`, NBFC CLI, Express, WebSocket
- **Frontend:** React 19, TypeScript, Vite

## API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/status` | GET | Live hardware snapshot |
| `/api/mode` | POST | Set control mode (requires NBFC) |
| `/api/global-duty` | POST | Set target duty % |
| `/ws` | WS | Live telemetry stream |
