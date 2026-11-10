import type { HandSample } from "@/lib/frame";
import { cursorAnchor, pinchRatio2D } from "@/lib/gesture/features";
import { FistDetector, palmFrame } from "@/lib/gesture/fist";
import { videoToScreen } from "@/lib/gesture/mapping";
import { OneEuroFilter, OneEuroFilter2D } from "@/lib/gesture/one-euro";
import { palmCenterPx, palmWidthPx } from "@/lib/gesture/punch";
import type { Size, Vec2, Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";
import { RelativeDepth } from "./depth";
import { ShapeTracker, type HandShape } from "./shape";
import { add, clamp, cross, dot, mul, sub, v3 } from "./vec";

export interface UHand {
  visible: boolean;
  shape: HandShape;
  /** 세계 좌표 */
  pos: Vec3;
  /** 세계 단위/초 */
  vel: Vec3;
  /** 손바닥 법선 둘레 각속도 (rad/s). 법선에 대해 반시계가 양수 */
  rollRate: number;
  /** 손바닥 법선, 세계 좌표 단위 벡터 (방향은 왼손·오른손에 따라 반대) */
  normal: Vec3;
  /** 이 값을 잰 시각 (초) */
  tS: number;
  /** 자리가 비워졌다 다시 채워질 때마다 바뀐다. 같은 자리라도 값이 다르면 이어진 손이 아니다 */
  id: number;
}

export interface CameraOptions {
  fovDeg: number;
  /** 반지름 1 인 은하의 지름이 화면 높이에서 차지하는 비율 */
  fill: number;
}

/** 반지름 1 인 은하가 화면 높이의 fill 을 차지하는 카메라 거리 */
export function cameraDistance(cam: CameraOptions): number {
  return 1 / (cam.fill * Math.tan((cam.fovDeg * Math.PI) / 360));
}

/** 뷰포트 px → z=0 평면 위의 세계 x·y. 화면 가운데가 원점, 위쪽이 +y */
export function screenToWorld(p: Vec2, viewport: Size, cam: CameraOptions): Vec2 {
  const perPx = 2 / cam.fill / viewport.height;
  // + 0 : 가운데에서 -0 이 나오지 않게
  return { x: (p.x - viewport.width / 2) * perPx + 0, y: (viewport.height / 2 - p.y) * perPx + 0 };
}

/** 마지막으로 잰 뒤 흐른 시간만큼 (최대 maxAheadS) 속도 방향으로 내다본 위치 */
export function predict(h: UHand, nowS: number, maxAheadS: number): Vec3 {
  return add(h.pos, mul(h.vel, clamp(nowS - h.tS, 0, maxAheadS)));
}

const hidden = (): UHand => ({
  visible: false,
  shape: "open",
  pos: v3(),
  vel: v3(),
  rollRate: 0,
  normal: v3(0, 0, 1),
  tS: 0,
  id: 0,
});

/** MediaPipe 세계 좌표(x 오른쪽, y 아래) → 거울 화면의 세계 좌표. z 축 둘레 180° 회전이라 손의 좌우가 뒤집히지 않는다 */
const toScene = (v: Vec3): Vec3 => ({ x: -v.x, y: -v.y, z: v.z });

let nextId = 0;

class Slot {
  active = false;
  lastSeenS = 0;
  /** 손바닥 중심, 뷰포트 px, 필터 전 (자리 잇기용) */
  screen: Vec2 = { x: 0, y: 0 };
  hand: UHand = hidden();
  private readonly posFilter = new OneEuroFilter2D(universe.hand.filter);
  private readonly zFilter = new OneEuroFilter(universe.hand.depthFilter);
  private readonly fist = new FistDetector();
  private readonly shape = new ShapeTracker();
  private readonly depth = new RelativeDepth();
  private fresh = true;
  private id = 0;
  private anchorMix = 0;
  private up: Vec3 | null = null;

  feed(s: HandSample, center: Vec2, video: Size, viewport: Size, tS: number): void {
    const O = universe.hand;
    const dt = this.fresh ? 0 : tS - this.hand.tS;
    const shape = this.shape.update(this.fist.update(s.world, tS), pinchRatio2D(s.landmarks, video), tS);

    // 집게는 엄지·검지 중점, 나머지는 손바닥 중심. 바뀔 때 튀지 않게 잠깐에 걸쳐 옮긴다
    const target = shape === "pinch" ? 1 : 0;
    if (this.fresh) this.anchorMix = target;
    else this.anchorMix += clamp(target - this.anchorMix, -dt / O.anchorEaseS, dt / O.anchorEaseS);
    const mid = videoToScreen(cursorAnchor(s.landmarks, "pinchMid"), video, viewport);
    const raw = {
      x: center.x + (mid.x - center.x) * this.anchorMix,
      y: center.y + (mid.y - center.y) * this.anchorMix,
    };
    const p = this.posFilter.filter(raw, tS * 1000);
    const z = this.zFilter.filter(this.depth.update(palmWidthPx(s.landmarks, video)), tS * 1000);

    // 깊이가 달라져도 화면에서 손이 있는 자리에 놓이게 원근만큼 x·y 를 맞춘다
    const d = cameraDistance(universe.camera);
    const flat = screenToWorld(p, viewport, universe.camera);
    const k = (d - z) / d;
    const pos = { x: flat.x * k, y: flat.y * k, z };

    const a = dt > 0 ? 1 - Math.exp(-dt / O.velocityTauS) : 0;
    let vel = this.fresh ? v3() : this.hand.vel;
    if (dt > 0) vel = add(vel, mul(sub(mul(sub(pos, this.hand.pos), 1 / dt), vel), a));

    const frame = palmFrame(s.world);
    let normal = this.hand.normal;
    let rollRate = this.fresh ? 0 : this.hand.rollRate;
    if (frame) {
      normal = toScene(frame.normal);
      const up = toScene(frame.up);
      if (this.up && dt > 0) rollRate += (dot(cross(this.up, up), normal) / dt - rollRate) * a;
      this.up = up;
    }

    if (this.fresh) this.id = ++nextId;
    this.hand = { visible: true, shape, pos, vel, rollRate, normal, tS, id: this.id };
    this.screen = center;
    this.lastSeenS = tS;
    this.active = true;
    this.fresh = false;
  }

  clear(): void {
    this.active = false;
    this.fresh = true;
    this.anchorMix = 0;
    this.up = null;
    this.hand = { ...this.hand, visible: false, shape: "open", vel: v3(), rollRate: 0 };
    this.posFilter.reset();
    this.zFilter.reset();
    this.fist.reset();
    this.shape.reset();
    this.depth.reset();
  }
}

/**
 * 두 손을 읽는다. 자리 0·1 은 왼손·오른손 표시가 아니라 직전 위치로 잇는다:
 * 표시가 서로 뒤바뀌거나 둘 다 같은 표시로 와도 같은 손이 같은 자리에 남는다.
 * 잠깐(lostGraceS) 안 보인 손은 자리와 상태를 그대로 둔다.
 */
export class UniverseHands {
  private readonly slots = [new Slot(), new Slot()] as const;

  update(hands: readonly HandSample[], video: Size, viewport: Size, tS: number): readonly [UHand, UHand] {
    const O = universe.hand;
    const dets = hands
      .filter((h) => h.landmarks.length >= 21 && h.world.length >= 21 && palmWidthPx(h.landmarks, video) > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((sample) => {
        const c = palmCenterPx(sample.landmarks, video);
        const center = videoToScreen({ x: c.x / video.width, y: c.y / video.height }, video, viewport);
        return { sample, center };
      });

    for (const s of this.slots) if (s.active && tS - s.lastSeenS > O.lostGraceS) s.clear();

    // 가까운 쌍부터 잇는다
    const pairs: { slot: number; det: number; d: number }[] = [];
    this.slots.forEach((s, slot) => {
      if (!s.active) return;
      dets.forEach((det, i) => {
        const d = Math.hypot(det.center.x - s.screen.x, det.center.y - s.screen.y) / viewport.height;
        if (d <= O.matchRadius) pairs.push({ slot, det: i, d });
      });
    });
    pairs.sort((a, b) => a.d - b.d);
    const slotOf: (number | undefined)[] = [];
    const taken = new Set<number>();
    for (const p of pairs) {
      if (taken.has(p.slot) || slotOf[p.det] !== undefined) continue;
      slotOf[p.det] = p.slot;
      taken.add(p.slot);
    }
    // 새 손: 빈 자리 먼저, 없으면 지금 안 보이는(유예 중인) 자리를 비우고 쓴다
    dets.forEach((_, i) => {
      if (slotOf[i] !== undefined) return;
      let slot = this.slots.findIndex((s, k) => !s.active && !taken.has(k));
      if (slot < 0) slot = this.slots.findIndex((_s, k) => !taken.has(k));
      if (slot < 0) return;
      this.slots[slot].clear();
      slotOf[i] = slot;
      taken.add(slot);
    });
    dets.forEach((det, i) => {
      const slot = slotOf[i];
      if (slot !== undefined) this.slots[slot].feed(det.sample, det.center, video, viewport, tS);
    });
    return [this.slots[0].hand, this.slots[1].hand];
  }

  reset(): void {
    for (const s of this.slots) s.clear();
  }
}
