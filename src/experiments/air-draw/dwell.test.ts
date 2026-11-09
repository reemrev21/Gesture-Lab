import { describe, expect, it } from "vitest";
import { DwellTracker } from "./dwell";

const HOLD = 0.5;

describe("DwellTracker", () => {
  it("같은 칸에 머물면 progress 가 차오르고 holdS 가 되는 순간 한 번 fired", () => {
    const t = new DwellTracker();
    expect(t.update(3, 10, HOLD)).toEqual({ index: 3, progress: 0, fired: false });
    expect(t.update(3, 10.25, HOLD)).toEqual({ index: 3, progress: 0.5, fired: false });
    expect(t.update(3, 10.5, HOLD)).toEqual({ index: 3, progress: 1, fired: true });
  });

  it("fired 뒤에 계속 머물러도 다시 fired 되지 않고 progress 는 1 로 남는다", () => {
    const t = new DwellTracker();
    t.update(3, 10, HOLD);
    t.update(3, 10.5, HOLD);
    expect(t.update(3, 12, HOLD)).toEqual({ index: 3, progress: 1, fired: false });
  });

  it("칸을 떠나면 0, 다시 들어오면 처음부터 잰다", () => {
    const t = new DwellTracker();
    t.update(3, 10, HOLD);
    t.update(3, 10.4, HOLD);
    expect(t.update(-1, 10.45, HOLD)).toEqual({ index: -1, progress: 0, fired: false });
    expect(t.update(3, 10.5, HOLD)).toEqual({ index: 3, progress: 0, fired: false });
    expect(t.update(3, 10.9, HOLD).fired).toBe(false);
    expect(t.update(3, 11, HOLD).fired).toBe(true);
  });

  it("다른 칸으로 옮기면 처음부터 잰다", () => {
    const t = new DwellTracker();
    t.update(3, 10, HOLD);
    t.update(3, 10.4, HOLD);
    expect(t.update(4, 10.45, HOLD)).toEqual({ index: 4, progress: 0, fired: false });
  });

  it("칸마다 다른 holdS 를 쓸 수 있다 (모두 지우기는 길게)", () => {
    const t = new DwellTracker();
    t.update(9, 10, 1.2);
    const mid = t.update(9, 10.6, 1.2);
    expect(mid.index).toBe(9);
    expect(mid.progress).toBeCloseTo(0.5);
    expect(mid.fired).toBe(false);
    expect(t.update(9, 11.2, 1.2).fired).toBe(true);
  });

  it("suppress 뒤에는 그 칸에 머물러도 fired 되지 않는다 (찌르기로 이미 실행한 경우)", () => {
    const t = new DwellTracker();
    t.update(3, 10, HOLD);
    t.suppress(3);
    expect(t.update(3, 11, HOLD)).toEqual({ index: 3, progress: 1, fired: false });
    // 떠났다 들어오면 다시 잰다
    t.update(-1, 11.1, HOLD);
    t.update(3, 11.2, HOLD);
    expect(t.update(3, 11.7, HOLD).fired).toBe(true);
  });

  it("suppress 는 아직 재지 않던 칸도 실행한 것으로 표시한다 (찌른 자리와 지금 손끝 칸이 다를 때)", () => {
    const t = new DwellTracker();
    t.update(4, 10, HOLD);
    t.suppress(3);
    expect(t.update(3, 10.1, HOLD)).toEqual({ index: 3, progress: 1, fired: false });
    expect(t.update(3, 11, HOLD).fired).toBe(false);
    // 떠났다 들어오면 다시 잰다
    t.update(-1, 11.1, HOLD);
    t.update(3, 11.2, HOLD);
    expect(t.update(3, 11.7, HOLD).fired).toBe(true);
  });
});
