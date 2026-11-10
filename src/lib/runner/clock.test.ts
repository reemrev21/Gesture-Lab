import { describe, expect, it } from "vitest";
import { RunClock } from "./clock";

/** 카운트다운을 끝내고 run 에 들어간 시계와 그 시각 */
function running(): { clock: RunClock; t: number } {
  const clock = new RunClock(10);
  clock.update(13, true);
  return { clock, t: 13 };
}

describe("RunClock", () => {
  it("3초 카운트다운 동안 dtS 0, countS 는 3→0", () => {
    const clock = new RunClock(10);
    expect(clock.update(10, true)).toEqual({ phase: "countdown", dtS: 0, countS: 3 });
    const mid = clock.update(11.5, true);
    expect(mid.phase).toBe("countdown");
    expect(mid.dtS).toBe(0);
    expect(mid.countS).toBeCloseTo(1.5);
    const last = clock.update(12.9, false);
    expect(last.phase).toBe("countdown");
    expect(last.countS).toBeCloseTo(0.1);
    const go = clock.update(13, true);
    expect(go.phase).toBe("run");
    expect(go.countS).toBe(0);
  });

  it("run 중 dtS 는 프레임 간격, 5초 간격이면 0.1 로 자른다", () => {
    const { clock, t } = running();
    expect(clock.update(t + 0.016, true).dtS).toBeCloseTo(0.016);
    expect(clock.update(t + 0.05, true).dtS).toBeCloseTo(0.034);
    const jump = clock.update(t + 5.05, true);
    expect(jump.phase).toBe("run");
    expect(jump.dtS).toBeCloseTo(0.1);
  });

  it("시각이 거꾸로 가도 dtS 는 음수가 아니다", () => {
    const { clock, t } = running();
    clock.update(t + 1, true);
    expect(clock.update(t + 0.5, true).dtS).toBe(0);
  });

  it("손이 0.4초 사라지면 계속 run, 0.6초면 paused 이고 dtS 0", () => {
    const { clock, t } = running();
    clock.update(t + 0.1, true);
    expect(clock.update(t + 0.2, false).phase).toBe("run");
    const still = clock.update(t + 0.5, false);
    expect(still.phase).toBe("run");
    expect(still.dtS).toBeGreaterThan(0);
    // 다시 보이면 사라진 시간을 처음부터 다시 센다
    clock.update(t + 0.55, true);
    expect(clock.update(t + 0.6, false).phase).toBe("run");
    expect(clock.update(t + 1.0, false).phase).toBe("run");
    const paused = clock.update(t + 1.2, false);
    expect(paused).toEqual({ phase: "paused", dtS: 0, countS: 0 });
  });

  it("paused 에서 손이 보이면 resuming 1초 뒤 run, 그 사이 다시 사라지면 paused", () => {
    const { clock, t } = running();
    clock.update(t + 0.1, false);
    expect(clock.update(t + 0.7, false).phase).toBe("paused");
    expect(clock.update(t + 5, false).phase).toBe("paused");

    const resuming = clock.update(t + 6, true);
    expect(resuming).toEqual({ phase: "resuming", dtS: 0, countS: 1 });
    expect(clock.update(t + 6.4, true).countS).toBeCloseTo(0.6);
    expect(clock.update(t + 6.5, false).phase).toBe("paused");

    expect(clock.update(t + 8, true).phase).toBe("resuming");
    expect(clock.update(t + 8.9, true).phase).toBe("resuming");
    const back = clock.update(t + 9, true);
    expect(back.phase).toBe("run");
    expect(back.dtS).toBe(0);
    expect(clock.update(t + 9.02, true).dtS).toBeCloseTo(0.02);
  });

  it("정지·재개 동안 흐른 시간은 dtS 합에 들어가지 않는다", () => {
    const clock = new RunClock(0);
    let sum = 0;
    let now = 0;
    const frame = 0.02;
    const tick = (visible: boolean) => {
      now += frame;
      const out = clock.update(now, visible);
      sum += out.dtS;
      return out.phase;
    };
    // 카운트다운 3초 + 달리기 2초
    while (now < 5 - 1e-9) tick(true);
    // 손이 10초 사라짐: 처음 0.5초만 달리고 멈춘다
    for (let i = 0; i < 500; i++) tick(false);
    // 다시 보임: 1초 재개 대기 뒤 1초 달리기
    let phase = "";
    for (let i = 0; i < 100; i++) phase = tick(true);
    expect(phase).toBe("run");
    expect(sum).toBeGreaterThan(3.4);
    expect(sum).toBeLessThan(3.6);
  });
});
