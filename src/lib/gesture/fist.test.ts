import { describe, expect, it } from "vitest";
import { FistDetector, analyzeFist } from "./fist";
import {
  CLAW,
  CURLED,
  FLAT_BENT,
  allFingers,
  buildHand,
  fistHand,
  openHand,
  type FingerPose,
} from "./test-hands";
import type { Vec3 } from "./types";

const DT = 1 / 30;

/** 같은 프레임을 n 번 넣고 마지막 결과 */
function feed(d: FistDetector, world: Vec3[], n: number, t0: number): { on: boolean; t: number } {
  let on = d.isFist;
  let t = t0;
  for (let i = 0; i < n; i++) {
    on = d.update(world, t);
    t += DT;
  }
  return { on, t };
}

/** 즉시 판정 (평활화·유지 시간 없이) */
function instant(world: Vec3[], opts = {}) {
  const d = new FistDetector({ smoothing: 1, enterHoldS: 0, exitHoldS: 0, ...opts });
  return d.update(world, 0);
}

function rotate(world: Vec3[], scale = 1): Vec3[] {
  // 임의의 회전 (x 30°, y -50°, z 70°) + 크기 변화
  const [a, b, c] = [30, -50, 70].map((d) => (d * Math.PI) / 180);
  return world.map(({ x, y, z }) => {
    let p = { x, y: y * Math.cos(a) - z * Math.sin(a), z: y * Math.sin(a) + z * Math.cos(a) };
    p = { x: p.x * Math.cos(b) + p.z * Math.sin(b), y: p.y, z: -p.x * Math.sin(b) + p.z * Math.cos(b) };
    p = { x: p.x * Math.cos(c) - p.y * Math.sin(c), y: p.x * Math.sin(c) + p.y * Math.cos(c), z: p.z };
    return { x: p.x * scale, y: p.y * scale, z: p.z * scale };
  });
}

describe("analyzeFist", () => {
  it("편 손은 0 근처, 쥔 주먹은 1 근처", () => {
    const open = analyzeFist(openHand());
    const fist = analyzeFist(fistHand());
    expect(open.score).toBeLessThan(0.1);
    expect(fist.score).toBeGreaterThan(0.9);
    for (const v of Object.values(fist.curls)) expect(v).toBeGreaterThan(0.9);
  });

  it("검지·새끼가 손목에서 비스듬히 뻗어 있어도 편 손가락은 접힘 0", () => {
    const { curls } = analyzeFist(openHand());
    expect(curls.index).toBeLessThan(0.05);
    expect(curls.pinky).toBeLessThan(0.05);
  });

  it("손 회전·크기와 무관하다", () => {
    const base = analyzeFist(fistHand()).score;
    expect(analyzeFist(rotate(fistHand(), 1.3)).score).toBeCloseTo(base, 6);
    const mid = buildHand(allFingers({ mcp: 40, pip: 50, dip: 30 }));
    expect(analyzeFist(rotate(mid, 0.8)).score).toBeCloseTo(analyzeFist(mid).score, 6);
  });

  it("엄지 척은 thumbOut 이 높고, 감싸거나 옆에 붙인 엄지는 낮다", () => {
    expect(analyzeFist(fistHand("up")).thumbOut).toBeGreaterThan(0.9);
    expect(analyzeFist(fistHand("wrapped")).thumbOut).toBe(0);
    expect(analyzeFist(fistHand("side")).thumbOut).toBe(0);
  });

  it("랜드마크가 비정상이면 0", () => {
    const zeros = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    expect(analyzeFist(zeros).score).toBe(0);
    expect(analyzeFist([]).score).toBe(0);
  });
});

describe("주먹 판정 기준", () => {
  const pose = (p: Partial<Record<"index" | "middle" | "ring" | "pinky", FingerPose>>) =>
    buildHand({ ...allFingers(CURLED), ...p });

  it("엄지를 감싸든 옆에 붙이든 주먹", () => {
    expect(instant(fistHand("wrapped"))).toBe(true);
    expect(instant(fistHand("side"))).toBe(true);
  });

  it("새끼 하나쯤 덜 접혀도 주먹", () => {
    expect(instant(pose({ pinky: { mcp: 0, pip: 0, dip: 0 } }))).toBe(true);
  });

  it("검지를 편 '가리키기'는 주먹이 아니다", () => {
    expect(instant(pose({ index: { mcp: 0, pip: 0, dip: 0 } }))).toBe(false);
  });

  it("엄지 척은 주먹이 아니다 (옵션으로 끌 수 있다)", () => {
    expect(instant(fistHand("up"))).toBe(false);
    expect(instant(fistHand("up"), { rejectThumbOut: false })).toBe(true);
  });

  it("갈고리 손, 오리 손은 주먹이 아니다", () => {
    expect(instant(buildHand(allFingers(CLAW)))).toBe(false);
    expect(instant(buildHand(allFingers(FLAT_BENT)))).toBe(false);
  });
});

describe("FistDetector 시간 축", () => {
  it("한 프레임짜리 오인식으로는 켜지지 않는다", () => {
    const d = new FistDetector();
    let { t } = feed(d, openHand(), 5, 0);
    ({ t } = feed(d, fistHand(), 1, t));
    const { on } = feed(d, openHand(), 5, t);
    expect(on).toBe(false);
  });

  it("주먹을 유지하면 100ms 안에 켜진다", () => {
    const d = new FistDetector();
    expect(feed(d, fistHand(), 3, 0).on).toBe(true);
  });

  it("휘두르는 중 1~2 프레임 풀려도 유지, 계속 펴면 꺼진다", () => {
    const d = new FistDetector();
    let { t } = feed(d, fistHand(), 5, 0);
    let on: boolean;
    ({ on, t } = feed(d, openHand(), 2, t));
    expect(on).toBe(true);
    ({ on, t } = feed(d, fistHand(), 3, t));
    expect(on).toBe(true);
    ({ on } = feed(d, openHand(), 6, t));
    expect(on).toBe(false);
  });

  it("히스테리시스: 반쯤 풀린 손은 새로 켜지지 않지만 켜진 상태는 유지한다", () => {
    const half = buildHand(allFingers({ mcp: 50, pip: 60, dip: 35 }));
    const score = analyzeFist(half).score;
    expect(score).toBeGreaterThan(0.4);
    expect(score).toBeLessThan(0.72);

    const fresh = new FistDetector();
    expect(feed(fresh, half, 10, 0).on).toBe(false);

    const held = new FistDetector();
    const { t } = feed(held, fistHand(), 5, 0);
    expect(feed(held, half, 10, t).on).toBe(true);
  });

  it("프레임 간격이 길면 상태를 버린다", () => {
    const d = new FistDetector();
    const { t } = feed(d, fistHand(), 5, 0);
    expect(d.isFist).toBe(true);
    expect(d.update(fistHand(), t + 1)).toBe(false); // 새로 시작, 유지 시간 필요
    expect(d.update(fistHand(), t + 1 + DT)).toBe(true);
  });

  it("점수는 평활화된다", () => {
    const d = new FistDetector({ smoothing: 0.5 });
    d.update(openHand(), 0);
    d.update(fistHand(), DT);
    expect(d.score).toBeGreaterThan(0.4);
    expect(d.score).toBeLessThan(0.6);
  });
});
