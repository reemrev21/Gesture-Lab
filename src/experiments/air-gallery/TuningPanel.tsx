import { useState } from "react";
import type { Hand } from "@/lib/gesture/two-hand";
import styles from "./air-gallery.module.css";
import type { GallerySettings } from "./settings";

/** 비율 막대가 보여 주는 범위 (0 ~ RATIO_MAX) */
export const RATIO_MAX = 1.2;

interface Row {
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  get: (s: GallerySettings) => number;
  set: (s: GallerySettings, v: number) => GallerySettings;
}

const pinch = (k: keyof GallerySettings["pinch"]) => ({
  get: (s: GallerySettings) => s.pinch[k] ?? s.pinch.frames,
  set: (s: GallerySettings, v: number) => ({ ...s, pinch: { ...s.pinch, [k]: v } }),
});
const filter = (k: keyof GallerySettings["filter"]) => ({
  get: (s: GallerySettings) => s.filter[k],
  set: (s: GallerySettings, v: number) => ({ ...s, filter: { ...s.filter, [k]: v } }),
});
const top = (
  k: "tapMaxMs" | "tapSlop" | "panGain" | "frictionMs" | "zoomGain" | "panelDwellMs" | "pullCloseDistance" | "pullCloseSpeed",
) => ({
  get: (s: GallerySettings) => s[k],
  set: (s: GallerySettings, v: number) => ({ ...s, [k]: v }),
});

/** 설계 5.7 표 순서 */
const ROWS: Row[] = [
  { label: "집게 닫힘", min: 0.1, max: 0.8, step: 0.01, ...pinch("close") },
  { label: "집게 열림", min: 0.2, max: 1.1, step: 0.01, ...pinch("open") },
  { label: "잡기 연속 프레임", min: 1, max: 6, step: 1, ...pinch("frames") },
  { label: "놓기 연속 프레임", min: 1, max: 8, step: 1, ...pinch("releaseFrames") },
  { label: "손 놓침 유지", min: 0, max: 2000, step: 50, unit: "ms", ...pinch("graceMs") },
  { label: "탭 최대 시간", min: 100, max: 1000, step: 10, unit: "ms", ...top("tapMaxMs") },
  { label: "탭 이동 허용치 (손바닥 비율)", min: 0.05, max: 1, step: 0.01, ...top("tapSlop") },
  { label: "끌기 배율", min: 0.5, max: 3, step: 0.1, ...top("panGain") },
  { label: "관성 감속", min: 50, max: 1000, step: 25, unit: "ms", ...top("frictionMs") },
  { label: "줌 감도", min: 0.5, max: 3, step: 0.1, ...top("zoomGain") },
  { label: "필터 minCutoff", min: 0.1, max: 5, step: 0.1, ...filter("minCutoff") },
  { label: "필터 beta", min: 0, max: 0.05, step: 0.001, ...filter("beta") },
  { label: "패널 밝아짐 대기", min: 0, max: 1000, step: 50, unit: "ms", ...top("panelDwellMs") },
  { label: "끌어 닫기 거리 (화면 높이 비율)", min: 0.1, max: 0.6, step: 0.01, ...top("pullCloseDistance") },
  { label: "던져 닫기 속도", min: 200, max: 2000, step: 50, unit: "px/s", ...top("pullCloseSpeed") },
];

const HANDS_SHOWN: { hand: Hand; label: string }[] = [
  { hand: "Left", label: "왼손" },
  { hand: "Right", label: "오른손" },
];

function fmt(v: number, step: number): string {
  const digits = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  return v.toFixed(digits);
}

/**
 * 감도 조절판 (T). 마우스로 다룬다. 바꾸면 onChange 로 바로 넘긴다 (적용·저장은 부모가 한다).
 * 손별 집게 비율 막대의 채움은 rAF 루프가 barRef 로 받은 요소에 직접 쓴다.
 */
export function TuningPanel({
  settings,
  onChange,
  onReset,
  barRef,
}: {
  settings: GallerySettings;
  onChange: (s: GallerySettings) => void;
  onReset: () => void;
  barRef: (hand: Hand, el: HTMLDivElement | null) => void;
}) {
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const pct = (v: number) => `${Math.min(100, (v / RATIO_MAX) * 100)}%`;

  const copy = () => {
    const text = JSON.stringify(settings, null, 2);
    const done = (ok: boolean) => {
      setCopied(ok ? "ok" : "fail");
      setTimeout(() => setCopied(""), 1500);
    };
    try {
      void navigator.clipboard.writeText(text).then(
        () => done(true),
        () => done(false),
      );
    } catch {
      done(false);
    }
  };

  return (
    <div className={styles.tuning} aria-label="허공 미술관 감도 조절판">
      <p className={styles.tuningHead}>
        감도 조절 <small>T 로 닫기</small>
      </p>
      {HANDS_SHOWN.map(({ hand, label }) => (
        <div key={hand}>
          <div className={styles.barLabel}>
            <span>{label} 집게 비율</span>
            <span>
              닫힘 {settings.pinch.close.toFixed(2)} · 열림 {settings.pinch.open.toFixed(2)}
            </span>
          </div>
          <div ref={(el) => barRef(hand, el)} className={styles.bar} data-off="">
            <div className={styles.barFill} />
            <span className={styles.tick} data-kind="close" style={{ left: pct(settings.pinch.close) }} />
            <span className={styles.tick} data-kind="open" style={{ left: pct(settings.pinch.open) }} />
          </div>
        </div>
      ))}
      {ROWS.map((row) => {
        const v = row.get(settings);
        return (
          <label key={row.label} className={styles.row}>
            <span>{row.label}</span>
            <output>
              {fmt(v, row.step)}
              {row.unit ?? ""}
            </output>
            <input
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={v}
              onChange={(e) => onChange(row.set(settings, Number(e.currentTarget.value)))}
            />
          </label>
        );
      })}
      <div className={styles.buttons}>
        <button type="button" onClick={onReset}>
          기본값으로
        </button>
        <button type="button" onClick={copy}>
          {copied === "ok" ? "복사했어요" : copied === "fail" ? "복사 못 했어요" : "값 복사"}
        </button>
      </div>
    </div>
  );
}
