/**
 * 물레 위 점토 (011 허공 조각실).
 *
 * 작품은 회전체라서 "높이별 반지름" 하나로 모양이 정해진다. 바닥 0 부터 꼭대기 height 까지 rings 개의 고리를
 * 고르게 두고, 고리마다 반지름을 가진다. 손이 어느 높이를 누르면 그 둘레의 고리들이 가우시안 가중치로
 * 목표 반지름 쪽으로 옮겨 가고, 전체 부피가 변하지 않도록 키(height)를 다시 맞춘다 — 허리를 조이면 자라고
 * 넓히면 낮아지는 진짜 점토의 느낌.
 */

export interface ClayOptions {
  /** 높이 방향 고리 수 */
  rings: number;
  radius0: number;
  height0: number;
  minRadius: number;
  maxRadius: number;
  minHeight: number;
  maxHeight: number;
  /** 누른 자리가 위아래로 번지는 폭 (가우시안 σ, 월드 단위) */
  sigma: number;
}

export const DEFAULT_CLAY_OPTIONS: ClayOptions = {
  rings: 48,
  radius0: 0.7,
  height0: 1.6,
  minRadius: 0.08,
  maxRadius: 2.2,
  minHeight: 0.4,
  maxHeight: 3.6,
  sigma: 0.22,
};

export interface Clay {
  /** 고리별 반지름. 0 = 바닥, 마지막 = 꼭대기 */
  radii: number[];
  height: number;
}

export function createClay(o: ClayOptions): Clay {
  return { radii: Array.from({ length: o.rings }, () => o.radius0), height: o.height0 };
}

/** 고리별 높이 (바닥 0 ~ 꼭대기 height) */
export function ringHeights(clay: Clay): number[] {
  const n = clay.radii.length;
  return clay.radii.map((_, i) => (i / (n - 1)) * clay.height);
}

/** 회전체의 부피. 고리 사이는 원뿔대라 정확히 π·dh·(r1² + r1·r2 + r2²)/3 */
export function clayVolume(clay: Clay): number {
  const { radii, height } = clay;
  const dh = height / (radii.length - 1);
  let v = 0;
  for (let i = 0; i + 1 < radii.length; i++) {
    const a = radii[i];
    const b = radii[i + 1];
    v += (Math.PI * dh * (a * a + a * b + b * b)) / 3;
  }
  return v;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** 이 가중치보다 작으면(약 3.7σ 밖) 건드리지 않은 것으로 본다 — 멀리 떨어진 손은 아무것도 바꾸지 않는다 */
const MIN_WEIGHT = 1e-3;

/**
 * 높이 y(바닥 기준) 둘레를 반지름 target 쪽으로 누른다. strength 는 0~1, 1 이면 그 높이의 고리가 바로 target 이 된다.
 * 바뀐 뒤 부피가 같아지도록 키를 비례해서 다시 맞춘다 (min·max 안에서). 같은 객체를 고쳐서 돌려준다.
 */
export function press(clay: Clay, y: number, target: number, strength: number, o: ClayOptions): Clay {
  const { radii } = clay;
  const dh = clay.height / (radii.length - 1);
  const v0 = clayVolume(clay);
  let changed = false;
  for (let i = 0; i < radii.length; i++) {
    const d = (i * dh - y) / o.sigma;
    const w = strength * Math.exp(-0.5 * d * d);
    if (w < MIN_WEIGHT) continue;
    radii[i] = clamp(radii[i] + (target - radii[i]) * w, o.minRadius, o.maxRadius);
    changed = true;
  }
  if (!changed) return clay;
  const v1 = clayVolume(clay);
  clay.height = clamp((clay.height * v0) / v1, o.minHeight, o.maxHeight);
  return clay;
}

/** 높이 y(바닥 기준)의 반지름. 고리 사이는 선형 보간, 범위 밖은 끝 고리 */
export function radiusAt(clay: Clay, y: number): number {
  const { radii, height } = clay;
  const n = radii.length;
  const t = (y / height) * (n - 1);
  if (!(t > 0)) return radii[0];
  if (t >= n - 1) return radii[n - 1];
  const i = Math.floor(t);
  return radii[i] + (radii[i + 1] - radii[i]) * (t - i);
}

/**
 * 꼭대기를 잡고 끌어올리기. 키를 height 로 바꾸고, 부피가 같도록 모든 고리를 √(옛 키/새 키) 배로 고르게 가늘게(굵게) 한다.
 * 빚어 둔 모양은 비율 그대로 늘어난다. 키는 min·max 안, 그리고 고리가 최소·최대 반지름을 넘지 않는 데까지만. 같은 객체를 고쳐서 돌려준다.
 */
export function stretchTo(clay: Clay, height: number, o: ClayOptions): Clay {
  const h0 = clay.height;
  let rMin = Infinity;
  let rMax = 0;
  for (const r of clay.radii) {
    if (r < rMin) rMin = r;
    if (r > rMax) rMax = r;
  }
  const hi = Math.min(o.maxHeight, h0 * (rMin / o.minRadius) ** 2);
  const lo = Math.max(o.minHeight, h0 * (rMax / o.maxRadius) ** 2);
  const h1 = clamp(height, lo, hi);
  const s = Math.sqrt(h0 / h1);
  for (let i = 0; i < clay.radii.length; i++) clay.radii[i] *= s;
  clay.height = h1;
  return clay;
}
