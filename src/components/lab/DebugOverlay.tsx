"use client";

import { useEffect, useRef } from "react";
import { HAND_CONNECTIONS } from "@/lib/archive/poses";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { coverTransform, videoToScreen } from "@/lib/gesture/mapping";
import styles from "./lab.module.css";

const HAND_COLOR = { Left: "#9A9A9A", Right: "#FFFFFF" } as const;

/** 손 뼈대, 활성 영역, 커서(필터 전/후)를 2D 캔버스에 그린다. */
export function DebugOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);

      const dpr = window.devicePixelRatio || 1;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      const video = frame.videoSize;
      if (video.width === 0) return;
      const viewport = { width: vw, height: vh };

      // 활성 영역: 이 사각형 안에서 손을 움직이면 커서가 화면 전체를 오간다 (zone 매핑일 때만 의미가 있다)
      if (config.cursorMapping === "zone") {
        const t = coverTransform(video, viewport);
        const z = config.activeZone;
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        ctx.strokeRect(
          t.offsetX + z.x0 * t.width,
          t.offsetY + z.y0 * t.height,
          (z.x1 - z.x0) * t.width,
          (z.y1 - z.y0) * t.height,
        );
        ctx.setLineDash([]);
      }

      // 손 뼈대
      frame.hands.forEach((hand, i) => {
        const pts = hand.landmarks.map((p) => videoToScreen(p, video, viewport));
        const isPrimary = i === frame.primaryIndex;
        ctx.strokeStyle = HAND_COLOR[hand.handedness];
        ctx.fillStyle = HAND_COLOR[hand.handedness];
        ctx.lineWidth = isPrimary ? 3 : 1.5;
        ctx.globalAlpha = isPrimary ? 1 : 0.6;

        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.moveTo(pts[a].x, pts[a].y);
          ctx.lineTo(pts[b].x, pts[b].y);
        }
        ctx.stroke();

        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, isPrimary ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();
        }

        if (isPrimary && frame.fist) {
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pts[9].x, pts[9].y, 18 + Math.min(frame.speed, 10) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = HAND_COLOR[hand.handedness];
        }

        ctx.globalAlpha = 1;
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillText(`${hand.handedness} ${(hand.score * 100).toFixed(0)}%`, pts[0].x + 8, pts[0].y + 16);
      });

      // 커서: 회색 점 = 필터 전, 흰 링 = 필터 후 (둘의 차이로 필터 튜닝)
      if (frame.cursor.visible) {
        const { raw, filtered } = frame.cursor;
        ctx.fillStyle = "rgba(180,180,180,0.8)";
        ctx.beginPath();
        ctx.arc(raw.x, raw.y, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(filtered.x, filtered.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 집기 지점: 작은 링, 잡은 상태면 채운 원
      if (frame.pinch.visible) {
        const { point, held } = frame.pinch;
        ctx.strokeStyle = "#fff";
        ctx.fillStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
        if (held) ctx.fill();
        else ctx.stroke();
      }
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className={styles.overlay} />;
}
