import { TT } from "./constants";
import { simulate, stepBall, type Ball, type PhysEvent, type Side } from "./physics";
import { copy, type Vec3 } from "./vec";

const DEG = Math.PI / 180;
const TOL = 0.02;
const FLIGHT_S = 3;

type Target = { x: number; z: number };

/**
 * 첫 착지점: 테이블 바운드 지점, 또는 대 밖이면 공 아래 끝이 테이블 윗면 높이를 지나는 점(가상 착지).
 * 그래서 대 밖 목표(아웃)도 노릴 수 있다. 네트에 막히면 네트 위 그 점(z=0)을 돌려준다 —
 * 목표가 네트 너머면 짧은 것으로, 네트 앞(서브 첫 바운드)이면 지나친 것으로 재진다.
 * 끝까지 안 내려오면 "long".
 */
function firstLanding(from: Vec3, v: Vec3, w: Vec3): { x: number; z: number } | "long" {
  const b: Ball = { p: copy(from), v: copy(v), w: copy(w) };
  const plane = TT.table.top + TT.ball.r;
  const steps = Math.ceil(FLIGHT_S / TT.dt);
  for (let i = 0; i < steps; i++) {
    const prev = copy(b.p);
    for (const e of stepBall(b, TT.dt)) {
      if (e.type === "table") return { x: e.p.x, z: e.p.z };
      if (e.type === "net" && !e.cord) return { x: e.p.x, z: 0 };
    }
    if (prev.y >= plane && b.p.y < plane) {
      const f = (prev.y - plane) / (prev.y - b.p.y);
      return { x: prev.x + (b.p.x - prev.x) * f, z: prev.z + (b.p.z - prev.z) * f };
    }
  }
  return "long";
}

const launchVec = (speed: number, elev: number, az: number): Vec3 => ({
  x: speed * Math.cos(elev) * Math.sin(az),
  y: speed * Math.sin(elev),
  z: speed * Math.cos(elev) * Math.cos(az),
});

/**
 * 속력 고정. 위아래 각은 이분법(첫 바운드 거리는 각에 대해 단조 증가), 좌우 각은
 * 바깥 반복에서 빗나간 각만큼 고친다. 첫 바운드가 target 2cm 안이면 속도 벡터를 돌려준다.
 */
function solve(from: Vec3, target: Target, speed: number, w: Vec3, elevMin: number, elevMax: number): Vec3 | null {
  const dx0 = target.x - from.x;
  const dz0 = target.z - from.z;
  const dist = Math.hypot(dx0, dz0);
  if (!(dist > 1e-6) || !(speed > 0)) return null;
  const targetAz = Math.atan2(dx0, dz0);
  let az = targetAz;

  // 진행 방향으로 잰 거리 오차. 끝까지 안 내려오면 +∞(긺).
  const alongErr = (elev: number): number => {
    const l = firstLanding(from, launchVec(speed, elev, az), w);
    if (l === "long") return Infinity;
    const along = ((l.x - from.x) * dx0 + (l.z - from.z) * dz0) / dist;
    return along - dist;
  };

  let best: Vec3 | null = null;
  for (let outer = 0; outer < 10; outer++) {
    let lo = elevMin;
    let hi = elevMax;
    if (alongErr(lo) > 0 || alongErr(hi) < 0) return null;
    for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
      const mid = (lo + hi) / 2;
      if (alongErr(mid) < 0) lo = mid;
      else hi = mid;
    }
    // 이분법 끝의 두 각 중 유한한 쪽
    const elev = Number.isFinite(alongErr(hi)) ? hi : lo;
    const v = launchVec(speed, elev, az);
    const l = firstLanding(from, v, w);
    if (typeof l === "string") return null;
    if (Math.hypot(l.x - target.x, l.z - target.z) < TOL) {
      best = v;
      break;
    }
    // 좌우 각 보정: 떨어진 방향과 목표 방향의 차이만큼 돌린다
    const landAz = Math.atan2(l.x - from.x, l.z - from.z);
    let d = targetAz - landAz;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    az += d;
  }
  return best;
}

/** 랠리 타구: 첫 테이블 바운드가 target 에 오는 발사 속도. 위아래 −20°~+45°. */
export function solveLaunch(from: Vec3, target: Target, speed: number, w: Vec3): Vec3 | null {
  return solve(from, target, speed, w, -20 * DEG, 45 * DEG);
}

/** 서브: 첫 바운드가 서버 쪽 target. 공을 내리찍으므로 위아래 −70°~+30°. */
export function solveServe(from: Vec3, firstBounce: Target, speed: number, w: Vec3): Vec3 | null {
  return solve(from, firstBounce, speed, w, -70 * DEG, 30 * DEG);
}

/** 서브의 둘째 바운드 z. 네트·자기 쪽에서 멈추면 +∞(짧음), 대 밖이면 −∞(긺), 첫 바운드 역산 실패면 null. */
function serveSecondZ(from: Vec3, first: Target, speed: number, w: Vec3): { z: number; v: Vec3 } | null {
  const v = solveServe(from, first, speed, w);
  if (!v) return null;
  const seq: PhysEvent[] = [];
  simulate({ p: from, v, w }, FLIGHT_S, (e) => {
    if (e.type === "net" && e.cord) return false;
    seq.push(e);
    return seq.length >= 2;
  });
  const second = seq[1];
  if (second?.type === "table" && second.side === "opp") return { z: second.p.z, v };
  if (!second || second.type === "floor" || second.type === "cross") return { z: -Infinity, v };
  return { z: Infinity, v };
}

const SERVE_SPEED_MIN = 2;
const SERVE_SPEED_MAX = 10;
const SERVE_TOL = 0.05;

/**
 * 서브: 첫 바운드는 서버 쪽 first, 둘째 바운드는 상대 쪽 z=secondZ 가 되는 속력과 발사 속도.
 * 속력을 거칠게 훑어 둘째 바운드가 목표를 넘는 구간을 찾고 이분법으로 좁힌다.
 */
export function solveServeDeep(from: Vec3, first: Target, secondZ: number, w: Vec3): { v: Vec3; speed: number } | null {
  let prev: { s: number; z: number } | null = null;
  for (let s = SERVE_SPEED_MIN; s <= SERVE_SPEED_MAX + 1e-9; s += 0.5) {
    const r = serveSecondZ(from, first, s, w);
    // 이 속력에서 첫 바운드 역산이 안 되면 건너뛴다 (구간은 앞뒤 속력으로 잇는다)
    if (!r) continue;
    // 빠를수록 둘째 바운드가 멀어진다(z 가 작아짐): 목표보다 짧음(z 큼) → 김(z 작음) 으로 바뀌는 구간
    if (prev && prev.z > secondZ && r.z <= secondZ) {
      let lo = prev.s;
      let hi = s;
      let best: { v: Vec3; z: number; s: number } | null = Number.isFinite(r.z) ? { v: r.v, z: r.z, s } : null;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        const m = serveSecondZ(from, first, mid, w) ?? serveSecondZ(from, first, mid + 0.01, w);
        if (!m) break;
        if (Number.isFinite(m.z) && (!best || Math.abs(m.z - secondZ) < Math.abs(best.z - secondZ))) best = { v: m.v, z: m.z, s: mid };
        if (m.z > secondZ) lo = mid;
        else hi = mid;
      }
      if (best && Math.abs(best.z - secondZ) < SERVE_TOL) return { v: best.v, speed: best.s };
    }
    prev = { s, z: r.z };
  }
  return null;
}

/**
 * 받는 쪽에 한 번 떨어진 뒤, 두 번째 바운드 없이 받는 쪽 끝선 평면을
 * 테이블 윗면보다 높게 지나면 true. (짧은 공이면 false)
 */
export function landsDeep(ball: Ball, receiver: Side): boolean {
  let bounced = false;
  let result = false;
  simulate(ball, FLIGHT_S, (e) => {
    if (e.type === "net") return false;
    if (!bounced) {
      if (e.type === "table" && e.side === receiver) {
        bounced = true;
        return false;
      }
      return true; // 다른 쪽 바운드·바닥·끝선 통과
    }
    if (e.type === "cross" && e.plane === receiver) result = e.p.y > TT.table.top + TT.ball.r;
    return true; // 두 번째 바운드·바닥·끝선 — 어느 쪽이든 끝
  });
  return result;
}
