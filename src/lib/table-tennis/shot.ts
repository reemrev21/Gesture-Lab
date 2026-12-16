import { defineText } from "../i18n";
import { solveLaunch, solveServe, solveServeDeep } from "./aim";
import { INPUT, SHOT, TT } from "./constants";
import type { SwingSample } from "./paddle";
import { simulate, type Ball, type PhysEvent } from "./physics";
import { gauss } from "./rng";
import { len, v3, type Vec3 } from "./vec";

export type ShotKind = "topspin" | "backspin" | "drive" | "sidespin" | "block";

export const SPIN_LABEL = defineText<Record<ShotKind, string>>({
  ko: {
    topspin: "톱스핀",
    backspin: "백스핀",
    drive: "드라이브",
    sidespin: "사이드스핀",
    block: "블록",
  },
  en: {
    topspin: "Topspin",
    backspin: "Backspin",
    drive: "Drive",
    sidespin: "Sidespin",
    block: "Block",
  },
});

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (r: readonly [number, number], t: number) => r[0] + (r[1] - r[0]) * t;
/** 블록은 휘두름이 없어 목표 깊이만 이 세기로 잡는다 */
const BLOCK_DEPTH_NORM = 0.3;
/** 블록 최소 속력. 이보다 느리면 상대 쪽까지 못 간다 */
const MIN_BLOCK_SPEED = 5;
/** 역산이 안 되면 이 비율로 속력을 줄여 다시 찾는다 */
const SPEED_BACKOFF = [1, 0.85, 0.7, 0.55] as const;
/** 서브 첫 바운드 깊이(서버 끝선 쪽). 토스 높이에서 이보다 앞에 떨어뜨리면 튀어 오른 공이 네트를 못 넘는다 */
const SERVE_FIRST_Z = 1.05;

/** 수평에서 30° 이상: 위 톱스핀, 아래 백스핀. 그 밖은 서브 사이드스핀, 랠리 드라이브. 스윙 없음은 블록. */
export function classify(swing: SwingSample | null, serve: boolean): ShotKind {
  if (!swing) return "block";
  const angle = Math.atan2(Math.abs(swing.dir.y), Math.abs(swing.dir.x));
  if (angle >= INPUT.spinAngleDeg * DEG) return swing.dir.y < 0 ? "topspin" : "backspin";
  return serve ? "sidespin" : "drive";
}

export interface ShotInput {
  kind: ShotKind;
  swing: SwingSample | null;
  /** 친 순간 공 위치 */
  at: Vec3;
  incoming: Ball;
  serve: boolean;
}

export interface Shot {
  v: Vec3;
  w: Vec3;
  kind: ShotKind;
  speed: number;
}

/** 공이 −z 로 갈 때의 회전. 톱 w.x<0, 백 w.x>0, 사이드 w.y. */
function spinFor(kind: ShotKind, sn: number, dirX: number, serve: boolean, incoming: Ball): Vec3 {
  const side = (serve ? 1 : SHOT.sideSpinRally) * SHOT.spinMax * sn * dirX;
  switch (kind) {
    case "topspin":
      return v3(-SHOT.spinMax * (0.3 + 0.7 * sn), side, 0);
    case "backspin":
      return v3(SHOT.spinMax * (0.3 + 0.7 * sn), side, 0);
    case "drive":
      return v3(-SHOT.driveSpin, side, 0);
    case "sidespin":
      return v3(0, SHOT.spinMax * sn * Math.sign(dirX || 1), 0);
    case "block":
      return v3(
        -SHOT.blockSpinReturn * incoming.w.x,
        -SHOT.blockSpinReturn * incoming.w.y,
        -SHOT.blockSpinReturn * incoming.w.z,
      );
  }
}

/** 정해진 위아래 각을 낮춘다(같은 속력). */
function lowerBy(v: Vec3, rad: number): Vec3 {
  const h = Math.hypot(v.x, v.z);
  const s = len(v);
  const elev = Math.atan2(v.y, h) - rad;
  const k = (s * Math.cos(elev)) / (h || 1);
  return v3(v.x * k, s * Math.sin(elev), v.z * k);
}

/**
 * 플레이어 타구. 스윙 세기 → 속력·회전·목표 깊이, 좌우 성분 → 좌우 목표.
 * 목표에 오차를 더하고(세게 칠수록 크고, 아주 세면 바깥으로 치우쳐 아웃 가능) 역산한다.
 */
export function playerShot(input: ShotInput, rng: () => number): Shot {
  const { kind, swing, at, incoming, serve } = input;
  const sn = swing?.speedNorm ?? 0;
  const dirX = swing?.dir.x ?? 0;

  const speed =
    kind === "block"
      ? Math.max(MIN_BLOCK_SPEED, SHOT.blockSpeedK * len(incoming.v))
      : lerp(SHOT.playerSpeed, sn);
  const w = spinFor(kind, sn, dirX, serve, incoming);

  const sigma = 0.06 + 0.4 * Math.max(0, sn - 0.8);
  if (serve) return serveShot(at, kind, sn, dirX, w, sigma, rng);

  // 목표 (랠리)
  const depthNorm = kind === "block" ? BLOCK_DEPTH_NORM : sn;
  let target = { x: clamp(0.3 * at.x + 0.5 * dirX, -0.65, 0.65), z: -(0.35 + 0.9 * depthNorm) };
  target = { x: target.x + sigma * gauss(rng), z: target.z + sigma * gauss(rng) };
  // 너무 세게 치면 길어지기 쉽다
  if (sn > 0.85) target.z -= 0.3 * (sn - 0.85) + 0.5 * sigma * Math.abs(gauss(rng));

  if (kind === "block") {
    // 블록은 받아 넘기는 공이다: 되돌린 회전 때문에 못 넘기면 회전을 덜 되돌리고,
    // 끝선 너머에서 늦게 대면 조금 세게 밀어 다시 겨눈다
    for (const k of BLOCK_SPIN_BACKOFF) {
      const wk = v3(w.x * k, w.y * k, w.z * k);
      for (const boost of BLOCK_SPEED_BOOST) {
        const vb = aimRally(at, target, speed * boost, wk);
        if (vb && landsOnOpp(at, vb, wk)) return { v: vb, w: wk, kind, speed: speed * boost };
      }
    }
  }

  let v = aimRally(at, target, speed, w);
  if (!v) {
    v = flatToward(at, target, speed);
  } else if (kind === "backspin" && sn < 0.25) {
    // 약하게 깎으면 낮게 떠서 네트에 걸리기 쉽다
    v = lowerBy(v, 4 * DEG);
  }
  return { v, w, kind, speed };
}

/** 블록이 못 넘길 때 되돌리는 회전을 이 비율로 줄여 다시 겨눈다 */
const BLOCK_SPIN_BACKOFF = [1, 0.5, 0] as const;
/** 블록이 못 넘길 때 속력을 이 배율로 올려 다시 겨눈다 (aimRally 는 줄이기만 한다) */
const BLOCK_SPEED_BOOST = [1, 1.2, 1.4] as const;

/**
 * 목표에 첫 바운드가 오게 역산한다. 낮은 공은 이 속력으로 네트를 넘겨 대에 떨굴 수 없을 때가 있다:
 * 목표를 가운데로 당기고, 그래도 안 되면 속력을 줄인다. 끝내 안 되면 null
 */
function aimRally(at: Vec3, first: { x: number; z: number }, speed: number, w: Vec3): Vec3 | null {
  const center = { x: 0, z: -TT.table.halfL / 2 };
  for (const k of SPEED_BACKOFF) {
    let target = first;
    let v = solveLaunch(at, target, speed * k, w);
    for (let i = 0; i < 3 && !v; i++) {
      target = { x: target.x + 0.2 * (center.x - target.x), z: target.z + 0.2 * (center.z - target.z) };
      v = solveLaunch(at, target, speed * k, w);
    }
    if (v) return v;
  }
  return null;
}

/** 네트(줄에 스치는 것은 통과)를 넘어 상대 쪽 대에 먼저 떨어지는가 */
function landsOnOpp(at: Vec3, v: Vec3, w: Vec3): boolean {
  const stop = (e: PhysEvent) => e.type !== "net" || !e.cord;
  const e = simulate({ p: at, v, w }, 3, stop).events.find(stop);
  return e?.type === "table" && e.side === "opp";
}

/** 역산 실패: 그 방향 그대로 낮게(5°) 친다 — 실패 공이 된다 */
function flatToward(at: Vec3, target: { x: number; z: number }, speed: number): Vec3 {
  const dx = target.x - at.x;
  const dz = target.z - at.z;
  const h = Math.hypot(dx, dz) || 1;
  const elev = 5 * DEG;
  return v3((speed * Math.cos(elev) * dx) / h, speed * Math.sin(elev), (speed * Math.cos(elev) * dz) / h);
}

/**
 * 서브. 첫 바운드는 서버 끝선 쪽, 스윙 세기는 상대 쪽 둘째 바운드 깊이를 정하고
 * 속력은 두 바운드를 맞추도록 역산한다(HUD 의 km/h 는 이 속력).
 */
function serveShot(at: Vec3, kind: ShotKind, sn: number, dirX: number, w: Vec3, sigma: number, rng: () => number): Shot {
  const first = {
    x: clamp(0.3 * at.x + 0.15 * dirX, -0.6, 0.6) + sigma * gauss(rng),
    z: SERVE_FIRST_Z + 0.5 * sigma * gauss(rng),
  };
  let secondZ = -(0.4 + 0.8 * sn) + sigma * gauss(rng);
  if (sn > 0.85) secondZ -= 0.3 * (sn - 0.85) + 0.5 * sigma * Math.abs(gauss(rng));

  let r = solveServeDeep(at, first, secondZ, w);
  for (let i = 0; i < 3 && !r; i++) {
    secondZ += 0.2 * (-TT.table.halfL / 2 - secondZ);
    r = solveServeDeep(at, first, secondZ, w);
  }
  if (r) return { v: r.v, w, kind, speed: r.speed };
  const speed = lerp(SHOT.serveSpeed, sn);
  const v = solveServe(at, first, speed, w) ?? flatToward(at, first, speed);
  return { v, w, kind, speed };
}
