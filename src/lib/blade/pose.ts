import { config } from "@/lib/config";
import { PointDetector, type Curls } from "@/lib/gesture/point";
import { BLADE } from "./options";

/** 히스테리시스 켬/끔 상태 공용 이름 */
export type PoseName = "point" | "blade" | "fist" | "none";

export interface PoseState {
  pose: PoseName;
  /** 지금 칼날로 베는지 (가리키기 또는 가리키기 유예) */
  cutting: boolean;
  /** 손날 (확정 또는 손날 유예) */
  bladeOn: boolean;
  /** 주먹 확정 */
  fistOn: boolean;
  /** 가리키기 점수 (디버그) */
  pointScore: number;
}

const FINGERS = ["index", "middle", "ring", "pinky"] as const;
/** 0.1 이 부동소수 합으로 0.09999… 가 되는 것을 막는다 */
const EPS = 1e-6;

/** 켜짐 조건·꺼짐 조건이 각각 holdS 이어져야 상태가 바뀐다. 둘 다 아니면 지금 상태를 유지하고 대기를 지운다 */
export class HoldToggle {
  private on = false;
  private since: number | null = null;

  constructor(private readonly holdS: number) {}

  update(wantOn: boolean, wantOff: boolean, tS: number): boolean {
    const wants = this.on ? wantOff : wantOn;
    if (!wants) {
      this.since = null;
      return this.on;
    }
    this.since ??= tS;
    if (tS - this.since >= this.holdS - EPS) {
      this.on = !this.on;
      this.since = null;
    }
    return this.on;
  }

  get value(): boolean {
    return this.on;
  }

  reset(): void {
    this.on = false;
    this.since = null;
  }
}

/**
 * 손 하나의 자세: 가리키기(칼날) · 손날(피버 중 넓은 칼날) · 주먹(안전).
 * 가리키기는 기존 PointDetector, 손날·주먹은 네 손가락 접힘으로 따로 본다.
 * 가리키기가 꺼져도 graceS 동안은 칼날로 친다 (빠른 스윙의 모션 블러). 주먹·손날이 확정되면 유예를 바로 끊는다.
 * 손날도 같다: 휘두르다 접힘이 흔들려 꺼져도 graceS 동안은 손날로 친다. 가리키기·주먹이 잡히면 바로 끊는다.
 */
export class PoseTracker {
  private readonly point = new PointDetector(config.point);
  private readonly blade = new HoldToggle(BLADE.pose.bladeHoldS);
  private readonly fist = new HoldToggle(BLADE.pose.holdS);
  private lastPointT: number | null = null;
  private lastBladeT: number | null = null;
  private lastT: number | null = null;

  update(curls: Curls | null, tS: number): PoseState {
    const o = BLADE.pose;
    if (this.lastT !== null && (tS - this.lastT > BLADE.swing.maxGapS || tS < this.lastT)) this.reset();
    this.lastT = tS;

    if (!curls) {
      this.reset();
      this.point.update(null, tS);
      return { pose: "none", cutting: false, bladeOn: false, fistOn: false, pointScore: 0 };
    }

    const values = FINGERS.map((f) => curls[f]);
    const pt = this.point.update(curls, tS);
    const others = [curls.middle, curls.ring, curls.pinky];
    const bladeOn = this.blade.update(
      curls.index <= o.bladeOn && others.filter((v) => v <= o.bladeOn).length >= o.bladeOthers,
      curls.index > o.bladeOff || others.filter((v) => v > o.bladeOff).length > 3 - o.bladeOthers,
      tS,
    );
    const fistOn = this.fist.update(
      values.every((v) => v >= o.fistOn),
      values.some((v) => v < o.fistOff),
      tS,
    );

    if (bladeOn) this.lastBladeT = tS;
    else if (fistOn || pt.pointing) this.lastBladeT = null;
    const blade = bladeOn || (this.lastBladeT !== null && tS - this.lastBladeT <= o.graceS + EPS);

    if (blade || fistOn) this.lastPointT = null;
    else if (pt.pointing) this.lastPointT = tS;

    const inGrace = this.lastPointT !== null && tS - this.lastPointT <= o.graceS + EPS;
    const cutting = !blade && !fistOn && (pt.pointing || inGrace);
    const pose: PoseName = blade ? "blade" : fistOn ? "fist" : cutting ? "point" : "none";
    return { pose, cutting, bladeOn: blade, fistOn, pointScore: pt.score };
  }

  reset(): void {
    this.blade.reset();
    this.fist.reset();
    this.lastPointT = null;
    this.lastBladeT = null;
  }
}
