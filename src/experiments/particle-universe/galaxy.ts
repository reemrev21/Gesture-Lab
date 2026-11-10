import type { Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";

export interface GalaxyOptions {
  arms: number;
  /** 중심에서 가장자리까지 팔이 감기는 각 (rad) */
  twist: number;
  /** 팔의 두께 (rad, 표준편차) */
  armWidth: number;
  /** 팽대부(가운데 덩어리)에 드는 입자 비율 */
  coreFraction: number;
  /** 원반 두께 (은하 반지름 대비, 표준편차) */
  thickness: number;
}

/** 씨앗이 같으면 같은 수열을 내는 난수 (0 이상 1 미만) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 팔 사이를 메우는 입자 비율 */
const INTERARM = 0.15;
/** 원반의 지수 척도, 팽대부 반지름 */
const DISC_SCALE = 0.2;
const BULGE_RADIUS = 0.1;

/**
 * 입자마다 제 궤도를 정한다: [r, phase, height, rand] × count.
 * r 은 0..1 (은하 반지름 대비), phase 는 t=0 의 각, height 는 원반에서 뜬 높이.
 */
export function makeGalaxy(count: number, seed: number, o: GalaxyOptions = universe.galaxy): Float32Array {
  const rng = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rng(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  };
  const out = new Float32Array(count * 4);
  const period = (2 * Math.PI) / o.arms;
  for (let i = 0; i < count; i++) {
    let r: number;
    let phase: number;
    let height: number;
    if (rng() < o.coreFraction) {
      r = Math.min(1, Math.abs(gauss()) * BULGE_RADIUS);
      phase = rng() * 2 * Math.PI;
      height = gauss() * BULGE_RADIUS * 0.6;
    } else {
      // 면밀도 ∝ exp(-r/L) 인 원반: r 의 분포는 r·exp(-r/L)
      do {
        r = -DISC_SCALE * (Math.log(Math.max(rng(), 1e-12)) + Math.log(Math.max(rng(), 1e-12)));
      } while (r > 1);
      const arm = Math.floor(rng() * o.arms);
      const offset = rng() < INTERARM ? rng() * period : gauss() * o.armWidth;
      phase = arm * period + o.twist * r + offset;
      height = gauss() * o.thickness * (1 + 1.5 * Math.exp(-r / 0.15));
    }
    out[i * 4] = r;
    out[i * 4 + 1] = phase;
    out[i * 4 + 2] = height;
    out[i * 4 + 3] = Math.min(rng(), 0.999999);
  }
  return out;
}

/** 기울인 원반의 축 (단위 벡터). 원반 (x, y, h) 를 x 축으로 tiltDeg 돌린다. */
export function galaxyAxis(tiltDeg: number): Vec3 {
  const t = (tiltDeg * Math.PI) / 180;
  return { x: 0, y: -Math.sin(t), z: Math.cos(t) };
}
