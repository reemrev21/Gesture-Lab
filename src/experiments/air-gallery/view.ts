import type { Size, Vec2 } from "@/lib/gesture/types";
import type { GestureOp } from "./gestures";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewOptions {
  /** 내용 크기 (격자: 벽 CSS px, 단독 보기: 원본 이미지 px) */
  content: Size;
  /** 내용이 화면보다 클 때 끝을 맞추는 영역 (뷰포트) */
  bounds: Rect;
  /** 내용이 작을 때 가운데 두는 영역 (격자: 뷰포트, 단독 보기: 왼쪽 64%) */
  fit: Rect;
  minScale: number;
  maxScale: number;
  /** true 면 minScale 아래로 저항 없이 내려간다 (단독 보기 닫기). 하한은 minScale × SOFT_MIN_FLOOR */
  softMin: boolean;
  /** 관성 속도 감속 시간 상수(ms) */
  frictionMs: number;
}

/** 고무줄 강도. 넘은 양 o, 길이 L 에 대해 보이는 넘침 = L(1 − 1/(o·K/L + 1)) */
const RUBBER_K = 0.55;
/** 배율 고무줄의 길이 (자연로그 단위). 최대 약 1.5배 더 간다 */
const SCALE_RUBBER_L = 0.4;
/** 끝으로 돌아오는 시간 상수(ms) */
const SPRING_MS = 120;
/** 끝을 넘은 관성의 감속 시간 상수(ms) */
const EDGE_FRICTION_MS = 40;
/** px/s. 관성이 이보다 느리면 멈춘다 */
const STOP_SPEED = 20;
const SOFT_MIN_FLOOR = 0.3;

export function fitScale(content: Size, fit: Rect): number {
  return Math.min(fit.width / content.width, fit.height / content.height);
}

function rubber(v: number, lo: number, hi: number, length: number): number {
  if (v >= lo && v <= hi) return v;
  const edge = v < lo ? lo : hi;
  const o = Math.abs(v - edge);
  const shown = length * (1 - 1 / ((o * RUBBER_K) / length + 1));
  return v < lo ? lo - shown : hi + shown;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * 화면 = 내용 × scale + (x, y).
 * 고무줄 전 "원시" 위치·배율을 두고, 보이는 값은 원시 값에 고무줄을 씌워 계산한다.
 */
export class PanZoomView {
  private opts: ViewOptions;
  private rx = 0;
  private ry = 0;
  private rLog = 0;
  private vx = 0;
  private vy = 0;
  private momentum = false;
  private touching = false;
  private settling = false;
  /** 줌 기준: 원시 좌표계에서 가운데 지점 아래의 내용점 */
  private zoomBaseLog = 0;
  private zoomAnchor: Vec2 = { x: 0, y: 0 };
  /** 배율이 되돌아올 때 붙잡아 둘 화면 지점 */
  private pivot: Vec2 = { x: 0, y: 0 };

  constructor(opts: ViewOptions, initial: { scale: number; center?: Vec2 }) {
    this.opts = { ...opts };
    this.rLog = Math.log(initial.scale);
    const c = initial.center ?? { x: opts.content.width / 2, y: opts.content.height / 2 };
    const f = opts.fit;
    this.rx = f.x + f.width / 2 - c.x * initial.scale;
    this.ry = f.y + f.height / 2 - c.y * initial.scale;
    this.snapInside();
    this.pivot = this.boundsCenter();
  }

  // ── 보이는 값 ──

  private logRange(): [number, number] {
    const { minScale, maxScale, softMin } = this.opts;
    return [Math.log(softMin ? minScale * SOFT_MIN_FLOOR : minScale), Math.log(maxScale)];
  }

  get scale(): number {
    const [lo, hi] = this.logRange();
    return Math.exp(rubber(this.rLog, lo, hi, SCALE_RUBBER_L));
  }

  /** 배율 s 에서 위치가 있어도 되는 범위 */
  private axisRange(axis: "x" | "y", s: number): [number, number] {
    const { bounds, fit, content } = this.opts;
    const size = (axis === "x" ? content.width : content.height) * s;
    const b0 = axis === "x" ? bounds.x : bounds.y;
    const bLen = axis === "x" ? bounds.width : bounds.height;
    const f0 = axis === "x" ? fit.x : fit.y;
    const fLen = axis === "x" ? fit.width : fit.height;
    if (size <= fLen) {
      const c = f0 + (fLen - size) / 2;
      return [c, c];
    }
    const a = b0;
    const b = b0 + bLen - size;
    return [Math.min(a, b), Math.max(a, b)];
  }

  private shown(axis: "x" | "y", raw: number, s: number): number {
    const [lo, hi] = this.axisRange(axis, s);
    const len = axis === "x" ? this.opts.bounds.width : this.opts.bounds.height;
    return rubber(raw, lo, hi, len);
  }

  get x(): number {
    return this.shown("x", this.rx, this.scale);
  }

  get y(): number {
    return this.shown("y", this.ry, this.scale);
  }

  get moving(): boolean {
    return this.momentum || this.settling;
  }

  speed(): number {
    return this.momentum ? Math.hypot(this.vx, this.vy) : 0;
  }

  toContent(p: Vec2): Vec2 {
    const s = this.scale;
    return { x: (p.x - this.x) / s, y: (p.y - this.y) / s };
  }

  // ── 바꾸기 ──

  /**
   * 창 크기가 바뀌었을 때. 화면 가운데 아래 내용점을 지킨다.
   * scale 을 주면 그 배율로 (기준 배율 대비 비율을 지키려고 부르는 쪽이 계산), 없으면 지금 배율. 어느 쪽이든 새 범위로 자른다.
   */
  setLayout(bounds: Rect, fit: Rect, minScale: number, maxScale: number, scale?: number): void {
    const oldCenter = this.boundsCenter();
    const c = this.toContent(oldCenter);
    this.opts = { ...this.opts, bounds, fit, minScale, maxScale };
    const s = clamp(scale ?? this.scale, minScale, maxScale);
    this.rLog = Math.log(s);
    const nc = this.boundsCenter();
    this.rx = nc.x - c.x * s;
    this.ry = nc.y - c.y * s;
    this.snapInside();
    this.momentum = false;
    this.settling = false;
  }

  /** 관성 감속 시간 상수를 바꾼다 (조절판). 지금 관성에도 바로 적용된다 */
  setFrictionMs(ms: number): void {
    this.opts = { ...this.opts, frictionMs: ms };
  }

  apply(op: GestureOp): void {
    switch (op.kind) {
      case "stop":
        this.momentum = false;
        this.vx = this.vy = 0;
        this.touching = true;
        this.settling = false;
        break;
      case "pan":
        this.rx += op.dx;
        this.ry += op.dy;
        break;
      case "zoomStart": {
        const s = this.scale;
        this.zoomBaseLog = this.rLog;
        this.zoomAnchor = { x: (op.mid.x - this.rx) / s, y: (op.mid.y - this.ry) / s };
        this.pivot = { ...op.mid };
        break;
      }
      case "zoom": {
        this.rLog = this.zoomBaseLog + Math.log(op.factor);
        const s = this.scale;
        this.rx = op.mid.x - this.zoomAnchor.x * s;
        this.ry = op.mid.y - this.zoomAnchor.y * s;
        this.pivot = { ...op.mid };
        break;
      }
      case "release":
        this.touching = false;
        if (op.velocity) {
          this.vx = op.velocity.x;
          this.vy = op.velocity.y;
          this.momentum = true;
        }
        this.settling = true;
        break;
      case "tap":
        break;
    }
  }

  step(dtMs: number): void {
    if (dtMs <= 0) return;
    if (this.momentum) {
      const s = this.scale;
      const [xlo, xhi] = this.axisRange("x", s);
      const [ylo, yhi] = this.axisRange("y", s);
      this.rx += (this.vx * dtMs) / 1000;
      this.ry += (this.vy * dtMs) / 1000;
      const outX = this.rx < xlo || this.rx > xhi;
      const outY = this.ry < ylo || this.ry > yhi;
      this.vx *= Math.exp(-dtMs / (outX ? EDGE_FRICTION_MS : this.opts.frictionMs));
      this.vy *= Math.exp(-dtMs / (outY ? EDGE_FRICTION_MS : this.opts.frictionMs));
      // 끝을 넘은 축은 거의 멈췄으면 그 축만 멈춘다 (다른 축 관성이 남아도 스프링이 바로 당기게)
      if (outX && Math.abs(this.vx) < STOP_SPEED) this.vx = 0;
      if (outY && Math.abs(this.vy) < STOP_SPEED) this.vy = 0;
      if (Math.hypot(this.vx, this.vy) < STOP_SPEED) {
        this.momentum = false;
        this.vx = this.vy = 0;
      }
    }
    if (this.touching) return;

    const k = Math.exp(-dtMs / SPRING_MS);
    // 배율을 한계 안으로 (pivot 아래 내용점 유지)
    const lo = Math.log(this.opts.minScale);
    const hi = Math.log(this.opts.maxScale);
    const target = clamp(this.rLog, lo, hi);
    let busy = this.momentum;
    if (Math.abs(this.rLog - target) > 1e-4) {
      const before = this.scale;
      const next = target + (this.rLog - target) * k;
      this.rLog = Math.abs(next - target) < 1e-4 ? target : next;
      const ratio = this.scale / before;
      this.rx = this.pivot.x - (this.pivot.x - this.rx) * ratio;
      this.ry = this.pivot.y - (this.pivot.y - this.ry) * ratio;
      busy = true;
    }
    // 위치를 범위 안으로
    const s = this.scale;
    for (const axis of ["x", "y"] as const) {
      const [alo, ahi] = this.axisRange(axis, s);
      const raw = axis === "x" ? this.rx : this.ry;
      const t = clamp(raw, alo, ahi);
      if (raw === t) continue;
      const v = axis === "x" ? this.vx : this.vy;
      // 관성이 아직 바깥으로 밀고 있으면 감속에 맡긴다
      if (this.momentum && Math.sign(v) === Math.sign(raw - t) && v !== 0) {
        busy = true;
        continue;
      }
      let next = t + (raw - t) * k;
      if (Math.abs(next - t) < 0.25) next = t;
      if (axis === "x") this.rx = next;
      else this.ry = next;
      if (next !== t) busy = true;
    }
    this.settling = busy;
  }

  private boundsCenter(): Vec2 {
    const b = this.opts.bounds;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  private snapInside(): void {
    const s = this.scale;
    const [xlo, xhi] = this.axisRange("x", s);
    const [ylo, yhi] = this.axisRange("y", s);
    this.rx = clamp(this.rx, xlo, xhi);
    this.ry = clamp(this.ry, ylo, yhi);
  }
}
