import { landsDeep, solveLaunch, solveServeDeep } from "./aim";
import { DIFF, HIT, OPP_MAX_CROSS_X, TT, type Difficulty, type DiffSpec } from "./constants";
import { simulate, type Ball, type PhysEvent } from "./physics";
import type { ShotKind } from "./shot";
import { len, v3, type Vec3 } from "./vec";

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (r: readonly [number, number], t: number) => r[0] + (r[1] - r[0]) * t;

/*
 * 상대는 −z 끝선에서 +z 로 친다. 계산은 z 를 뒤집은 "거울 세계"에서 한다 —
 * 거기서는 상대가 플레이어처럼 −z 로 치므로 aim 의 역산(서브 포함)과 회전 부호를 그대로 쓴다.
 * 거울: 위치·속도는 z 부호, 회전(축벡터)은 x·y 부호가 바뀐다.
 */
const mz = (a: Vec3): Vec3 => v3(a.x, a.y, -a.z);
const mw = (w: Vec3): Vec3 => v3(-w.x, -w.y, w.z);

/** 첫 의미 있는 사건으로 본 결과 (네트 윗변 스침은 건너뜀) */
function firstOutcome(b: Ball): "net" | "in" | "out" {
  const stop = (e: PhysEvent) => !(e.type === "net" && e.cord);
  const e = simulate(b, 3, stop).events.find(stop);
  if (e?.type === "net") return "net";
  if (e?.type === "table") return e.side === "player" ? "in" : "net";
  return "out";
}

/** 같은 속력으로 위아래 각만 rad 만큼 바꾼다(+ 올림) */
function tilt(v: Vec3, rad: number): Vec3 {
  const h = Math.hypot(v.x, v.z) || 1e-9;
  const s = len(v);
  const elev = clamp(Math.atan2(v.y, h) + rad, -60 * DEG, 60 * DEG);
  const k = (s * Math.cos(elev)) / h;
  return v3(v.x * k, s * Math.sin(elev), v.z * k);
}

function flatAt(at: Vec3, t: { x: number; z: number }, speed: number): Vec3 {
  const dx = t.x - at.x;
  const dz = t.z - at.z;
  const h = Math.hypot(dx, dz) || 1;
  return v3((speed * dx) / h, 0, (speed * dz) / h);
}

export interface OppShot {
  v: Vec3;
  w: Vec3;
  kind: ShotKind;
  /** 실수 공(네트·아웃으로 끝남) */
  error: boolean;
}

const HOME = { x: 0, y: 1.0 };
const SWING_S = 0.25;

/** 회전을 읽고 움직이는 컴퓨터 상대. pos 는 z=−halfL 타격면 위 라켓 위치. */
export class Opponent {
  pos = { ...HOME };
  /** 휘두름 연출 0~1 (치면 1, 점점 0) */
  swingT = 0;
  /** 마지막으로 친 공의 종류 (HUD 용) */
  lastKind: ShotKind = "drive";

  private readonly spec: DiffSpec;
  private tracking = false;
  private waited = 0;
  private target: { x: number; y: number } | null = null;
  private moved = 0;

  constructor(
    diff: Difficulty,
    private readonly rng: () => number,
  ) {
    this.spec = DIFF[diff];
  }

  /** 매 프레임. 공이 이쪽으로 오면 반응 지연 뒤 예상 교차점으로, 아니면 가운데로. */
  track(ball: Ball, dt: number): void {
    this.swingT = Math.max(0, this.swingT - dt / SWING_S);
    if (ball.v.z < 0) {
      if (!this.tracking) {
        this.tracking = true;
        this.waited = 0;
        this.target = null;
        this.moved = 0;
      }
      this.waited += dt;
      if (this.waited < this.spec.reactionS) return;
      this.target ??= predictCross(ball);
      this.moveToward(this.target, dt, true);
    } else {
      this.tracking = false;
      this.moveToward(HOME, dt, false);
    }
  }

  private moveToward(t: { x: number; y: number }, dt: number, count: boolean): void {
    const dx = t.x - this.pos.x;
    const dy = t.y - this.pos.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) return;
    const step = Math.min(d, this.spec.moveSpeed * dt);
    this.pos = { x: this.pos.x + (dx / d) * step, y: this.pos.y + (dy / d) * step };
    if (count) this.moved += step;
  }

  /** 공이 타격면을 지나는 순간. reach 밖이면 null(헛침). */
  tryHit(ball: Ball): OppShot | null {
    if (Math.hypot(ball.p.x - this.pos.x, ball.p.y - this.pos.y) > this.spec.reach) return null;
    const s = this.spec;
    const pErr = Math.min(
      0.9,
      s.baseErr + s.kSpeed * Math.max(0, len(ball.v) - 8) + s.kSpin * (len(ball.w) / 200) + s.kMove * this.moved,
    );
    this.moved = 0;
    this.swingT = 1;
    const shot = this.rng() < pErr ? this.errorShot(ball) : this.returnShot(ball);
    this.lastKind = shot.kind;
    return shot;
  }

  /** 거울 세계의 회전 (공이 −z 로 갈 때 톱 w.x<0) */
  private pickSpin(): { kind: ShotKind; w: Vec3 } {
    const max = this.spec.spinMax;
    const side = (this.rng() * 2 - 1) * 0.25 * max;
    const r = this.rng();
    if (r < 1 / 3) return { kind: "topspin", w: v3(-max * (0.3 + 0.7 * this.rng()), side, 0) };
    if (r < 2 / 3) return { kind: "backspin", w: v3(max * (0.3 + 0.7 * this.rng()), side, 0) };
    return { kind: "drive", w: v3(-Math.min(30, max), side, 0) };
  }

  private pickTarget(): { x: number; z: number } {
    const x =
      this.rng() < this.spec.cornerBias ? (this.rng() < 0.5 ? -0.2 : 0.2) : (this.rng() * 2 - 1) * 0.1;
    // 거울 세계: 플레이어 쪽 z∈[0.5,1.2] → −z
    return { x, z: -(0.5 + 0.7 * this.rng()) };
  }

  private returnShot(ball: Ball): OppShot {
    const at = mz(ball.p);
    for (let i = 0; i < 8; i++) {
      const { kind, w } = this.pickSpin();
      const speed = lerp(this.spec.oppSpeed, this.rng());
      const v = solveLaunch(at, this.pickTarget(), speed, w);
      if (!v) continue;
      const shot = { v: mz(v), w: mw(w), kind, error: false };
      const out = { p: ball.p, v: shot.v, w: shot.w };
      if (landsDeep(out, "player") && inLane(out)) return shot;
    }
    return centerDrive(ball.p, this.spec);
  }

  /** 실수: 백스핀 공은 네트로, 톱스핀 공은 길게(아웃). 회전이 약하면 둘 중 하나. */
  private errorShot(ball: Ball): OppShot {
    // 들어오는 공은 −z 로 가므로 백스핀 w.x>0
    const wx = ball.w.x;
    const toNet = wx > 20 ? true : wx < -20 ? false : this.rng() < 0.5;
    const at = mz(ball.p);
    // 아웃 공은 너무 세게 친 공: 가장 센 속력보다 더 세게
    const speed = toNet ? lerp(this.spec.oppSpeed, this.rng()) : this.spec.oppSpeed[1] + 2;
    const w = v3(0, 0, 0);
    const x = (this.rng() * 2 - 1) * 0.4;
    // 거울 세계에서 노림: 네트 공은 정상 깊이에서 각을 낮추고, 아웃 공은 끝선 너머(−1.6)
    const target = toNet ? { x, z: -0.8 } : { x, z: -1.6 };
    let v = solveLaunch(at, target, speed, w) ?? flatAt(at, target, speed);
    const want = toNet ? "net" : "out";
    for (let i = 0; i < 40 && firstOutcome({ p: ball.p, v: mz(v), w: mw(w) }) !== want; i++) {
      v = tilt(v, toNet ? -2 * DEG : 2 * DEG);
    }
    return { v: mz(v), w: mw(w), kind: "drive", error: true };
  }

  /** 상대 서브. 상대 쪽 첫 바운드 → 플레이어 쪽 둘째 바운드, 끝선까지 닿는 공. */
  serve(): Ball {
    const easy = this.spec.spinMax <= DIFF.easy.spinMax;
    for (let i = 0; i < 8; i++) {
      const x = easy ? 0 : (this.rng() * 2 - 1) * 0.4;
      const from = v3(x, HIT.tossY, HIT.serveZ);
      const max = this.spec.spinMax;
      let w = v3(0, 0, 0);
      let kind: ShotKind = "drive";
      if (!easy) {
        const r = this.rng();
        const mag = max * (0.4 + 0.6 * this.rng());
        if (r < 1 / 3) [w, kind] = [v3(0, this.rng() < 0.5 ? -mag : mag, 0), "sidespin"];
        else if (r < 2 / 3) [w, kind] = [v3(mag, 0, 0), "backspin"];
        else [w, kind] = [v3(-mag, 0, 0), "topspin"];
      }
      const first = { x: clamp(0.2 * x + (this.rng() * 2 - 1) * 0.07, -0.2, 0.2), z: 1.05 };
      const depth = easy ? 0.5 : 0.3 + 0.6 * this.rng();
      const r = solveServeDeep(from, first, -(0.4 + 0.8 * depth), w);
      if (!r) continue;
      const ball = { p: mz(from), v: mz(r.v), w: mw(w) };
      if (serveOk(ball) && inLane(ball)) {
        this.lastKind = kind;
        this.swingT = 1;
        return ball;
      }
    }
    // 마지막 수: 가운데로 무회전
    const from = v3(0, HIT.tossY, HIT.serveZ);
    const r = solveServeDeep(from, { x: 0, z: 1.05 }, -0.8, v3(0, 0, 0));
    this.lastKind = "drive";
    this.swingT = 1;
    return { p: mz(from), v: mz(r!.v), w: v3(0, 0, 0) };
  }

  reset(): void {
    this.pos = { ...HOME };
    this.swingT = 0;
    this.tracking = false;
    this.target = null;
    this.moved = 0;
  }
}

/** 공이 상대 타격면(z=−halfL)을 지날 예상 지점. 못 지나면 공의 x 와 기본 높이. */
function predictCross(ball: Ball): { x: number; y: number } {
  const { events } = simulate(ball, 2, (e) => (e.type === "cross" && e.plane === "opp") || e.type === "floor");
  const c = events.find((e) => e.type === "cross" && e.plane === "opp");
  const p = c ? c.p : { x: ball.p.x, y: HOME.y };
  return { x: clamp(p.x, -0.9, 0.9), y: clamp(p.y, TT.table.top + 0.05, 1.5) };
}

/** 공이 플레이어 타격면을 가운데 ±OPP_MAX_CROSS_X 안으로 지나는가 (손을 크게 안 움직여도 받게) */
function inLane(ball: Ball): boolean {
  const { events } = simulate(ball, 3, (e) => e.type === "cross" && e.plane === "player");
  const c = events.find((e) => e.type === "cross" && e.plane === "player");
  return c !== undefined && Math.abs(c.p.x) <= OPP_MAX_CROSS_X;
}

/** 서브 판정: 상대 쪽 1번 → 플레이어 쪽 1번 → 플레이어 끝선을 대 위 높이로 지남. 네트 스침 없음. */
function serveOk(ball: Ball): boolean {
  const seq: PhysEvent[] = [];
  simulate(ball, 3, (e) => {
    seq.push(e);
    return seq.length >= 3 || e.type === "net";
  });
  const [a, b, c] = seq;
  return (
    a?.type === "table" && a.side === "opp" &&
    b?.type === "table" && b.side === "player" &&
    c?.type === "cross" && c.plane === "player" && c.p.y > TT.table.top + TT.ball.r
  );
}

/** 정상 리턴 재선택이 다 실패했을 때: 가운데 깊게 드라이브 */
function centerDrive(p: Vec3, spec: DiffSpec): OppShot {
  const at = mz(p);
  const w = v3(-30, 0, 0);
  for (const speed of [spec.oppSpeed[0], 6, 8, 5, 10]) {
    for (const z of [-0.9, -0.8, -1.0, -0.7]) {
      const v = solveLaunch(at, { x: 0, z }, speed, w);
      const b = v && { p, v: mz(v), w: mw(w) };
      if (b && landsDeep(b, "player") && inLane(b)) return { v: b.v, w: b.w, kind: "drive", error: false };
    }
  }
  // 그래도 안 되면 그냥 가운데로 (실패 공)
  return { v: v3(0, 2, 7), w: mw(w), kind: "drive", error: false };
}
