import type { Vec2 } from "@/lib/gesture/types";
import { BLADE } from "./options";

export interface Segment {
  a: Vec2;
  b: Vec2;
}

export interface SwingState {
  /** 지금 속도 (짧은 변/초). 이전 점이 없으면 0 */
  speed: number;
  swinging: boolean;
  /** 이번 프레임에 스윙이 시작됐다 */
  started: boolean;
  /** 스윙 번호. 시작할 때마다 1 씩 오른다 */
  strokeId: number;
  /** 스윙 중이면 직전 점 → 지금 점 */
  segment: Segment | null;
  /** 스윙과 상관없이 직전 점 → 지금 점 (디버그 "느림" 로그용). 처음·점프·끊김이면 null */
  move: Segment | null;
  /** 이번 프레임이 점프(짧은 변의 jumpFrac 초과)라 버려졌다 */
  jumped: boolean;
  /** 직전 점 → 지금 점 속도 (px/초, 촬영 시각 기준). 잴 수 없으면 0 */
  velocity: Vec2;
}

/**
 * 손 하나의 검지 끝 속도로 "옮기기"와 "베기"를 가른다.
 * 입력은 필터 전 화면 좌표와 촬영 시각. 속도는 짧은 변/초라 해상도와 무관하다.
 * idle → swinging: 속도 ≥ enter, swinging → idle: 속도 < exit (히스테리시스).
 */
export class SwingTracker {
  private prev: { p: Vec2; t: number } | null = null;
  private swinging = false;
  private strokeId = 0;

  update(tip: Vec2 | null, tS: number, shortSide: number): SwingState {
    const o = BLADE.swing;
    const idle = (jumped = false): SwingState => ({
      speed: 0,
      swinging: false,
      started: false,
      strokeId: this.strokeId,
      segment: null,
      move: null,
      jumped,
      velocity: { x: 0, y: 0 },
    });

    if (!tip || shortSide <= 0) {
      this.reset();
      return idle();
    }
    const prev = this.prev;
    if (!prev || tS - prev.t > o.maxGapS || tS < prev.t) {
      this.swinging = false;
      this.prev = { p: tip, t: tS };
      return idle();
    }
    const dt = tS - prev.t;
    // 같은 촬영 프레임이 두 번 들어오면 속도를 잴 수 없다. 상태만 유지한다
    if (dt <= 0) return { ...idle(), swinging: this.swinging };

    const dist = Math.hypot(tip.x - prev.p.x, tip.y - prev.p.y);
    this.prev = { p: tip, t: tS };
    if (dist > o.jumpFrac * shortSide) {
      this.swinging = false;
      return idle(true);
    }

    const speed = dist / dt / shortSide;
    let started = false;
    if (!this.swinging && speed >= o.enter) {
      this.swinging = true;
      this.strokeId += 1;
      started = true;
    } else if (this.swinging && speed < o.exit) {
      this.swinging = false;
    }
    return {
      speed,
      swinging: this.swinging,
      started,
      strokeId: this.strokeId,
      segment: this.swinging ? { a: prev.p, b: tip } : null,
      move: { a: prev.p, b: tip },
      jumped: false,
      velocity: { x: (tip.x - prev.p.x) / dt, y: (tip.y - prev.p.y) / dt },
    };
  }

  reset(): void {
    this.prev = null;
    this.swinging = false;
  }
}
