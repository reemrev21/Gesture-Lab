import type { Vec2 } from "./types";

/**
 * 찌르기 판정: 검지로 가리킨 채 손을 카메라 쪽으로 콕 밀었다가 되돌리는 동작.
 * 팔레트 칸을 "탭" 할 때 쓴다.
 *
 * 깊이(카메라~손 거리, m)는 호출자가 손바닥 폭 등으로 추정해서 넘긴다.
 * 이 모듈은 랜드마크를 보지 않고 프레임별 샘플만 본다.
 *
 * 흐름: idle(최근 창에서 깊이가 minDepthDrop 이상 줄면 시작) →
 *       pushing(되돌아오면 확정, 시간 초과·손끝 이동·가리키기 해제면 버림) →
 *       cooldown(확정 직후 cooldownS 동안 무시) → idle
 * 이벤트의 손끝은 "시작 시점" 좌표다. 밀어 넣는 동안 손끝이 흔들려도 원래 겨눈 칸을 가리킨다.
 */

export interface PokeOptions {
  /** 시작 깊이에서 이만큼(m) 가까워지면 찌르기 진행 */
  minDepthDrop: number;
  /** 시작부터 복귀까지 허용 시간(초) */
  maxDurationS: number;
  /** 줄어든 깊이의 이 비율 이상 되돌아오면 확정 */
  returnRatio: number;
  /** 허용 손끝 이동 = 손바닥 폭(px) × 이 값 */
  driftPalmRatio: number;
  /** 허용 손끝 이동 하한(px) */
  minDriftPx: number;
  /** 확정 뒤 다음 찌르기까지(초) */
  cooldownS: number;
  /** 진행 중 가리키기 OFF 를 봐주는 시간(초) */
  pointingGraceS: number;
  /** 깊이 EMA 계수. 1 이면 평활화 없음 */
  depthSmoothing: number;
  /** 프레임 간격이 이보다 길면 처음부터(초) */
  maxGapS: number;
}

export const DEFAULT_POKE_OPTIONS: PokeOptions = {
  minDepthDrop: 0.04,
  maxDurationS: 0.4,
  returnRatio: 0.5,
  driftPalmRatio: 0.6,
  minDriftPx: 30,
  cooldownS: 0.3,
  pointingGraceS: 0.15,
  depthSmoothing: 0.5,
  maxGapS: 0.25,
};

export interface PokeSample {
  pointing: boolean;
  tip: Vec2;
  /** 카메라~손 추정 거리(m) */
  depth: number;
  palmWidthPx: number;
}

export interface PokeEvent {
  /** 시작 시점 손끝 */
  tip: Vec2;
  startS: number;
  endS: number;
  /** 시작 깊이에서 가장 가까워진 만큼(m) */
  depthDrop: number;
}

export type PokePhase = "idle" | "pushing" | "cooldown";
export type PokeRejectReason = "drift" | "timeout" | "pointing-off" | "lost";

export interface PokeUpdate {
  phase: PokePhase;
  /** 이번 프레임에 확정된 찌르기 */
  poke: PokeEvent | null;
  /** 이번 프레임에 버려진 이유 */
  rejected: PokeRejectReason | null;
  /** 평활화된 깊이(m), 손이 없으면 0 */
  depth: number;
  /** idle: 창 안 최대 깊이에서 내려온 양 / minDepthDrop (0~1), pushing: 1, cooldown: 0 */
  progress: number;
}

interface HistoryEntry {
  depth: number;
  tip: Vec2;
  tS: number;
}

export class PokeDetector {
  private readonly opts: PokeOptions;
  private phase: PokePhase = "idle";
  private lastT: number | null = null;
  private smoothed: number | null = null;
  private history: HistoryEntry[] = [];
  /** 가리키기 OFF 가 시작된 시각 (ON 이면 null) */
  private offSince: number | null = null;

  // pushing
  private startTip: Vec2 = { x: 0, y: 0 };
  private startS = 0;
  private startDepth = 0;
  private minDepth = 0;

  // cooldown
  private endS = 0;

  constructor(opts: Partial<PokeOptions> = {}) {
    this.opts = { ...DEFAULT_POKE_OPTIONS, ...opts };
  }

  /**
   * @param sample 손이 없으면 null
   * @param tS 프레임 촬영 시각(초)
   */
  update(sample: PokeSample | null, tS: number): PokeUpdate {
    const o = this.opts;
    if (this.lastT !== null && (tS - this.lastT > o.maxGapS || tS < this.lastT)) this.reset();
    this.lastT = tS;

    if (!sample) {
      const rejected: PokeRejectReason | null = this.phase === "pushing" ? "lost" : null;
      this.reset();
      this.lastT = tS;
      return { phase: "idle", poke: null, rejected, depth: 0, progress: 0 };
    }

    const depth =
      this.smoothed === null
        ? sample.depth
        : this.smoothed + (sample.depth - this.smoothed) * o.depthSmoothing;
    this.smoothed = depth;

    if (this.phase === "cooldown") {
      if (tS - this.endS < o.cooldownS) {
        return { phase: "cooldown", poke: null, rejected: null, depth, progress: 0 };
      }
      this.phase = "idle";
      this.history = [];
      this.offSince = null;
    }

    return this.phase === "pushing"
      ? this.updatePushing(sample, depth, tS)
      : this.updateIdle(sample, depth, tS);
  }

  /** 가리키기 OFF 가 유예 시간을 넘겼는지. pointingGraceS 가 0 이면 첫 OFF 프레임에서 바로 참 */
  private graceExceeded(tS: number): boolean {
    if (this.offSince === null) return false;
    const grace = this.opts.pointingGraceS;
    return grace <= 0 || tS - this.offSince > grace;
  }

  private updateIdle(sample: PokeSample, depth: number, tS: number): PokeUpdate {
    const o = this.opts;

    if (sample.pointing) {
      this.offSince = null;
      this.history.push({ depth, tip: { ...sample.tip }, tS });
    } else {
      this.offSince ??= tS;
      if (this.graceExceeded(tS)) this.history = [];
    }
    this.history = this.history.filter((h) => tS - h.tS <= o.maxDurationS);

    // 창 안에서 가장 먼 샘플(같으면 나중 것)이 시작점 후보
    let start: HistoryEntry | null = null;
    for (const h of this.history) if (!start || h.depth >= start.depth) start = h;

    const drop = start ? start.depth - depth : 0;
    if (start && sample.pointing && drop >= o.minDepthDrop) {
      this.phase = "pushing";
      this.startTip = start.tip;
      this.startS = start.tS;
      this.startDepth = start.depth;
      this.minDepth = depth;
      this.history = [];
      return { phase: "pushing", poke: null, rejected: null, depth, progress: 1 };
    }

    const progress = Math.min(1, Math.max(0, drop / o.minDepthDrop));
    return { phase: "idle", poke: null, rejected: null, depth, progress };
  }

  private updatePushing(sample: PokeSample, depth: number, tS: number): PokeUpdate {
    const o = this.opts;
    this.minDepth = Math.min(this.minDepth, depth);

    if (sample.pointing) this.offSince = null;
    else this.offSince ??= tS;

    // 거절 순서: timeout → drift → pointing-off
    let rejected: PokeRejectReason | null = null;
    const driftLimit = Math.max(o.minDriftPx, o.driftPalmRatio * sample.palmWidthPx);
    if (tS - this.startS > o.maxDurationS) rejected = "timeout";
    else if (
      Math.hypot(sample.tip.x - this.startTip.x, sample.tip.y - this.startTip.y) > driftLimit
    ) {
      rejected = "drift";
    } else if (this.graceExceeded(tS)) {
      rejected = "pointing-off";
    }

    if (rejected) {
      // 현재 샘플 하나로 새로 시작
      this.phase = "idle";
      this.history = sample.pointing ? [{ depth, tip: { ...sample.tip }, tS }] : [];
      return { phase: "idle", poke: null, rejected, depth, progress: 0 };
    }

    if (depth >= this.minDepth + o.returnRatio * (this.startDepth - this.minDepth)) {
      const poke: PokeEvent = {
        tip: this.startTip,
        startS: this.startS,
        endS: tS,
        depthDrop: this.startDepth - this.minDepth,
      };
      this.phase = "cooldown";
      this.endS = tS;
      this.history = [];
      return { phase: "cooldown", poke, rejected: null, depth, progress: 0 };
    }

    return { phase: "pushing", poke: null, rejected: null, depth, progress: 1 };
  }

  reset(): void {
    this.phase = "idle";
    this.lastT = null;
    this.smoothed = null;
    this.history = [];
    this.offSince = null;
  }
}
