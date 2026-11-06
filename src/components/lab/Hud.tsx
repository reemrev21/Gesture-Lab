"use client";

import { useEffect, useState } from "react";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { useStatus } from "@/lib/status-store";
import styles from "./lab.module.css";

interface Stats {
  detectFps: number;
  detectMs: number;
  hands: string;
  pinch: number | null;
  fist: boolean;
  speed: number;
}

const POLL_MS = 250;

/** frame 을 주기적으로 읽어 성능 지표를 표시한다. (매 프레임 리렌더 방지) */
export function Hud() {
  const delegate = useStatus((s) => s.delegate);
  const [stats, setStats] = useState<Stats>({
    detectFps: 0,
    detectMs: 0,
    hands: "-",
    pinch: null,
    fist: false,
    speed: 0,
  });

  useEffect(() => {
    let lastCount = frame.detectCount;
    let lastTotal = frame.detectMsTotal;
    let lastTime = performance.now();

    const id = setInterval(() => {
      const now = performance.now();
      const count = frame.detectCount - lastCount;
      // 구간 내 모든 인식의 평균 (마지막 1회만 보면 스파이크에 크게 흔들림)
      const msAvg = count > 0 ? (frame.detectMsTotal - lastTotal) / count : 0;
      const fps = (count * 1000) / (now - lastTime);
      lastCount = frame.detectCount;
      lastTotal = frame.detectMsTotal;
      lastTime = now;

      setStats({
        detectFps: fps,
        detectMs: msAvg,
        hands: frame.hands.length ? frame.hands.map((h) => h.handedness[0]).join(" ") : "-",
        pinch: frame.pinchRatio,
        fist: frame.fist,
        speed: frame.speed,
      });
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const pinching = stats.pinch !== null && stats.pinch < config.pinchPreviewThreshold;

  return (
    <div className={styles.hud}>
      <Row label="연산 장치" value={delegate ?? "-"} />
      <Row label="인식 fps" value={stats.detectFps.toFixed(0)} />
      <Row label="인식 시간" value={`${stats.detectMs.toFixed(1)} ms`} warn={stats.detectMs > 16} />
      <Row label="손" value={stats.hands} />
      <Row
        label="집게 비율"
        value={stats.pinch === null ? "-" : `${stats.pinch.toFixed(2)}${pinching ? " ●" : ""}`}
      />
      <Row label="주먹" value={stats.fist ? "쥠" : "-"} />
      <Row label="손 속도" value={`${stats.speed.toFixed(1)} m/s`} />
    </div>
  );
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={styles.hudRow}>
      <span>{label}</span>
      <span className={warn ? styles.warn : undefined}>{value}</span>
    </div>
  );
}
