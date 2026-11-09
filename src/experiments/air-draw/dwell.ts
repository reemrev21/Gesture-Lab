export interface DwellState {
  /** 지금 손끝 아래 칸, 없으면 -1 */
  index: number;
  /** 머문 비율 0~1. 실행된 뒤에도 떠날 때까지 1 로 남는다 */
  progress: number;
  /** 이번 호출에 holdS 를 채워 실행해야 하면 true (칸에 들어온 뒤 한 번만) */
  fired: boolean;
}

const EPS_S = 1e-6;

/**
 * 머무름 선택: 손끝이 같은 칸 위에 holdS 동안 머물면 한 번 발동한다. 칸을 떠나거나 다른 칸으로 옮기면 처음부터 잰다.
 * 손마다 하나씩 둔다 (두 손이 서로 다른 칸에 머물 수 있다)
 */
export class DwellTracker {
  private index = -1;
  private sinceS = 0;
  /** 이 칸에서는 이미 실행했음 (떠날 때까지 다시 발동하지 않음) */
  private done = false;

  update(index: number, tS: number, holdS: number): DwellState {
    if (index !== this.index) {
      this.index = index;
      this.sinceS = tS;
      this.done = false;
    }
    if (index < 0) return { index, progress: 0, fired: false };
    if (this.done) return { index, progress: 1, fired: false };
    // 시각은 부동소수점이라 (11.2 - 10 < 1.2 같은) 오차가 나므로 아주 작은 여유를 둔다
    const elapsed = tS - this.sinceS;
    const fired = elapsed + EPS_S >= holdS;
    const progress = fired ? 1 : Math.min(1, elapsed / holdS);
    if (fired) this.done = true;
    return { index, progress, fired };
  }

  /**
   * 그 칸은 이미 실행한 것으로 표시해 떠날 때까지 발동하지 않는다. 찌르기로 실행했을 때 불러 같은 칸이 두 번 실행되지 않게 한다.
   * 찌른 자리(밀기 시작 손끝)와 지금 재던 칸이 달라도 찌른 칸 기준으로 막는다
   */
  suppress(index: number): void {
    this.index = index;
    this.done = true;
  }
}
