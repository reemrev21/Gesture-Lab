"use client";

import { useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import type { PokeRejectReason } from "@/lib/gesture/poke";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { PenState, TwoPenFrame } from "@/lib/gesture/two-pen";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import styles from "./air-draw.module.css";
import { drawStroke, fitCanvas, redrawAll } from "./canvas";
import { DwellTracker } from "./dwell";
import { EXPORT_BACKGROUND, composeForExport, downloadPng, fileNameFor } from "./export";
import { History } from "./history";
import {
  CLEAR_INDEX,
  PALETTE,
  PaletteModel,
  UNDO_INDEX,
  cellAt,
  hoverScales,
  inStrip,
  isMomentary,
  paletteLabel,
  type PaletteAction,
  type Rect,
  type Tool,
} from "./palette";
import { DrawGate, isJump, lineWidthFor, trimTail, type Stroke, type StrokePoint } from "./strokes";

/** 고른 칸 이름이 보이는 시간(ms) */
const LABEL_SHOW_MS = 1000;

/** 칸을 고르면 동그라미가 한 번 튄다 */
const BOUNCE_KEYFRAMES: Keyframe[] = [
  { transform: "scale(1)" },
  { transform: "scale(1.3)" },
  { transform: "scale(1)" },
];
const BOUNCE_OPTIONS: KeyframeAnimationOptions = { duration: 260, easing: "ease-out" };


/** 키 → 팔레트 칸. 1~6 색, Z 되돌리기, E 지우개, S 저장, C 모두 지우기(바로) */
const KEY_INDEX: Record<string, number> = Object.fromEntries(
  PALETTE.flatMap((item, i) => [
    [item.key, i],
    [item.key.toUpperCase(), i],
  ]),
);

/** 수치판 행. 값은 rAF 루프가 손별 <span> 의 textContent 로 직접 고친다 */
const DEBUG_ROWS = ["pointing", "depth", "poke", "reject", "pokes", "lock"] as const;

type DebugKey = (typeof DEBUG_ROWS)[number];

const TEXT = defineText({
  ko: {
    /** 아래 가운데 안내 문구 */
    hint: {
      noHand: "손이 보이지 않아요",
      inStrip: "칸 위에 잠깐 멈추면 골라져요",
      stripNoPoint: "검지만 펴고 칸 위에 멈추면 골라져요",
      clearDwell: "계속 멈추면 모두 지워요",
      locked: "주먹을 한 번 쥐었다 펴면 다시 그려져요",
      drawing: "그리는 중 · 주먹을 쥐면 멈춰요",
      idle: "검지만 펴면 그려져요",
    },
    /** 찌르기로 치지 않은 이유 (튜닝용 수치판) */
    reject: {
      drift: "손끝 이동",
      timeout: "시간 초과",
      "pointing-off": "가리키기 풀림",
      lost: "손 사라짐",
    } as Record<PokeRejectReason, string>,
    debug: {
      pointing: "가리키기",
      depth: "깊이",
      poke: "찌르기",
      reject: "마지막 거절",
      pokes: "찌른 횟수",
      lock: "잠금",
    } as Record<DebugKey, string>,
    /** 수치판 열 머리글 */
    hand: { Left: "왼손", Right: "오른손" } as Record<Hand, string>,
    on: "켜짐",
    off: "꺼짐",
    yes: "예",
    duplicate: "같은 손 둘",
    cleared: "모두 지웠어요",
    undone: "되돌렸어요",
    nothingToUndo: "되돌릴 게 없어요",
    nothingDrawn: "그린 게 없어요",
    saved: "저장했어요",
    saveFailed: "저장하지 못했어요",
    palette: "팔레트",
    debugPanel: "허공 그림판 튜닝 수치",
    armed: "한 번 더 찌르면 모두 지워요",
  },
  en: {
    hint: {
      noHand: "No hands in view",
      inStrip: "Hold still over a swatch to pick it",
      stripNoPoint: "Point your index finger and hold over a swatch to pick it",
      clearDwell: "Keep holding to clear everything",
      locked: "Make a fist and open it again to keep drawing",
      drawing: "Drawing · Make a fist to stop",
      idle: "Point your index finger to draw",
    },
    reject: {
      drift: "Fingertip moved",
      timeout: "Timed out",
      "pointing-off": "Stopped pointing",
      lost: "Hand lost",
    },
    debug: {
      pointing: "Pointing",
      depth: "Depth",
      poke: "Poke",
      reject: "Last rejection",
      pokes: "Pokes",
      lock: "Lock",
    },
    hand: { Left: "Left hand", Right: "Right hand" },
    on: "On",
    off: "Off",
    yes: "Yes",
    duplicate: "Same hand twice",
    cleared: "Cleared everything",
    undone: "Undone",
    nothingToUndo: "Nothing to undo",
    nothingDrawn: "Nothing drawn yet",
    saved: "Saved",
    saveFailed: "Couldn't save",
    palette: "Palette",
    debugPanel: "Air Draw tuning values",
    armed: "Poke once more to clear all",
  },
});

type Text = (typeof TEXT)["ko"];

/** 손마다 하나씩 만든다 */
function perHand<T>(make: (hand: Hand) => T): Record<Hand, T> {
  return { Left: make("Left"), Right: make("Right") };
}

function emptyValueRefs(): Record<DebugKey, HTMLSpanElement | null> {
  return { pointing: null, depth: null, poke: null, reject: null, pokes: null, lock: null };
}

/**
 * 위에서부터 먼저 맞는 문구: 두 손 다 없음 → 띠 안(모두 지우기 칸에 머무는 중이면 clearDwell, 그 손 중 하나라도 가리키기면 inStrip) → 그리는 중 → 잠김 → 기본.
 * 한 게이트는 그리는 중과 잠김이 동시에 켜지지 않으므로, 한 손만 있을 때는 1차 순서와 같은 결과다
 */
function hintNow(
  pens: TwoPenFrame,
  tipIn: Record<Hand, boolean>,
  gates: Record<Hand, DrawGate>,
  clearDwell: boolean,
  t: Text,
): string {
  const HINT = t.hint;
  if (HANDS.every((hand) => !pens[hand].visible)) return HINT.noHand;
  const inStripHands = HANDS.filter((hand) => tipIn[hand]);
  if (inStripHands.length > 0) {
    if (clearDwell) return HINT.clearDwell;
    return inStripHands.some((hand) => pens[hand].pointing) ? HINT.inStrip : HINT.stripNoPoint;
  }
  if (HANDS.some((hand) => gates[hand].drawing)) return HINT.drawing;
  if (HANDS.some((hand) => gates[hand].locked)) return HINT.locked;
  return HINT.idle;
}

function debugText(pen: PenState, locked: boolean, t: Text): Record<DebugKey, string> {
  return {
    pointing: `${pen.pointing ? "ON" : "OFF"} ${pen.pointScore.toFixed(2)}`,
    depth: `${pen.depth.toFixed(2)} m`,
    poke: `${pen.pokePhase} ${Math.round(pen.pokeProgress * 100)}%`,
    reject: pen.lastPokeReject ? t.reject[pen.lastPokeReject] : "-",
    pokes: String(pen.pokes),
    lock: locked ? t.on : t.off,
  };
}

/** 글자가 바뀔 때만 DOM 에 쓴다. 비교 대상을 요소 자체로 두어, 수치판이 다시 붙어도 바로 채워진다 */
function setText(el: HTMLElement | null, text: string) {
  if (el && el.textContent !== text) el.textContent = text;
}

function viewportNow(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** 팔레트 모델이 쓰는 시각(초) */
function nowS(): number {
  return performance.now() / 1000;
}

function toRect(r: DOMRect): Rect {
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** 한 손이 긋고 있는 선의 상태. 손마다 하나씩 */
interface HandState {
  /** 그리기·잠금 상태기계 */
  gate: DrawGate;
  /** 그리는 중인 선의 점들 */
  current: StrokePoint[];
  /** 이 선을 시작할 때의 도구·색. 선 하나는 끝까지 같은 도구로 긋는다 */
  tool: Tool;
  color: string;
  /** 진행 중인 펜 선을 그릴 때 매번 새 객체를 만들지 않으려고 재사용한다 (points 는 current 그대로) */
  live: Stroke;
  /** 마지막으로 처리한 찌른 횟수 */
  lastPokes: number;
  /** 머무름 선택: 검지를 편 손끝이 한 칸 위에 머문 시간을 잰다 */
  dwell: DwellTracker;
  /**
   * 마지막으로 점을 찍을 때의 손끝, 필터 전. 점프 가드는 이 값과 이번 rawPoint 를 비교한다
   * (필터 후 point 는 자리가 바뀐 첫 검출에 일부만 따라가서 기준이 실제보다 느슨해진다). current 가 비어 있지 않을 때만 뜻이 있다
   */
  lastRaw: Vec2;
}

/** 008 허공 그림판: 두 손의 검지 끝을 따라 선을 긋고, 위쪽 팔레트 띠의 칸 위에 손끝을 잠깐 멈추거나 콕 찔러 색·지우개를 고른다 */
export default function AirDraw() {
  const locale = useLocale();
  const t = TEXT[locale];
  /** rAF 효과가 읽는 언어. 언어가 바뀌면 페이지를 새로 읽으므로 효과를 다시 걸 필요는 없다 */
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);
  const showDebug = useStatus((s) => s.showDebug);
  // 팔레트 선택·모두 지우기 대기는 머무름·찌르기·키·클릭·만료 때만 바뀌므로 React 상태로 둔다
  const [selected, setSelected] = useState(0);
  const [clearArmed, setClearArmed] = useState(false);

  const cursorRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const hintRef = useRef<HTMLParagraphElement>(null);
  const debugRef = useRef<HTMLDivElement>(null);
  const valueRefs = useRef<Record<Hand, Record<DebugKey, HTMLSpanElement | null>>>({
    Left: emptyValueRefs(),
    Right: emptyValueRefs(),
  });
  /** 수치판 "같은 손 둘" 값 */
  const duplicateRef = useRef<HTMLSpanElement>(null);

  /** 확정된 선이 쌓이는 캔버스 (아래) */
  const committedRef = useRef<HTMLCanvasElement>(null);
  /** 그리는 중인 펜 선만 매번 다시 그리는 캔버스 (위) */
  const liveRef = useRef<HTMLCanvasElement>(null);
  /** 마지막으로 처리한 검출 번호. 새 검출이 들어온 프레임에만 게이트를 돌리고 점을 찍는다 */
  const lastDetectRef = useRef(0);
  /** 선 굵기(CSS px). 창 크기가 바뀔 때 다시 계산한다 */
  const widthRef = useRef(0);
  // 다음 선을 시작할 때 쓸 도구·색. 팔레트에서 고를 때마다 바뀐다 (두 손이 같이 쓴다)
  const toolRef = useRef<Tool>("pen");
  const colorRef = useRef(PALETTE[0].color);
  // 렌더마다 새로 만들지 않도록 지연 초기화로 한 번만 만든다
  const [gates] = useState(() => perHand(() => new DrawGate()));
  const [model] = useState(() => new PaletteModel({ locale }));
  /** 확정된 선 목록과 되돌리기 스택. 창 크기가 바뀌거나 되돌리면 이 선들로 다시 그린다 */
  const [history] = useState(() => new History());

  const stripRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const swatchRefs = useRef<(HTMLSpanElement | null)[]>([]);
  /** 칸마다 머무름 고리. 매 검출마다 --p 를 직접 고친다 */
  const ringRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const labelRef = useRef<HTMLParagraphElement>(null);
  /** 칸 이름을 숨기는 타이머. 새로 고르면 지우고 다시 잰다 */
  const labelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 클릭이 rAF 루프와 같은 처리 함수에 닿도록, 효과가 함수를 여기에 걸어 둔다 */
  const handleCellRef = useRef<((index: number) => void) | null>(null);

  // 커서·안내·수치판·그리기 모두 매 프레임 frame.pens(왼손·오른손)를 읽어 DOM·캔버스를 직접 고친다 (React 상태로 넘기지 않음)
  useEffect(() => {
    const tt = TEXT[localeRef.current];
    const committedCanvas = committedRef.current;
    const liveCanvas = liveRef.current;
    const committed = committedCanvas?.getContext("2d");
    const live = liveCanvas?.getContext("2d");
    if (!committedCanvas || !liveCanvas || !committed || !live) return;

    let viewport = viewportNow();
    /** 진행 중 캔버스에 지워야 할 그림이 남아 있는지. 진행 중 캔버스에 그리는 곳은 drawLive 뿐이다 */
    let liveDirty = false;
    // 붙기 전에 있었던 찌르기는 건너뛴다 (lastPokes 를 지금 값으로 시작)
    const hands: Record<Hand, HandState> = perHand((hand) => {
      const current: StrokePoint[] = [];
      return {
        gate: gates[hand],
        current,
        tool: toolRef.current,
        color: colorRef.current,
        live: { tool: "pen", color: colorRef.current, width: 0, points: current },
        lastPokes: frame.pens[hand].pokes,
        dwell: new DwellTracker(),
        lastRaw: { x: 0, y: 0 },
      };
    });

    /** 지우는 중이던 선은 아직 history 에 없으므로, 다시 그린 확정 캔버스에 한 번 더 적용한다 (안 하면 지운 자리가 되살아난다) */
    const replayEraser = () => {
      for (const hand of HANDS) {
        const h = hands[hand];
        if (h.gate.drawing && h.tool === "eraser" && h.current.length > 0) {
          drawStroke(committed, { tool: "eraser", color: h.color, width: widthRef.current, points: h.current });
        }
      }
    };

    const layout = () => {
      viewport = viewportNow();
      const changed = fitCanvas(committedCanvas, viewport);
      // 비트맵 크기가 바뀌면 진행 중 캔버스도 비워진다. 안 바뀌었으면 남은 그림이 있을 수 있어 dirty 를 그대로 둔다
      if (fitCanvas(liveCanvas, viewport)) liveDirty = false;
      widthRef.current = lineWidthFor(viewport);
      // 비트맵 크기가 실제로 바뀌었을 때만 내용이 지워지므로, 그때만 확정된 선을 다시 그린다.
      // 진행 중 캔버스는 다음 검출에서 다시 그려진다
      if (changed) {
        redrawAll(committed, history.strokes, viewport);
        replayEraser();
      }
    };

    // ---------- 팔레트 ----------

    /** 띠와 칸 사각형 (뷰포트 px). 커지기 전 크기로 잰다 */
    let stripRect: Rect = { x: 0, y: 0, width: 0, height: 0 };
    let cellRects: Rect[] = [];
    /** 칸마다 마지막으로 쓴 배율. 바뀐 칸에만 transform 을 쓴다 */
    let lastScales: number[] = [];
    /** 칸마다 마지막으로 쓴 머무름 고리 비율. 바뀐 칸에만 --p 를 쓴다 */
    let lastRings: number[] = [];

    /** 커지기 transform 이 rect 를 바꾸므로 모든 칸을 1 로 되돌린 뒤 잰다. 배율은 다음 프레임에 다시 붙는다 */
    const measure = () => {
      const strip = stripRef.current;
      if (!strip) return;
      const cells = cellRefs.current.slice(0, PALETTE.length);
      for (const cell of cells) {
        if (!cell) continue;
        // 전환 중이면 rect 가 중간 크기로 읽히므로 잠깐 끄고 바로 되돌린다
        cell.style.transition = "none";
        cell.style.transform = "";
      }
      stripRect = toRect(strip.getBoundingClientRect());
      cellRects = cells.map((cell) =>
        cell ? toRect(cell.getBoundingClientRect()) : { x: 0, y: 0, width: 0, height: 0 },
      );
      for (const cell of cells) if (cell) cell.style.transition = "";
      lastScales = cellRects.map(() => 1);
      lastRings = cellRects.map(() => 0);
    };

    const onResize = () => {
      layout();
      measure();
    };

    const showLabel = (text: string) => {
      const el = labelRef.current;
      if (!el) return;
      el.textContent = text;
      el.setAttribute("data-show", "");
      if (labelTimerRef.current) clearTimeout(labelTimerRef.current);
      labelTimerRef.current = setTimeout(() => {
        labelTimerRef.current = null;
        el.removeAttribute("data-show");
      }, LABEL_SHOW_MS);
    };

    /** 두 커서의 색·지우개 모양을 지금 고른 칸에 맞춘다. 고를 때만 부른다 */
    const paintCursor = () => {
      for (const hand of HANDS) {
        const cursor = cursorRefs.current[hand];
        if (!cursor) continue;
        cursor.style.color = model.color;
        cursor.toggleAttribute("data-eraser", model.tool === "eraser");
      }
    };

    /** 확정 캔버스와 선 목록을 비운다. 두 손의 그리는 중인 선도 버린다. 계속 긋고 있던 손은 그 자리에서 새 선으로 이어 간다 */
    const clearAll = () => {
      committed.clearRect(0, 0, viewport.width, viewport.height);
      history.clear();
      for (const hand of HANDS) hands[hand].current.length = 0;
      live.clearRect(0, 0, viewport.width, viewport.height);
      liveDirty = false;
    };

    /** 머무름·찌르기·클릭·키보드가 모두 이 함수로 결과를 보낸다 */
    const handleAction = (action: PaletteAction, index: number) => {
      if (action.kind === "select") {
        setSelected(action.index);
        toolRef.current = model.tool;
        colorRef.current = model.color;
        paintCursor();
        swatchRefs.current[index]?.animate(BOUNCE_KEYFRAMES, BOUNCE_OPTIONS);
        showLabel(action.label);
      } else if (action.kind === "clear") {
        clearAll();
        showLabel(tt.cleared);
      } else if (action.kind === "undo") {
        // 확정된 선만 되돌린다. 그리는 중인 선(진행 중 캔버스)은 그대로 둔다
        const ok = history.undo();
        if (ok) {
          redrawAll(committed, history.strokes, viewport);
          replayEraser();
        }
        swatchRefs.current[index]?.animate(BOUNCE_KEYFRAMES, BOUNCE_OPTIONS);
        showLabel(ok ? tt.undone : tt.nothingToUndo);
      } else if (action.kind === "save") {
        if (history.strokes.length === 0) {
          showLabel(tt.nothingDrawn);
        } else {
          // 화면에 보이는 그대로: 확정된 선 위에 그리는 중인 펜 선(진행 중 캔버스)을 얹는다. 두 캔버스는 layout() 이 같은 비트맵 크기로 맞춘다
          const out = composeForExport(committedCanvas, EXPORT_BACKGROUND, liveCanvas);
          if (!out) showLabel(tt.saveFailed);
          else
            void downloadPng(out, fileNameFor(new Date(), localeRef.current)).then((ok) =>
              showLabel(ok ? tt.saved : tt.saveFailed),
            );
        }
        swatchRefs.current[index]?.animate(BOUNCE_KEYFRAMES, BOUNCE_OPTIONS);
      }
      // 모두 지우기 대기는 모델이 정한다 (armClear 면 켜지고, 다른 칸을 고르거나 지우면 꺼진다)
      setClearArmed(model.clearArmed);
    };

    /** 찌르기·클릭: 모두 지우기는 두 번(2초 안)에 지운다 */
    const applyPoke = (index: number) => handleAction(model.poke(index, nowS()), index);
    handleCellRef.current = applyPoke;

    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      // ⌘Z / Ctrl+Z 는 되돌리기 (브라우저 기본 동작은 막는다)
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && shortcutKey(e) === "z") {
        e.preventDefault();
        handleAction(model.select(UNDO_INDEX, nowS()), UNDO_INDEX);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // 키를 누르고 있어도 한 번만 고른다 (튕기기·글자가 반복되지 않게)
      if (e.repeat) return;
      const index = KEY_INDEX[shortcutKey(e)];
      if (index === undefined) return;
      // 키보드는 확인 없이 바로 처리한다 (C 는 바로 모두 지움)
      handleAction(model.select(index, nowS()), index);
    };

    /**
     * 그 손의 진행 중인 선을 확정한다. 펜은 꼬리를 떼고 확정 캔버스에 그리며, 지우개는 이미 지웠으니 점만 남긴다.
     * trim: false 는 점프 가드가 선을 끊을 때 쓴다 — 주먹을 쥔 게 아니라 꼬리를 떼지 않고, 점이 2개 미만인 펜 선은 남기지 않는다
     * (튄 자리에 찍힌 점 하나가 남지 않게).
     * 진행 중 캔버스는 비우지 않는다 (다른 손의 선이 깜박이지 않게, 검출마다 drawLive 가 비우고 다시 그린다)
     */
    const finishStroke = (hand: Hand, opts: { trim?: boolean } = {}) => {
      const h = hands[hand];
      const trim = opts.trim ?? true;
      if (h.current.length > 0) {
        if (h.tool === "pen") {
          if (trim || h.current.length >= 2) {
            const stroke: Stroke = {
              tool: "pen",
              color: h.color,
              width: widthRef.current,
              points: trim
                ? trimTail(h.current, config.pen.tailDropS)
                : h.current.map(({ x, y }) => ({ x, y })),
            };
            drawStroke(committed, stroke);
            history.push(stroke);
          }
        } else if (history.strokes.length > 0) {
          // 지울 게 없는 지우개 선은 남기지 않는다(되돌리기 한 번이 헛돌지 않게)
          history.push({
            tool: "eraser",
            color: h.color,
            width: widthRef.current,
            points: h.current.map(({ x, y }) => ({ x, y })),
          });
        }
      }
      h.current.length = 0;
    };

    /**
     * 새 검출 한 번에 대해 그 손의 게이트를 돌리고 점을 찍는다. 펜 선은 drawLive 가 그린다.
     * 점프 가드: 손끝(필터 전)이 한 검출 사이에 뷰포트 짧은 변의 config.pen.jumpFrac 보다 멀리 튀면 자리가 다른 손으로 넘어간 것
     * (라벨 교체·손 바꿔치기·두 손이 같은 라벨로 잡힘)으로 보고 그 손의 선만 끊어 새 선으로 이어 간다 (손끝이 튄 긴 직선 방지).
     * 비교는 필터 전 좌표로 하고 점은 필터 후 좌표로 찍는다
     */
    const step = (hand: Hand, pen: PenState, tipIn: boolean) => {
      const h = hands[hand];
      // 띠 안에 들어간 손끝은 그리지 않고, 주먹을 쥐었다 펼 때까지 잠근다
      const g = h.gate.update({ visible: pen.visible, pointing: pen.pointing, inStrip: tipIn });

      if (g.strokeStarted) {
        h.current.length = 0;
        h.tool = toolRef.current;
        h.color = colorRef.current;
      }

      if (g.drawing) {
        const shortSide = Math.min(viewport.width, viewport.height);
        if (h.current.length > 0 && isJump(h.lastRaw, pen.rawPoint, shortSide, config.pen.jumpFrac)) {
          // 여기까지를 꼬리 떼기 없이 확정하고(current 가 비워짐) 같은 도구·색으로 새 선을 시작한다.
          // 지우개도 current 가 비어 아래 slice(-2) 가 점 하나라 튄 긴 직선을 지우지 않는다
          finishStroke(hand, { trim: false });
        }
        h.current.push({ x: pen.point.x, y: pen.point.y, tS: frame.timestampMs / 1000 });
        h.lastRaw.x = pen.rawPoint.x;
        h.lastRaw.y = pen.rawPoint.y;
        if (h.tool === "eraser") {
          // 지우개는 새 점마다 마지막 구간(첫 점이면 점 하나)을 확정 캔버스에서 바로 지운다
          drawStroke(committed, {
            tool: "eraser",
            color: h.color,
            width: widthRef.current,
            points: h.current.slice(-2),
          });
        }
      }

      if (g.strokeEnded) finishStroke(hand);
    };

    /**
     * 진행 중 캔버스를 한 번 비우고, 그리는 중인 두 손의 펜 선을 모두 다시 그린다. 검출마다 두 손 step 뒤에 부른다.
     * 그릴 손이 없고 캔버스도 이미 비어 있으면(liveDirty 거짓) 비우기를 건너뛴다
     */
    const drawLive = () => {
      const drawingHands = HANDS.filter((hand) => {
        const h = hands[hand];
        return h.gate.drawing && h.tool === "pen" && h.current.length > 0;
      });
      if (drawingHands.length === 0 && !liveDirty) return;
      live.clearRect(0, 0, viewport.width, viewport.height);
      for (const hand of drawingHands) {
        const h = hands[hand];
        h.live.color = h.color;
        h.live.width = widthRef.current;
        drawStroke(live, h.live);
      }
      liveDirty = drawingHands.length > 0;
    };

    // 붙기 전에 이미 들어와 있던 검출은 건너뛰고, 새로 들어오는 검출부터 그린다
    lastDetectRef.current = frame.detectCount;
    layout();
    live.clearRect(0, 0, viewport.width, viewport.height);
    liveDirty = false;
    measure();
    paintCursor();
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);

    let raf = 0;
    const shownVisible: Record<Hand, boolean | null> = { Left: null, Right: null };
    const shownDim: Record<Hand, boolean | null> = { Left: null, Right: null };
    const tipIn: Record<Hand, boolean> = { Left: false, Right: false };

    const tick = () => {
      raf = requestAnimationFrame(tick);

      // 모두 지우기 대기 만료는 시간 기준이라 매 프레임 본다. 풀리는 순간에만 true (만료 한 번에 setState 한 번)
      if (model.tick(nowS())) setClearArmed(false);

      // 펜 상태는 검출 때만 바뀐다. 그 사이 rAF 에서는 DOM 을 건드리지 않는다
      if (frame.detectCount === lastDetectRef.current) return;
      lastDetectRef.current = frame.detectCount;

      const pens = frame.pens;
      for (const hand of HANDS) {
        const pen = pens[hand];
        tipIn[hand] = pen.visible && inStrip(stripRect, pen.point, config.pen.stripMarginPx);
        step(hand, pen, tipIn[hand]);
      }
      // 두 손을 모두 돌린 뒤 한 번만 비우고 다시 그린다 (한 손이 선을 끝내도 다른 손 선이 깜박이지 않게)
      drawLive();

      // 쓸기: 손끝 아래 칸과 양옆이 커진다. 보이는 손마다 배율을 구해 칸별로 큰 쪽을 쓴다. 배율이 바뀐 칸만 고친다
      const scales = cellRects.map(() => 1);
      for (const hand of HANDS) {
        const pen = pens[hand];
        if (!pen.visible) continue;
        const handScales = hoverScales(cellRects, pen.point);
        for (let i = 0; i < scales.length; i++) scales[i] = Math.max(scales[i], handScales[i]);
      }
      for (let i = 0; i < scales.length; i++) {
        if (scales[i] === lastScales[i]) continue;
        lastScales[i] = scales[i];
        const cell = cellRefs.current[i];
        if (cell) cell.style.transform = `scale(${scales[i]})`;
      }

      // 찌르기: 손마다 따로 본다. 밀기 시작할 때의 손끝으로 칸을 찾는다 (미는 동안 흘러도 칸이 바뀌지 않게). 띠 밖이면 무시.
      // 찌른 칸은 머무름에서 빼서 같은 칸이 곧바로 두 번 실행되지 않게 한다 (머무름보다 먼저 처리해야 같은 프레임에 겹치지 않는다)
      for (const hand of HANDS) {
        const pen = pens[hand];
        const h = hands[hand];
        if (pen.pokes !== h.lastPokes) {
          h.lastPokes = pen.pokes;
          const i = pen.lastPoke ? cellAt(cellRects, pen.lastPoke.tip) : -1;
          if (i >= 0) {
            applyPoke(i);
            h.dwell.suppress(i);
          }
        }
      }

      // 머무름: 검지를 편 손끝이 한 칸 위에 dwellS 머물면 고른다 (모두 지우기는 clearDwellS 로 더 길게, 확인 없이 바로 지움).
      // 손마다 따로 재고, 고리는 칸별로 큰 쪽을 보인다. 바뀐 칸만 고친다
      const rings = cellRects.map(() => 0);
      let clearDwell = false;
      const tS = nowS();
      for (const hand of HANDS) {
        const pen = pens[hand];
        const h = hands[hand];
        const i = pen.visible && pen.pointing ? cellAt(cellRects, pen.point) : -1;
        const holdS = i === CLEAR_INDEX ? config.pen.clearDwellS : config.pen.dwellS;
        const d = h.dwell.update(i, tS, holdS);
        if (d.fired) handleAction(model.select(i, tS), i);
        if (i < 0) continue;
        rings[i] = Math.max(rings[i], d.progress);
        if (i === CLEAR_INDEX) clearDwell = true;
      }
      for (let i = 0; i < rings.length; i++) {
        if (rings[i] === lastRings[i]) continue;
        lastRings[i] = rings[i];
        const ring = ringRefs.current[i];
        if (!ring) continue;
        ring.style.setProperty("--p", rings[i].toFixed(3));
        ring.toggleAttribute("data-on", rings[i] > 0);
      }

      for (const hand of HANDS) {
        const cursor = cursorRefs.current[hand];
        if (!cursor) continue;
        const pen = pens[hand];
        if (pen.visible) {
          cursor.style.transform = `translate(-50%, -50%) translate(${pen.point.x.toFixed(1)}px, ${pen.point.y.toFixed(1)}px)`;
        }
        if (pen.visible !== shownVisible[hand]) {
          shownVisible[hand] = pen.visible;
          cursor.toggleAttribute("data-visible", pen.visible);
        }
        const dim = !pen.pointing;
        if (dim !== shownDim[hand]) {
          shownDim[hand] = dim;
          cursor.toggleAttribute("data-dim", dim);
        }
      }

      setText(hintRef.current, hintNow(pens, tipIn, gates, clearDwell, tt));

      // 수치판은 showDebug 일 때만 붙어 있다
      if (debugRef.current) {
        for (const hand of HANDS) {
          const text = debugText(pens[hand], hands[hand].gate.locked, tt);
          const refs = valueRefs.current[hand];
          for (const key of DEBUG_ROWS) setText(refs[key], text[key]);
        }
        setText(duplicateRef.current, pens.duplicate ? tt.yes : "-");
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      handleCellRef.current = null;
      if (labelTimerRef.current) {
        clearTimeout(labelTimerRef.current);
        labelTimerRef.current = null;
      }
      // reset() 은 strokeEnded 를 내지 않으므로, 두 손의 열린 선은 먼저 직접 닫는다
      for (const hand of HANDS) {
        const gate = hands[hand].gate;
        if (gate.drawing) finishStroke(hand);
        gate.reset();
      }
    };
  }, [gates, model, history]);

  return (
    <div className={styles.root}>
      <canvas ref={committedRef} className={styles.layer} aria-hidden="true" />
      <canvas ref={liveRef} className={styles.layer} aria-hidden="true" />
      {HANDS.map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            cursorRefs.current[hand] = el;
          }}
          className={styles.cursor}
          data-hand={hand}
          aria-hidden="true"
        />
      ))}

      <div ref={stripRef} className={styles.strip} role="toolbar" aria-label={t.palette}>
        {PALETTE.map((item, i) => (
          <PaletteCell
            key={item.id}
            index={i}
            selected={selected === i}
            armed={clearArmed && i === CLEAR_INDEX}
            divider={i === 6}
            cellRef={(el) => {
              cellRefs.current[i] = el;
            }}
            swatchRef={(el) => {
              swatchRefs.current[i] = el;
            }}
            ringRef={(el) => {
              ringRefs.current[i] = el;
            }}
            onClick={() => handleCellRef.current?.(i)}
          />
        ))}
        <p ref={labelRef} className={styles.label} aria-live="polite" />
      </div>

      <p ref={hintRef} className={styles.hint} aria-live="polite">
        {t.hint.noHand}
      </p>

      {showDebug && (
        <div ref={debugRef} className={styles.debug} aria-label={t.debugPanel}>
          <div className={`${styles.debugRow} ${styles.debugHead}`}>
            <span />
            {HANDS.map((hand) => (
              <span key={hand}>{t.hand[hand]}</span>
            ))}
          </div>
          {DEBUG_ROWS.map((key) => (
            <div key={key} className={styles.debugRow}>
              <span>{t.debug[key]}</span>
              {HANDS.map((hand) => (
                <span
                  key={hand}
                  ref={(el) => {
                    valueRefs.current[hand][key] = el;
                  }}
                >
                  -
                </span>
              ))}
            </div>
          ))}
          <div className={styles.debugRow}>
            <span>{t.duplicate}</span>
            <span />
            <span ref={duplicateRef}>-</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** 도구 칸에 쓰는 글자 */
const TOOL_GLYPH: Partial<Record<(typeof PALETTE)[number]["kind"], string>> = {
  undo: "↶",
  eraser: "⌫",
  save: "↓",
  clear: "✕",
};

/** 팔레트 칸 하나. 첫 도구 칸(되돌리기) 앞에는 구분선이 붙는다 */
function PaletteCell({
  index,
  selected,
  armed,
  divider,
  cellRef,
  swatchRef,
  ringRef,
  onClick,
}: {
  index: number;
  selected: boolean;
  armed: boolean;
  divider: boolean;
  cellRef: (el: HTMLButtonElement | null) => void;
  swatchRef: (el: HTMLSpanElement | null) => void;
  ringRef: (el: HTMLSpanElement | null) => void;
  onClick: () => void;
}) {
  const locale = useLocale();
  const item = PALETTE[index];
  const isColor = item.kind === "color";
  return (
    <>
      {divider && <span className={styles.divider} aria-hidden="true" />}
      <button
        ref={cellRef}
        type="button"
        className={styles.cell}
        data-index={index}
        data-selected={selected || undefined}
        data-armed={armed || undefined}
        aria-label={paletteLabel(item, locale)}
        aria-pressed={isMomentary(item.kind) ? undefined : selected}
        onClick={onClick}
      >
        <span
          ref={swatchRef}
          className={isColor ? styles.swatch : `${styles.swatch} ${styles.tool}`}
          style={isColor ? { background: item.color } : undefined}
          aria-hidden="true"
        >
          {TOOL_GLYPH[item.kind] ?? null}
        </span>
        <span ref={ringRef} className={styles.ring} aria-hidden="true" />
        {armed && <span className={styles.armed}>{TEXT[locale].armed}</span>}
      </button>
    </>
  );
}
