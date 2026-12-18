import { PinchTracker, type PinchOptions, type PinchReleaseReason } from "@/lib/gesture/pinch";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import type { HandReadings } from "./hands";

export interface GestureSettings {
  pinch: PinchOptions;
  tapMaxMs: number;
  /** 탭 이동 허용치 = 손바닥 크기 × tapSlop (끌기 시작 여유도 같은 값) */
  tapSlop: number;
  panGain: number;
  zoomGain: number;
  velocityWindowMs: number;
  /** px/s */
  minFlingSpeed: number;
  minZoomDistPx: number;
}

export type GestureOp =
  /** 첫 접촉: 관성을 멈춘다 */
  | { kind: "stop" }
  | { kind: "pan"; dx: number; dy: number }
  /** 보기가 지금 위치·배율을 줌 기준으로 저장한다 */
  | { kind: "zoomStart"; mid: Vec2 }
  /** factor = (d / d0)^zoomGain, 기준 대비. mid0 아래 있던 내용점이 mid 아래로 온다 */
  | { kind: "zoom"; factor: number; mid0: Vec2; mid: Vec2 }
  /** 모든 접촉이 끝남. velocity 가 null 이면 관성 없음 (px/s, panGain 적용 후) */
  | { kind: "release"; velocity: Vec2 | null }
  /** 접촉을 시작한 지점 (화면 px) */
  | { kind: "tap"; point: Vec2 };

export type TapJudgment =
  | { ok: true; ms: number; move: number }
  | { ok: false; reason: "long"; ms: number }
  | { ok: false; reason: "move"; move: number }
  | { ok: false; reason: "twoHands" | "lost" | "fling" };

export type CursorState = "hidden" | "open" | "held" | "grace";
export type GestureMode = "idle" | "press" | "drag" | "zoom";

export interface GestureOutput {
  ops: GestureOp[];
  /** 이번 프레임에 끝난 접촉의 탭 판정. 없으면 null */
  judgment: TapJudgment | null;
  cursors: Record<Hand, { state: CursorState; point: Vec2; ratio: number | null }>;
  mode: GestureMode;
}

const JUDGMENT_TEXT = defineText({
  ko: {
    tap: "탭",
    notTap: "탭 아님",
    long: "길다",
    move: "움직임",
    twoHands: "두 손",
    lost: "놓침",
    fling: "관성 멈춤",
  },
  en: {
    tap: "Tap",
    notTap: "Not a tap",
    long: "too long",
    move: "moved",
    twoHands: "two hands",
    lost: "hand lost",
    fling: "stopped a fling",
  },
});

export function formatJudgment(j: TapJudgment, locale: Locale = DEFAULT_LOCALE): string {
  const t = JUDGMENT_TEXT[locale];
  if (j.ok) return `${t.tap} · ${Math.round(j.ms)}ms · ${j.move.toFixed(2)}`;
  switch (j.reason) {
    case "long":
      return `${t.notTap} · ${t.long} ${Math.round(j.ms)}ms`;
    case "move":
      return `${t.notTap} · ${t.move} ${j.move.toFixed(2)}`;
    case "twoHands":
      return `${t.notTap} · ${t.twoHands}`;
    case "lost":
      return `${t.notTap} · ${t.lost}`;
    case "fling":
      return `${t.notTap} · ${t.fling}`;
  }
}

interface HandState {
  tracker: PinchTracker;
  held: boolean;
  /** 접촉 지점 = 날 지점 + offset. 얼었으면 그대로 */
  contact: Vec2;
  offset: Vec2;
  frozen: boolean;
  /** 집게 설정이 바뀐 뒤: 한 번 펴거나 사라질 때까지 잡기로 치지 않는다 */
  needsOpen: boolean;
}

interface Sample {
  t: number;
  p: Vec2;
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const midOf = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * 손별 집게 → 화면 조작 목록. 폰 터치처럼: 한 손 집고 끌기, 두 손 벌려 줌, 짧게 집었다 펴면 탭.
 * 설계 5.2~5.5.
 */
export class GalleryGestures {
  private settings: GestureSettings;
  private hands!: Record<Hand, HandState>;
  private mode: GestureMode = "idle";

  // 접촉 묶음 (첫 잡기 ~ 모든 접촉 끝)
  private startPoint: Vec2 = { x: 0, y: 0 };
  private startT = 0;
  private startPalm = 100;
  private maxMove = 0;
  private twoHands = false;
  private flingStop = false;
  private activeHand: Hand | null = null;
  private lastPoint: Vec2 = { x: 0, y: 0 };
  private samples: Sample[] = [];
  private mid0: Vec2 = { x: 0, y: 0 };
  private d0 = 1;

  /** 집게 설정이 접촉 중에 바뀌어 다음 프레임에 관성 없는 놓기를 내보낸다 */
  private pendingRelease = false;

  /** 가장 최근 탭 판정 (기록용) */
  lastJudgment: TapJudgment | null = null;

  constructor(settings: GestureSettings) {
    this.settings = settings;
    this.makeHands();
  }

  /**
   * 조절판 값을 바꾼다. 집게 값이 그대로면 접촉을 이어 간다.
   * 집게 값이 바뀌면 손별 판정을 새로 만들고, 접촉 중이었으면 다음 프레임에 관성 없는 놓기를 내보낸다 (탭 아님).
   * 이미 집고 있던 손은 한 번 펴야 다시 잡힌다.
   */
  setSettings(settings: GestureSettings): void {
    const a = this.settings.pinch;
    const b = settings.pinch;
    const pinchChanged =
      a.close !== b.close || a.open !== b.open || a.frames !== b.frames || a.releaseFrames !== b.releaseFrames || a.graceMs !== b.graceMs;
    this.settings = settings;
    if (!pinchChanged) return;
    this.makeHands(true);
    if (this.mode !== "idle") this.pendingRelease = true;
    this.mode = "idle";
    this.samples = [];
    this.activeHand = null;
  }

  reset(): void {
    this.makeHands();
    this.pendingRelease = false;
    this.mode = "idle";
    this.samples = [];
    this.activeHand = null;
  }

  private makeHands(needsOpen = false): void {
    const make = (): HandState => ({
      needsOpen,
      tracker: new PinchTracker(this.settings.pinch),
      held: false,
      contact: { x: 0, y: 0 },
      offset: { x: 0, y: 0 },
      frozen: false,
    });
    this.hands = { Left: make(), Right: make() };
  }

  update(readings: HandReadings, tMs: number, viewMoving: boolean): GestureOutput {
    const s = this.settings;
    const ops: GestureOp[] = [];
    let judgment: TapJudgment | null = null;
    let grabbedAny = false;
    const grabbed = new Set<Hand>();
    let endReason: PinchReleaseReason | null = null;

    if (this.pendingRelease) {
      this.pendingRelease = false;
      ops.push({ kind: "release", velocity: null });
    }

    // 1. 손별 집게 상태와 접촉 지점 (얼리기)
    for (const slot of HANDS) {
      const h = this.hands[slot];
      const r = readings[slot];
      if (h.needsOpen) {
        if (r.visible && (r.ratio ?? 0) < s.pinch.open) {
          h.held = false;
          h.frozen = false;
          continue;
        }
        h.needsOpen = false;
        h.tracker = new PinchTracker(s.pinch);
      }
      const u = h.tracker.update(r.visible ? r.ratio : null, tMs);
      if (u.released) endReason = endReason === "lost" ? "lost" : u.released;
      h.held = u.held;
      if (!u.held) {
        h.frozen = false;
        continue;
      }
      if (u.grabbed) {
        grabbedAny = true;
        grabbed.add(slot);
        h.offset = { x: 0, y: 0 };
        h.frozen = false;
        h.contact = { ...r.point };
      } else if (!r.visible || (r.ratio ?? Infinity) > s.pinch.close) {
        h.frozen = true;
      } else {
        if (h.frozen) {
          h.offset = { x: h.contact.x - r.point.x, y: h.contact.y - r.point.y };
          h.frozen = false;
        }
        h.contact = { x: r.point.x + h.offset.x, y: r.point.y + h.offset.y };
      }
    }

    let held = HANDS.filter((k) => this.hands[k].held);
    const live = held.filter((k) => readings[k].visible);
    /** 이번 프레임 전부터 잡고 있던 보이는 손. 묶음은 이 손들로만 이어진다 */
    const continuing = live.filter((k) => !grabbed.has(k));

    // 2. 접촉 묶음 끝: 이어지는 보이는 접촉이 없는 채로 잡기·놓기가 일어났다 (모든 접촉을 놓은 보통의 끝도 여기).
    //    보이지 않는 손(손 놓침 유지 중)은 여기서 유예를 거둔다 — 내린 손이 남은 손의 탭·끌기를 막지 않게.
    //    유예는 보이는 접촉이 이어지는 동안(깜빡임, 줌 중 한 손 놓침)만 산다.
    if (continuing.length === 0 && (grabbedAny || endReason !== null)) {
      for (const k of held) {
        if (readings[k].visible) continue;
        const h = this.hands[k];
        h.held = false;
        h.frozen = false;
        h.tracker.reset();
        endReason ??= "lost";
      }
      held = live;
      if (this.mode !== "idle") {
        const velocity = endReason === "lost" || this.mode !== "drag" ? null : this.velocity();
        ops.push({ kind: "release", velocity });
        judgment = this.judge(endReason, tMs);
        if (judgment.ok) ops.push({ kind: "tap", point: { ...this.startPoint } });
        this.lastJudgment = judgment;
        this.mode = "idle";
        this.activeHand = null;
      }
    }

    // 3. 접촉 묶음 시작
    if (this.mode === "idle" && held.length > 0 && grabbedAny) {
      ops.push({ kind: "stop" });
      const first = held[0];
      this.startPoint = { ...this.hands[first].contact };
      this.startT = tMs;
      this.startPalm = readings[first].palmPx;
      this.maxMove = 0;
      this.twoHands = false;
      this.flingStop = viewMoving;
      this.activeHand = first;
      this.lastPoint = { ...this.startPoint };
      this.samples = [];
      this.mode = "press";
    }

    if (this.mode !== "idle") {
      if (live.length >= 2) this.twoHands = true;

      if (live.length === 2) {
        // 4. 두 손 줌
        const a = this.hands[live[0]].contact;
        const b = this.hands[live[1]].contact;
        const mid = midOf(a, b);
        const d = Math.max(dist(a, b), s.minZoomDistPx);
        if (this.mode !== "zoom") {
          this.mode = "zoom";
          this.mid0 = mid;
          this.d0 = d;
          ops.push({ kind: "zoomStart", mid });
        } else {
          ops.push({ kind: "zoom", factor: Math.pow(d / this.d0, s.zoomGain), mid0: this.mid0, mid });
        }
      } else {
        // 5. 한 손 (또는 한 손만 보임). 다른 손이 유예 중이어도 보이는 손으로 끈다. 줌에서 왔으면 배율은 그 값에 멈춘다
        const hand = live[0] ?? held[0];
        const h = this.hands[hand];
        const visible = readings[hand].visible;
        if (hand !== this.activeHand || this.mode === "zoom") {
          // 손이 바뀜 / 줌에서 한 손으로: 끌기 기준을 새로 잡는다 (튀지 않게, 관성 표본도 비움)
          this.activeHand = hand;
          this.lastPoint = { ...h.contact };
          this.samples = [];
          this.mode = "drag";
        } else if (visible) {
          const p = h.contact;
          if (this.mode === "press") {
            const move = dist(p, this.startPoint);
            this.maxMove = Math.max(this.maxMove, move);
            const slopPx = s.tapSlop * this.startPalm;
            if (move > slopPx) {
              this.mode = "drag";
              const k = slopPx / move;
              this.lastPoint = {
                x: this.startPoint.x + (p.x - this.startPoint.x) * k,
                y: this.startPoint.y + (p.y - this.startPoint.y) * k,
              };
            }
          }
          if (this.mode === "drag") {
            this.maxMove = Math.max(this.maxMove, dist(p, this.startPoint));
            const dx = (p.x - this.lastPoint.x) * s.panGain;
            const dy = (p.y - this.lastPoint.y) * s.panGain;
            if (dx !== 0 || dy !== 0) ops.push({ kind: "pan", dx, dy });
            this.lastPoint = { ...p };
            if (!h.frozen) this.pushSample(tMs, p);
          }
        }
      }
    }

    const cursors = {} as GestureOutput["cursors"];
    for (const slot of HANDS) {
      const h = this.hands[slot];
      const r = readings[slot];
      const state: CursorState = h.held ? (r.visible ? "held" : "grace") : r.visible ? "open" : "hidden";
      cursors[slot] = { state, point: h.held ? { ...h.contact } : { ...r.point }, ratio: r.ratio };
    }

    return { ops, judgment, cursors, mode: this.mode };
  }

  private pushSample(t: number, p: Vec2): void {
    this.samples.push({ t, p: { ...p } });
    const keep = this.settings.velocityWindowMs * 3;
    while (this.samples.length > 2 && t - this.samples[0].t > keep) this.samples.shift();
  }

  /** 얼리기 전 마지막 velocityWindowMs 동안의 속도 (px/s, panGain 적용) */
  private velocity(): Vec2 | null {
    const n = this.samples.length;
    if (n < 2) return null;
    const last = this.samples[n - 1];
    let first = last;
    for (let i = n - 2; i >= 0; i--) {
      if (last.t - this.samples[i].t > this.settings.velocityWindowMs) break;
      first = this.samples[i];
    }
    const dt = (last.t - first.t) / 1000;
    if (dt <= 0) return null;
    const g = this.settings.panGain;
    const v = { x: ((last.p.x - first.p.x) / dt) * g, y: ((last.p.y - first.p.y) / dt) * g };
    return Math.hypot(v.x, v.y) < this.settings.minFlingSpeed ? null : v;
  }

  private judge(endReason: PinchReleaseReason | null, tMs: number): TapJudgment {
    if (this.twoHands) return { ok: false, reason: "twoHands" };
    if (endReason === "lost") return { ok: false, reason: "lost" };
    if (this.flingStop) return { ok: false, reason: "fling" };
    const ms = tMs - this.startT;
    if (ms > this.settings.tapMaxMs) return { ok: false, reason: "long", ms };
    const move = this.maxMove / this.startPalm;
    if (move > this.settings.tapSlop) return { ok: false, reason: "move", move };
    return { ok: true, ms, move };
  }
}
