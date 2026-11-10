import type { config } from "@/lib/config";
import type { Vec2, Vec3 } from "@/lib/gesture/types";

/**
 * 감상 화면의 트랙볼: 손 움직임(화면 높이 단위, y 아래로 +)을 화면 축 기준 자유 회전으로 바꾸고,
 * 놓으면 관성으로 잠깐 돌다 선다. 핀치 비율로 1~4배 확대한다.
 *
 * - 회전은 화면(카메라) 축 기준이라 새 회전을 왼쪽에서 곱한다 (q = qDelta · q). 뒤집혀 있어도 손을 오른쪽으로 끌면
 *   보이는 면이 오른쪽으로 간다.
 * - 작은 움직임은 "줄 당기기"로 무시한다: 앵커에서 deadzone 안의 떨림은 버리고, 넘으면 넘은 만큼만 돌린다.
 * - 놓기 직전 releaseUndoS 의 움직임(손을 거두며 생긴 회전)은 되돌리고, 관성은 그 앞 구간의 속도로 낸다.
 */

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type TrackballOptions = typeof config.museum.view;

interface Sample<T> {
  t: number;
  v: T;
}

const EPS_T = 1e-6;
/** 되돌리기 기록을 이만큼(초) 둔다 — 내리기 가드의 undoFromS 가 놓기 창보다 오래전일 수 있다 */
const HISTORY_S = 2;
const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function normalize(q: Quat): Quat {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

function axisAngle(ax: number, ay: number, az: number, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(angle / 2) };
}

/** 회전 벡터(축 × 각, rad)를 쿼터니언으로 */
function fromRotationVector(rx: number, ry: number, rz: number): Quat {
  const angle = Math.hypot(rx, ry, rz);
  if (angle < 1e-12) return { ...IDENTITY };
  return axisAngle(rx / angle, ry / angle, rz / angle, angle);
}

/** 쿼터니언을 회전 벡터(축 × 각, rad)로. 짧은 쪽 회전 */
function toRotationVector(q: Quat): Vec3 {
  const s = q.w < 0 ? -1 : 1;
  const w = Math.min(1, q.w * s);
  const angle = 2 * Math.acos(w);
  const sinHalf = Math.sqrt(Math.max(0, 1 - w * w));
  if (sinHalf < 1e-9) return { x: 0, y: 0, z: 0 };
  const k = (angle / sinHalf) * s;
  return { x: q.x * k, y: q.y * k, z: q.z * k };
}

export function quatInverse(q: Quat): Quat {
  const n = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w || 1;
  return { x: -q.x / n, y: -q.y / n, z: -q.z / n, w: q.w / n };
}

export function rotateVec(q: Quat, v: Vec3): Vec3 {
  const p = quatMultiply(quatMultiply(q, { x: v.x, y: v.y, z: v.z, w: 0 }), quatInverse(q));
  return { x: p.x, y: p.y, z: p.z };
}

/** XYZ 오일러(도) → 쿼터니언. three 의 Euler("XYZ") 와 같은 순서 (q = qx · qy · qz) */
export function quatFromEulerDeg(d: [number, number, number]): Quat {
  const r = Math.PI / 180;
  const qx = axisAngle(1, 0, 0, d[0] * r);
  const qy = axisAngle(0, 1, 0, d[1] * r);
  const qz = axisAngle(0, 0, 1, d[2] * r);
  return normalize(quatMultiply(quatMultiply(qx, qy), qz));
}

/** 기록에서 t 이하 마지막 값 (없으면 가장 오래된 값) */
function valueAt<T>(hist: Sample<T>[], t: number): T {
  let v = hist[0].v;
  for (const s of hist) {
    if (s.t <= t + EPS_T) v = s.v;
    else break;
  }
  return v;
}

function prune<T>(hist: Sample<T>[], now: number) {
  while (hist.length > 2 && hist[1].t < now - HISTORY_S) hist.shift();
}

export class Trackball {
  private q: Quat;
  private z = 1;
  private omega: Vec3 = { x: 0, y: 0, z: 0 };
  private initial: Quat;

  // 드래그
  private dragging = false;
  private dragStarted = false;
  private dragStartT = 0;
  private p0: Vec2 = { x: 0, y: 0 };
  private anchor: Vec2 = { x: 0, y: 0 };
  private qHist: Sample<Quat>[] = [];

  // 핀치
  private pinching = false;
  private pinchStartT = 0;
  private logAnchor = 0;
  private zHist: Sample<number>[] = [];

  constructor(
    private readonly opts: TrackballOptions,
    initial: Quat,
  ) {
    this.initial = { ...initial };
    this.q = { ...initial };
  }

  /** 카메라 공간 회전 (+Z 가 카메라 쪽) */
  get orientation(): Quat {
    return { ...this.q };
  }

  get zoom(): number {
    return this.z;
  }

  get spinning(): boolean {
    return this.omega.x !== 0 || this.omega.y !== 0 || this.omega.z !== 0;
  }

  beginDrag(p: Vec2, tS: number): void {
    this.halt();
    this.dragging = true;
    this.dragStarted = false;
    this.dragStartT = tS;
    this.p0 = { ...p };
    this.qHist = [{ t: tS, v: { ...this.q } }];
  }

  drag(p: Vec2, tS: number): void {
    if (!this.dragging) return;
    const o = this.opts;
    if (!this.dragStarted) {
      if (Math.hypot(p.x - this.p0.x, p.y - this.p0.y) < o.dragSlop) {
        this.record(tS);
        return;
      }
      this.dragStarted = true;
      this.anchor = { ...p };
      this.record(tS);
      return;
    }
    const dx = p.x - this.anchor.x;
    const dy = p.y - this.anchor.y;
    const len = Math.hypot(dx, dy);
    if (len > o.deadzone) {
      const keep = 1 - o.deadzone / len;
      this.rotateScreen(dx * keep, dy * keep);
      this.anchor = { x: p.x - (dx / len) * o.deadzone, y: p.y - (dy / len) * o.deadzone };
    }
    this.record(tS);
  }

  /** undoFromS: 이 시각 이후 회전은 되돌리고 관성 없음 */
  endDrag(tS: number, undoFromS?: number): void {
    if (!this.dragging) return;
    this.dragging = false;
    const o = this.opts;
    const cut = Math.max(this.dragStartT, Math.min(tS - o.releaseUndoS, undoFromS ?? Infinity));
    const hist = this.qHist;
    this.q = { ...valueAt(hist, cut) };
    this.omega = { x: 0, y: 0, z: 0 };
    if (undoFromS !== undefined || !this.dragStarted) return;

    // [cut - window, cut] 구간의 각속도
    let a: Sample<Quat> | null = null;
    let b: Sample<Quat> | null = null;
    for (const s of hist) {
      if (s.t > cut + EPS_T) break;
      a = s;
      if (!b && s.t >= cut - o.velocityWindowS - EPS_T) b = s;
    }
    if (!a || !b) return;
    const span = a.t - b.t;
    if (span < o.minVelocitySpanS - EPS_T) return;
    const r = toRotationVector(quatMultiply(a.v, quatInverse(b.v)));
    let w = { x: r.x / span, y: r.y / span, z: r.z / span };
    const mag = Math.hypot(w.x, w.y, w.z);
    if (mag < o.minFlingRadS) return;
    if (mag > o.maxFlingRadS) {
      const k = o.maxFlingRadS / mag;
      w = { x: w.x * k, y: w.y * k, z: w.z * k };
    }
    this.omega = w;
  }

  beginPinch(ratio: number, tS: number): void {
    this.halt();
    this.pinching = true;
    this.pinchStartT = tS;
    this.logAnchor = Math.log(Math.max(ratio, this.opts.minPinchRatio));
    this.zHist = [{ t: tS, v: this.z }];
  }

  pinch(ratio: number, tS: number): void {
    if (!this.pinching) return;
    const o = this.opts;
    const l = Math.log(Math.max(ratio, o.minPinchRatio));
    const dz = Math.log(1 + o.pinchDeadband);
    const d = l - this.logAnchor;
    if (Math.abs(d) > dz) {
      const move = d - Math.sign(d) * dz;
      this.z = Math.min(o.maxZoom, Math.max(o.minZoom, this.z * Math.exp(o.zoomGain * move)));
      this.logAnchor = l - Math.sign(d) * dz;
    }
    this.zHist.push({ t: tS, v: this.z });
    prune(this.zHist, tS);
  }

  endPinch(tS: number): void {
    if (!this.pinching) return;
    this.pinching = false;
    const cut = Math.max(this.pinchStartT, tS - this.opts.releaseUndoS);
    this.z = valueAt(this.zHist, cut);
  }

  /** 돌리기·확대를 지금 자세 그대로 끝낸다 (되돌림·관성 없음) */
  release(): void {
    this.dragging = false;
    this.pinching = false;
    this.halt();
  }

  /**
   * 화면 속도(화면 높이/s)로 던진다. 같은 방향으로 끈 것처럼 돌고, minFlingRadS 보다 느리면 서고 maxFlingRadS 에서 자른다.
   */
  fling(v: Vec2): void {
    const o = this.opts;
    const k = o.radPerUnit / this.z;
    let w = { x: v.y * k, y: v.x * k, z: 0 };
    const mag = Math.hypot(w.x, w.y);
    if (mag < o.minFlingRadS) {
      this.halt();
      return;
    }
    if (mag > o.maxFlingRadS) w = { x: (w.x * o.maxFlingRadS) / mag, y: (w.y * o.maxFlingRadS) / mag, z: 0 };
    this.omega = w;
  }

  /** 관성만 멈춘다 */
  halt(): void {
    this.omega = { x: 0, y: 0, z: 0 };
  }

  /** 관성 진행 */
  step(dtS: number): void {
    if (!this.spinning || dtS <= 0) return;
    const w = this.omega;
    this.q = normalize(quatMultiply(fromRotationVector(w.x * dtS, w.y * dtS, w.z * dtS), this.q));
    const k = Math.exp(-dtS / this.opts.flingTauS);
    this.omega = { x: w.x * k, y: w.y * k, z: w.z * k };
    if (Math.hypot(this.omega.x, this.omega.y, this.omega.z) < this.opts.stopRadS) this.halt();
  }

  reset(initial?: Quat): void {
    if (initial) this.initial = { ...initial };
    this.q = { ...this.initial };
    this.z = 1;
    this.halt();
    this.dragging = false;
    this.pinching = false;
    this.qHist = [];
    this.zHist = [];
  }

  /** 화면 축 기준 회전: dx 는 +Y 축, dy 는 +X 축 (k = radPerUnit / zoom) */
  private rotateScreen(dx: number, dy: number) {
    const k = this.opts.radPerUnit / this.z;
    const delta = fromRotationVector(dy * k, dx * k, 0);
    this.q = normalize(quatMultiply(delta, this.q));
  }

  private record(tS: number) {
    this.qHist.push({ t: tS, v: { ...this.q } });
    prune(this.qHist, tS);
  }
}
