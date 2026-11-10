import type { Vec2 } from "@/lib/gesture/types";

/** 아래로 끌어 닫기의 조절값. 조절판(T)에서 바꾼다 */
export interface PullCloseSettings {
  /** 닫힘 거리. 화면 높이에 대한 비율 */
  pullCloseDistance: number;
  /** px/s. 거리에 못 미쳐도 아래로 이보다 빠르게 던지며 놓으면 닫는다 */
  pullCloseSpeed: number;
}

/** 맞춤 배율의 이 배까지는 "확대하지 않은" 것으로 본다 (줌 고무줄 여유) */
export const PULL_FIT_SLACK = 1.05;
/** 세로 끌기로 보는 조건: |dy| ≥ AXIS_RATIO × |dx| */
const AXIS_RATIO = 1.5;
/** 던져서 닫을 때도 최소한 닫힘 거리의 이만큼은 끌어 내려야 한다 */
const FLING_MIN = 0.25;

const downward = (dx: number, dy: number) => dy > 0 && dy >= AXIS_RATIO * Math.abs(dx);

/**
 * 단독 보기에서 한 손 집게로 아래로 끌어 닫기 (설계 6.3).
 * 접촉 시작(start)·끌기(pan)·놓기(release)를 받아 놓는 순간 닫을지 답한다.
 * 확대한 채(맞춤 배율 × PULL_FIT_SLACK 초과)의 끌기는 그림을 옮기는 것이므로 닫지 않는다.
 * 순수 TS, 화면과 무관.
 */
export class PullToClose {
  private settings: PullCloseSettings;
  private active = false;
  private zoomed = false;
  private dx = 0;
  private dy = 0;

  constructor(settings: PullCloseSettings) {
    this.settings = pick(settings);
  }

  setSettings(s: PullCloseSettings): void {
    this.settings = pick(s);
  }

  /** 접촉 시작. ratio = 지금 배율 / 맞춤 배율 */
  start(ratio: number): void {
    this.active = true;
    this.zoomed = ratio > PULL_FIT_SLACK;
    this.dx = 0;
    this.dy = 0;
  }

  /** 끌기 누적 (화면 px). 시작 전·취소 뒤의 끌기는 무시 */
  pan(dx: number, dy: number): void {
    if (!this.active) return;
    this.dx += dx;
    this.dy += dy;
  }

  /** 두 손 줌이 시작되면 이번 접촉으로는 닫지 않는다 */
  cancel(): void {
    this.active = false;
  }

  /** 0 ~ 1. 아래로 끈 거리 / 닫힘 거리. 닫힐 수 없는 끌기(확대 중, 옆·위로)면 0 */
  progress(viewportHeight: number): number {
    if (!this.active || this.zoomed || !downward(this.dx, this.dy)) return 0;
    return Math.min(1, this.dy / this.distance(viewportHeight));
  }

  /** 놓기. 닫아야 하면 true. 접촉 상태는 비운다 */
  release(velocity: Vec2 | null, viewportHeight: number, ratio: number): boolean {
    const { active, zoomed, dx, dy } = this;
    this.active = false;
    if (!active || zoomed || ratio > PULL_FIT_SLACK || !downward(dx, dy)) return false;
    const distance = this.distance(viewportHeight);
    if (dy >= distance) return true;
    if (!velocity || dy < distance * FLING_MIN) return false;
    return velocity.y >= this.settings.pullCloseSpeed && downward(velocity.x, velocity.y);
  }

  private distance(viewportHeight: number): number {
    return Math.max(1, viewportHeight * this.settings.pullCloseDistance);
  }
}

const pick = (s: PullCloseSettings): PullCloseSettings => ({
  pullCloseDistance: s.pullCloseDistance,
  pullCloseSpeed: s.pullCloseSpeed,
});
