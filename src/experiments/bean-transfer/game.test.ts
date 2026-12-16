import { describe, expect, it } from "vitest";
import { BeanGame, formatMs } from "./game";
import type { Layout } from "./layout";

/** 손으로 만든 작은 배치. 콩 3개, 그릇은 (600,300) r 50 */
function smallLayout(): Layout {
  return {
    beans: [
      { x: 100, y: 100 },
      { x: 130, y: 100 },
      { x: 400, y: 400 },
    ],
    bowl: { x: 600, y: 300, r: 50 },
    beanR: 10,
    grabR: 24,
    roll: { min: 20, max: 40 },
    bounds: { x0: 0, y0: 0, x1: 800, y1: 800 },
  };
}

function tenLayout(): Layout {
  return {
    ...smallLayout(),
    beans: Array.from({ length: 10 }, (_, i) => ({ x: 100 + i * 30, y: 100 })),
  };
}

/** 고정값을 순서대로 돌려주는 난수 스텁. 다 쓰면 0 */
function stub(values: number[]) {
  let i = 0;
  return () => values[i++] ?? 0;
}

const BOWL = { x: 600, y: 300 };

describe("BeanGame 집기", () => {
  it("범위 밖에서 집으면 아무 일도 없고 시계도 돌지 않는다", () => {
    const g = new BeanGame("time10", smallLayout());
    expect(g.grab({ x: 500, y: 500 }, 1000)).toBeNull();
    expect(g.phase).toBe("ready");
    expect(g.startedAt).toBeNull();
    expect(g.elapsed(2000)).toBe(0);
  });

  it("범위 안에서 집으면 콩이 held 가 되고 시계가 시작된다", () => {
    const g = new BeanGame("time10", smallLayout());
    const bean = g.grab({ x: 105, y: 100 }, 1000);
    expect(bean?.id).toBe(0);
    expect(bean?.state).toBe("held");
    expect(g.heldId).toBe(0);
    expect(g.phase).toBe("playing");
    expect(g.startedAt).toBe(1000);
    expect(g.elapsed(1500)).toBe(500);
  });

  it("가장 가까운 콩을 집는다", () => {
    const g = new BeanGame("time10", smallLayout());
    expect(g.grab({ x: 112, y: 100 }, 0)?.id).toBe(0);
  });

  it("이미 들고 있으면 또 집지 않는다", () => {
    const g = new BeanGame("time10", smallLayout());
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.grab({ x: 400, y: 400 }, 100)).toBeNull();
    expect(g.heldId).toBe(0);
    expect(g.beans[2].state).toBe("table");
  });

  it("move 는 든 콩의 좌표를 바꾼다", () => {
    const g = new BeanGame("time10", smallLayout());
    g.grab({ x: 100, y: 100 }, 0);
    g.move({ x: 250, y: 250 });
    expect(g.beans[0]).toMatchObject({ x: 250, y: 250, state: "held" });
  });
});

describe("BeanGame 거리", () => {
  it("nearestTableDistance 는 탁자 위 가장 가까운 콩까지 거리, 탁자에 콩이 없으면 null", () => {
    const g = new BeanGame("time10", smallLayout());
    expect(g.nearestTableDistance({ x: 112, y: 100 })).toBeCloseTo(12);
    expect(g.nearestTableDistance({ x: 400, y: 430 })).toBeCloseTo(30);

    // 집힌 콩(held)은 빼고 잰다
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.nearestTableDistance({ x: 112, y: 100 })).toBeCloseTo(18);

    const one = new BeanGame("time10", { ...smallLayout(), beans: [{ x: 100, y: 100 }] });
    one.grab({ x: 100, y: 100 }, 0);
    expect(one.nearestTableDistance({ x: 100, y: 100 })).toBeNull();
  });
});

describe("BeanGame 놓기", () => {
  it("그릇 위에서 놓으면 들어가고 lastInMs 가 기록된다", () => {
    const g = new BeanGame("time10", smallLayout());
    g.grab({ x: 100, y: 100 }, 1000);
    g.move(BOWL);
    expect(g.release(BOWL, 3500, "released")).toBe("bowl");
    expect(g.inBowl).toBe(1);
    expect(g.lastInMs).toBe(2500);
    expect(g.heldId).toBeNull();
    expect(g.beans[0]).toMatchObject({ state: "bowl", scoredAt: 3500 });
  });

  it("그릇에 들어간 콩은 테두리 안쪽 무작위 자리에 놓인다 (그릇 안에 보이게)", () => {
    // 각도 = 2π·0.25 = 90°, 거리 = √0.5 · (r 50 − beanR 10) ≈ 28.28 → (600, 328.28)
    const g = new BeanGame("time10", smallLayout(), stub([0.25, 0.5]));
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.release({ x: 640, y: 300 }, 100, "released")).toBe("bowl");
    expect(g.beans[0].x).toBeCloseTo(600);
    expect(g.beans[0].y).toBeCloseTo(328.28, 1);
  });

  it("그릇 가장자리 정확히 위(dist == r)는 들어간다", () => {
    const g = new BeanGame("time10", smallLayout());
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.release({ x: 650, y: 300 }, 100, "released")).toBe("bowl");
  });

  it("가장자리 바로 바깥(dist == r + 0.01)은 떨어진다", () => {
    const g = new BeanGame("time10", smallLayout());
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.release({ x: 650.01, y: 300 }, 100, "released")).toBe("table");
    expect(g.inBowl).toBe(0);
  });

  it("그릇 밖에서 놓으면 roll 거리만큼 굴러가고 bounds 안에 머문다", () => {
    // 각도 = 2π·0.25 = 90°, 거리 = 20 + 0.5·20 = 30 → (400, 430)
    const g = new BeanGame("time10", smallLayout(), stub([0.25, 0.5, 0, 1]));
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.release({ x: 400, y: 400 }, 100, "released")).toBe("table");
    expect(g.beans[0].x).toBeCloseTo(400);
    expect(g.beans[0].y).toBeCloseTo(430);
    expect(g.beans[0]).toMatchObject({ state: "table", droppedAt: 100 });

    // 각도 0, 거리 40 → x 835 는 bounds 800 으로 잘린다
    g.grab({ x: 400, y: 430 }, 200);
    g.release({ x: 795, y: 795 }, 300, "released");
    expect(g.beans[0].x).toBe(800);
    expect(g.beans[0].y).toBeCloseTo(795);
  });

  it("lost 로 놓이면 그릇 위여도 떨어진다", () => {
    const g = new BeanGame("time10", smallLayout());
    g.grab({ x: 100, y: 100 }, 0);
    expect(g.release(BOWL, 100, "lost")).toBe("table");
    expect(g.inBowl).toBe(0);
    expect(g.beans[0].state).toBe("table");
  });

  it("들고 있지 않으면 release 는 아무 일도 없다", () => {
    const g = new BeanGame("time10", smallLayout());
    expect(g.release(BOWL, 100, "released")).toBeNull();
    expect(g.phase).toBe("ready");
  });
});

describe("BeanGame 끝", () => {
  it("time10: 10알을 다 넣으면 done 이고 result.ms 가 걸린 시간", () => {
    const g = new BeanGame("time10", tenLayout());
    let t = 1000;
    for (let i = 0; i < 10; i++) {
      expect(g.grab({ x: 100 + i * 30, y: 100 }, t)).not.toBeNull();
      t += 500;
      expect(g.release(BOWL, t, "released")).toBe("bowl");
      t += 500;
    }
    expect(g.phase).toBe("done");
    expect(g.endedAt).toBe(1000 + 10 * 1000 - 500);
    expect(g.result()).toEqual({ mode: "time10", ms: 9500 });
    expect(g.elapsed(99_999)).toBe(9500);
  });

  it("count30: 30초가 지나면 tick 이 done 을 한 번만 돌려주고, 들고 있던 콩은 table", () => {
    const g = new BeanGame("count30", smallLayout());
    g.grab({ x: 100, y: 100 }, 1000);
    expect(g.tick(30_999)).toBeNull();
    expect(g.tick(31_000)).toBe("done");
    expect(g.tick(31_100)).toBeNull();
    expect(g.phase).toBe("done");
    expect(g.endedAt).toBe(31_000);
    expect(g.heldId).toBeNull();
    expect(g.beans[0].state).toBe("table");
    expect(g.result()).toEqual({ mode: "count30", count: 0, lastInMs: 0 });
  });

  it("count30: 29.9초에 넣은 콩은 센다", () => {
    const g = new BeanGame("count30", smallLayout());
    g.grab({ x: 100, y: 100 }, 1000);
    expect(g.release(BOWL, 30_900, "released")).toBe("bowl");
    expect(g.tick(31_000)).toBe("done");
    expect(g.result()).toEqual({ mode: "count30", count: 1, lastInMs: 29_900 });
  });

  it("count30: 시간이 지난 뒤의 release 는 tick 전이라도 세지 않는다", () => {
    const g = new BeanGame("count30", smallLayout());
    g.grab({ x: 100, y: 100 }, 1000);
    expect(g.release(BOWL, 31_000, "released")).toBeNull();
    expect(g.phase).toBe("done");
    expect(g.result()).toEqual({ mode: "count30", count: 0, lastInMs: 0 });
  });

  it("done 뒤의 grab/release 는 무시되고 result 가 그대로", () => {
    const g = new BeanGame("count30", smallLayout());
    g.grab({ x: 100, y: 100 }, 1000);
    g.release(BOWL, 2000, "released");
    g.tick(31_000);
    const before = g.result();
    expect(g.grab({ x: 130, y: 100 }, 32_000)).toBeNull();
    expect(g.release(BOWL, 32_500, "released")).toBeNull();
    expect(g.result()).toEqual(before);
    expect(g.beans[1].state).toBe("table");
  });

  it("remaining 은 0 아래로 내려가지 않는다", () => {
    const g = new BeanGame("count30", smallLayout());
    expect(g.remaining(5000)).toBe(30_000);
    g.grab({ x: 100, y: 100 }, 1000);
    expect(g.remaining(16_000)).toBe(15_000);
    expect(g.remaining(40_000)).toBe(0);
    expect(new BeanGame("time10", smallLayout()).remaining(0)).toBeNull();
  });
});

describe("formatMs", () => {
  it("mm:ss.cc 로 표시한다", () => {
    expect(formatMs(0)).toBe("00:00.00");
    expect(formatMs(12_370)).toBe("00:12.37");
    expect(formatMs(83_999)).toBe("01:23.99");
  });
});
