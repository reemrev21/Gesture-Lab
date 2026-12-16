"use client";

import { useEffect, useRef, useState } from "react";
import { FINGERTIPS, HAND_CONNECTIONS, POSES, POSE_LABEL, POSE_VIEWBOX, lerpPose, type PoseName } from "@/lib/archive/poses";
import type { Vec2 } from "@/lib/gesture/types";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./archive.module.css";

const TEXT = defineText({
  ko: { figure: "손 관절 21개를 이은 뼈대 그림", note: "관절 21개의 위치로 손 모양을 읽습니다" },
  en: { figure: "A hand skeleton joining its 21 landmarks", note: "The hand shape is read from the positions of 21 joints" },
});

const SEQUENCE: PoseName[] = ["open", "pinch", "open", "fist", "point"];
const HOLD_MS = 1500;
const MOVE_MS = 650;
const TIPS = new Set<number>(FINGERTIPS);

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

/**
 * 손 뼈대가 펼친 손 → 집게 → 주먹 → 가리키기로 바뀌는 히어로 그림.
 * 매 프레임 React 를 거치지 않고 SVG 속성을 직접 바꾼다. 동작 줄이기 설정이면 멈춰 있다.
 */
export function HeroHand() {
  const lineRefs = useRef<(SVGLineElement | null)[]>([]);
  const jointRefs = useRef<(SVGCircleElement | null)[]>([]);
  const contactRef = useRef<SVGCircleElement>(null);
  const [pose, setPose] = useState<PoseName>("open");
  const locale = useLocale();
  const t = TEXT[locale];

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const step = HOLD_MS + MOVE_MS;
    const total = step * SEQUENCE.length;
    const t0 = performance.now();
    let shown: PoseName = "open";
    let raf = 0;

    const apply = (pts: Vec2[]) => {
      HAND_CONNECTIONS.forEach(([a, b], i) => {
        const el = lineRefs.current[i];
        if (!el) return;
        el.setAttribute("x1", String(pts[a].x));
        el.setAttribute("y1", String(pts[a].y));
        el.setAttribute("x2", String(pts[b].x));
        el.setAttribute("y2", String(pts[b].y));
      });
      pts.forEach((p, i) => {
        const el = jointRefs.current[i];
        if (!el) return;
        el.setAttribute("cx", String(p.x));
        el.setAttribute("cy", String(p.y));
      });
      // 엄지와 검지 끝이 닿는 순간만 고리로 표시 (인식이 일어나는 지점)
      const contact = contactRef.current;
      if (contact) {
        const d = Math.hypot(pts[4].x - pts[8].x, pts[4].y - pts[8].y);
        contact.setAttribute("cx", String((pts[4].x + pts[8].x) / 2));
        contact.setAttribute("cy", String((pts[4].y + pts[8].y) / 2));
        contact.style.opacity = String(Math.max(0, Math.min(1, (8 - d) / 5)));
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // rAF 타임스탬프는 프레임 시작 시각이라 effect 시점의 performance.now() 보다 앞설 수 있다
      const t = Math.max(0, now - t0) % total;
      const i = Math.floor(t / step);
      const local = t - i * step;
      const from = SEQUENCE[i];
      const to = SEQUENCE[(i + 1) % SEQUENCE.length];
      const k = local < HOLD_MS ? 0 : easeInOut((local - HOLD_MS) / MOVE_MS);
      apply(lerpPose(POSES[from], POSES[to], k));

      const current = k < 0.5 ? from : to;
      if (current !== shown) {
        shown = current;
        setPose(current);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const pts = POSES.open;
  const { width, height } = POSE_VIEWBOX;

  return (
    <figure className={styles.heroFigure}>
      <svg className={styles.heroSvg} viewBox={`-6 4 ${width + 12} ${height}`} role="img" aria-label={t.figure}>
        <defs>
          {/* 노출된 선처럼 주변이 살짝 번지게 */}
          <filter id="exposure" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g filter="url(#exposure)" fill="none" stroke="var(--line)" strokeLinecap="round">
          {HAND_CONNECTIONS.map(([a, b], i) => (
            <line
              key={`${a}-${b}`}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              x1={pts[a].x}
              y1={pts[a].y}
              x2={pts[b].x}
              y2={pts[b].y}
              strokeWidth={0.8}
            />
          ))}
          {pts.map((p, i) => (
            <circle
              key={i}
              ref={(el) => {
                jointRefs.current[i] = el;
              }}
              cx={p.x}
              cy={p.y}
              r={TIPS.has(i) ? 1.7 : 1.2}
              fill={TIPS.has(i) ? "var(--line)" : "var(--ink)"}
              strokeWidth={0.6}
            />
          ))}
        </g>
        <circle ref={contactRef} r={3.2} fill="none" stroke="var(--signal)" strokeWidth={0.8} style={{ opacity: 0 }} />
      </svg>
      <figcaption className={styles.heroCaption}>
        <span className={styles.heroPose}>{POSE_LABEL[locale][pose]}</span>
        <span className={styles.heroPoseNote}>{t.note}</span>
      </figcaption>
    </figure>
  );
}
