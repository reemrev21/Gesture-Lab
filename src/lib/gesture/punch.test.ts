import { describe, expect, it } from "vitest";
import {
  HandVelocityEstimator,
  PunchDetector,
  PunchTracker,
  powerFromSpeed,
  rankFor,
  type PunchSample,
} from "./punch";
import { fistHand } from "./test-hands";
import type { Vec2, Vec3 } from "./types";

const DT = 1 / 30;

/* ---------- 합성 손 ---------- */

/** 정규화 랜드마크: 1000×1000 비디오에서 손바닥 폭 widthPx, 중심 (cx, cy) px */
function screenHand(cxPx: number, cyPx: number, widthPx = 80): Vec2[] {
  // 나머지 랜드마크는 중심에 모아 둔다 (가장자리 판정이 (0,0)에 속지 않도록)
  const pts: Vec2[] = Array.from({ length: 21 }, () => ({ x: cxPx / 1000, y: cyPx / 1000 }));
  const half = widthPx / 2;
  // 중심 = (wrist + mcp5 + mcp17) / 3 이 (cx, cy) 가 되도록 배치
  pts[5] = { x: (cxPx - half) / 1000, y: (cyPx - 20) / 1000 };
  pts[17] = { x: (cxPx + half) / 1000, y: (cyPx - 20) / 1000 };
  pts[0] = { x: cxPx / 1000, y: (cyPx + 40) / 1000 };
  return pts;
}

const VIDEO = { width: 1000, height: 1000 };

/** 손이 잡힌 뒤 "막 들어온 손" 구간(entryWindowS 0.1초)을 넘기기 위한 정지 프레임 수 (여유 포함) */
const SETTLE = 8;

/**
 * 속도 벡터(m/s) 시퀀스를 샘플로 변환.
 * 기본으로 앞에 정지 프레임을 붙여 "화면 안에 있던 손"으로 만든다. lead: 0 이면 손이 잡히자마자 움직임(막 들어온 손).
 */
function samplesV(vs: Vec3[], opts: { fist?: boolean; t0?: number; lead?: number } = {}): PunchSample[] {
  const t0 = opts.t0 ?? 0;
  const zero = { x: 0, y: 0, z: 0 };
  const all = [...Array<Vec3>(opts.lead ?? SETTLE).fill(zero), ...vs];
  return all.map((velocity, i) => ({
    t: t0 + i * DT,
    velocity,
    screen: { x: 100 + i * 50, y: 300 },
    fist: opts.fist ?? true,
  }));
}

/** x 방향 속도 프로파일 */
function samples(speeds: number[], opts: { fist?: boolean; t0?: number; lead?: number } = {}): PunchSample[] {
  return samplesV(
    speeds.map((x) => ({ x, y: 0, z: 0 })),
    opts,
  );
}

const along = (axis: "x" | "y" | "z", speeds: number[]): Vec3[] =>
  speeds.map((v) => ({ x: 0, y: 0, z: 0, [axis]: v }));

/** 이어 붙이기: 각 구간의 t0 를 앞 구간 끝으로 맞춘다 (첫 구간만 lead 적용) */
function chain(...parts: Vec3[][]): PunchSample[] {
  const out: PunchSample[] = [];
  parts.forEach((vs, i) => {
    out.push(...samplesV(vs, { lead: i === 0 ? SETTLE : 0, t0: out.length * DT }));
  });
  return out;
}

function run(detector: PunchDetector, ss: PunchSample[]) {
  return ss.map((s) => detector.push(s)).filter((e) => e !== null);
}

/** 정권: 카메라 쪽(z 음수)으로 급가속 */
const JAB = along("z", [-3, -6, -2, -0.3]);
/** 거두기: 정권 반대 방향 */
const RETRACT = along("z", [2, 4, 1.5, 0.3]);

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
    expect(run(d, samples([0, 1.1, 1.3, 1.6, 1.2, 0.3, 0]))).toHaveLength(0);
    expect(d.lastRejection?.reason).toBe("slow");
  });

  it("완만하게 빨라지는 동작(손을 들어 올리기)은 빨라도 펀치가 아니다", () => {
    const d = new PunchDetector();
    const lift = along("y", [-0.4, -0.8, -1.2, -1.6, -2, -2.4, -2.8, -2.6, -2, -1, -0.3, 0]);
    expect(run(d, samplesV(lift))).toHaveLength(0);
    expect(d.lastRejection?.reason).toBe("gradual");
    expect(d.lastRejection!.peakSpeed).toBeGreaterThan(2);
  });

  it("같은 방향이라도 급가속하면(어퍼컷) 펀치다", () => {
    const d = new PunchDetector();
    const uppercut = along("y", [-0.5, -3, -6, -5, -1.5, -0.3, 0]);
    expect(run(d, samplesV(uppercut))).toHaveLength(1);
  });

  it("멈추지 않고 뻗기→거두기→뻗기를 이어 가면 거두기만 빼고 모두 잰다", () => {
    const d = new PunchDetector();
    const events = run(d, chain(JAB, RETRACT, JAB, RETRACT, JAB));
    expect(events).toHaveLength(3);
  });

  it("쿨다운이 없어도 거두기는 방향으로 걸러낸다", () => {
    const d = new PunchDetector({ cooldownS: 0 });
    const events = run(d, chain(JAB, RETRACT, JAB));
    expect(events).toHaveLength(2);
    expect(d.lastRejection?.reason).toBe("retract");
  });

  it("거두기는 느려도 '느림'이 아니라 '거두기'로 기록한다", () => {
    const d = new PunchDetector({ cooldownS: 0 });
    const slowRetract = along("z", [1.2, 1.5, 1.2, 0.3, 0, 0]);
    expect(run(d, chain(JAB, slowRetract))).toHaveLength(1);
    expect(d.lastRejection?.reason).toBe("retract");
  });

  it("쉬지 않고 연달아 뻗고 거두면(초당 1.5~3회) 뻗은 펀치를 모두 잰다", () => {
    // 뻗기(최고 6 m/s)와 거두기(그 0.7배)가 사인파처럼 쉼 없이 이어지는 마구잡이 연타, 4초
    for (const hz of [1.5, 2, 2.5, 3]) {
      const flurry = Array.from({ length: 4 * 30 }, (_, i) => {
        const ph = ((i / 30) * hz) % 1;
        const s = Math.sin(ph * 2 * Math.PI) * 6 * (ph < 0.5 ? 1 : 0.7);
        return { x: 0, y: 0, z: -s };
      });
      expect(run(new PunchDetector(), samplesV(flurry)), `${hz}Hz`).toHaveLength(4 * hz);
    }
  });

  it("무시한 스윙(거두기) 뒤에는 쿨다운 없이 바로 다음 펀치를 잰다", () => {
    const d = new PunchDetector();
    // 펀치 → 쿨다운 동안 거두기 → 쿨다운이 끝날 무렵 거두기 꼬리가 스윙으로 잡혀 무시됨 → 곧바로 뻗기
    const tail = along("z", [0, 0, 0, 2, 2.4, 0.5, 0]);
    const events = run(d, chain(JAB, tail, JAB));
    expect(d.lastRejection?.reason).toBe("retract");
    expect(events).toHaveLength(2);
  });

  it("거두다가 멈추지 않고 바로 뻗으면 거두기와 뻗기를 한 스윙으로 합치지 않는다", () => {
    const d = new PunchDetector();
    // 뻗기 → 거두기 → 뻗기 (초당 2.5회). 쿨다운이 끝난 뒤 거두기 도중에 시작한 스윙은
    // 속도가 최고의 40% 아래로 떨어지기 전에 방향이 뒤집힌다. 거기서 끊지 않으면 다음 뻗기까지 한 스윙이 된다
    const punch = [-3, -5.2, -6, -5.2, -3, 0];
    const retract = [2.1, 3.64, 4.2, 3.64, 2.1, 0];
    const events = run(d, samplesV(along("z", [...punch, ...retract, ...punch])));
    expect(events).toHaveLength(2);
  });

  it("같은 방향으로 바로 이어지는 연타도 잰다", () => {
    const d = new PunchDetector();
    expect(run(d, chain(JAB, along("z", [0, 0, 0, 0, 0, 0]), JAB))).toHaveLength(2);
  });

  it("직전 펀치와 반대 방향이라도 시간이 지나서 시작하면 펀치다", () => {
    const d = new PunchDetector();
    const pause = along("z", Array<number>(25).fill(0));
    const reverseHit = along("z", [3, 6, 2, 0.3]);
    expect(run(d, chain(JAB, pause, reverseHit))).toHaveLength(2);
  });

  it("손이 잡힌 뒤 첫 속도 샘플로는 스윙을 시작하지 않고 둘째 샘플부터 시작한다", () => {
    const d = new PunchDetector();
    const [first, second] = samples([5, 5], { lead: 0 });
    d.push(first);
    expect(d.state).toBe("idle");
    d.push(second);
    expect(d.state).toBe("swing");
  });

  describe("막 들어온 손 (화면 밖에서 이미 가속해 들어온 경우: 못 본 구간은 묻지 않되 속도를 더 요구)", () => {
    /** 화면 안에서는 거의 일정한 속도 → 완만함(gradual)으로 걸릴 프로파일 */
    const ALREADY_FAST = [5, 5.2, 5.1, 4.9, 2, 0.5, 0];
    /** 평소 기준(2.0)은 넘지만 막 들어온 손 기준(2.5)에는 못 미치는 프로파일 */
    const MODERATE = [2.3, 2.4, 2.3, 2.1, 0.5, 0];

    it("들어오자마자 빠르면 화면 안에서 더 가속하지 않아도 펀치다", () => {
      const d = new PunchDetector();
      const events = run(d, samples(ALREADY_FAST, { lead: 0 }));
      expect(events).toHaveLength(1);
      expect(events[0].peakSpeed).toBeGreaterThan(4.5);
    });

    it("들어오자마자 움직이는 손은 더 높은 최소 속도를 요구한다", () => {
      const d = new PunchDetector();
      expect(run(d, samples(MODERATE, { lead: 0 }))).toHaveLength(0);
      expect(d.lastRejection).toMatchObject({ reason: "slow", entry: true });
    });

    it("같은 속도라도 화면 안에 있던 손이면 평소 기준으로 잰다", () => {
      const d = new PunchDetector();
      expect(run(d, samples(MODERATE))).toHaveLength(1);
    });

    it("손을 놓쳤다가 다시 잡으면 곧바로 휘두르는 빠른 동작도 잰다", () => {
      const d = new PunchDetector();
      const first = samples([0, 0]);
      run(d, first);
      d.lost(first.at(-1)!.t + DT);
      const t0 = first.at(-1)!.t + 2 * DT;
      expect(run(d, samples([3, 6, 4, 2, 0.5, 0], { lead: 0, t0 }))).toHaveLength(1);
    });

    it("다시 잡힌 직후의 스윙도 막 들어온 손으로 본다", () => {
      const d = new PunchDetector();
      const first = samples([0, 0]);
      run(d, first);
      d.lost(first.at(-1)!.t + DT);
      const t0 = first.at(-1)!.t + 2 * DT;
      expect(run(d, samples(MODERATE, { lead: 0, t0 }))).toHaveLength(0);
      expect(d.lastRejection).toMatchObject({ reason: "slow", entry: true });
    });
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

  it("스윙 도중 화면 밖으로 나가 사라지면 보정 없이 그때까지의 최고 속도로 확정한다", () => {
    const d = new PunchDetector({ lostBonus: 1.2 });
    const ss = samples([0, 3, 5]);
    run(d, ss);
    expect(d.state).toBe("swing");
    const peakBeforeLost = d.speed; // 가속 중이므로 현재 속도 = 최고 속도
    const e = d.lost(ss.at(-1)!.t + DT, true);
    expect(e).not.toBeNull();
    expect(e!.peakSpeed).toBeCloseTo(peakBeforeLost);
    expect(e!.lostTracking).toBe(false);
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

  it("기본 상한은 사람 주먹의 물리적 최대치인 15 m/s (4,688 N) 다", () => {
    const d = new PunchDetector({ smoothing: 1 });
    const [e] = run(d, samples([0, 200, 0]));
    expect(e.peakSpeed).toBe(15);
    expect(e.power).toBe(4688);
  });
});

/* ---------- 조합 ---------- */

describe("PunchTracker", () => {
  const fistWorld = fistHand();

  it("주먹을 쥐고 빠르게 옮기면 펀치가 나온다", () => {
    const tracker = new PunchTracker();
    // 프레임당 이동량(px): 1px = 1mm 이므로 30fps 에서 100px = 3 m/s
    // 앞의 0 들: 주먹 인식 + 막 들어온 손 구간을 넘김
    const steps = [...Array<number>(10).fill(0), 20, 80, 150, 200, 150, 40, 5, 0, 0];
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

  /** 손 위치 시퀀스(px)를 넣고 확정된 펀치들. null = 손 안 보임 */
  function play(tracker: PunchTracker, positions: Array<[number, number] | null>) {
    return positions.flatMap((pos, i) => {
      const f = tracker.update(
        pos ? { landmarks: screenHand(pos[0], pos[1]), world: fistWorld, handedness: "Right" } : null,
        VIDEO,
        { x: 0, y: 0 },
        i * DT,
      );
      return f.punch ? [f.punch] : [];
    });
  }

  it("주먹을 쥔 채 손을 들어 올리며 화면에 들어오면(약 2 m/s) 측정하지 않는다", () => {
    const tracker = new PunchTracker();
    // 프레임당 70px ≈ 2.1 m/s 로 들어와 멈춘다: 평소 기준은 넘지만 막 들어온 손 기준에는 못 미침
    const lift: Array<[number, number]> = [950, 880, 805, 733, 673, 633, 608, 593, 583, 578].map((y) => [500, y]);
    const hold: Array<[number, number]> = Array(15).fill([500, 578]);
    expect(play(tracker, [...lift, ...hold])).toHaveLength(0);
    expect(tracker.detector.lastRejection).toMatchObject({ reason: "slow", entry: true });
  });

  it("머리 위에서 내려찍어 화면 아래로 빠져나가도 측정한다", () => {
    const tracker = new PunchTracker();
    // 화면 밖에서 이미 가속을 마치고 프레임당 180px ≈ 5.4 m/s 로 위에서 들어와 아래로 나간다
    const strike: Array<[number, number]> = [60, 240, 420, 600, 780, 950].map((y) => [500, y]);
    const punches = play(tracker, [null, null, null, ...strike, null]);
    expect(punches).toHaveLength(1);
    expect(punches[0].peakSpeed).toBeCloseTo(5.4, 1);
    expect(punches[0].lostTracking).toBe(false);
  });

  it("주먹 쥔 채 화면 안에서 손을 천천히 들어 올리면 측정하지 않는다", () => {
    const tracker = new PunchTracker();
    const hold: Array<[number, number]> = Array(10).fill([500, 800]);
    let y = 800;
    const lift: Array<[number, number]> = [12, 24, 36, 48, 60, 72, 84, 90, 80, 60, 30, 10, 0, 0].map((dy) => {
      y -= dy;
      return [500, y];
    });
    expect(play(tracker, [...hold, ...lift])).toHaveLength(0);
  });

  it("가드에서 바로 올려 치면(어퍼컷) 측정한다", () => {
    const tracker = new PunchTracker();
    const hold: Array<[number, number]> = Array(10).fill([500, 800]);
    let y = 800;
    const uppercut: Array<[number, number]> = [20, 80, 150, 200, 150, 40, 5, 0, 0].map((dy) => {
      y -= dy;
      return [500, y];
    });
    expect(play(tracker, [...hold, ...uppercut])).toHaveLength(1);
  });

  it("손을 툭 떨어뜨리며 화면 밖으로 빼면(완만한 가속) 측정하지 않는다", () => {
    const tracker = new PunchTracker();
    const hold: Array<[number, number]> = Array(12).fill([500, 500]);
    // 중력에 맡겨 떨어지는 팔: 약 10 m/s² 로 꾸준히 빨라지다 아래로 나간다
    let y = 500;
    const drop: Array<[number, number]> = [40, 48, 56, 64, 72, 80, 88].map((dy) => {
      y += dy;
      return [500, y];
    });
    expect(play(tracker, [...hold, ...drop, null])).toHaveLength(0);
    expect(tracker.detector.lastRejection).toMatchObject({ reason: "gradual", entry: false });
  });

  it("화면 가운데서 휘두르다 블러로 놓치면 보정해서 측정한다", () => {
    const tracker = new PunchTracker();
    const hold: Array<[number, number]> = Array(12).fill([300, 500]);
    const swing: Array<[number, number]> = [330, 420, 560].map((x) => [x, 500]);
    const punches = play(tracker, [...hold, ...swing, null]);
    expect(punches).toHaveLength(1);
    expect(punches[0].lostTracking).toBe(true);
  });
});
