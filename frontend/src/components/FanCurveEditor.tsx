import { useCallback, useRef, type MutableRefObject } from "react";
import type { CurvePoint } from "../types";

interface FanCurveProps {
  points: CurvePoint[];
  disabled?: boolean;
  onChange: (points: CurvePoint[]) => void;
}

const W = 244;
const H = 160;
const PAD = 24;

export function FanCurveEditor({ points, disabled, onChange }: FanCurveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<number | null>(null);

  const toCanvas = useCallback((temp: number, duty: number) => ({
    x: PAD + ((temp - 20) / 70) * (W - PAD * 2),
    y: H - PAD - (duty / 100) * (H - PAD * 2),
  }), []);

  const fromCanvas = useCallback((x: number, y: number): CurvePoint => ({
    temp_c: Math.round(Math.max(20, Math.min(90, 20 + ((x - PAD) / (W - PAD * 2)) * 70))),
    duty_pct: Math.round(Math.max(0, Math.min(100, ((H - PAD - y) / (H - PAD * 2)) * 100))),
  }), []);

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(0,212,255,0.08)";
    ctx.lineWidth = 1;
    for (let t = 30; t <= 80; t += 10) {
      const { x } = toCanvas(t, 0);
      ctx.beginPath();
      ctx.moveTo(x, PAD);
      ctx.lineTo(x, H - PAD);
      ctx.stroke();
    }
    for (let d = 20; d <= 80; d += 20) {
      const { y } = toCanvas(20, d);
      ctx.beginPath();
      ctx.moveTo(PAD, y);
      ctx.lineTo(W - PAD, y);
      ctx.stroke();
    }

    const sorted = [...points].sort((a, b) => a.temp_c - b.temp_c);
    if (sorted.length >= 2) {
      ctx.beginPath();
      ctx.strokeStyle = "#00d4ff";
      ctx.lineWidth = 2;
      sorted.forEach((p, i) => {
        const { x, y } = toCanvas(p.temp_c, p.duty_pct);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      const grad = ctx.createLinearGradient(0, PAD, 0, H - PAD);
      grad.addColorStop(0, "rgba(0,212,255,0.2)");
      grad.addColorStop(1, "rgba(0,212,255,0)");
      ctx.lineTo(toCanvas(sorted[sorted.length - 1].temp_c, 0).x, H - PAD);
      ctx.lineTo(toCanvas(sorted[0].temp_c, 0).x, H - PAD);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    sorted.forEach((p, i) => {
      const { x, y } = toCanvas(p.temp_c, p.duty_pct);
      ctx.beginPath();
      ctx.arc(x, y, dragging.current === i ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = dragging.current === i ? "#e040fb" : "#00d4ff";
      ctx.fill();
      ctx.strokeStyle = "white";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  }, [points, toCanvas]);

  const handlePointer = useCallback(
    (clientX: number, clientY: number, isDown: boolean) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;

      const scaleX = W / rect.width;
      const scaleY = H / rect.height;
      const x = (clientX - rect.left) * scaleX;
      const y = (clientY - rect.top) * scaleY;

      if (isDown) {
        let closest = 0;
        let minDist = Infinity;
        points.forEach((p, i) => {
          const { x: px, y: py } = toCanvas(p.temp_c, p.duty_pct);
          const dist = Math.hypot(px - x, py - y);
          if (dist < minDist) {
            minDist = dist;
            closest = i;
          }
        });
        if (minDist < 20) dragging.current = closest;
      }

      if (dragging.current !== null) {
        const updated = [...points];
        updated[dragging.current] = fromCanvas(x, y);
        onChange(updated.sort((a, b) => a.temp_c - b.temp_c));
      }

      draw();
    },
    [points, onChange, toCanvas, fromCanvas, draw]
  );

  const refCallback = useCallback(
    (node: HTMLCanvasElement | null) => {
      (canvasRef as MutableRefObject<HTMLCanvasElement | null>).current = node;
      if (node) draw();
    },
    [draw]
  );

  return (
    <div className="curve-panel">
      <div className="panel-header" style={{ border: "none", padding: "0 0 4px" }}>
        <span className="icon">📈</span> Fan Curve
      </div>
      <div className="curve-canvas-wrap">
        <canvas
          ref={refCallback}
          className="curve-canvas"
          width={W}
          height={H}
          style={{ opacity: disabled ? 0.45 : 1, pointerEvents: disabled ? "none" : "auto" }}
          onMouseDown={(e) => handlePointer(e.clientX, e.clientY, true)}
          onMouseMove={(e) => {
            if (dragging.current !== null) handlePointer(e.clientX, e.clientY, false);
          }}
          onMouseUp={() => {
            dragging.current = null;
            draw();
          }}
          onMouseLeave={() => {
            dragging.current = null;
            draw();
          }}
        />
      </div>
      <div className="curve-legend">
        <span>20°C</span>
        <span>Temp →</span>
        <span>90°C</span>
      </div>
    </div>
  );
}
