const { app, BrowserWindow, shell } = require("electron");
const http = require("http");
const path = require("path");

const CANDIDATE_URLS = [
  process.env.ELITE_FAN_URL,
  "http://127.0.0.1:8766",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:8765",
].filter(Boolean);

function probe(url) {
  return new Promise((resolve) => {
    http
      .get(url, (res) => resolve(res.statusCode >= 200 && res.statusCode < 400))
      .on("error", () => resolve(false));
  });
}

async function resolveUrl() {
  for (const url of CANDIDATE_URLS) {
    if (await probe(url)) return url;
  }
  return CANDIDATE_URLS[CANDIDATE_URLS.length - 1];
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0a0a0f",
    title: "Elite Fan Control",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "frontend", "public", "favicon.svg"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  win.loadURL(await resolveUrl());
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
