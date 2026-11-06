"use client";

import { useEffect, useRef, useState } from "react";
import { frame } from "@/lib/frame";
import { EFFECTIVE_MASS_KG, IMPACT_TIME_S, RANK_THRESHOLDS_N, type PunchEvent, type PunchRank } from "@/lib/gesture/punch";
import { onPunch } from "@/lib/punch-events";
import styles from "./punch-meter.module.css";

const GAUGE_MAX_MS = 10;
const HISTORY_SIZE = 8;
const BAR_MAX_N = 2600;

const RANK_LABEL: Record<PunchRank, string> = {
  WEAK: "가벼움",
  GOOD: "묵직함",
  GREAT: "강력함",
  CRITICAL: "치명타",
};

/** 등급 경계 파워에 해당하는 손 속도 (게이지 눈금) */
const TICKS = (["GOOD", "GREAT", "CRITICAL"] as const).map((rank) => ({
  rank,
  speed: (RANK_THRESHOLDS_N[rank] * IMPACT_TIME_S) / EFFECTIVE_MASS_KG,
}));

const fmt = new Intl.NumberFormat("ko-KR");

type HandState = "none" | "open" | "fist";

const HAND_MESSAGE: Record<HandState, string> = {
  none: "손이 보이지 않아요",
  open: "주먹을 쥐면 측정을 시작해요",
  fist: "주먹을 쥐었어요. 휘둘러 보세요",
};

/** 002 펀치 측정기: 실시간 손 속도와 마지막 펀치의 타격력·등급, 최근 기록 */
export default function PunchMeter() {
  const [history, setHistory] = useState<PunchEvent[]>([]);
  const [best, setBest] = useState<PunchEvent | null>(null);
  const [hand, setHand] = useState<HandState>("none");
  const fillRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const last = history[0] ?? null;

  useEffect(
    () =>
      onPunch((p) => {
        setHistory((h) => [p, ...h].slice(0, HISTORY_SIZE));
        setBest((b) => (!b || p.power > b.power ? p : b));
      }),
    [],
  );

  // 속도 게이지는 매 프레임 DOM 을 직접 고친다. 손 상태는 바뀔 때만 React 로 넘긴다.
  useEffect(() => {
    let raf = 0;
    let shown: HandState = "none";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const k = Math.min(frame.speed / GAUGE_MAX_MS, 1);
      if (fillRef.current) {
        fillRef.current.style.clipPath = `inset(${((1 - k) * 100).toFixed(2)}% 0 0 0)`;
        fillRef.current.toggleAttribute("data-swing", frame.swinging);
      }
      if (speedRef.current) speedRef.current.textContent = frame.speed.toFixed(1);
      const next: HandState = frame.primaryIndex === -1 ? "none" : frame.fist ? "fist" : "open";
      if (next !== shown) {
        shown = next;
        setHand(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const reset = () => {
    setHistory([]);
    setBest(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "r" || e.key === "R") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={styles.root}>
      {last && <PunchTrail key={last.t} punch={last} />}

      <div className={styles.main}>
        <div className={styles.gauge} aria-hidden="true">
          <div className={styles.track}>
            <div ref={fillRef} className={styles.fill} />
            {TICKS.map((t) => (
              <div key={t.rank} className={styles.tick} style={{ bottom: `${(t.speed / GAUGE_MAX_MS) * 100}%` }}>
                <span>{RANK_LABEL[t.rank]}</span>
              </div>
            ))}
          </div>
          <p className={styles.speed}>
            <span ref={speedRef}>0.0</span>
            <small>m/s</small>
          </p>
        </div>

        <div className={styles.readout} aria-live="polite">
          <p className={styles.handState} data-hand={hand}>
            {HAND_MESSAGE[hand]}
          </p>

          {last ? (
            <div key={last.t} className={styles.result} data-rank={last.rank}>
              <p className={styles.power}>
                {fmt.format(last.power)}
                <span className={styles.unit}>N</span>
              </p>
              <p className={styles.detail}>
                <span className={styles.rank}>{RANK_LABEL[last.rank]}</span>
                <span>{last.kmh.toFixed(0)} km/h</span>
                <span>{last.peakSpeed.toFixed(1)} m/s</span>
                {last.lostTracking && <span className={styles.flag}>추적이 끊겨 보정함</span>}
              </p>
            </div>
          ) : (
            <p className={styles.empty}>아직 측정한 펀치가 없어요</p>
          )}
        </div>
      </div>

      <footer className={styles.log}>
        <div className={styles.history}>
          <p className={styles.logLabel}>최근 {HISTORY_SIZE}회</p>
          <ol className={styles.bars}>
            {Array.from({ length: HISTORY_SIZE }, (_, i) => {
              const p = history[HISTORY_SIZE - 1 - i];
              return (
                <li key={i} className={styles.bar} data-rank={p?.rank} title={p ? `${fmt.format(p.power)} N` : undefined}>
                  <span style={{ height: p ? `${Math.min(p.power / BAR_MAX_N, 1) * 100}%` : 0 }} />
                </li>
              );
            })}
          </ol>
        </div>
        <div className={styles.best}>
          <p className={styles.logLabel}>최고 기록</p>
          <p className={styles.bestValue}>{best ? `${fmt.format(best.power)} N` : "-"}</p>
        </div>
        <button type="button" className={styles.reset} onClick={reset} disabled={history.length === 0}>
          <kbd>R</kbd> 기록 지우기
        </button>
      </footer>
    </div>
  );
}

/** 마지막 펀치가 지나간 궤적. 잠깐 보였다가 사라진다. */
function PunchTrail({ punch }: { punch: PunchEvent }) {
  if (punch.path.length < 2) return null;
  const points = punch.path.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const end = punch.path[punch.path.length - 1];
  return (
    <svg className={styles.trail} data-rank={punch.rank} aria-hidden="true">
      <polyline points={points} />
      <circle cx={end.x} cy={end.y} r={14} />
    </svg>
  );
}
