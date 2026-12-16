import { useState } from "react";
import type { Hand } from "@/lib/gesture/two-hand";
import { defineText } from "@/lib/i18n";
import { useText } from "@/lib/i18n/react";
import styles from "./air-gallery.module.css";
import type { GallerySettings } from "./settings";

/** 비율 막대가 보여 주는 범위 (0 ~ RATIO_MAX) */
export const RATIO_MAX = 1.2;

type RowKey =
  | "pinchClose"
  | "pinchOpen"
  | "grabFrames"
  | "releaseFrames"
  | "grace"
  | "tapMax"
  | "tapSlop"
  | "panGain"
  | "friction"
  | "zoomGain"
  | "minCutoff"
  | "beta"
  | "panelDwell"
  | "pullDistance"
  | "pullSpeed";

interface Row {
  key: RowKey;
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
  { key: "pinchClose", min: 0.1, max: 0.8, step: 0.01, ...pinch("close") },
  { key: "pinchOpen", min: 0.2, max: 1.1, step: 0.01, ...pinch("open") },
  { key: "grabFrames", min: 1, max: 6, step: 1, ...pinch("frames") },
  { key: "releaseFrames", min: 1, max: 8, step: 1, ...pinch("releaseFrames") },
  { key: "grace", min: 0, max: 2000, step: 50, unit: "ms", ...pinch("graceMs") },
  { key: "tapMax", min: 100, max: 1000, step: 10, unit: "ms", ...top("tapMaxMs") },
  { key: "tapSlop", min: 0.05, max: 1, step: 0.01, ...top("tapSlop") },
  { key: "panGain", min: 0.5, max: 3, step: 0.1, ...top("panGain") },
  { key: "friction", min: 50, max: 1000, step: 25, unit: "ms", ...top("frictionMs") },
  { key: "zoomGain", min: 0.5, max: 3, step: 0.1, ...top("zoomGain") },
  { key: "minCutoff", min: 0.1, max: 5, step: 0.1, ...filter("minCutoff") },
  { key: "beta", min: 0, max: 0.05, step: 0.001, ...filter("beta") },
  { key: "panelDwell", min: 0, max: 1000, step: 50, unit: "ms", ...top("panelDwellMs") },
  { key: "pullDistance", min: 0.1, max: 0.6, step: 0.01, ...top("pullCloseDistance") },
  { key: "pullSpeed", min: 200, max: 2000, step: 50, unit: "px/s", ...top("pullCloseSpeed") },
];

const HANDS_SHOWN: Hand[] = ["Left", "Right"];

const TEXT = defineText({
  ko: {
    panelLabel: "허공 미술관 감도 조절판",
    head: "감도 조절",
    closeHint: "T 로 닫기",
    hands: { Left: "왼손", Right: "오른손" } as Record<Hand, string>,
    pinchRatio: (hand: string) => `${hand} 집게 비율`,
    closeOpen: (close: string, open: string) => `닫힘 ${close} · 열림 ${open}`,
    rows: {
      pinchClose: "집게 닫힘",
      pinchOpen: "집게 열림",
      grabFrames: "잡기 연속 프레임",
      releaseFrames: "놓기 연속 프레임",
      grace: "손 놓침 유지",
      tapMax: "탭 최대 시간",
      tapSlop: "탭 이동 허용치 (손바닥 비율)",
      panGain: "끌기 배율",
      friction: "관성 감속",
      zoomGain: "줌 감도",
      minCutoff: "필터 minCutoff",
      beta: "필터 beta",
      panelDwell: "패널 밝아짐 대기",
      pullDistance: "끌어 닫기 거리 (화면 높이 비율)",
      pullSpeed: "던져 닫기 속도",
    } as Record<RowKey, string>,
    reset: "기본값으로",
    copied: "복사했어요",
    copyFailed: "복사 못 했어요",
    copy: "값 복사",
  },
  en: {
    panelLabel: "Air Gallery sensitivity panel",
    head: "Sensitivity",
    closeHint: "T to close",
    hands: { Left: "Left hand", Right: "Right hand" },
    pinchRatio: (hand: string) => `${hand} pinch ratio`,
    closeOpen: (close: string, open: string) => `close ${close} · open ${open}`,
    rows: {
      pinchClose: "Pinch close",
      pinchOpen: "Pinch open",
      grabFrames: "Frames to grab",
      releaseFrames: "Frames to release",
      grace: "Lost-hand grace",
      tapMax: "Max tap time",
      tapSlop: "Tap move tolerance (palm ratio)",
      panGain: "Drag gain",
      friction: "Inertia friction",
      zoomGain: "Zoom sensitivity",
      minCutoff: "Filter minCutoff",
      beta: "Filter beta",
      panelDwell: "Panel brighten delay",
      pullDistance: "Pull-to-close distance (screen height ratio)",
      pullSpeed: "Fling-to-close speed",
    },
    reset: "Reset to defaults",
    copied: "Copied",
    copyFailed: "Couldn't copy",
    copy: "Copy values",
  },
});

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
  const t = useText(TEXT);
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
    <div className={styles.tuning} aria-label={t.panelLabel}>
      <p className={styles.tuningHead}>
        {t.head} <small>{t.closeHint}</small>
      </p>
      {HANDS_SHOWN.map((hand) => (
        <div key={hand}>
          <div className={styles.barLabel}>
            <span>{t.pinchRatio(t.hands[hand])}</span>
            <span>{t.closeOpen(settings.pinch.close.toFixed(2), settings.pinch.open.toFixed(2))}</span>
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
          <label key={row.key} className={styles.row}>
            <span>{t.rows[row.key]}</span>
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
          {t.reset}
        </button>
        <button type="button" onClick={copy}>
          {copied === "ok" ? t.copied : copied === "fail" ? t.copyFailed : t.copy}
        </button>
      </div>
    </div>
  );
}
