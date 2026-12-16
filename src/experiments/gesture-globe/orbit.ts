import type { config } from "@/lib/config";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { type GlobeView, radPerPx, rad, screenXToYaw } from "./geo";

export type EndReason = "released" | "lost";
export interface FlyTarget {
  lat: number;
  lon: number;
  zoom: number;
  offsetX: number;
}

type Opts = typeof config.globe.orbit;

const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const EPS = 1e-9;

/** lon 을 (−π, π] 안으로. */
function wrapLon(l: number): number {
  const w = ((((l + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  return w === -Math.PI ? Math.PI : w;
}

const easeInOutCubic = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/** 한계를 넘은 양에 rubber 를 곱한다. */
function rubberize(raw: number, lo: number, hi: number, rubber: number): number {
  if (raw > hi) return hi + (raw - hi) * rubber;
  if (raw < lo) return lo + (raw - lo) * rubber;
  return raw;
}
function unrubberize(v: number, lo: number, hi: number, rubber: number): number {
  if (v > hi) return hi + (v - hi) / rubber;
  if (v < lo) return lo + (v - lo) / rubber;
  return v;
}

interface DragSample {
  t: number;
  lat: number;
  lonAcc: number; // 누적(풀린) lon
}
interface PinchSample {
  t: number;
  zoom: number;
}

interface Fly {
  from: FlyTarget;
  to: FlyTarget;
  elapsed: number;
}

/** offsetX 만 따로 옮기는 중. 날아가기·끌기·핀치·관성과 상관없이 flyS 동안 같은 곡선으로 간다. */
interface OffsetMove {
  from: number;
  to: number;
  elapsed: number;
}

/**
 * 한 번의 끌기는 한 축만 움직인다: 지축 회전(yaw) 또는 남북 기울이기(tilt). slop 원을 넘는 순간의 방향으로 정한다.
 * 손이 rearmHoldS 동안 멈추면 축을 풀어, 다시 움직이는 방향으로 새로 고른다 (주먹을 쥐지 않고도 방향을 바꾼다).
 */
type DragAxis = "yaw" | "tilt";

/** 보기 상태: 회전·관성·핀치 배율·날아가기. three 를 모른다. */
export class Orbit {
  readonly view: GlobeView;
  private drag_: {
    anchor: Vec2; // 아직 slop 안이면 시작점, 넘은 뒤에는 직전 점
    engaged: boolean;
    axis: DragAxis; // engaged 뒤에만 뜻이 있다
    slopPx: number; // 걸리려면 anchor 에서 이만큼 벗어나야 한다: 처음엔 dragSlopPx, 멈췄다 풀린 뒤엔 rearmSlopPx
    still: { at: Vec2; since: number }; // 손이 rearmSlopPx 안에 머물기 시작한 자리와 시각
    rawLat: number;
    lonAcc: number;
    hist: DragSample[];
  } | null = null;
  private pinch_: { z0Log: number; r0: number; hist: PinchSample[] } | null = null;
  private vel = 0; // lon rad/s
  /** 놓은 뒤 되돌아갈 기울기(놓기 시점의 lat). step 에서 settleRate 로 다가간다 — 튀지 않게 */
  private latGoal: number | null = null;
  /** 놓은 뒤 되돌릴 lon(rad): 놓기 시점 뒤에 쓸던 방향과 거꾸로 간 만큼. step 에서 settleRate 로 다가간다 */
  private lonUndo = 0;
  private fly: Fly | null = null;
  private offset: OffsetMove | null = null;

  constructor(private readonly o: Opts) {
    this.view = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
    this.reset();
  }

  private get tiltMax() {
    return rad(this.o.maxTiltDeg);
  }

  beginDrag(p: Vec2, tS: number): void {
    this.fly = null;
    this.vel = 0;
    this.lonUndo = 0;
    this.latGoal = null; // 되돌아가던 중이면 지금 자리에서 이어 잡는다
    const rawLat = unrubberize(this.view.lat, -this.tiltMax, this.tiltMax, this.o.rubber);
    this.drag_ = {
      anchor: { ...p },
      engaged: false,
      axis: "yaw",
      slopPx: this.o.dragSlopPx,
      still: { at: { ...p }, since: tS },
      rawLat,
      lonAcc: 0,
      hist: [{ t: tS, lat: this.view.lat, lonAcc: 0 }],
    };
  }

  drag(p: Vec2, tS: number, viewport: Size): void {
    const d = this.drag_;
    if (!d) return;
    if (!d.engaged) {
      const dx = p.x - d.anchor.x;
      const dy = p.y - d.anchor.y;
      const dist = Math.hypot(dx, dy);
      if (dist > d.slopPx) {
        // slop 원 위의 교차점부터 따라간다 (넘은 만큼만 반영).
        const k = d.slopPx / dist;
        d.anchor = { x: d.anchor.x + dx * k, y: d.anchor.y + dy * k };
        d.engaged = true;
        // 축은 걸리는 순간 정한다: 세로에서 tiltConeDeg 안이면 기울이기, 아니면 돌리기.
        d.axis = Math.atan2(Math.abs(dx), Math.abs(dy)) <= rad(this.o.tiltConeDeg) ? "tilt" : "yaw";
        d.still = { at: { ...p }, since: tS };
      }
    }
    if (d.engaged) {
      if (d.axis === "yaw") {
        // 원근 트랙볼: 손바닥 아래 있던 지표면 점이 손을 따라오도록, 화면 x 를 경도각으로 바꾼 차이만큼 돈다.
        const cosLat = Math.cos(Math.min(Math.abs(this.view.lat), rad(this.o.latCosFloorDeg)));
        const dPsi = screenXToYaw(p.x, this.view, viewport, this.o) - screenXToYaw(d.anchor.x, this.view, viewport, this.o);
        const dLon = -dPsi / cosLat;
        d.lonAcc += dLon;
        this.view.lon = wrapLon(this.view.lon + dLon);
      } else {
        d.rawLat += (p.y - d.anchor.y) * radPerPx(this.view.zoom, viewport.height, this.o);
        const lim = this.tiltMax;
        this.view.lat = Math.max(-HALF_PI, Math.min(HALF_PI, rubberize(d.rawLat, -lim, lim, this.o.rubber)));
      }
      d.anchor = { ...p };
      // 손이 rearmSlopPx 안에 rearmHoldS 동안 머물면 축을 푼다. 다음에 rearmSlopPx 를 벗어나는 방향으로 다시 고른다.
      if (Math.hypot(p.x - d.still.at.x, p.y - d.still.at.y) > this.o.rearmSlopPx) {
        d.still = { at: { ...p }, since: tS };
      } else if (tS - d.still.since >= this.o.rearmHoldS - EPS) {
        d.engaged = false;
        d.slopPx = this.o.rearmSlopPx;
      }
    }
    d.hist.push({ t: tS, lat: this.view.lat, lonAcc: d.lonAcc });
    while (d.hist.length > 1 && d.hist[1].t <= tS - this.o.histS) d.hist.shift();
  }

  /**
   * 끌기를 끝낸다. releaseS 는 손이 모양을 바꾸기 시작했다고 보는 시각(기본 tS). 그 뒤의 움직임은 거두는 손짓이므로:
   * - 돌리기 속도는 releaseS 직전 velocityWindowS 로 잰다 — 거두며 되돌아온 손이 관성을 지우거나 뒤집지 않게.
   * - releaseS 뒤에 쓸던 방향으로 더 나아간 건 두고, 거기서 거꾸로 온 만큼만 되돌린다 (step 에서 부드럽게).
   *   관성이 붙지 않을 만큼 느렸으면 releaseS 뒤의 흐름은 모두 되돌린다 (맞춰 놓은 자리에 선다).
   * - 기울기는 releaseS 와 tS − releaseUndoS 중 이른 쪽으로 되돌린다.
   */
  endDrag(tS: number, _reason: EndReason, releaseS = tS): void {
    const d = this.drag_;
    this.drag_ = null;
    if (!d) return;
    const o = this.o;
    const tiltCut = Math.min(releaseS, tS - o.releaseUndoS);
    let undo = d.hist[0];
    for (const s of d.hist) if (s.t <= tiltCut) undo = s;
    this.latGoal = undo.lat !== this.view.lat ? undo.lat : null;

    // 놓기 시점의 표본 r 과 그보다 velocityWindowS 앞의 표본 a 로 lon 속도를 잰다.
    let r = d.hist[0];
    for (const s of d.hist) if (s.t <= releaseS) r = s;
    let a = r;
    for (const s of d.hist) {
      if (s.t >= releaseS - o.velocityWindowS) {
        a = s;
        break;
      }
    }
    this.vel = 0;
    let dir = 0;
    const span = r.t - a.t;
    if (span >= o.minVelocitySpanS) {
      const v = (r.lonAcc - a.lonAcc) / span;
      const mag = Math.abs(v);
      const dead = o.flingDeadRadS;
      const full = o.minFlingRadS;
      if (mag > dead) {
        // dead~full 사이는 비율만큼 줄여 이어 붙인다 (full 에서 1) — 문턱에서 뚝 끊기지 않게.
        const ramp = mag >= full ? 1 : (mag - dead) / (full - dead);
        dir = Math.sign(v);
        this.vel = dir * Math.min(mag * ramp, o.maxFlingRadS);
      }
    }
    // releaseS 뒤 쓸던 방향으로 가장 멀리 간 자리(ext)까지는 두고, 거기서 돌아온 만큼을 되돌린다.
    let ext = r.lonAcc;
    if (dir !== 0) for (const s of d.hist) if (s.t > releaseS && (s.lonAcc - ext) * dir > 0) ext = s.lonAcc;
    this.lonUndo = ext - d.lonAcc;
  }

  /** 관성 감쇠 시간상수: minFlingRadS 이하 flingTauS, maxFlingRadS 에서 flingTauMaxS, 사이는 비례 — 세게 쓸수록 오래 흐른다 */
  private flingTau(mag: number): number {
    const o = this.o;
    const p = Math.max(0, Math.min(1, (mag - o.minFlingRadS) / (o.maxFlingRadS - o.minFlingRadS)));
    return o.flingTauS + (o.flingTauMaxS - o.flingTauS) * p;
  }

  private rawZoomLog(ratio: number): number {
    const p = this.pinch_!;
    const f = this.o.minPinchRatio;
    return p.z0Log + this.o.zoomGain * Math.log(Math.max(ratio, f) / Math.max(p.r0, f));
  }

  beginPinch(ratio: number, tS: number): void {
    this.fly = null;
    this.vel = 0;
    this.lonUndo = 0;
    this.pinch_ = {
      z0Log: unrubberize(Math.log(this.view.zoom), Math.log(this.o.minZoom), Math.log(this.o.maxZoom), this.o.rubber),
      r0: ratio,
      hist: [{ t: tS, zoom: this.view.zoom }],
    };
  }

  pinch(ratio: number, tS: number): void {
    const p = this.pinch_;
    if (!p) return;
    const lo = Math.log(this.o.minZoom);
    const hi = Math.log(this.o.maxZoom);
    this.view.zoom = Math.exp(rubberize(this.rawZoomLog(ratio), lo, hi, this.o.rubber));
    p.hist.push({ t: tS, zoom: this.view.zoom });
    while (p.hist.length > 1 && p.hist[1].t <= tS - this.o.histS) p.hist.shift();
  }

  /** 핀치를 끝낸다. 배율은 releaseS(손이 모양을 바꾸기 시작한 시각, 기본 tS)와 tS − releaseUndoS 중 이른 쪽으로 되돌린다 */
  endPinch(tS: number, releaseS = tS): void {
    const p = this.pinch_;
    this.pinch_ = null;
    if (!p) return;
    const cut = Math.min(releaseS, tS - this.o.releaseUndoS);
    let undo = p.hist[0];
    for (const s of p.hist) if (s.t <= cut) undo = s;
    this.view.zoom = undo.zoom;
  }

  /**
   * 회전·배율은 t 로 날아가고, offsetX 는 setOffsetTarget(t.offsetX) 로 따로 옮긴다
   * (날아가기가 끌기·핀치로 끊겨도 offsetX 는 끝까지 간다).
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 진행은 step 의 dt 누적으로 센다
  flyTo(t: FlyTarget, _tS: number): void {
    this.vel = 0;
    this.lonUndo = 0;
    this.latGoal = null;
    const from = { lat: this.view.lat, lon: this.view.lon, zoom: this.view.zoom, offsetX: this.view.offsetX };
    // lon 은 짧은 쪽으로 돈다.
    const to = { ...t, lon: from.lon + wrapLon(t.lon - from.lon) };
    this.fly = { from, to, elapsed: 0 };
    this.setOffsetTarget(t.offsetX);
  }

  /** 지구의 가로 이동 목표 (카드가 뜨면 selectOffsetX, 닫히면 0). 다른 움직임은 건드리지 않는다. */
  setOffsetTarget(x: number): void {
    const cur = this.offset ? this.offset.to : this.view.offsetX;
    if (cur === x) return;
    this.offset = { from: this.view.offsetX, to: x, elapsed: 0 };
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 진행은 dt 로 센다
  step(dtS: number, _tS: number): void {
    const v = this.view;
    if (this.offset) {
      const m = this.offset;
      m.elapsed += dtS;
      const p = Math.min(1, m.elapsed / this.o.flyS);
      v.offsetX = p >= 1 ? m.to : m.from + (m.to - m.from) * easeInOutCubic(p);
      if (p >= 1) this.offset = null;
    }
    if (this.fly) {
      const f = this.fly;
      f.elapsed += dtS;
      const p = Math.min(1, f.elapsed / this.o.flyS);
      const e = easeInOutCubic(p);
      if (p >= 1) {
        v.lat = f.to.lat;
        v.lon = wrapLon(f.to.lon);
        v.zoom = f.to.zoom;
        this.fly = null;
      } else {
        v.lat = f.from.lat + (f.to.lat - f.from.lat) * e;
        v.lon = wrapLon(f.from.lon + (f.to.lon - f.from.lon) * e);
        v.zoom = Math.exp(Math.log(f.from.zoom) + (Math.log(f.to.zoom) - Math.log(f.from.zoom)) * e);
      }
      return;
    }
    if (this.drag_ || this.pinch_) return;

    if (this.vel !== 0) {
      v.lon = wrapLon(v.lon + this.vel * dtS);
      this.vel *= Math.exp(-dtS / this.flingTau(Math.abs(this.vel)));
      if (Math.abs(this.vel) < this.o.stopRadS) this.vel = 0;
    }
    const k = 1 - Math.exp(-this.o.settleRate * dtS);
    // 놓은 뒤 거꾸로 간 만큼 되돌아간다 — 관성과 겹쳐도 튀지 않게 settleRate 로.
    if (this.lonUndo !== 0) {
      const dl = Math.abs(this.lonUndo) < 1e-6 ? this.lonUndo : this.lonUndo * k;
      v.lon = wrapLon(v.lon + dl);
      this.lonUndo -= dl;
    }
    // 기울기: 놓은 뒤 되돌아갈 자리(latGoal)와 ±maxTilt 고무줄 복귀를 한 번에, settleRate 로 다가간다
    const lim = this.tiltMax;
    const latT = Math.max(-lim, Math.min(lim, this.latGoal ?? v.lat));
    if (latT !== v.lat) {
      v.lat += (latT - v.lat) * k;
      if (Math.abs(latT - v.lat) < 1e-6) v.lat = latT;
    }
    if (v.lat === latT) this.latGoal = null;
    const zT = Math.max(this.o.minZoom, Math.min(this.o.maxZoom, v.zoom));
    if (zT !== v.zoom) {
      const lz = Math.log(v.zoom);
      const nz = lz + (Math.log(zT) - lz) * k;
      v.zoom = Math.abs(Math.log(zT) - nz) < 1e-6 ? zT : Math.exp(nz);
    }
  }

  reset(): void {
    this.drag_ = null;
    this.pinch_ = null;
    this.vel = 0;
    this.lonUndo = 0;
    this.latGoal = null;
    this.fly = null;
    this.offset = null;
    this.view.lat = rad(this.o.initial.latDeg);
    this.view.lon = wrapLon(rad(this.o.initial.lonDeg));
    this.view.zoom = 1;
    this.view.offsetX = 0;
  }

  /** 날아가기(flyTo) 진행 중. 이 동안 커서 아래 나라는 손이 아니라 지구가 움직여 바뀐다. */
  get flying(): boolean {
    return this.fly !== null;
  }

  /** 관성·날아가기·가로 이동·놓기 되돌림(lon·기울기)·고무줄 복귀 중. */
  get busy(): boolean {
    const v = this.view;
    return (
      this.fly !== null ||
      this.offset !== null ||
      this.vel !== 0 ||
      this.lonUndo !== 0 ||
      this.latGoal !== null ||
      Math.abs(v.lat) > this.tiltMax ||
      v.zoom > this.o.maxZoom ||
      v.zoom < this.o.minZoom
    );
  }
}
