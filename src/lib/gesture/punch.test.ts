import { describe, expect, it } from "vitest";
import {
  FistDetector,
  HandVelocityEstimator,
  PunchDetector,
  PunchTracker,
  curledFingerCount,
  powerFromSpeed,
  rankFor,
  type PunchSample,
} from "./punch";
import type { Vec2, Vec3 } from "./types";

const DT = 1 / 30;

/* ---------- 합성 손 ---------- */

/** worldLandmarks: 손목 원점, 손가락은 +y 방향. curled 개수만큼 검지부터 접는다. */
function worldHand(curled: number): Vec3[] {
  const pts: Vec3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const fingers = [
    [5, 6, 8],
    [9, 10, 12],
    [13, 14, 16],
    [17, 18, 20],
  ];
  fingers.forEach(([mcp, pip, tip], i) => {
    const x = (i - 1.5) * 0.02;
    pts[mcp] = { x, y: 0.09, z: 0 };
    pts[pip] = { x, y: 0.13, z: 0 };
    pts[tip] = i < curled ? { x, y: 0.07, z: 0.03 } : { x, y: 0.18, z: 0 };
  });
  return pts;
}

/** 정규화 랜드마크: 1000×1000 비디오에서 손바닥 폭 widthPx, 중심 (cx, cy) px */
function screenHand(cxPx: number, cyPx: number, widthPx = 80): Vec2[] {
  const pts: Vec2[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
  const half = widthPx / 2;
  // 중심 = (wrist + mcp5 + mcp17) / 3 이 (cx, cy) 가 되도록 배치
  pts[5] = { x: (cxPx - half) / 1000, y: (cyPx - 20) / 1000 };
  pts[17] = { x: (cxPx + half) / 1000, y: (cyPx - 20) / 1000 };
  pts[0] = { x: cxPx / 1000, y: (cyPx + 40) / 1000 };
  return pts;
}

const VIDEO = { width: 1000, height: 1000 };

/** 속도 프로파일(m/s, x 방향)을 샘플로 변환 */
function samples(speeds: number[], opts: { fist?: boolean; t0?: number } = {}): PunchSample[] {
  const t0 = opts.t0 ?? 0;
  return speeds.map((v, i) => ({
    t: t0 + i * DT,
    velocity: { x: v, y: 0, z: 0 },
    screen: { x: 100 + i * 50, y: 300 },
    fist: opts.fist ?? true,
  }));
}

function run(detector: PunchDetector, ss: PunchSample[]) {
  return ss.map((s) => detector.push(s)).filter((e) => e !== null);
}

/* ---------- 파워 ---------- */

describe("powerFromSpeed / rankFor", () => {
  it("5 m/s 는 약 1,560 N", () => {
    expect(powerFromSpeed(5)).toBe(1563);
  });

  it("속도가 빠를수록 등급이 오른다", () => {
    expect(rankFor(powerFromSpeed(1.5))).toBe("WEAK");
    expect(rankFor(powerFromSpeed(3))).toBe("GOOD");
    expect(rankFor(powerFromSpeed(5))).toBe("GREAT");
    expect(rankFor(powerFromSpeed(7))).toBe("CRITICAL");
  });
});

/* ---------- 주먹 ---------- */

describe("주먹 판정", () => {
  it("접힌 손가락 수를 센다", () => {
    expect(curledFingerCount(worldHand(0))).toBe(0);
    expect(curledFingerCount(worldHand(4))).toBe(4);
  });

  it("히스테리시스: 3개부터 켜지고 1개 이하에서 꺼진다", () => {
    const f = new FistDetector();
    expect(f.update(worldHand(2))).toBe(false);
    expect(f.update(worldHand(3))).toBe(true);
    expect(f.update(worldHand(2))).toBe(true); // 블러로 하나 풀려도 유지
    expect(f.update(worldHand(1))).toBe(false);
  });
});

/* ---------- 속도 ---------- */

describe("HandVelocityEstimator", () => {
  it("손바닥 폭을 자로 써서 m/s 로 환산한다", () => {
    const est = new HandVelocityEstimator();
    // 손바닥 폭 80px = 0.08m → 1px = 1mm. 프레임당 100px → 3 m/s
    expect(est.update(screenHand(300, 500), VIDEO, 0)).toBeNull();
    const v = est.update(screenHand(400, 500), VIDEO, DT)!;
    expect(v.x).toBeCloseTo(3, 5);
    expect(v.y).toBeCloseTo(0, 5);
    expect(v.z).toBeCloseTo(0, 5);
  });

  it("손이 커 보이면 카메라 쪽(z 음수)으로 다가오는 것", () => {
    const est = new HandVelocityEstimator({ palmSmoothing: 1 });
    est.update(screenHand(500, 500, 80), VIDEO, 0);
    const v = est.update(screenHand(500, 500, 100), VIDEO, DT)!;
    expect(v.z).toBeLessThan(0);
  });

  it("프레임 간격이 너무 길면 속도를 내지 않는다", () => {
    const est = new HandVelocityEstimator();
    est.update(screenHand(300, 500), VIDEO, 0);
    expect(est.update(screenHand(900, 500), VIDEO, 0.5)).toBeNull();
  });
});

/* ---------- 상태 머신 ---------- */

describe("PunchDetector", () => {
  it("한 번의 스윙에서 펀치 1회와 최고 속도를 낸다", () => {
    const d = new PunchDetector();
    const events = run(d, samples([0, 0.5, 2, 4, 6, 5, 2, 0.5, 0, 0]));
    expect(events).toHaveLength(1);
    const e = events[0];
    // EMA 평활화로 원래 최고값(6)보다 약간 낮다
    expect(e.peakSpeed).toBeGreaterThan(4.5);
    expect(e.peakSpeed).toBeLessThan(6);
    expect(e.power).toBe(powerFromSpeed(e.peakSpeed));
    expect(e.direction.x).toBeCloseTo(1);
    expect(e.path.length).toBeGreaterThan(2);
    expect(e.lostTracking).toBe(false);
  });

  it("주먹을 쥐지 않으면 무시한다", () => {
    const d = new PunchDetector();
    expect(run(d, samples([0, 2, 5, 6, 2, 0], { fist: false }))).toHaveLength(0);
  });

  it("너무 느린 스윙은 펀치가 아니다", () => {
    const d = new PunchDetector();
    expect(run(d, samples([0, 1.1, 1.3, 1.2, 0.3, 0]))).toHaveLength(0);
  });

  it("쿨다운 동안의 두 번째 스윙은 무시한다", () => {
    const d = new PunchDetector({ cooldownS: 1 });
    const first = samples([0, 3, 6, 2, 0]);
    const second = samples([3, 6, 2, 0], { t0: first.at(-1)!.t + DT });
    expect(run(d, [...first, ...second])).toHaveLength(1);
  });

  it("스윙 도중 손을 놓치면 보정 계수를 곱해 확정한다", () => {
    const d = new PunchDetector({ lostBonus: 1.2 });
    const ss = samples([0, 3, 5]);
    run(d, ss);
    expect(d.state).toBe("swing");
    const peakBeforeLost = d.speed; // 가속 중이므로 현재 속도 = 최고 속도
    const e = d.lost(ss.at(-1)!.t + DT)!;
    expect(e.lostTracking).toBe(true);
    expect(e.peakSpeed).toBeCloseTo(peakBeforeLost * 1.2);
    expect(d.speed).toBe(0);
    expect(d.state).toBe("idle");
  });

  it("샘플 간격이 끊기면 스윙을 확정한다", () => {
    const d = new PunchDetector();
    run(d, samples([0, 3, 5]));
    const e = d.push({ t: 1, velocity: { x: 0, y: 0, z: 0 }, screen: { x: 0, y: 0 }, fist: true });
    expect(e?.lostTracking).toBe(true);
  });

  it("비현실적인 속도는 상한으로 자른다", () => {
    const d = new PunchDetector({ maxSpeed: 10, smoothing: 1 });
    const [e] = run(d, samples([0, 200, 0]));
    expect(e.peakSpeed).toBe(10);
  });
});

/* ---------- 조합 ---------- */

describe("PunchTracker", () => {
  const fistWorld = worldHand(4);

  it("주먹을 쥐고 빠르게 옮기면 펀치가 나온다", () => {
    const tracker = new PunchTracker();
    // 프레임당 이동량(px): 1px = 1mm 이므로 30fps 에서 100px = 3 m/s
    const steps = [0, 20, 80, 150, 200, 150, 40, 5, 0, 0];
    let x = 100;
    const punches = steps.flatMap((dx, i) => {
      x += dx;
      const f = tracker.update(
        { landmarks: screenHand(x, 500), world: fistWorld, handedness: "Right" },
        VIDEO,
        { x, y: 300 },
        i * DT,
      );
      return f.punch ? [f.punch] : [];
    });
    expect(punches).toHaveLength(1);
    expect(punches[0].peakSpeed).toBeGreaterThan(4);
  });

  it("추적하는 손이 바뀌면 순간이동을 펀치로 오인하지 않는다", () => {
    const tracker = new PunchTracker();
    const hand = (x: number, h: "Left" | "Right") => ({ landmarks: screenHand(x, 500), world: fistWorld, handedness: h });
    tracker.update(hand(200, "Right"), VIDEO, { x: 0, y: 0 }, 0);
    tracker.update(hand(200, "Right"), VIDEO, { x: 0, y: 0 }, DT);
    const f = tracker.update(hand(800, "Left"), VIDEO, { x: 0, y: 0 }, 2 * DT);
    expect(f.swinging).toBe(false);
    expect(f.speed).toBe(0);
  });
});
