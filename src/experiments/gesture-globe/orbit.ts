import type { config } from "@/lib/config";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { type GlobeView, radPerPx, rad } from "./geo";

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

/** 보기 상태: 회전·관성·핀치 배율·날아가기. three 를 모른다. */
export class Orbit {
  readonly view: GlobeView;
  private drag_: {
    anchor: Vec2; // 아직 slop 안이면 시작점, 넘은 뒤에는 직전 점
    engaged: boolean;
    rawLat: number;
    lonAcc: number;
    hist: DragSample[];
  } | null = null;
  private pinch_: { z0Log: number; r0: number; hist: PinchSample[] } | null = null;
  private vel = 0; // lon rad/s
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
    const rawLat = unrubberize(this.view.lat, -this.tiltMax, this.tiltMax, this.o.rubber);
    this.drag_ = {
      anchor: { ...p },
      engaged: false,
      rawLat,
      lonAcc: 0,
      hist: [{ t: tS, lat: this.view.lat, lonAcc: 0 }],
    };
  }

  drag(p: Vec2, tS: number, viewport: Size): void {
    const d = this.drag_;
    if (!d) return;
    if (!d.engaged) {
      const dist = Math.hypot(p.x - d.anchor.x, p.y - d.anchor.y);
      if (dist > this.o.dragSlopPx) {
        // slop 원 위의 교차점부터 따라간다 (넘은 만큼만 반영).
        const k = this.o.dragSlopPx / dist;
        d.anchor = { x: d.anchor.x + (p.x - d.anchor.x) * k, y: d.anchor.y + (p.y - d.anchor.y) * k };
        d.engaged = true;
      }
    }
    if (d.engaged) {
      const rpp = radPerPx(this.view.zoom, viewport.height, this.o);
      const cosLat = Math.cos(Math.min(Math.abs(this.view.lat), rad(this.o.latCosFloorDeg)));
      const dLon = (-(p.x - d.anchor.x) * rpp) / cosLat;
      d.rawLat += (p.y - d.anchor.y) * rpp;
      d.anchor = { ...p };
      d.lonAcc += dLon;
      this.view.lon = wrapLon(this.view.lon + dLon);
      const lim = this.tiltMax;
      this.view.lat = Math.max(-HALF_PI, Math.min(HALF_PI, rubberize(d.rawLat, -lim, lim, this.o.rubber)));
    }
    d.hist.push({ t: tS, lat: this.view.lat, lonAcc: d.lonAcc });
    const horizon = Math.max(this.o.releaseUndoS, this.o.velocityWindowS);
    while (d.hist.length > 1 && d.hist[1].t <= tS - horizon) d.hist.shift();
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- released/lost 를 같게 다룬다
  endDrag(tS: number, _reason: EndReason): void {
    const d = this.drag_;
    this.drag_ = null;
    if (!d) return;
    // 놓기 직전 releaseUndoS 동안의 tilt 를 되돌린다.
    const cut = tS - this.o.releaseUndoS;
    let undo = d.hist[0];
    for (const s of d.hist) if (s.t <= cut) undo = s;
    this.view.lat = undo.lat;
    // 마지막 velocityWindowS 의 표본으로 lon 속도를 잰다.
    const win = d.hist.filter((s) => s.t >= tS - this.o.velocityWindowS);
    this.vel = 0;
    if (win.length >= 2) {
      const a = win[0];
      const b = win[win.length - 1];
      const span = b.t - a.t;
      if (span >= this.o.minVelocitySpanS) {
        const v = (b.lonAcc - a.lonAcc) / span;
        if (Math.abs(v) >= this.o.minFlingRadS) {
          this.vel = Math.sign(v) * Math.min(Math.abs(v), this.o.maxFlingRadS);
        }
      }
    }
  }

  private rawZoomLog(ratio: number): number {
    const p = this.pinch_!;
    const f = this.o.minPinchRatio;
    return p.z0Log + this.o.zoomGain * Math.log(Math.max(ratio, f) / Math.max(p.r0, f));
  }

  beginPinch(ratio: number, tS: number): void {
    this.fly = null;
    this.vel = 0;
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
    while (p.hist.length > 1 && p.hist[1].t <= tS - this.o.releaseUndoS) p.hist.shift();
  }

  endPinch(tS: number): void {
    const p = this.pinch_;
    this.pinch_ = null;
    if (!p) return;
    const cut = tS - this.o.releaseUndoS;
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
      this.vel *= Math.exp(-dtS / this.o.flingTauS);
      if (Math.abs(this.vel) < this.o.stopRadS) this.vel = 0;
    }
    // 고무줄 복귀
    const k = 1 - Math.exp(-this.o.settleRate * dtS);
    const lim = this.tiltMax;
    const latT = Math.max(-lim, Math.min(lim, v.lat));
    if (latT !== v.lat) {
      v.lat += (latT - v.lat) * k;
      if (Math.abs(latT - v.lat) < 1e-6) v.lat = latT;
    }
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

  /** 관성·날아가기·가로 이동·고무줄 복귀 중. */
  get busy(): boolean {
    const v = this.view;
    return (
      this.fly !== null ||
      this.offset !== null ||
      this.vel !== 0 ||
      Math.abs(v.lat) > this.tiltMax ||
      v.zoom > this.o.maxZoom ||
      v.zoom < this.o.minZoom
    );
  }
}
