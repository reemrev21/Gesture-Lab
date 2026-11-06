"use client";

import { useEffect, useState } from "react";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { DEFAULT_FIST_OPTIONS, type FistAnalysis } from "@/lib/gesture/fist";
import { useStatus } from "@/lib/status-store";
import styles from "./lab.module.css";
import { formatRejection } from "./rejection-label";

interface Stats {
  detectFps: number;
  detectMs: number;
  hands: string;
  pinch: number | null;
  fist: boolean;
  fistScore: number;
  /** 손가락별 접힘 (검·중·약·새) + 엄지, 손이 없으면 null */
  fingers: string | null;
  speed: number;
  rejection: string | null;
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
    fistScore: 0,
    fingers: null,
    speed: 0,
    rejection: null,
  });

  useEffect(() => {
    let lastCount = frame.detectCount;
    let lastTotal = frame.detectMsTotal;
    let lastTime = performance.now();
    // 거부 시각 t 는 카메라 캡처 시계라 벽시계와 비교할 수 없다. 새 거부를 처음 본 시각으로 나이를 잰다.
    // 화면을 열기 전의 거부는 보여 주지 않는다.
    let seen = { t: frame.lastRejection?.t ?? Number.NaN, at: Number.NEGATIVE_INFINITY };

    const id = setInterval(() => {
      const now = performance.now();
      const count = frame.detectCount - lastCount;
      // 구간 내 모든 인식의 평균 (마지막 1회만 보면 스파이크에 크게 흔들림)
      const msAvg = count > 0 ? (frame.detectMsTotal - lastTotal) / count : 0;
      const fps = (count * 1000) / (now - lastTime);
      lastCount = frame.detectCount;
      lastTotal = frame.detectMsTotal;
      lastTime = now;

      const rejection = frame.lastRejection;
      if (rejection && rejection.t !== seen.t) seen = { t: rejection.t, at: now };

      setStats({
        detectFps: fps,
        detectMs: msAvg,
        hands: frame.hands.length ? frame.hands.map((h) => h.handedness[0]).join(" ") : "-",
        pinch: frame.pinchRatio,
        fist: frame.fist,
        fistScore: frame.fistScore,
        fingers: formatFingers(frame.fistAnalysis),
        speed: frame.speed,
        rejection: formatRejection(rejection, (now - seen.at) / 1000),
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
      <Row label="주먹" value={`${stats.fistScore.toFixed(2)}${stats.fist ? " ●" : ""}`} />
      <Row label="손가락" value={stats.fingers ?? "-"} />
      <Row label="손 속도" value={`${stats.speed.toFixed(1)} m/s`} />
      <Row label="무시한 스윙" value={stats.rejection ?? "-"} />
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

/** 접힘 점수를 0~9 한 자리로 줄여서 표시. 예: "9 9 8 3 · 엄지 ↑" */
function formatFingers(a: FistAnalysis | null): string | null {
  if (!a || a.palmSize === 0) return null;
  const d = (v: number) => Math.min(9, Math.floor(v * 10)).toString();
  const { index, middle, ring, pinky } = a.curls;
  return `${d(index)} ${d(middle)} ${d(ring)} ${d(pinky)} · 엄지 ${a.thumbOut >= DEFAULT_FIST_OPTIONS.thumbOutLimit ? "↑" : "-"}`;
}
