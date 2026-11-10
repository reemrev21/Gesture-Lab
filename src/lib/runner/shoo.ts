import type { Size, Vec2 } from "../gesture/types";
import { StrokeDetector, type ScalarStroke } from "./stroke";

/**
 * 핸드 러너의 손짓: 손날을 세우고 "저리 가" 하듯 옆으로 쳐내기(flick)와 아래로 내려치기(chop).
 *
 * 쳐내기는 손 위치가 아니라 손끝 방향(손목에서 가운데 손가락 뿌리와 끝을 함께 본 방향)이
 * 화면에서 기우는 각도와 속도로 본다. 손목만, 또는 손가락만 가볍게 까딱여도 되고, 쳐낸 뒤 손이 다시 서는 움직임은 "되돌림" 으로 버린다.
 * 내려치기는 가운데 손가락 뿌리가 손 길이 단위로 얼마나 빠르게, 얼마나 아래로 갔는지로 본다.
 * 판정은 손이 멈추기를 기다리지 않는다: 움직이는 도중에 각도(거리)와 속도가 차면 그 순간 인정하고,
 * 끝까지 차지 않은 것만 멈춘 뒤에 "느림·짧음" 으로 알린다.
 * 손날 자세는 손바닥 폭이 거의 안 보여서 006 의 m/s 속도(손바닥 폭 기준)를 쓰지 않는다.
 */

export interface ShooOptions {
  flick: {
    /** 기우는 속도(rad/s)가 이를 넘으면 스트로크 시작 */
    startSpeed: number;
    /** 최고 속도가 이보다 낮으면 "느림" */
    minPeakSpeed: number;
    /** 넘어간 각도(rad)가 이보다 작으면 "덜 꺾음" */
    minAngle: number;
    endRatio: number;
    maxDurationS: number;
    /** 쳐낸 손이 출발 각도의 이 안(rad)으로 천천히 돌아오면 되돌아온 것으로 본다 */
    homeTolerance: number;
  };
  chop: {
    /** 내려가는 속도(손 길이/s)가 이를 넘으면 스트로크 시작 */
    startSpeed: number;
    minPeakSpeed: number;
    /** 내려간 거리(손 길이)가 이보다 짧으면 "짧음" */
    minTravel: number;
    /** 세로 이동이 가로 이동의 이 배수보다 작으면 "비스듬" */
    verticalRatio: number;
    endRatio: number;
    maxDurationS: number;
  };
  /** 내려치기가 인정된 뒤 이 시간(초) 안에 시작한 기울기는 쳐내기로 세지 않는다 */
  chopGuardS: number;
  /** 속도 EMA 계수 (1 = 평활화 없음) */
  smoothing: number;
  /** 샘플 간격이 이보다 길면 진행 중인 스트로크를 버린다 */
  maxGapS: number;
  /** 보이는 손 길이가 평소의 이 비율 아래면(손이 카메라 쪽으로 숙여짐) 각도를 믿지 않는다 */
  minLengthRatio: number;
}

/** 한 프레임의 손 자세 (화면 = 거울 기준) */
export interface HandPose {
  /** 손끝 방향(손목 → 가운데 손가락 뿌리와 끝의 가운데). 0 = 위, + = 화면 오른쪽으로 기욺 (rad) */
  angle: number;
  /** 가운데 손가락 뿌리의 누적 이동, 손 길이 단위. x + = 화면 오른쪽, y + = 아래 */
  x: number;
  y: number;
  /** 각도를 믿을 수 있는가 */
  reliable: boolean;
}

export type FlickVerdict = "flick" | "return" | "slow" | "short";
export type ChopVerdict = "chop" | "slow" | "short" | "diagonal";
export type MotionRecord =
  | { kind: "flick"; verdict: FlickVerdict; dir: -1 | 1; t: number }
  | { kind: "chop"; verdict: ChopVerdict; t: number };

const WRIST = 0;
const KNUCKLE = 9;
const TIP = 12;
/** 손끝이 이보다 아래를 향하면(≈ 130°) 각도가 ±π 에서 튀므로 믿지 않는다 */
const MAX_ANGLE = 2.3;
/** 손 길이는 늘 때는 바로, 줄 때는 천천히 따라간다 (숙인 손에 속지 않게) */
const LENGTH_DECAY = 0.05;

/** 정규화 랜드마크(반전 안 된 영상)에서 자세를 잰다 */
export class HandGauge {
  private length: number | null = null;
  private prev: Vec2 | null = null;
  private x = 0;
  private y = 0;

  constructor(private readonly minLengthRatio: number) {}

  update(landmarks: readonly Vec2[], video: Size): HandPose {
    const px = (p: Vec2): Vec2 => ({ x: (1 - p.x) * video.width, y: p.y * video.height });
    const wrist = px(landmarks[WRIST]);
    const knuckle = px(landmarks[KNUCKLE]);
    const dx = knuckle.x - wrist.x;
    const dy = knuckle.y - wrist.y;
    const len = Math.hypot(dx, dy);
    this.length = this.length === null || len > this.length ? len : this.length + (len - this.length) * LENGTH_DECAY;
    const unit = Math.max(this.length, 1e-6);

    if (this.prev) {
      this.x += (knuckle.x - this.prev.x) / unit;
      this.y += (knuckle.y - this.prev.y) / unit;
    }
    this.prev = knuckle;

    // 가벼운 손짓은 손바닥보다 손가락이 더 크게 꺾이므로 끝도 함께 본다. 주먹처럼 끝이 접혀도 방향이 튀지 않게 뿌리와 더한다
    const tip = px(landmarks[TIP]);
    const angle = Math.atan2(dx + tip.x - wrist.x, -(dy + tip.y - wrist.y));
    return { angle, x: this.x, y: this.y, reliable: len >= this.minLengthRatio * unit && Math.abs(angle) <= MAX_ANGLE };
  }
}

/** 한 손의 자세 흐름에서 쳐내기·내려치기를 가린다 */
export class HandMotion {
  private readonly flick: StrokeDetector;
  private readonly chop: StrokeDetector;
  /** 마지막으로 인정된 쳐내기의 출발 각도와 방향. 손이 돌아오면 지운다 */
  private home: { angle: number; dir: -1 | 1 } | null = null;
  /** 도중에 이미 인정한 스트로크의 시작 시각 */
  private flickFired: number | null = null;
  private chopFired: number | null = null;
  /** 이 시각까지 시작한 각도 스트로크는 내려치기에 딸린 기울기로 보고 세지 않는다 */
  private flickBlockedUntil = -Infinity;

  constructor(private readonly opts: ShooOptions) {
    const shared = { smoothing: opts.smoothing, maxGapS: opts.maxGapS };
    this.flick = new StrokeDetector({ ...shared, startSpeed: opts.flick.startSpeed, endRatio: opts.flick.endRatio, maxDurationS: opts.flick.maxDurationS });
    this.chop = new StrokeDetector({ ...shared, startSpeed: opts.chop.startSpeed, endRatio: opts.chop.endRatio, maxDurationS: opts.chop.maxDurationS });
  }

  push(t: number, pose: HandPose): MotionRecord[] {
    const out: MotionRecord[] = [];
    const c = this.opts.chop;
    const chopEnded = this.chop.push(t, pose.y, pose.x);
    const chopGoing = this.chop.progress;
    // 아직 인정되지 않았지만 내려치기만큼 빠르게, 곧게 내려가는 중이면 내려치기일 수 있다. 그동안 기우는 손끝은 서둘러 쳐내기로 인정하지 않는다.
    // 쳐내며 손이 느리게 아래로 흐르는 것은 여기에 들지 않는다
    const dropping =
      chopGoing !== null &&
      chopGoing.dir === 1 &&
      chopGoing.startT !== this.chopFired &&
      chopGoing.peak >= c.minPeakSpeed &&
      chopGoing.to - chopGoing.from >= c.verticalRatio * Math.abs(chopGoing.auxTo - chopGoing.auxFrom);
    // 인정된 쳐내기가 아직 이어지는 동안에는 그 호(弧)의 남은 부분을 내려치기로 보지 않는다
    let flicking = false;

    if (!pose.reliable) {
      this.flick.reset();
    } else {
      const ended = this.flick.push(t, pose.angle);
      if (ended && this.fresh(ended)) this.judgeFlick(ended, t, out, true);
      const going = this.flick.progress;
      if (going && this.fresh(going) && !dropping) this.judgeFlick(going, t, out, false);
      flicking = this.flickFired !== null && (ended?.startT === this.flickFired || going?.startT === this.flickFired);
      if (!ended && !going && this.home && (pose.angle - this.home.angle) * this.home.dir <= this.opts.flick.homeTolerance) {
        // 스트로크로 잡히지 않을 만큼 천천히 돌아왔다
        this.home = null;
      }
    }

    if (flicking) {
      this.chop.reset();
      return out;
    }
    if (chopEnded && chopEnded.startT !== this.chopFired) this.judgeChop(chopEnded, t, out, true);
    if (chopGoing && chopGoing.startT !== this.chopFired) this.judgeChop(chopGoing, t, out, false);
    return out;
  }

  /** 아직 인정하지 않았고, 내려치기에 딸린 것(내려치는 동안이나 그 직후에 시작)도 아닌 각도 스트로크인가 */
  private fresh(s: ScalarStroke): boolean {
    return s.startT !== this.flickFired && s.startT > this.flickBlockedUntil;
  }

  /** final 이 아니면(아직 움직이는 중) 인정될 때만 기록한다 */
  private judgeFlick(s: ScalarStroke, t: number, out: MotionRecord[], final: boolean): void {
    const f = this.opts.flick;
    const home = this.home;
    const opposite = home !== null && home.dir !== s.dir;
    // 쳐낸 손이 돌아오는 구간은 세지 않는다: 출발 각도를 지나친 만큼만 넘어간 것으로 친다
    const start = opposite ? (s.dir === 1 ? Math.max(s.from, home.angle) : Math.min(s.from, home.angle)) : s.from;
    const travel = (s.to - start) * s.dir;
    let verdict: FlickVerdict;
    if (opposite && travel < f.minAngle) verdict = "return";
    else if (s.peak < f.minPeakSpeed) verdict = "slow";
    else if (travel < f.minAngle) verdict = "short";
    else verdict = "flick";

    if (verdict === "flick") {
      this.home = { angle: start, dir: s.dir };
      this.flickFired = s.startT;
    } else if (!final) {
      return;
    } else if (opposite) {
      this.home = null;
    }
    out.push({ kind: "flick", verdict, dir: s.dir, t });
  }

  private judgeChop(s: ScalarStroke, t: number, out: MotionRecord[], final: boolean): void {
    if (s.dir !== 1) return;
    const c = this.opts.chop;
    const dy = s.to - s.from;
    const dx = Math.abs(s.auxTo - s.auxFrom);
    let verdict: ChopVerdict;
    if (s.peak < c.minPeakSpeed) verdict = "slow";
    else if (dy < c.verticalRatio * dx) verdict = "diagonal";
    else if (dy < c.minTravel) verdict = "short";
    else verdict = "chop";

    if (verdict === "chop") {
      this.chopFired = s.startT;
      // 내려치며 함께 기운 손끝과 멈추며 흔들리는 손끝은 버린다. 그 뒤의 쳐내기는 손이 아직 내려가는 중이어도 바로 본다
      this.flickBlockedUntil = t + this.opts.chopGuardS;
    } else if (!final) {
      return;
    }
    out.push({ kind: "chop", verdict, t });
  }
}

/** 게임 루프가 읽는 누적 결과. 읽는 쪽은 지난 값과 비교해 "방금 했다" 를 안다 */
export interface MotionFrame {
  /** 손이 하나라도 보이는가 */
  visible: boolean;
  /** 인정된 쳐내기 누적 횟수와 마지막 방향 (−1 = 화면 왼쪽) */
  flicks: number;
  lastFlickDir: -1 | 1;
  /** 인정된 내려치기 누적 횟수 */
  chops: number;
  /** 인정·기각을 가리지 않은 판정 누적 횟수와 마지막 판정 */
  seq: number;
  last: MotionRecord | null;
}

export interface MotionHand {
  handedness: "Left" | "Right";
  landmarks: readonly Vec2[];
}

/** 두 손을 따로 재서 한 결과로 모은다. 같은 영상 프레임(timestampMs)은 한 번만 넣는다 */
export class MotionTracker {
  private readonly rigs: Record<"Left" | "Right", { gauge: HandGauge; motion: HandMotion }>;
  private lastMs: number | null = null;
  readonly frame: MotionFrame = { visible: false, flicks: 0, lastFlickDir: 1, chops: 0, seq: 0, last: null };

  constructor(opts: ShooOptions) {
    const rig = () => ({ gauge: new HandGauge(opts.minLengthRatio), motion: new HandMotion(opts) });
    this.rigs = { Left: rig(), Right: rig() };
  }

  update(hands: readonly MotionHand[], video: Size, timestampMs: number): MotionFrame {
    const frame = this.frame;
    if (timestampMs === this.lastMs) return frame;
    this.lastMs = timestampMs;
    frame.visible = hands.length > 0;

    const seen = new Set<string>();
    for (const hand of hands) {
      if (seen.has(hand.handedness) || hand.landmarks.length <= TIP) continue;
      seen.add(hand.handedness);
      const rig = this.rigs[hand.handedness];
      for (const r of rig.motion.push(timestampMs / 1000, rig.gauge.update(hand.landmarks, video))) {
        frame.seq += 1;
        frame.last = r;
        if (r.kind === "flick" && r.verdict === "flick") {
          frame.flicks += 1;
          frame.lastFlickDir = r.dir;
        } else if (r.kind === "chop" && r.verdict === "chop") {
          frame.chops += 1;
        }
      }
    }
    return frame;
  }
}
