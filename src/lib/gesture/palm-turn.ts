import { palmFrame } from "./fist";
import type { Hand } from "./two-hand";
import type { Vec3 } from "./types";

/**
 * 손바닥 돌리기 판정 (쓸기와 뒤집기 006 의 "손바닥으로 뒤집기").
 *
 * 부호 근거 (설계 5.3): palmFrame 의 법선은 왼손·오른손에서 반대로 나오므로 오른손 +1, 왼손 −1 을 곱해
 * "손바닥이 나가는 방향" P 를 만든다. 카메라는 −z 쪽이라 facing = −P.z (1 = 카메라를 봄), 화면 오른쪽이 + 가 되게 lateral = −P.x.
 *
 * 편 손바닥을 카메라에 보여 장전하고(armed), 손을 돌려 손등이 보이면 뒤집기로 확정한다.
 * 돌리는 도중에는 카드가 손을 따라 기울고, 중간에 되돌리면 "돌다 맒", 너무 오래 머뭇거리면 "머뭇거림" 으로 남긴다.
 */

export interface PalmFacing {
  /** 손바닥이 카메라를 보는 정도 −1~1. 1 = 정면, −1 = 손등 */
  facing: number;
  /** 손바닥이 화면 오른쪽을 보는 정도 −1~1 */
  lateral: number;
}

export function palmFacing(world: Vec3[], handedness: Hand): PalmFacing | null {
  const palm = palmFrame(world);
  if (!palm) return null;
  const k = handedness === "Right" ? 1 : -1;
  return { facing: -k * palm.normal.z, lateral: -k * palm.normal.x };
}

/**
 * 카드가 손을 따라 기우는 각도. 45° 까지는 흔들림으로 보고 움직이지 않고,
 * 45~90° 에서 두 배로 따라잡아 90° 부터는 손과 같은 각도가 된다.
 */
export function followAngle(tiltDeg: number): number {
  if (tiltDeg <= 45) return 0;
  if (tiltDeg < 90) return (tiltDeg - 45) * 2;
  return tiltDeg;
}

export interface PalmTurnOptions {
  /** |facing| 이 이 값 이상인 편 손이 armHoldS 동안 이어지면 장전 (≈ 32°) */
  armFacing: number;
  armHoldS: number;
  /** 장전한 쪽 facing 이 이 값 아래로 내려가면 돌리기 시작 (≈ 45°) */
  startFacing: number;
  /** 장전한 쪽 facing 이 −이 값 이하가 되면 뒤집기 확정 (≈ 100°) */
  commitFacing: number;
  /** 돌리기 시작 뒤 이 시간(초) 안에 확정도 되돌림도 없으면 "머뭇거림" */
  timeoutS: number;
  /** facing EMA 계수 (1 = 평활화 없음) */
  facingSmoothing: number;
  /** 돌리는 중 손을 놓쳐도 이 시간(초)까지는 마지막 각도로 버틴다 */
  lostGraceS: number;
}

export const DEFAULT_PALM_TURN_OPTIONS: PalmTurnOptions = {
  armFacing: 0.85,
  armHoldS: 0.1,
  startFacing: 0.7,
  commitFacing: 0.17,
  timeoutS: 2.0,
  facingSmoothing: 0.5,
  lostGraceS: 0.2,
};

export type TurnPhase = "idle" | "armed" | "turning";

export interface TurnInput {
  /** 평활화 전 facing */
  facing: number;
  lateral: number;
  /** 편 손인지 (OpenPalmDetector) */
  open: boolean;
  /** 다른 동작이 이 손을 쓰고 있어 장전·시작을 막는다 */
  blocked: boolean;
}

export interface TurnOutcome {
  verdict: "flip" | "abort" | "timeout";
  /** 돌리는 동안 가장 많이 기운 각도(°) */
  maxAngle: number;
  durationS: number;
  t: number;
}

export interface TurnUpdate {
  phase: TurnPhase;
  /** 카드가 따라 기울 각도(°, 방향 부호 포함). turning 일 때만 0 이 아니다 */
  angle: number;
  /** 평활화한 facing (손이 없으면 마지막 값) */
  facing: number;
  /** 장전한 쪽에서 잰 기운 각도 0~180° */
  tiltDeg: number;
  /** 장전할 때 본 쪽: 1 = 손바닥, −1 = 손등 */
  side: 1 | -1;
  /** 이번 프레임에 뒤집기 확정 */
  flip: { dir: 1 | -1 } | null;
  /** 이번 프레임에 끝난 돌리기 */
  outcome: TurnOutcome | null;
}

const EPS = 1e-9;
const DEG = 180 / Math.PI;

export class PalmTurnDetector {
  private readonly opts: PalmTurnOptions;
  private state: TurnPhase = "idle";
  private ema: number | null = null;
  private side: 1 | -1 = 1;
  private dir: 1 | -1 = 1;
  private armSince: number | null = null;
  private startT = 0;
  private maxAngle = 0;
  private lastSeen: number | null = null;
  private lastT: number | null = null;
  private lastAngle = 0;

  constructor(opts: Partial<PalmTurnOptions> = {}) {
    this.opts = { ...DEFAULT_PALM_TURN_OPTIONS, ...opts };
  }

  update(input: TurnInput | null, tS: number): TurnUpdate {
    const o = this.opts;
    if (this.lastT !== null && tS < this.lastT) this.reset();
    this.lastT = tS;

    if (!input) {
      if (this.state === "turning" && this.lastSeen !== null && tS - this.lastSeen <= o.lostGraceS + EPS) {
        return this.result(this.lastAngle, null, null);
      }
      this.toIdle();
      this.ema = null;
      return this.result(0, null, null);
    }

    this.lastSeen = tS;
    this.ema = this.ema === null ? input.facing : this.ema + (input.facing - this.ema) * o.facingSmoothing;
    const f = this.ema;
    const tilt = this.tilt();

    if (this.state === "idle") {
      if (input.open && !input.blocked && Math.abs(f) >= o.armFacing) {
        this.armSince ??= tS;
        if (tS - this.armSince >= o.armHoldS - EPS) {
          this.state = "armed";
          this.side = f >= 0 ? 1 : -1;
          this.armSince = null;
        }
      } else {
        this.armSince = null;
      }
      return this.result(0, null, null);
    }

    if (this.state === "armed") {
      if (!input.open || input.blocked) {
        this.toIdle();
        return this.result(0, null, null);
      }
      if (f * this.side < o.startFacing) {
        this.state = "turning";
        this.dir = this.side * input.lateral < 0 ? -1 : 1;
        this.startT = tS;
        this.maxAngle = tilt;
        return this.result(this.follow(tilt), null, null);
      }
      return this.result(0, null, null);
    }

    // turning
    this.maxAngle = Math.max(this.maxAngle, tilt);
    const done = (verdict: TurnOutcome["verdict"]): TurnOutcome => ({
      verdict,
      maxAngle: this.maxAngle,
      durationS: tS - this.startT,
      t: tS,
    });
    if (f * this.side <= -o.commitFacing) {
      const dir = this.dir;
      const outcome = done("flip");
      this.toIdle();
      return this.result(0, { dir }, outcome);
    }
    if (f * this.side >= o.startFacing) {
      const outcome = done("abort");
      this.state = "armed";
      return this.result(0, null, outcome);
    }
    if (tS - this.startT > o.timeoutS) {
      const outcome = done("timeout");
      this.toIdle();
      return this.result(0, null, outcome);
    }
    return this.result(this.follow(tilt), null, null);
  }

  get phase(): TurnPhase {
    return this.state;
  }

  /** 평활화한 facing, 손을 본 적 없으면 0 */
  get facing(): number {
    return this.ema ?? 0;
  }

  reset(): void {
    this.toIdle();
    this.ema = null;
    this.side = 1;
    this.lastSeen = null;
    this.lastT = null;
  }

  private toIdle(): void {
    this.state = "idle";
    this.armSince = null;
    this.maxAngle = 0;
    this.lastAngle = 0;
  }

  private tilt(): number {
    const c = Math.max(-1, Math.min(1, (this.ema ?? 0) * this.side));
    return Math.acos(c) * DEG;
  }

  private follow(tilt: number): number {
    return this.dir * followAngle(tilt);
  }

  private result(angle: number, flip: TurnUpdate["flip"], outcome: TurnOutcome | null): TurnUpdate {
    this.lastAngle = angle;
    return {
      phase: this.state,
      angle,
      facing: this.ema ?? 0,
      tiltDeg: this.ema === null ? 0 : this.tilt(),
      side: this.side,
      flip,
      outcome,
    };
  }
}
