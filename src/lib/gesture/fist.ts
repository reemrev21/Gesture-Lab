import type { Vec3 } from "./types";

/**
 * 주먹 판정.
 *
 * 1) 손가락별 접힘 점수(0~1) = 관절 굽힘 각도 + 손끝이 손바닥에 붙은 정도
 * 2) 가중 평균으로 주먹 점수(0~1)를 만들고, 검지·중지 접힘과 엄지 위치를 추가로 확인
 * 3) 점수 평활화 + 히스테리시스 + 유지 시간으로 ON/OFF 결정
 *
 * 모두 worldLandmarks(손 중심 3D, 미터)를 쓰므로 카메라 거리나 손 회전에 덜 민감하다.
 */

/* ------------------------------------------------------------------ */
/* 랜드마크                                                             */
/* ------------------------------------------------------------------ */

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_PIP = 6;
const INDEX_DIP = 7;
const MIDDLE_MCP = 9;
const MIDDLE_PIP = 10;
const PINKY_MCP = 17;

export type FingerName = "index" | "middle" | "ring" | "pinky";

/** [MCP, PIP, DIP, TIP] */
const FINGER_JOINTS: Record<FingerName, readonly [number, number, number, number]> = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

export const FINGER_NAMES: readonly FingerName[] = ["index", "middle", "ring", "pinky"];

/* ------------------------------------------------------------------ */
/* 기준값                                                               */
/* ------------------------------------------------------------------ */

const DEG = Math.PI / 180;

/**
 * 관절 굽힘 각도(펴짐 = 0°) → 접힘 정도 0~1 로 바꾸는 구간.
 * 일반적인 주먹: MCP 약 85°, PIP 약 100°, DIP 약 60°.
 * MediaPipe 각도 추정이 덜 굽은 쪽으로 나오는 경향이 있어서 끝값을 실제보다 낮게 잡았다.
 */
const MCP_RANGE = [20 * DEG, 65 * DEG] as const;
const PIP_RANGE = [30 * DEG, 90 * DEG] as const;
const DIP_RANGE = [15 * DEG, 50 * DEG] as const;

/**
 * 관절별 가중치. MCP 를 꽤 높게 둬서 "갈고리 손"(MCP 는 펴고 끝마디만 굽힘)이 주먹으로 잡히지 않게 한다.
 * DIP 는 MediaPipe 추정이 가장 불안정해서 낮게 둔다.
 */
const JOINT_WEIGHTS = { mcp: 0.35, pip: 0.4, dip: 0.25 } as const;

/** 손끝~손바닥 중심 거리 / 손바닥 크기. 펴면 약 1.3, 주먹이면 약 0.3~0.5 */
const TIP_NEAR_RANGE = [1.1, 0.55] as const;

/**
 * 손가락 점수 = 각도 × 0.7 + 손끝 거리 × 0.3.
 * 주먹이 카메라를 향할 때(정권 자세) 깊이 추정이 흔들려 각도가 부정확해지는데,
 * 손끝 거리는 그 상황에서도 비교적 안정적이라 보조 신호로 섞는다.
 */
const ANGLE_WEIGHT = 0.7;

/** 주먹 점수에서 손가락별 비중. 실제로 닿는 검지·중지를 무겁게 둔다. */
const FINGER_WEIGHTS: Record<FingerName, number> = { index: 0.3, middle: 0.3, ring: 0.2, pinky: 0.2 };

/**
 * 엄지 끝~(검지 MCP·PIP·DIP, 중지 PIP) 중 가장 가까운 점까지 거리 / 손바닥 크기.
 * 엄지가 손가락을 감싸거나 검지 옆에 붙어 있으면 약 0.1~0.3, 엄지 척이면 약 0.5 이상.
 */
const THUMB_OUT_RANGE = [0.35, 0.55] as const;

/* ------------------------------------------------------------------ */
/* 분석 (한 프레임)                                                       */
/* ------------------------------------------------------------------ */

export interface FistAnalysis {
  /** 손가락별 접힘 점수 0~1 */
  curls: Record<FingerName, number>;
  /** 가중 평균 주먹 점수 0~1 */
  score: number;
  /** 엄지가 바깥으로 뻗은 정도 0~1 (1 = 엄지 척) */
  thumbOut: number;
  /** 손바닥 크기(손목~중지 MCP, m). 0 이면 랜드마크가 비정상 */
  palmSize: number;
}

const EMPTY_CURLS: Record<FingerName, number> = { index: 0, middle: 0, ring: 0, pinky: 0 };

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function len(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function dist3(a: Vec3, b: Vec3): number {
  return len(sub(a, b));
}

/** b 에서 꺾이는 각도. a→b→c 가 일직선이면 0, 완전히 되돌아오면 π */
export function bendAngle(a: Vec3, b: Vec3, c: Vec3): number {
  const u = sub(b, a);
  const v = sub(c, b);
  const lu = len(u);
  const lv = len(v);
  if (lu === 0 || lv === 0) return 0;
  const cos = (u.x * v.x + u.y * v.y + u.z * v.z) / (lu * lv);
  return Math.acos(Math.min(1, Math.max(-1, cos)));
}

/** from → 0, to → 1 사이 선형, 밖은 잘라냄. from > to 이면 거꾸로. */
function ramp(value: number, from: number, to: number): number {
  const t = (value - from) / (to - from);
  return Math.min(1, Math.max(0, t));
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function unit(v: Vec3): Vec3 | null {
  const l = len(v);
  return l === 0 ? null : { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** 손바닥 좌표축: up = 손목→중지 MCP, normal = 손바닥 면의 법선 (방향은 왼손·오른손에 따라 반대) */
export interface PalmFrame {
  up: Vec3;
  normal: Vec3;
}

export function palmFrame(world: Vec3[]): PalmFrame | null {
  const w = world[WRIST];
  const up = unit(sub(world[MIDDLE_MCP], w));
  const normal = unit(cross(sub(world[INDEX_MCP], w), sub(world[PINKY_MCP], w)));
  return up && normal ? { up, normal } : null;
}

/**
 * MCP 굽힘: 첫마디(MCP→PIP)가 손바닥 평면에서 손바닥 쪽으로 꺾인 각도.
 *
 * 손목→MCP 방향과 비교하면 검지·새끼는 손목에서 비스듬히 뻗어 있어서 손을 펴도 15~20°가 나온다.
 * 손바닥 평면 기준으로 재면 좌우 벌림(외전)은 무시되고 앞뒤 굽힘만 남는다.
 * 법선 방향이 손에 따라 뒤집히므로 |법선 성분|을 쓴다 (뒤로 젖힘은 작아서 문제 안 됨).
 */
export function mcpFlexion(world: Vec3[], mcp: number, pip: number, palm: PalmFrame | null): number {
  if (!palm) return bendAngle(world[WRIST], world[mcp], world[pip]);
  const d = sub(world[pip], world[mcp]);
  if (len(d) === 0) return 0;
  return Math.atan2(Math.abs(dot(d, palm.normal)), dot(d, palm.up));
}

function palmCenter(world: Vec3[]): Vec3 {
  const a = world[WRIST];
  const b = world[INDEX_MCP];
  const c = world[PINKY_MCP];
  return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3 };
}

/** 손가락 하나의 접힘 점수 0~1 */
export function fingerCurl(
  world: Vec3[],
  finger: FingerName,
  palmSize: number,
  center: Vec3,
  palm: PalmFrame | null,
): number {
  const [mcp, pip, dip, tip] = FINGER_JOINTS[finger];
  const mcpBend = mcpFlexion(world, mcp, pip, palm);
  const pipBend = bendAngle(world[mcp], world[pip], world[dip]);
  const dipBend = bendAngle(world[pip], world[dip], world[tip]);

  const angle =
    JOINT_WEIGHTS.mcp * ramp(mcpBend, MCP_RANGE[0], MCP_RANGE[1]) +
    JOINT_WEIGHTS.pip * ramp(pipBend, PIP_RANGE[0], PIP_RANGE[1]) +
    JOINT_WEIGHTS.dip * ramp(dipBend, DIP_RANGE[0], DIP_RANGE[1]);

  const tipNear = ramp(dist3(world[tip], center) / palmSize, TIP_NEAR_RANGE[0], TIP_NEAR_RANGE[1]);

  return ANGLE_WEIGHT * angle + (1 - ANGLE_WEIGHT) * tipNear;
}

/** 엄지가 바깥으로 뻗은 정도 0~1 */
export function thumbOutness(world: Vec3[], palmSize: number): number {
  const tip = world[THUMB_TIP];
  const nearest = Math.min(
    dist3(tip, world[INDEX_MCP]),
    dist3(tip, world[INDEX_PIP]),
    dist3(tip, world[INDEX_DIP]),
    dist3(tip, world[MIDDLE_PIP]),
  );
  return ramp(nearest / palmSize, THUMB_OUT_RANGE[0], THUMB_OUT_RANGE[1]);
}

export function analyzeFist(world: Vec3[]): FistAnalysis {
  const palmSize = world.length >= 21 ? dist3(world[WRIST], world[MIDDLE_MCP]) : 0;
  if (!(palmSize > 0)) return { curls: { ...EMPTY_CURLS }, score: 0, thumbOut: 0, palmSize: 0 };

  const center = palmCenter(world);
  const palm = palmFrame(world);
  const curls = { ...EMPTY_CURLS };
  let score = 0;
  for (const f of FINGER_NAMES) {
    curls[f] = fingerCurl(world, f, palmSize, center, palm);
    score += FINGER_WEIGHTS[f] * curls[f];
  }
  return { curls, score, thumbOut: thumbOutness(world, palmSize), palmSize };
}

/* ------------------------------------------------------------------ */
/* 시간 축 판정                                                          */
/* ------------------------------------------------------------------ */

export interface FistOptions {
  /** 평활화된 점수가 이 값 이상이어야 켜진다 */
  enterScore: number;
  /** 평활화된 점수가 이 값 이하로 내려가야 꺼진다 (enterScore 와의 간격이 히스테리시스) */
  exitScore: number;
  /** 켜지려면 검지·중지 각각의 접힘 점수가 이 값 이상이어야 한다 (검지만 편 "가리키기" 제외) */
  minKnuckleCurl: number;
  /** 엄지 척(엄지를 바깥으로 뻗은 상태)은 주먹으로 치지 않는다 */
  rejectThumbOut: boolean;
  /** thumbOut 이 이 값 이상이면 엄지가 뻗은 것으로 본다 */
  thumbOutLimit: number;
  /** 점수 EMA 계수 (0~1, 클수록 최신값 반영) */
  smoothing: number;
  /** 켜짐 조건이 이 시간(초) 동안 이어져야 켜진다 (한 프레임짜리 오인식 방지) */
  enterHoldS: number;
  /** 꺼짐 조건이 이 시간(초) 동안 이어져야 꺼진다 (휘두르는 중 모션 블러로 풀리는 것 방지) */
  exitHoldS: number;
  /** 프레임 간격이 이보다 길면 이전 상태를 버린다 */
  maxGapS: number;
}

export const DEFAULT_FIST_OPTIONS: FistOptions = {
  enterScore: 0.72,
  exitScore: 0.4,
  minKnuckleCurl: 0.5,
  rejectThumbOut: true,
  thumbOutLimit: 0.5,
  smoothing: 0.6,
  enterHoldS: 0.03,
  exitHoldS: 0.1,
  maxGapS: 0.25,
};

/**
 * 주먹 ON/OFF.
 *
 * OFF → ON: 점수 ≥ enterScore, 검지·중지 접힘, 엄지 안 뻗음 — 이 상태가 enterHoldS 동안 이어질 때
 * ON → OFF: 점수 ≤ exitScore 인 상태가 exitHoldS 동안 이어질 때
 */
export class FistDetector {
  private readonly opts: FistOptions;
  private on = false;
  private smoothed: number | null = null;
  private pendingSince: number | null = null;
  private lastT: number | null = null;
  private _analysis: FistAnalysis | null = null;

  constructor(opts: Partial<FistOptions> = {}) {
    this.opts = { ...DEFAULT_FIST_OPTIONS, ...opts };
  }

  /**
   * @param world worldLandmarks (미터)
   * @param tS 프레임 촬영 시각(초)
   */
  update(world: Vec3[], tS: number): boolean {
    const o = this.opts;
    if (this.lastT !== null && (tS - this.lastT > o.maxGapS || tS < this.lastT)) this.reset();
    this.lastT = tS;

    const a = analyzeFist(world);
    this._analysis = a;
    this.smoothed = this.smoothed === null ? a.score : this.smoothed + (a.score - this.smoothed) * o.smoothing;

    const wantsToggle = this.on ? this.smoothed <= o.exitScore : this.canEnter(a, this.smoothed);
    if (!wantsToggle) {
      this.pendingSince = null;
      return this.on;
    }

    this.pendingSince ??= tS;
    if (tS - this.pendingSince >= (this.on ? o.exitHoldS : o.enterHoldS)) {
      this.on = !this.on;
      this.pendingSince = null;
    }
    return this.on;
  }

  private canEnter(a: FistAnalysis, score: number): boolean {
    const o = this.opts;
    if (score < o.enterScore) return false;
    if (a.curls.index < o.minKnuckleCurl || a.curls.middle < o.minKnuckleCurl) return false;
    if (o.rejectThumbOut && a.thumbOut >= o.thumbOutLimit) return false;
    return true;
  }

  get isFist(): boolean {
    return this.on;
  }

  /** 평활화된 주먹 점수 0~1 */
  get score(): number {
    return this.smoothed ?? 0;
  }

  /** 마지막 프레임의 분석 결과 (디버그·튜닝용) */
  get analysis(): FistAnalysis | null {
    return this._analysis;
  }

  reset(): void {
    this.on = false;
    this.smoothed = null;
    this.pendingSince = null;
    this.lastT = null;
    this._analysis = null;
  }
}
