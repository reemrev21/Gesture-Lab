import { config } from "../config";

/**
 * 한 판의 시간 흐름: 카운트다운 → 달리기 ⇄ (손을 놓쳐) 정지 → 재개 대기 → 달리기.
 * 게임에는 달리는 동안의 프레임 간격만 넘긴다. 정지·재개 대기 시간은 기록에 들어가지 않는다.
 */

export type ClockPhase = "countdown" | "run" | "paused" | "resuming";

export class RunClock {
  private phase: ClockPhase = "countdown";
  /** 지금 단계에 들어온 시각 */
  private sinceS: number;
  private lastS: number;
  /** 손을 마지막으로 본 시각 (run 중에만 쓴다) */
  private seenS: number;

  constructor(nowS: number) {
    this.sinceS = nowS;
    this.lastS = nowS;
    this.seenS = nowS;
  }

  /** 이번 프레임에 게임을 진행시킬 초(run 이 아니면 0, maxDtS 로 자름)와 현재 단계 */
  update(nowS: number, handVisible: boolean): { phase: ClockPhase; dtS: number; countS: number } {
    const { countdownS, lostS, resumeS, maxDtS } = config.runner.clock;
    const wasRun = this.phase === "run";

    if (this.phase === "countdown") {
      if (nowS - this.sinceS >= countdownS) this.enter("run", nowS);
    } else if (this.phase === "run") {
      if (handVisible) this.seenS = nowS;
      else if (nowS - this.seenS > lostS) this.enter("paused", nowS);
    } else if (this.phase === "paused") {
      if (handVisible) this.enter("resuming", nowS);
    } else if (!handVisible) {
      this.enter("paused", nowS);
    } else if (nowS - this.sinceS >= resumeS) {
      this.enter("run", nowS);
    }

    const dtS = wasRun && this.phase === "run" ? Math.min(maxDtS, Math.max(0, nowS - this.lastS)) : 0;
    this.lastS = nowS;

    let countS = 0;
    if (this.phase === "countdown") countS = Math.max(0, countdownS - (nowS - this.sinceS));
    else if (this.phase === "resuming") countS = Math.max(0, resumeS - (nowS - this.sinceS));
    return { phase: this.phase, dtS, countS };
  }

  private enter(phase: ClockPhase, nowS: number): void {
    this.phase = phase;
    this.sinceS = nowS;
    // 달리기에 막 들어왔으면 손을 놓친 시간을 처음부터 센다
    this.seenS = nowS;
  }
}
