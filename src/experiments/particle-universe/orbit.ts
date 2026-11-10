import type { Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";

/**
 * 입자의 제 궤도. 셰이더(shaders.ts 의 HOME_GLSL)와 같은 식이어야 한다.
 * 원반 위 각도 θ = phase + t·omega/(r + omegaSoft), 원반 좌표 (scale·r·cosθ, scale·r·sinθ, height) 를 x 축으로 tiltDeg 돌린다.
 */
export function homeState(
  r: number,
  phase: number,
  height: number,
  timeS: number,
  scale: number,
  o: typeof universe.physics = universe.physics,
  tiltDeg: number = universe.tiltDeg,
): { pos: Vec3; vel: Vec3 } {
  const w = o.omega / (r + o.omegaSoft);
  const th = phase + timeS * w;
  const t = (tiltDeg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const x = scale * r * Math.cos(th);
  const y = scale * r * Math.sin(th);
  const vx = -y * w;
  const vy = x * w;
  return {
    pos: { x, y: y * c - height * s, z: y * s + height * c },
    vel: { x: vx, y: vy * c, z: vy * s },
  };
}

/** home([r, phase, height, rand] × n) 의 제자리·제 속도를 RGBA 배열 pos·vel 에 쓴다 (a 는 0) */
export function fillHome(home: Float32Array, timeS: number, scale: number, pos: Float32Array, vel: Float32Array): void {
  for (let i = 0; i < home.length; i += 4) {
    const s = homeState(home[i], home[i + 1], home[i + 2], timeS, scale);
    pos[i] = s.pos.x;
    pos[i + 1] = s.pos.y;
    pos[i + 2] = s.pos.z;
    pos[i + 3] = 0;
    vel[i] = s.vel.x;
    vel[i + 1] = s.vel.y;
    vel[i + 2] = s.vel.z;
    vel[i + 3] = 0;
  }
}
