import type { Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import type { CursorState } from "./gestures";

/**
 * 단독 보기 정보 패널을 "읽는 중"으로 볼지 정한다.
 * 편 손 커서가 패널 위에 enterMs 이상 머물면 켜고, 패널을 leaveMs 이상 떠나 있으면 끈다.
 * 끌다가 지나가는 손이나 가장자리에서 떨리는 손으로 깜빡이지 않게 하려는 것이다.
 */
export class PanelFocus {
  private enterMs: number;
  private readonly leaveMs: number;
  private on = false;
  /** 커서가 패널 위에 올라온 시각 (꺼져 있을 때) */
  private overSince: number | null = null;
  /** 커서가 패널을 떠난 시각 (켜져 있을 때) */
  private awaySince: number | null = null;

  constructor(opts: { enterMs: number; leaveMs: number }) {
    this.enterMs = opts.enterMs;
    this.leaveMs = opts.leaveMs;
  }

  setEnterMs(ms: number): void {
    this.enterMs = ms;
  }

  update(now: number, over: boolean): boolean {
    if (!this.on) {
      if (!over) {
        this.overSince = null;
        return false;
      }
      this.overSince ??= now;
      if (now - this.overSince >= this.enterMs) {
        this.on = true;
        this.overSince = null;
        this.awaySince = null;
      }
      return this.on;
    }
    if (over) {
      this.awaySince = null;
      return true;
    }
    this.awaySince ??= now;
    if (now - this.awaySince >= this.leaveMs) {
      this.on = false;
      this.awaySince = null;
    }
    return this.on;
  }

  reset(): void {
    this.on = false;
    this.overSince = null;
    this.awaySince = null;
  }
}

/** 편 손 커서(잡지 않은 손) 중 하나라도 inside 인지. 잡은 손·놓친 손·안 보이는 손은 세지 않는다 */
export function openCursorOver(
  cursors: Record<Hand, { state: CursorState; point: Vec2 }>,
  inside: (p: Vec2) => boolean,
): boolean {
  return (["Left", "Right"] as const).some((h) => cursors[h].state === "open" && inside(cursors[h].point));
}
