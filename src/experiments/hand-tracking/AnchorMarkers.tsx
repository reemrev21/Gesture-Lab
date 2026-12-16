"use client";

import { useEffect, useRef } from "react";
import labStyles from "@/components/lab/lab.module.css";
import { CURSOR_ANCHOR_CHOICES, cursorScreenPoint } from "@/lib/cursor";
import { frame } from "@/lib/frame";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";

/**
 * 주 사용 손의 기준점 후보 세 개를 필터 전 위치에 표시한다. 고른 것만 밝게.
 * 집거나 주먹을 쥘 때 어느 점이 덜 튀는지 나란히 보려는 용도라 뼈대(D)를 켰을 때만 그린다.
 */
export function AnchorMarkers() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const locale = useLocale();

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

      const { showDebug, cursorAnchor } = useStatus.getState();
      const hand = frame.hands[frame.primaryIndex];
      if (!showDebug || !hand || frame.videoSize.width === 0) return;

      ctx.font = "12px system-ui, sans-serif";
      ctx.lineWidth = 1.5;
      for (const { anchor, label } of CURSOR_ANCHOR_CHOICES) {
        const p = cursorScreenPoint(hand.landmarks, anchor, frame.videoSize, { width: vw, height: vh });
        const selected = anchor === cursorAnchor;
        ctx.globalAlpha = selected ? 1 : 0.55;
        ctx.strokeStyle = "#fff";
        ctx.fillStyle = "#fff";
        // 마름모: 뼈대의 둥근 관절 점과 구별되게
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 6);
        ctx.lineTo(p.x + 6, p.y);
        ctx.lineTo(p.x, p.y + 6);
        ctx.lineTo(p.x - 6, p.y);
        ctx.closePath();
        if (selected) ctx.fill();
        else ctx.stroke();
        ctx.fillText(label[locale], p.x + 10, p.y - 8);
      }
      ctx.globalAlpha = 1;
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [locale]);

  return <canvas ref={canvasRef} className={labStyles.overlay} />;
}
