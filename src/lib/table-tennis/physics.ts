import { TT } from "./constants";
import { copy, type Vec3 } from "./vec";

/** 공 상태. w 는 회전(rad/s, 오른손 법칙) — +z→−z 로 가는 톱스핀 공은 w.x < 0. */
export interface Ball {
  p: Vec3;
  v: Vec3;
  w: Vec3;
}

export type Side = "player" | "opp";

/** z > 0 이 플레이어 쪽. */
export const sideOf = (z: number): Side => (z > 0 ? "player" : "opp");

export type PhysEvent =
  | { type: "table"; side: Side; p: Vec3; speed: number }
  | { type: "net"; p: Vec3; speed: number; cord: boolean }
  | { type: "floor"; p: Vec3; speed: number }
  /** 공이 z=±halfL 평면을 바깥쪽으로 지남. tFrac 은 그 일이 일어난 작은 간격 안의 비율(0~1). */
  | { type: "cross"; plane: Side; p: Vec3; tFrac: number };

const { r } = TT.ball;
const TOP = TT.table.top;
const NET_TOP = TOP + TT.net.height;
/** 네트는 탁구대 옆으로 15.25cm 더 나와 있다. */
const NET_HALF_W = TT.table.halfW + 0.1525;
const NET_E = 0.1;
const FLOOR_E = 0.6;
const FLOOR_FRICTION = 0.7;
/** 속이 빈 구(I = ⅔mr²)에서 접촉점 미끄럼 속도가 충격 j 에 대해 바뀌는 비: 1 + mr²/I. */
const SLIP_GAIN = 1 + 3 / 2;

const speedOf = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * 테이블 바운드. 수직은 e 배로 뒤집고, 접촉점 미끄럼에 마찰 충격을 줘서
 * 수평 속도와 회전을 함께 바꾼다(굴림 조건에 닿으면 거기서 멈춤).
 * 공은 테이블에 닿아 있다고 본다(p 는 건드리지 않음).
 */
export function bounceTable(b: Ball): void {
  const vyIn = Math.abs(b.v.y);
  b.v.y = TT.bounce.e * vyIn;

  // 접촉점(−r ŷ) 속도: v_t + w × (−r ŷ) = (vx + r·wz, 0, vz − r·wx)
  const ux = b.v.x + r * b.w.z;
  const uz = b.v.z - r * b.w.x;
  const u = Math.hypot(ux, uz);
  if (u < 1e-9) return;

  const jMag = Math.min(u / SLIP_GAIN, TT.bounce.mu * (1 + TT.bounce.e) * vyIn);
  const jx = (-ux / u) * jMag;
  const jz = (-uz / u) * jMag;
  b.v.x += jx;
  b.v.z += jz;
  // Δw = (m/I)(−r ŷ × j) = (3 / 2r)·(−jz, 0, jx)
  b.w.x += (-1.5 * jz) / r;
  b.w.z += (1.5 * jx) / r;
}

function integrate(b: Ball, h: number): void {
  const { v, w } = b;
  const sp = speedOf(v);
  const { g, kDrag, kMagnus, spinDecay } = TT.air;
  // w × v
  const mx = w.y * v.z - w.z * v.y;
  const my = w.z * v.x - w.x * v.z;
  const mz = w.x * v.y - w.y * v.x;
  v.x += (-kDrag * sp * v.x + kMagnus * mx) * h;
  v.y += (-g - kDrag * sp * v.y + kMagnus * my) * h;
  v.z += (-kDrag * sp * v.z + kMagnus * mz) * h;
  b.p.x += v.x * h;
  b.p.y += v.y * h;
  b.p.z += v.z * h;
  const decay = Math.exp(-spinDecay * h);
  w.x *= decay;
  w.y *= decay;
  w.z *= decay;
}

/** 작은 간격 하나. 이전 위치와 비교해 평면을 넘었으면 보간한 접촉점으로 판정한다. */
function substep(b: Ball, h: number, out: PhysEvent[]): void {
  const prev = copy(b.p);
  integrate(b, h);
  const p = b.p;

  // 네트: z=0 평면을 지났거나 반지름 안에 들어옴
  const crossedNet = (prev.z > r && p.z <= r) || (prev.z < -r && p.z >= -r);
  if (crossedNet) {
    const target = prev.z > 0 ? r : -r;
    const f = (prev.z - target) / (prev.z - p.z);
    const x = lerp(prev.x, p.x, f);
    const y = lerp(prev.y, p.y, f);
    if (Math.abs(x) <= NET_HALF_W && y - r <= NET_TOP && y + r > TOP) {
      const speed = speedOf(b.v);
      const cord = y > NET_TOP - r;
      if (cord) {
        // 윗변을 스치고 넘어감
        b.v.z *= 0.5;
        b.v.x *= 0.8;
        b.v.y = Math.max(b.v.y, 0) + 0.4;
        out.push({ type: "net", p: { x, y, z: 0 }, speed, cord: true });
      } else {
        // 그물에 막혀 되튐
        p.x = x;
        p.y = y;
        p.z = target;
        b.v.z = -NET_E * b.v.z;
        b.v.x *= 0.5;
        b.v.y *= 0.5;
        b.w.x *= 0.3;
        b.w.y *= 0.3;
        b.w.z *= 0.3;
        out.push({ type: "net", p: { x, y, z: 0 }, speed, cord: false });
        return;
      }
    }
  }

  // 테이블: 공 아래 끝이 윗면을 위에서 아래로 지남
  const prevBottom = prev.y - r;
  const bottom = p.y - r;
  if (prevBottom >= TOP && bottom < TOP && b.v.y < 0) {
    const f = (prevBottom - TOP) / (prevBottom - bottom);
    const x = lerp(prev.x, p.x, f);
    const z = lerp(prev.z, p.z, f);
    if (Math.abs(x) <= TT.table.halfW && Math.abs(z) <= TT.table.halfL) {
      const speed = speedOf(b.v);
      p.x = x;
      p.z = z;
      p.y = TOP + r;
      bounceTable(b);
      out.push({ type: "table", side: sideOf(z), p: copy(p), speed });
      return;
    }
  }

  // 끝선 평면을 바깥쪽으로 지남
  const L = TT.table.halfL;
  if (prev.z < L && p.z >= L) {
    const f = (L - prev.z) / (p.z - prev.z);
    out.push({ type: "cross", plane: "player", p: { x: lerp(prev.x, p.x, f), y: lerp(prev.y, p.y, f), z: L }, tFrac: f });
  } else if (prev.z > -L && p.z <= -L) {
    const f = (prev.z + L) / (prev.z - p.z);
    out.push({ type: "cross", plane: "opp", p: { x: lerp(prev.x, p.x, f), y: lerp(prev.y, p.y, f), z: -L }, tFrac: f });
  }

  // 바닥
  if (p.y <= r && b.v.y < 0) {
    const speed = speedOf(b.v);
    p.y = r;
    b.v.y = -FLOOR_E * b.v.y;
    b.v.x *= FLOOR_FRICTION;
    b.v.z *= FLOOR_FRICTION;
    out.push({ type: "floor", p: copy(p), speed });
  }
}

/** ball 을 제자리에서 dt 만큼 굴린다. 내부에서 TT.dt 이하 간격으로 쪼갠다. */
export function stepBall(ball: Ball, dt: number): PhysEvent[] {
  const events: PhysEvent[] = [];
  if (!(dt > 0)) return events;
  const n = Math.max(1, Math.ceil(dt / TT.dt - 1e-9));
  const h = dt / n;
  for (let i = 0; i < n; i++) substep(ball, h, events);
  return events;
}

export const cloneBall = (b: Ball): Ball => ({ p: copy(b.p), v: copy(b.v), w: copy(b.w) });

/** 복사본으로 미리 굴려 본다. stopOn 이 true 를 돌려주는 이벤트에서 멈춘다. */
export function simulate(
  ball: Ball,
  maxS: number,
  stopOn?: (e: PhysEvent) => boolean,
): { events: PhysEvent[]; ball: Ball } {
  const b = cloneBall(ball);
  const events: PhysEvent[] = [];
  const steps = Math.ceil(maxS / TT.dt);
  for (let i = 0; i < steps; i++) {
    const ev = stepBall(b, TT.dt);
    for (const e of ev) {
      events.push(e);
      if (stopOn?.(e)) return { events, ball: b };
    }
  }
  return { events, ball: b };
}
