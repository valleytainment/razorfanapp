import { useCallback, useEffect, useRef, useState } from "react";
import type { SystemStatus } from "../types";

const BACKEND_PORTS = [8766, 8765];

async function probeBackendPort(): Promise<number | null> {
  for (const port of BACKEND_PORTS) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/status`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) return port;
    } catch {
      /* try next */
    }
  }
  return null;
}

function wsUrlFromBase(base: string): string {
  if (!base) {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}/ws`;
  }
  const url = new URL(base);
  const proto = url.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${url.host}/ws`;
}

export function useFanControl() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [connected, setConnected] = useState(false);
  const [backendBase, setBackendBase] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const applyStatus = useCallback((next: SystemStatus) => {
    setStatus(next);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function resolve() {
      const onBackend =
        window.location.port === "8765" || window.location.port === "8766";
      if (onBackend) {
        if (!cancelled) {
          setBackendBase(`${window.location.protocol}//${window.location.host}`);
        }
        return;
      }

      const onVite = window.location.port === "5173";
      const port = await probeBackendPort();

      if (cancelled) return;

      if (onVite && port) {
        // Vite proxy may be stale — connect directly when backend is reachable
        setBackendBase(`http://127.0.0.1:${port}`);
      } else if (onVite) {
        setBackendBase("");
      } else if (port) {
        setBackendBase(`http://127.0.0.1:${port}`);
      } else {
        setBackendBase("http://127.0.0.1:8765");
      }
    }

    void resolve();
    return () => {
      cancelled = true;
    };
  }, []);

  const post = useCallback(
    async (path: string, body: Record<string, unknown>) => {
      if (backendBase === null) return;
      const res = await fetch(`${backendBase}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const json = (await res.json()) as { data: SystemStatus };
        applyStatus(json.data);
      }
    },
    [applyStatus, backendBase],
  );

  const send = useCallback(
    (payload: Record<string, unknown>) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(payload));
        return;
      }
      switch (payload.action) {
        case "mode":
          void post("/api/mode", { mode: payload.mode });
          break;
        case "global_duty":
          void post("/api/global-duty", { duty: payload.duty });
          break;
        case "fan_duty":
          void post("/api/fan-duty", { fan_id: payload.fan_id, duty: payload.duty });
          break;
        case "fan_enabled":
          void post("/api/fan-enabled", { fan_id: payload.fan_id, enabled: payload.enabled });
          break;
        case "curve":
          void post("/api/curve", { points: payload.points });
          break;
      }
    },
    [post],
  );

  useEffect(() => {
    if (backendBase === null) return;

    const base = backendBase;
    let cancelled = false;

    async function fetchStatus() {
      try {
        const res = await fetch(`${base}/api/status`);
        if (res.ok && !cancelled) {
          applyStatus((await res.json()) as SystemStatus);
        }
      } catch {
        /* backend offline */
      }
    }

    function startPolling() {
      stopPolling();
      pollRef.current = setInterval(fetchStatus, 1000);
      void fetchStatus();
    }

    function stopPolling() {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = undefined;
      }
    }

    function connect() {
      if (cancelled) return;

      const ws = new WebSocket(wsUrlFromBase(base));
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        setConnected(true);
        stopPolling();
      };

      ws.onmessage = (ev) => {
        if (!cancelled) applyStatus(JSON.parse(ev.data) as SystemStatus);
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        wsRef.current = null;
        startPolling();
        reconnectRef.current = setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectRef.current);
      stopPolling();
      const ws = wsRef.current;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        if (ws.readyState === WebSocket.OPEN) ws.close();
      }
      wsRef.current = null;
    };
  }, [applyStatus, backendBase]);

  return {
    status,
    connected,
    setMode: (mode: string) => send({ action: "mode", mode }),
    setGlobalDuty: (duty: number) => send({ action: "global_duty", duty }),
    setFanDuty: (fan_id: string, duty: number) =>
      send({ action: "fan_duty", fan_id, duty }),
    setFanEnabled: (fan_id: string, enabled: boolean) =>
      send({ action: "fan_enabled", fan_id, enabled }),
    setCurve: (points: { temp_c: number; duty_pct: number }[]) =>
      send({ action: "curve", points }),
  };
}
