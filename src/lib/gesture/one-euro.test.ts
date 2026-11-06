import { describe, expect, it } from "vitest";
import { OneEuroFilter } from "./one-euro";

const FPS = 30;
const DT = 1000 / FPS;

/** 결정적 의사난수 (테스트 재현성) */
function noise(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}

function variance(xs: number[]) {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
}

describe("OneEuroFilter", () => {
  it("첫 값은 그대로 통과한다", () => {
    expect(new OneEuroFilter().filter(42, 0)).toBe(42);
  });

  it("정지 상태의 떨림을 크게 줄인다", () => {
    const f = new OneEuroFilter();
    const rand = noise(1);
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 120; i++) {
      const v = 500 + rand() * 10; // ±5px 떨림
      raw.push(v);
      out.push(f.filter(v, i * DT));
    }
    expect(variance(out.slice(30))).toBeLessThan(variance(raw.slice(30)) * 0.3);
  });

  it("beta 가 클수록 빠른 이동을 덜 지연시킨다", () => {
    const run = (beta: number) => {
      const f = new OneEuroFilter({ minCutoff: 1, beta, dCutoff: 1 });
      let last = 0;
      for (let i = 0; i < 10; i++) last = f.filter(i * 100, i * DT); // 3000px/s 이동
      return 900 - last; // 마지막 목표값과의 차이 = 지연
    };
    expect(run(0.05)).toBeLessThan(run(0));
  });

  it("타임스탬프가 같거나 뒤로 가면 이전 값을 유지한다", () => {
    const f = new OneEuroFilter();
    f.filter(0, 0);
    const v = f.filter(100, 33);
    expect(f.filter(999, 33)).toBe(v);
  });

  it("reset 후 첫 값은 그대로 통과한다", () => {
    const f = new OneEuroFilter();
    f.filter(0, 0);
    f.filter(10, 33);
    f.reset();
    expect(f.filter(500, 66)).toBe(500);
  });
});
