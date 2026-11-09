"use client";

import { useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { percentileBand, type ZoomCounts, type ZoomFrame, type ZoomRecord } from "@/lib/gesture/zoom";
import { useStatus } from "@/lib/status-store";
import { requestZoomReset } from "@/lib/zoom-reset";
import styles from "./two-hand-zoom.module.css";

const HAND_LABEL: Record<Hand, string> = { Left: "왼손", Right: "오른손" };

/** 손 하나의 표시 상태. 집게 유예 중(손은 안 보여도 held)에도 "놓침"을 먼저 보여 준다 */
type HandState = "open" | "pinched" | "lost";
const STATE_LABEL: Record<HandState, string> = { open: "편 손", pinched: "집게", lost: "놓침" };

const HINT = {
  grabbing: "벌리면 커지고 모으면 작아집니다",
  lost: "손을 놓쳤어요 · 배율은 그대로",
  idle: "두 손을 집게로 잡고 벌리세요",
} as const;

/** 손 인식 상태: 아래쪽 안내 문구에 쓴다 (002 와 같은 문구 + 잡는 중) */
type Seen = "none" | "left" | "right" | "both" | "grabbing" | "duplicate";

const SEEN_MESSAGE: Record<Seen, string> = {
  none: "손이 보이지 않아요",
  left: "오른손이 보이지 않아요",
  right: "왼손이 보이지 않아요",
  both: "두 손 모두 잡혔어요",
  grabbing: "두 손으로 잡는 중",
  duplicate: "두 손이 같은 손으로 잡혔어요. 손을 조금 벌려 보세요",
};

function seenNow(): Seen {
  const { Left, Right, duplicate } = frame.byHand;
  if (duplicate) return "duplicate";
  if (frame.zoom.grabbing) return "grabbing";
  if (Left.visible && Right.visible) return "both";
  if (Left.visible) return "left";
  if (Right.visible) return "right";
  return "none";
}

function hintNow(z: ZoomFrame): string {
  if (z.grabbing) return HINT.grabbing;
  const { Left, Right } = frame.byHand;
  if ((z.byHand.Left.pinched && !Right.visible) || (z.byHand.Right.pinched && !Left.visible)) return HINT.lost;
  return HINT.idle;
}

/** 자에 그리는 기록 요약. 새 기록이 생길 때(counts.total 변화)만 다시 만든다 */
interface Summary {
  total: number;
  counts: ZoomCounts;
  band: [number, number] | null;
  ticks: ZoomRecord[];
}

const emptySummary = (): Summary => ({
  total: 0,
  counts: { drop: 0, duplicate: 0, flicker: 0, total: 0 },
  band: null,
  ticks: [],
});

function summarize(z: ZoomFrame): Summary {
  const ticks = z.records.slice();
  return {
    total: z.counts.total,
    counts: { ...z.counts },
    band: percentileBand(ticks.map((r) => r.distance)),
    ticks,
  };
}

/** 두 손 거리(영상 폭 단위)를 자 위의 위치(%)로. 대각선은 1 을 넘을 수 있어 자른다 */
const pct = (d: number) => (Math.min(Math.max(d, 0), 1) * 100).toFixed(2);

/** 칩이 화면 밖으로 나가지 않도록 손바닥 위치를 가둔다 (002 와 같은 여백) */
const CHIP_MARGIN_X = 96;
const CHIP_MIN_Y = 220;

/** 게이지 눈금: 집게 비율 r 은 아래에서 (1 − r) 높이 */
const GAUGE_TICKS = [
  { ratio: config.pinch.close, label: "잡음 경계", strong: true },
  { ratio: config.pinch.open, label: null, strong: false },
];

/** 007 두 손 확대: 두 손 집게로 거울 영상을 잡아 벌리고, 두 손이 가까울 때 흔들린 거리를 자에 기록한다 */
export default function TwoHandZoom() {
  const stream = useStatus((s) => s.stream);
  const showVideo = useStatus((s) => s.showVideo);
  const [seen, setSeen] = useState<Seen>("none");
  const [summary, setSummary] = useState<Summary>(emptySummary);

  const videoRef = useRef<HTMLVideoElement>(null);
  const scaleRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const linkRef = useRef<SVGLineElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const anchorRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const chipStateRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const sideStateRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const sideFillRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const ratioRefs = useRef<Record<Hand, HTMLParagraphElement | null>>({ Left: null, Right: null });

  // 공용 틀이 연 카메라 스트림을 이 화면의 <video> 에도 붙인다. 확대는 이 요소에만 건다
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) video.play().catch(() => {});
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  // 배율·칩 위치·게이지·삼각형은 매 프레임 DOM 을 직접 고친다. 안내 문구와 기록 요약만 바뀔 때 React 로 넘긴다
  useEffect(() => {
    let raf = 0;
    let shownSeen: Seen = "none";
    let shownScale = -1;
    let shownScaleText = "";
    let shownHint = "";
    let shownTotal = -1;
    const everSeen: Record<Hand, boolean> = { Left: false, Right: false };
    const shownState: Record<Hand, HandState | null> = { Left: null, Right: null };
    const shownSide: Record<Hand, string> = { Left: "", Right: "" };
    const pos: Record<Hand, Vec2> = { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const z = frame.zoom;
      const vw = window.innerWidth;

      if (z.scale !== shownScale) {
        shownScale = z.scale;
        const video = videoRef.current;
        if (video) video.style.transform = `scaleX(-1) scale(${z.scale.toFixed(3)})`;
      }
      const scaleText = `${z.scale.toFixed(1)}×`;
      if (scaleText !== shownScaleText) {
        shownScaleText = scaleText;
        if (scaleRef.current) scaleRef.current.textContent = scaleText;
      }
      const hint = hintNow(z);
      if (hint !== shownHint) {
        shownHint = hint;
        if (hintRef.current) hintRef.current.textContent = hint;
      }

      for (const hand of HANDS) {
        const m = frame.byHand[hand];
        const h = z.byHand[hand];
        const x = Math.min(Math.max(m.screen.x, CHIP_MARGIN_X), vw - CHIP_MARGIN_X);
        const y = Math.max(m.screen.y, CHIP_MIN_Y);
        pos[hand] = { x, y };
        if (m.visible) everSeen[hand] = true;

        const state: HandState = !m.visible ? "lost" : h.pinched ? "pinched" : "open";
        const anchor = anchorRefs.current[hand];
        if (anchor) {
          anchor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          anchor.toggleAttribute("data-visible", everSeen[hand]);
        }
        if (state !== shownState[hand]) {
          shownState[hand] = state;
          if (anchor) anchor.dataset.state = state;
          const chipState = chipStateRefs.current[hand];
          if (chipState) chipState.textContent = STATE_LABEL[state];
        }
        const sideText = state === "pinched" && z.grabbing ? "집게 · 잡음" : STATE_LABEL[state];
        if (sideText !== shownSide[hand]) {
          shownSide[hand] = sideText;
          const sideState = sideStateRefs.current[hand];
          if (sideState) {
            sideState.textContent = sideText;
            sideState.dataset.state = state;
          }
        }

        const fill = h.ratio === null ? 0 : Math.min(Math.max(1 - h.ratio, 0), 1);
        const sideFill = sideFillRefs.current[hand];
        if (sideFill) sideFill.style.clipPath = `inset(${((1 - fill) * 100).toFixed(2)}% 0 0 0)`;
        const ratio = ratioRefs.current[hand];
        if (ratio) ratio.textContent = h.ratio === null ? "-" : h.ratio.toFixed(2);
      }

      const link = linkRef.current;
      if (link) {
        if (z.grabbing) {
          link.setAttribute("x1", pos.Left.x.toFixed(1));
          link.setAttribute("y1", pos.Left.y.toFixed(1));
          link.setAttribute("x2", pos.Right.x.toFixed(1));
          link.setAttribute("y2", pos.Right.y.toFixed(1));
        }
        link.style.visibility = z.grabbing ? "visible" : "hidden";
      }

      const marker = markerRef.current;
      if (marker) {
        if (z.distance !== null) marker.style.left = `${pct(z.distance)}%`;
        marker.style.visibility = z.distance === null ? "hidden" : "visible";
      }

      if (z.counts.total !== shownTotal) {
        shownTotal = z.counts.total;
        setSummary(summarize(z));
      }
      const next = seenNow();
      if (next !== shownSeen) {
        shownSeen = next;
        setSeen(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // 초기화는 파이프라인이 다음 프레임에 처리한다. 화면의 요약은 기다리지 않고 바로 비운다
  const reset = () => {
    requestZoomReset();
    setSummary(emptySummary());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (shortcutKey(e) === "r") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const bandLabel = summary.band
    ? `흔들린 구간 ${Math.round(summary.band[0] * 100)}–${Math.round(summary.band[1] * 100)}%`
    : "-";

  return (
    <div className={styles.root}>
      <video ref={videoRef} className={styles.zoomVideo} style={{ opacity: showVideo ? 1 : 0 }} playsInline muted autoPlay />
      <div className={styles.shade} aria-hidden="true" />

      <div className={styles.scaleBox} aria-live="off">
        <div ref={scaleRef} className={styles.scale}>
          1.0×
        </div>
        <p ref={hintRef} className={styles.hint}>
          {HINT.idle}
        </p>
      </div>

      <svg className={styles.link} aria-hidden="true">
        <line ref={linkRef} />
      </svg>

      {/* 좌우 측정기: 거울 화면이라 왼손이 화면 왼쪽에 보인다 */}
      {HANDS.map((hand) => (
        <section key={hand} className={styles.side} data-hand={hand} aria-label={`${HAND_LABEL[hand]} 집게 측정기`}>
          <div className={styles.gauge} aria-hidden="true">
            <div className={styles.track}>
              <div
                ref={(el) => {
                  sideFillRefs.current[hand] = el;
                }}
                className={styles.fill}
              />
              {GAUGE_TICKS.map((t) => (
                <div
                  key={t.ratio}
                  className={styles.gaugeTick}
                  data-strong={t.strong || undefined}
                  style={{ bottom: `${(1 - t.ratio) * 100}%` }}
                >
                  {t.label && <span className={styles.tickLabel}>{t.label}</span>}
                </div>
              ))}
            </div>
          </div>

          <div className={styles.readout}>
            <p className={styles.sideHead}>
              <span className={styles.sideName}>{HAND_LABEL[hand]}</span>
              <span
                ref={(el) => {
                  sideStateRefs.current[hand] = el;
                }}
                className={styles.sideState}
                data-state="lost"
              >
                {STATE_LABEL.lost}
              </span>
            </p>
            <p
              ref={(el) => {
                ratioRefs.current[hand] = el;
              }}
              className={styles.ratio}
            >
              -
            </p>
            <p className={styles.ratioLabel}>집게 비율</p>
          </div>
        </section>
      ))}

      {HANDS.map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            anchorRefs.current[hand] = el;
          }}
          className={styles.anchor}
          data-state="lost"
          aria-hidden="true"
        >
          <span className={styles.ring} />
          <div className={styles.chip}>
            <span className={styles.chipName}>{HAND_LABEL[hand]}</span>
            <span
              ref={(el) => {
                chipStateRefs.current[hand] = el;
              }}
              className={styles.chipState}
            >
              {STATE_LABEL.lost}
            </span>
          </div>
        </div>
      ))}

      <footer className={styles.panel}>
        <div className={styles.seenRow}>
          <p className={styles.seen} data-seen={seen} aria-live="polite">
            {SEEN_MESSAGE[seen]}
          </p>
          <button type="button" className={styles.reset} onClick={reset}>
            <kbd>R</kbd> 기록 지우기
          </button>
        </div>

        <div className={styles.panelBody}>
          <div className={styles.ruler} aria-label="두 손 거리 자">
            <div className={styles.rulerHead}>
              <span className={styles.rulerTitle}>두 손 거리</span>
              <span className={styles.bandLabel}>{bandLabel}</span>
            </div>
            <div className={styles.rulerTrack}>
              {summary.band && (
                <div
                  className={styles.band}
                  style={{ left: `${pct(summary.band[0])}%`, width: `${pct(summary.band[1] - summary.band[0])}%` }}
                />
              )}
              {summary.ticks.map((r, i) => (
                <div key={`${r.t}-${i}`} className={styles.tick} data-kind={r.kind} style={{ left: `${pct(r.distance)}%` }} />
              ))}
              <div ref={markerRef} className={styles.marker} />
            </div>
            <div className={styles.rulerEnds} aria-hidden="true">
              <span>붙음</span>
              <span>영상 폭</span>
            </div>
          </div>

          <dl className={styles.stats}>
            <div className={styles.stat}>
              <dt className={styles.statLabel}>끊김</dt>
              <dd className={styles.statValue}>{summary.counts.drop}</dd>
            </div>
            <div className={styles.stat}>
              <dt className={styles.statLabel}>같은 손</dt>
              <dd className={styles.statValue}>{summary.counts.duplicate}</dd>
            </div>
            <div className={styles.stat}>
              <dt className={styles.statLabel}>집게 깜빡임</dt>
              <dd className={styles.statValue}>{summary.counts.flicker}</dd>
            </div>
          </dl>
        </div>
      </footer>
    </div>
  );
}
