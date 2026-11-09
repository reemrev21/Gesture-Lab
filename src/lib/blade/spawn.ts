import type { Size } from "@/lib/gesture/types";
import { FRUIT_KINDS, KINDS, type Kind } from "./kinds";
import { BLADE } from "./options";

export type Rng = () => number;

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 회전(rad) */
  angle: number;
  /** 회전 속도(rad/s) */
  spin: number;
}

/** 평소 파도 간격(초): max(0.7, 2.0 − t/60) */
export function waveInterval(t: number): number {
  return Math.max(0.7, 2.0 - t / 60);
}

/** 평소 파도당 개수: 1 + min(3, floor(t/20)) 를 중심으로 ±1, 1~4 */
export function waveCount(t: number, rng: Rng): number {
  const center = 1 + Math.min(3, Math.floor(t / 20));
  const jitter = Math.floor(rng() * 3) - 1;
  return Math.min(4, Math.max(1, center + jitter));
}

/** 폭탄 확률: 8초 전에는 0, 이후 min(0.25, 0.08 + t/300) */
export function bombChance(t: number): number {
  return t < BLADE.spawn.bombFromS ? 0 : Math.min(0.25, 0.08 + t / 300);
}

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))];

/** 파도 하나: 무엇을 몇 초 뒤에 쏠지. 피버는 2~3개·폭탄 없음. 평소 폭탄은 최대 1개 */
export function planWave(t: number, fever: boolean, rng: Rng): { kind: Kind; delay: number }[] {
  const s = BLADE.spawn;
  const count = fever ? BLADE.fever.min + Math.floor(rng() * (BLADE.fever.max - BLADE.fever.min + 1)) : waveCount(t, rng);
  const kinds: Kind[] = Array.from({ length: count }, () => pick(FRUIT_KINDS, rng));
  if (!fever && rng() < bombChance(t)) {
    // 하나뿐이면 폭탄만 오지 않도록 덧붙인다
    if (count >= 2) kinds[Math.floor(rng() * count)] = "bomb";
    else kinds.push("bomb");
  }
  let delay = 0;
  return kinds.map((kind, i) => {
    if (i > 0) delay += fever ? 0.04 + rng() * 0.08 : s.gapMinS + rng() * (s.gapMaxS - s.gapMinS);
    return { kind, delay };
  });
}

/**
 * 아래 가장자리 밖(y = H + r)에서 쏘아 올린다. 꼭대기가 화면 높이의 apexMin~apexMax 에 오도록 세로 속도를 정하고,
 * 가로로는 가운데 쪽으로 살짝 치우친다.
 */
export function launch(kind: Kind, view: Size, rng: Rng): Body & { r: number } {
  const { width: W, height: H } = view;
  const p = BLADE.physics;
  const r = KINDS[kind].size * Math.min(W, H);
  const x = W * (0.1 + 0.8 * rng());
  const y = H + r;
  const apexY = H * (p.apexMin + (p.apexMax - p.apexMin) * rng());
  const g = p.gravity * H;
  const vy = -Math.sqrt(2 * g * (y - apexY));
  const tApex = -vy / g;
  const apexX = x + (W / 2 - x) * (0.2 + 0.5 * rng()) + W * 0.08 * (rng() - 0.5);
  return {
    x,
    y,
    vx: (apexX - x) / tApex,
    vy,
    angle: rng() * Math.PI * 2,
    spin: (rng() * 2 - 1) * p.spin,
    r,
  };
}
