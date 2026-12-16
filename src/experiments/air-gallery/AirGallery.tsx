"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Size } from "@/lib/gesture/types";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import styles from "./air-gallery.module.css";
import { ARTWORKS, type Artwork } from "./artworks";
import { GalleryGestures, formatJudgment, type GestureOutput } from "./gestures";
import { GalleryHands, type HandReadings } from "./hands";
import { itemAt, layoutMasonry } from "./masonry";
import { PanelFocus, openCursorOver } from "./panel-focus";
import { PullToClose } from "./pull-close";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type GallerySettings } from "./settings";
import { SingleView } from "./SingleView";
import { RATIO_MAX, TuningPanel } from "./TuningPanel";
import { PanZoomView, fitScale, type Rect } from "./view";
import { Wall } from "./Wall";

const G = config.gallery;

/** [임시 계측] 첫 탭 실패 조사. 붙은 뒤 첫 접촉 판정까지의 검출 간격·인식 시간·집게 비율을 콘솔에 찍는다. 원인을 찾으면 지운다 */
const TRACE_FIRST_TAP = process.env.NODE_ENV !== "production";

/** 벽의 기둥 수. 처음 한 번 정하고 줌·창 크기로 다시 섞지 않는다 */
const COLUMNS = 6;
/** 벽 단위 기둥 너비·틈. 화면 기둥 너비 = 뷰포트 폭 × 1.25 / 6 이 되도록 기본 배율을 정한다 */
const UNIT_COLUMN = 300;
const UNIT_GAP = 8;
/** 열기·닫기 전환(ms) */
const TRANSITION_MS = 300;
/** 움직임이 멈추고 패널이 다시 또렷해질 때까지(ms) */
const PANEL_WAKE_MS = 1000;
/** 정보 패널이 시작하는 x (뷰포트 폭 비율). CSS .panelWrap 너비 36% 와 맞춘다 */
const PANEL_LEFT = 0.64;
/** V 로 영상을 켰을 때 바탕 불투명도 */
const VIDEO_BACKDROP = 0.75;
/** 아래로 끌어 닫기 진행도 1 일 때 바탕이 이만큼 투명해진다 */
const PULL_FADE = 0.6;
/** 최근 탭 판정 줄 수 */
const JUDGMENT_LINES = 3;

const TEXT = defineText({
  ko: {
    noHand: "손을 보여 주세요",
    open: "집게로 잡아 끌어 보세요",
    judgments: "최근 탭 판정",
  },
  en: {
    noHand: "Show your hand",
    open: "Pinch to grab and drag",
    judgments: "Recent tap judgments",
  },
});

/** 벽돌 배치는 작품 비율로 한 번만 계산한다 */
const LAYOUT = layoutMasonry(
  ARTWORKS.map((a) => ({ width: a.thumbWidth, height: a.thumbHeight })),
  { columns: COLUMNS, columnWidth: UNIT_COLUMN, gap: UNIT_GAP },
);

function viewportNow(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}

function fullRect(vp: Size): Rect {
  return { x: 0, y: 0, width: vp.width, height: vp.height };
}

/** 격자 기본 배율: 기둥 너비가 뷰포트 폭 × 1.25 / 6 */
function gridBase(vp: Size): number {
  return (vp.width * 1.25) / COLUMNS / UNIT_COLUMN;
}

/** 격자 배율 범위: 벽 전체가 보이는 배율 ~ 기본 배율 × gridMaxZoom */
function gridLimits(vp: Size): { base: number; min: number; max: number } {
  const base = gridBase(vp);
  return { base, min: Math.min(base, fitScale(LAYOUT.size, fullRect(vp))), max: base * G.gridMaxZoom };
}

/** 단독 보기에서 그림이 맞춰지는 자리: 화면 왼쪽 64%, 둘레 여백은 화면 폭의 5% */
function singleFit(vp: Size): Rect {
  const pad = vp.width * 0.05;
  return { x: pad, y: pad, width: Math.max(1, vp.width * PANEL_LEFT - pad * 2), height: Math.max(1, vp.height - pad * 2) };
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 단독 보기 하나의 상태. 원본은 열려 있는 동안 하나만 둔다 */
interface Single {
  index: number;
  art: Artwork;
  view: PanZoomView;
  /** 맞춤 배율 (= 단독 보기 배율 1) */
  fit: number;
  /** 디코딩이 끝난 원본. 그 전에는 격자 작은 이미지를 늘려 그린다 */
  full: HTMLImageElement | null;
  loader: HTMLImageElement;
}

interface Transition {
  kind: "open" | "close";
  t0: number;
  /** 시작 자리 (화면 px) */
  from: Rect;
  /** 닫기 시작 때 바탕 불투명도 */
  alpha0: number;
}

/** 013 허공 미술관: 퍼블릭 도메인 명화 20점을 벽에 걸고 집게로 끌고, 두 손으로 확대하고, 탭해서 한 점을 크게 본다 */
export default function AirGallery() {
  const showVideo = useStatus((s) => s.showVideo);
  const locale = useLocale();
  /** rAF 루프가 읽는 언어 (언어를 바꾸면 페이지를 다시 불러오므로 루프를 다시 짓지 않는다) */
  const localeRef = useRef(locale);
  // 조절판 값·열린 작품·조절판 열림은 드물게 바뀌므로 React 상태로 둔다. 손·보기 상태는 rAF 루프 안에만 있다
  const [settings, setSettings] = useState<GallerySettings>(() => loadSettings(storage()));
  const [tuning, setTuning] = useState(false);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const wallRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const imageRefs = useRef<(HTMLImageElement | null)[]>([]);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panelWrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const cursorRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const lineRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLParagraphElement | null>(null);
  const judgmentRef = useRef<HTMLUListElement | null>(null);
  const barRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });

  /** 처음 값과 바뀐 값을 루프에 넘기는 통로 */
  const settingsRef = useRef(settings);
  const applyRef = useRef<((s: GallerySettings) => void) | null>(null);
  /** V 로 영상을 켰을 때 단독 보기 바탕도 반투명하게 */
  const backdropRef = useRef(showVideo ? VIDEO_BACKDROP : 1);

  useEffect(() => {
    backdropRef.current = showVideo ? VIDEO_BACKDROP : 1;
  }, [showVideo]);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    settingsRef.current = settings;
    applyRef.current?.(settings);
  }, [settings]);

  const changeSettings = useCallback((s: GallerySettings) => {
    setSettings(s);
    saveSettings(storage(), s);
  }, []);

  const resetSettings = useCallback(() => {
    const s = { ...DEFAULT_SETTINGS, pinch: { ...DEFAULT_SETTINGS.pinch }, filter: { ...DEFAULT_SETTINGS.filter } };
    changeSettings(s);
  }, [changeSettings]);

  // 손 읽기 → 제스처 → 보기 → DOM·캔버스. 매 프레임 바뀌는 값은 React 상태로 넘기지 않는다
  useEffect(() => {
    const wall = wallRef.current;
    const layer = layerRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wall || !layer || !canvas || !ctx) return;

    let vp = viewportNow();
    let dpr = window.devicePixelRatio || 1;
    const s0 = settingsRef.current;
    const hands = new GalleryHands(s0.filter);
    const gestures = new GalleryGestures(s0);
    const pull = new PullToClose(s0);
    let frictionMs = s0.frictionMs;
    const focus = new PanelFocus({ enterMs: s0.panelDwellMs, leaveMs: G.panelLeaveMs });

    let gl = gridLimits(vp);
    const grid = new PanZoomView(
      {
        content: LAYOUT.size,
        bounds: fullRect(vp),
        fit: fullRect(vp),
        minScale: gl.min,
        maxScale: gl.max,
        softMin: false,
        frictionMs,
      },
      { scale: gl.base },
    );

    let single: Single | null = null;
    let transition: Transition | null = null;
    /** 마지막으로 그린 단독 보기 (같으면 다시 그리지 않는다) */
    let drawnKey = "";
    let lastWall = "";
    let hot = -1;
    let lastBusyAt = -Infinity;
    let panelDim = false;
    let panelFocused = false;
    /** 지난 검출에서 집게로 잡은 손이 있었는지, 편 손 커서가 패널 위였는지 */
    let handBusy = false;
    let overPanel = false;
    const judgments: string[] = [];

    // [임시 계측] 첫 탭 조사용
    type TraceRow = { t: number; gap: number; det: number; hands: number; R: string; L: string; mode: string; note: string };
    const trace: TraceRow[] = [];
    let traceT0 = -1;
    let tracePrevT = -1;
    let traceDone = !TRACE_FIRST_TAP;
    const traceRow = (tMs: number, readings: HandReadings, out: GestureOutput) => {
      if (traceDone) return;
      if (traceT0 < 0) traceT0 = tMs;
      const gap = tracePrevT < 0 ? 0 : tMs - tracePrevT;
      tracePrevT = tMs;
      const fmt = (r: number | null) => (r === null ? "-" : r.toFixed(2));
      const ops = out.ops.filter((o) => o.kind !== "pan").map((o) => o.kind);
      trace.push({
        t: Math.round(tMs - traceT0),
        gap: Math.round(gap),
        det: Math.round(frame.detectMs * 10) / 10,
        hands: frame.hands.length,
        R: fmt(readings.Right.ratio),
        L: fmt(readings.Left.ratio),
        mode: out.mode,
        note: out.judgment ? formatJudgment(out.judgment) : ops.join(","),
      });
      if (!out.judgment && tMs - traceT0 <= 15000) return;
      traceDone = true;
      const gaps = trace.slice(1).map((r) => r.gap).sort((a, b) => a - b);
      const firstHand = trace.find((r) => r.hands > 0);
      console.log(
        `[허공 미술관 첫 탭 계측] 검출 ${trace.length}회 · 간격 중앙값 ${gaps[gaps.length >> 1] ?? 0}ms · 최대 ${gaps[gaps.length - 1] ?? 0}ms · ` +
          `첫 손 t=${firstHand?.t ?? "-"}ms (그 프레임 인식 ${firstHand?.det ?? "-"}ms) · 판정: ${out.judgment ? formatJudgment(out.judgment) : "없음 (15초 안에 잡기 확정 없음)"}`,
      );
      console.table(trace.filter((r, i) => i === 0 || r.gap > 60 || r.note !== "" || (firstHand !== undefined && Math.abs(r.t - firstHand.t) < 400)));
      console.groupCollapsed("[허공 미술관 첫 탭 계측] 전체 프레임");
      console.table(trace);
      console.groupEnd();
    };

    const sizeCanvas = () => {
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(vp.width * dpr);
      canvas.height = Math.round(vp.height * dpr);
      drawnKey = "";
    };

    const setHot = (i: number) => {
      if (i === hot) return;
      itemRefs.current[hot]?.removeAttribute("data-hot");
      hot = i;
      itemRefs.current[hot]?.setAttribute("data-hot", "");
    };

    /** 격자 칸 i 의 지금 화면 자리 */
    const cellOnScreen = (i: number): Rect => {
      const r = LAYOUT.rects[i];
      const s = grid.scale;
      return { x: grid.x + r.x * s, y: grid.y + r.y * s, width: r.width * s, height: r.height * s };
    };

    const imageOnScreen = (sv: Single): Rect => ({
      x: sv.view.x,
      y: sv.view.y,
      width: sv.art.width * sv.view.scale,
      height: sv.art.height * sv.view.scale,
    });

    const singleLimits = (art: Artwork) => {
      const fit = singleFit(vp);
      const s = fitScale({ width: art.width, height: art.height }, fit);
      return { fit, s, max: Math.max(s, G.maxCssPerImagePx) };
    };

    const open = (index: number, now: number) => {
      const art = ARTWORKS[index];
      const lim = singleLimits(art);
      const view = new PanZoomView(
        {
          content: { width: art.width, height: art.height },
          bounds: fullRect(vp),
          fit: lim.fit,
          minScale: lim.s,
          maxScale: lim.max,
          softMin: true,
          frictionMs,
        },
        { scale: lim.s },
      );
      const loader = new Image();
      loader.decoding = "async";
      loader.src = art.full;
      const sv: Single = { index, art, view, fit: lim.s, full: null, loader };
      // 디코딩까지 끝난 뒤에 바꿔 끼운다 (그 사이에는 작은 이미지를 늘려 그린다). 이미 닫혔으면 버린다
      loader.decode().then(
        () => {
          if (single === sv) {
            sv.full = loader;
            drawnKey = "";
          }
        },
        () => {},
      );
      single = sv;
      focus.reset();
      overPanel = false;
      setPanelFocus(false);
      transition = { kind: "open", t0: now, from: cellOnScreen(index), alpha0: 0 };
      drawnKey = "";
      setHot(-1);
      layer.setAttribute("data-open", "");
      setOpenIndex(index);
    };

    /** alpha0: 닫기 전환이 시작하는 바탕 불투명도. 끌어 닫기는 놓기 직전 값을 넘겨 바탕이 도로 짙어지며 시작하지 않게 */
    const close = (now: number, alpha0?: number) => {
      if (!single || transition) return;
      transition = {
        kind: "close",
        t0: now,
        from: imageOnScreen(single),
        alpha0: alpha0 ?? backdropAlpha(single),
      };
    };

    /** 원본 참조를 놓고 층을 숨긴다 */
    const finishClose = () => {
      if (single) {
        single.full = null;
        single.loader.removeAttribute("src");
      }
      single = null;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawnKey = "";
      layer.removeAttribute("data-open");
      layer.style.backgroundColor = "";
      setOpenIndex(null);
    };

    /** 맞춤보다 작게 오므릴수록 바탕이 투명해져 격자가 비친다 */
    /** 오므리면 배율을 따라, 아래로 끌어 내리면 끈 만큼 바탕이 투명해져 "놓으면 닫힌다"가 보이게 */
    const backdropAlpha = (sv: Single): number => {
      const r = sv.view.scale / sv.fit;
      const squeeze = r >= 1 ? 1 : clamp01((r - 0.3) / 0.7);
      return backdropRef.current * squeeze * (1 - PULL_FADE * pull.progress(vp.height));
    };

    /** 보이는 부분만 원본(또는 작은 이미지)에서 잘라 그린다 */
    const draw = (sv: Single, rect: Rect) => {
      const thumb = imageRefs.current[sv.index];
      const src = sv.full ?? (thumb && thumb.complete && thumb.naturalWidth > 0 ? thumb : null);
      const key = `${rect.x.toFixed(2)},${rect.y.toFixed(2)},${rect.width.toFixed(2)},${rect.height.toFixed(2)},${src === sv.full ? 1 : 0}`;
      if (key === drawnKey) return;
      drawnKey = key;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vp.width, vp.height);
      if (!src) return;
      const x0 = Math.max(0, rect.x);
      const y0 = Math.max(0, rect.y);
      const x1 = Math.min(vp.width, rect.x + rect.width);
      const y1 = Math.min(vp.height, rect.y + rect.height);
      if (x1 <= x0 || y1 <= y0) return;
      const kx = src.naturalWidth / rect.width;
      const ky = src.naturalHeight / rect.height;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, (x0 - rect.x) * kx, (y0 - rect.y) * ky, (x1 - x0) * kx, (y1 - y0) * ky, x0, y0, x1 - x0, y1 - y0);
    };

    const applySettings = (s: GallerySettings) => {
      gestures.setSettings(s);
      pull.setSettings(s);
      hands.setFilter(s.filter);
      frictionMs = s.frictionMs;
      grid.setFrictionMs(s.frictionMs);
      single?.view.setFrictionMs(s.frictionMs);
      focus.setEnterMs(s.panelDwellMs);
    };
    applyRef.current = applySettings;

    const onResize = () => {
      vp = viewportNow();
      sizeCanvas();
      // 절대 배율이 아니라 기준 배율(격자: 기본 배율, 단독 보기: 맞춤 배율) 대비 비율을 지킨다
      const prevBase = gl.base;
      gl = gridLimits(vp);
      grid.setLayout(fullRect(vp), fullRect(vp), gl.min, gl.max, grid.scale * (gl.base / prevBase));
      if (single) {
        const lim = singleLimits(single.art);
        single.view.setLayout(fullRect(vp), lim.fit, lim.s, lim.max, single.view.scale * (lim.s / single.fit));
        single.fit = lim.s;
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key === "Escape") {
        close(performance.now());
        return;
      }
      if (shortcutKey(e) === "t") setTuning((t) => !t);
    };

    // ── 손 처리 (검출이 들어온 프레임에만) ──

    const writeCursors = (out: GestureOutput) => {
      for (const hand of HANDS) {
        const el = cursorRefs.current[hand];
        if (!el) continue;
        const c = out.cursors[hand];
        if (el.dataset.state !== c.state) el.dataset.state = c.state;
        if (c.state !== "hidden") {
          el.style.transform = `translate(${c.point.x.toFixed(1)}px, ${c.point.y.toFixed(1)}px) translate(-50%, -50%)`;
        }
      }
      const line = lineRef.current;
      if (line) {
        const a = out.cursors.Left;
        const b = out.cursors.Right;
        const on = out.mode === "zoom" && a.state !== "hidden" && b.state !== "hidden";
        line.toggleAttribute("data-on", on);
        if (on) {
          const len = Math.hypot(b.point.x - a.point.x, b.point.y - a.point.y);
          const ang = Math.atan2(b.point.y - a.point.y, b.point.x - a.point.x);
          // 길이는 width 로 준다. 1px 상자를 scaleX 로 늘리면 GPU 가 작은 래스터를 늘려 끝이 번져 튀어나온다
          line.style.width = `${len.toFixed(1)}px`;
          line.style.transform = `translate(${a.point.x.toFixed(1)}px, ${(a.point.y - 0.5).toFixed(1)}px) rotate(${ang.toFixed(4)}rad)`;
        }
      }
      const shown = HANDS.filter((h) => out.cursors[h].state !== "hidden");
      const status = TEXT[localeRef.current];
      const hint = shown.length === 0 ? status.noHand : out.mode === "idle" ? status.open : "";
      if (hintRef.current && hintRef.current.textContent !== hint) hintRef.current.textContent = hint;
      if (out.judgment) {
        judgments.unshift(formatJudgment(out.judgment, localeRef.current));
        judgments.length = Math.min(judgments.length, JUDGMENT_LINES);
        const ul = judgmentRef.current;
        if (ul) {
          ul.replaceChildren(
            ...judgments.map((t) => {
              const li = document.createElement("li");
              li.textContent = t;
              return li;
            }),
          );
        }
      }
      for (const { hand, ratio } of HANDS.map((h) => ({ hand: h, ratio: out.cursors[h].ratio }))) {
        const bar = barRefs.current[hand];
        if (!bar) continue;
        bar.toggleAttribute("data-off", ratio === null);
        if (ratio !== null) {
          const fill = bar.firstElementChild as HTMLElement | null;
          if (fill) fill.style.transform = `scaleX(${clamp01(ratio / RATIO_MAX).toFixed(3)})`;
        }
      }
    };

    /** 격자 강조: 접촉 중에는 바꾸지 않는다. 오른손 → 왼손 순으로 보이는 첫 커서 아래 그림 */
    const updateHot = (out: GestureOutput) => {
      if (single) return setHot(-1);
      if (out.mode !== "idle") return;
      const hand = (["Right", "Left"] as const).find((h) => out.cursors[h].state !== "hidden");
      setHot(hand ? itemAt(LAYOUT.rects, grid.toContent(out.cursors[hand].point)) : -1);
    };

    const handleDetection = (now: number) => {
      const tMs = frame.timestampMs;
      const readings = hands.update(frame.hands, frame.videoSize, vp, tMs);
      const active = single ? single.view : grid;
      const out = gestures.update(readings, tMs, active.speed() > G.movingSpeed);
      traceRow(tMs, readings, out);
      // 전환 중의 조작은 버린다 (끝나면 reset 으로 새로 잡게 한다)
      for (const op of out.ops) {
        if (transition) break;
        if (op.kind === "tap") {
          if (!single) {
            const i = itemAt(LAYOUT.rects, grid.toContent(op.point));
            if (i >= 0) open(i, now);
          }
          continue;
        }
        active.apply(op);
        if (!single) continue;
        // 한 손으로 아래로 끌어 닫기 (6.3): 접촉 시작·끌기를 모아 두고 놓을 때 판단. 두 손 줌이 끼면 그 접촉으로는 닫지 않는다
        const ratio = single.view.scale / single.fit;
        if (op.kind === "stop") pull.start(ratio);
        else if (op.kind === "pan") pull.pan(op.dx, op.dy);
        else if (op.kind === "zoomStart") pull.cancel();
        else if (op.kind === "release") {
          const alpha0 = backdropAlpha(single);
          const pulled = pull.release(op.velocity, vp.height, ratio);
          if (pulled || ratio < G.closeBelow) close(now, alpha0);
        }
      }
      if (single && (out.mode !== "idle" || single.view.moving)) lastBusyAt = now;
      handBusy = out.mode !== "idle";
      overPanel = !!single && openCursorOver(out.cursors, (p) => p.x >= vp.width * PANEL_LEFT);
      writeCursors(out);
      updateHot(out);
    };

    // ── 매 프레임 ──

    const writeWall = () => {
      const key = `${grid.x.toFixed(2)},${grid.y.toFixed(2)},${grid.scale.toFixed(5)}`;
      if (key === lastWall) return;
      lastWall = key;
      wall.style.transform = `translate3d(${grid.x.toFixed(2)}px, ${grid.y.toFixed(2)}px, 0) scale(${grid.scale.toFixed(5)})`;
    };

    const setPanelDim = (dim: boolean) => {
      if (dim === panelDim) return;
      panelDim = dim;
      panelRef.current?.toggleAttribute("data-dim", dim);
    };

    const setPanelFocus = (on: boolean) => {
      if (on === panelFocused) return;
      panelFocused = on;
      panelRef.current?.toggleAttribute("data-focus", on);
    };

    const renderSingle = (now: number) => {
      if (!single) return;
      const wrap = panelWrapRef.current;
      if (transition) {
        const t = easeOut(clamp01((now - transition.t0) / TRANSITION_MS));
        const isOpen = transition.kind === "open";
        const to = isOpen ? imageOnScreen(single) : cellOnScreen(single.index);
        const alpha = isOpen ? lerp(0, backdropAlpha(single), t) : lerp(transition.alpha0, 0, t);
        layer.style.backgroundColor = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
        if (wrap) wrap.style.opacity = (isOpen ? t : 1 - t).toFixed(3);
        draw(single, lerpRect(transition.from, to, t));
        if (now - transition.t0 >= TRANSITION_MS) {
          const wasClose = !isOpen;
          transition = null;
          gestures.reset();
          pull.cancel();
          if (wasClose) finishClose();
        }
        return;
      }
      const moving = single.view.moving;
      if (moving) lastBusyAt = now;
      // 편 손을 패널 위에 두면 밝힌다. 잡거나 그림이 움직이는 동안은 흐리고, 멈춘 뒤 대기 시간은 패널을 읽는 중이면 건너뛴다
      const focused = focus.update(now, overPanel);
      setPanelFocus(focused);
      setPanelDim(handBusy || moving || (now - lastBusyAt < PANEL_WAKE_MS && !focused));
      const alpha = backdropAlpha(single);
      layer.style.backgroundColor = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
      if (wrap) wrap.style.opacity = clamp01(alpha / backdropRef.current).toFixed(3);
      draw(single, imageOnScreen(single));
    };

    // 붙기 전에 들어와 있던 검출은 건너뛴다
    let lastDetect = frame.detectCount;
    let last = performance.now();
    let raf = 0;
    sizeCanvas();
    writeWall();
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(64, now - last);
      last = now;
      if (frame.detectCount !== lastDetect) {
        lastDetect = frame.detectCount;
        handleDetection(now);
      }
      grid.step(dt);
      single?.view.step(dt);
      writeWall();
      renderSingle(now);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      applyRef.current = null;
      if (single) single.loader.removeAttribute("src");
      single = null;
    };
  }, []);

  const artwork = openIndex === null ? null : ARTWORKS[openIndex];

  return (
    <div className={styles.root} style={{ backgroundColor: showVideo ? `rgba(0, 0, 0, ${VIDEO_BACKDROP})` : undefined }}>
      <Wall
        artworks={ARTWORKS}
        rects={LAYOUT.rects}
        size={LAYOUT.size}
        wallRef={(el) => {
          wallRef.current = el;
        }}
        itemRef={(i, el) => {
          itemRefs.current[i] = el;
        }}
        imageRef={(i, el) => {
          imageRefs.current[i] = el;
        }}
      />
      <SingleView
        artwork={artwork}
        layerRef={(el) => {
          layerRef.current = el;
        }}
        canvasRef={(el) => {
          canvasRef.current = el;
        }}
        panelWrapRef={(el) => {
          panelWrapRef.current = el;
        }}
        panelRef={(el) => {
          panelRef.current = el;
        }}
      />
      <div ref={lineRef} className={styles.zoomLine} aria-hidden="true" />
      {HANDS.map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            cursorRefs.current[hand] = el;
          }}
          className={styles.cursor}
          data-state="hidden"
          aria-hidden="true"
        />
      ))}
      <div className={styles.status}>
        <p ref={hintRef} className={styles.hint} aria-live="polite">
          {TEXT[locale].noHand}
        </p>
        <ul ref={judgmentRef} className={styles.judgments} aria-label={TEXT[locale].judgments} />
      </div>
      {tuning && (
        <TuningPanel
          settings={settings}
          onChange={changeSettings}
          onReset={resetSettings}
          barRef={(hand, el) => {
            barRefs.current[hand] = el;
          }}
        />
      )}
    </div>
  );
}
