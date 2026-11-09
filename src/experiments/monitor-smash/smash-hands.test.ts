import { describe, expect, it } from "vitest";
import { PunchTracker } from "../../lib/gesture/punch";
import { fistHand, openHand } from "../../lib/gesture/test-hands";
import type { Hand } from "../../lib/gesture/two-hand";
import type { Vec2, Vec3 } from "../../lib/gesture/types";
import { SmashHands, type SmashHandInput } from "./smash-hands";

const VIDEO = { width: 1000, height: 1000 };
const VIEWPORT = { width: 1000, height: 1000 };
const FIST = fistHand();
const OPEN = openHand();

/** 1000×1000 비디오에서 손바닥 폭 80px(= 1px 당 1mm), 중심 (cx, cy) px 인 정규화 랜드마크 */
function screenHand(cx: number, cy: number): Vec2[] {
  const pts: Vec2[] = Array.from({ length: 21 }, () => ({ x: cx / 1000, y: cy / 1000 }));
  pts[5] = { x: (cx - 40) / 1000, y: (cy - 20) / 1000 };
  pts[17] = { x: (cx + 40) / 1000, y: (cy - 20) / 1000 };
  pts[0] = { x: cx / 1000, y: (cy + 40) / 1000 };
  return pts;
}

function input(handedness: Hand, x: number, y: number, world: Vec3[] = FIST, score = 0.9): SmashHandInput {
  return { landmarks: screenHand(x, y), world, handedness, score };
}

/**
 * 손 하나를 속도(m/s, 화면 x·y) 함수대로 움직이며 fps 로 샘플링한다. 1px = 1mm.
 * 앞쪽 0.5초는 가만히 있는다 (막 들어온 손 구간을 넘김).
 */
function track(fps: number, seconds: number, vel: (t: number) => Vec2, world: Vec3[] = FIST) {
  const frames: { t: number; x: number; y: number }[] = [];
  let x = 500;
  let y = 500;
  const dt = 1 / fps;
  const rest = Math.round(0.5 * fps);
  for (let i = 0; i < rest; i++) frames.push({ t: i * dt, x, y });
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const t = i * dt;
    const v = vel(t);
    x += v.x * 1000 * dt;
    y += v.y * 1000 * dt;
    frames.push({ t: (rest + i) * dt, x, y });
  }
  return frames.map((f) => ({ ...f, world }));
}

/** 초당 hz 번 뻗고(최고 peak m/s) 거두는(그 0.7배) 마구잡이 연타, 왼쪽→오른쪽 방향 */
const flurry = (hz: number, peak: number) => (t: number): Vec2 => {
  const ph = (t * hz) % 1;
  const s = Math.sin(ph * 2 * Math.PI) * peak * (ph < 0.5 ? 1 : 0.7);
  return { x: s, y: 0 };
};

function countSmash(frames: ReturnType<typeof track>): number {
  const hands = new SmashHands();
  let n = 0;
  for (const f of frames) {
    n += hands.update([input("Right", f.x, f.y, f.world)], VIDEO, VIEWPORT, f.t).length;
  }
  return n;
}

function countDefault(frames: ReturnType<typeof track>): number {
  const tracker = new PunchTracker();
  let n = 0;
  for (const f of frames) {
    const h = input("Right", f.x, f.y, f.world);
    if (tracker.update(h, VIDEO, { x: f.x, y: f.y }, f.t).punch) n++;
  }
  return n;
}

describe("SmashHands", () => {
  it("카메라가 15fps 로 떨어져도 마구잡이 연타(초당 2.5회, 최고 3 m/s)를 모두 잰다", () => {
    const frames = track(15, 4, flurry(2.5, 3));
    expect(countSmash(frames)).toBe(10);
    // 기본 판정(001·002)은 이 연타를 다 재지 못한다: 게임용 판정이 따로 있는 이유
    expect(countDefault(frames)).toBeLessThan(10);
  });

  it("카메라가 12fps 까지 떨어져도 연타(초당 2.5회, 최고 3 m/s)를 모두 잰다", () => {
    expect(countSmash(track(12, 4, flurry(2.5, 3)))).toBe(10);
  });

  it("살살 치는 연타(최고 1.6 m/s, 30fps 는 1.3 m/s)도 잰다", () => {
    expect(countSmash(track(15, 4, flurry(2.5, 1.6)))).toBe(10);
    expect(countSmash(track(30, 4, flurry(2.5, 1.3)))).toBe(10);
  });

  it("30fps 에서 초당 1.5~3회 연타를 모두 잰다", () => {
    for (const hz of [1.5, 2, 2.5, 3]) {
      expect(countSmash(track(30, 4, flurry(hz, 3))), `${hz}Hz`).toBe(4 * hz);
    }
  });

  it("주먹을 덜 쥔 손도 잰다", () => {
    expect(countSmash(track(30, 2, flurry(2, 3), OPEN))).toBe(4);
  });

  it("손을 천천히 들어 올리거나 옮기는 동작은 펀치가 아니다", () => {
    // 0.6초에 걸쳐 1.4 m/s 까지 서서히 빨라졌다 멈춘다
    const lift = (t: number): Vec2 => ({ x: 0, y: t < 1.2 ? -1.4 * Math.sin((t / 1.2) * Math.PI) : 0 });
    expect(countSmash(track(30, 2, lift))).toBe(0);
  });

  it("손을 천천히 흔드는 동작(초당 1회, 최고 1.2 m/s)은 펀치가 아니다", () => {
    const wave = (t: number): Vec2 => ({ x: 1.2 * Math.sin(t * 2 * Math.PI), y: 0 });
    expect(countSmash(track(30, 4, wave, OPEN))).toBe(0);
  });

  it("겨누려고 손을 옮기는 동작(0.6초에 30cm, 1초마다)은 펀치가 아니다", () => {
    const aim = (t: number): Vec2 => {
      const ph = t % 1;
      return { x: ph < 0.6 ? 0.785 * Math.sin((ph / 0.6) * Math.PI) : 0, y: 0 };
    };
    expect(countSmash(track(30, 4, aim, OPEN))).toBe(0);
    expect(countSmash(track(15, 4, aim, OPEN))).toBe(0);
  });

  it("왼손·오른손을 따로 재고, 같은 손이 둘이면 점수가 높은 손을 쓴다", () => {
    const hands = new SmashHands();
    const frames = track(30, 2, flurry(2, 3));
    const got: Hand[] = [];
    for (const f of frames) {
      const ps = hands.update(
        [input("Left", f.x, f.y, FIST, 0.9), input("Left", 200, 200, FIST, 0.3), input("Right", 800, 800)],
        VIDEO,
        VIEWPORT,
        f.t,
      );
      got.push(...ps.map((p) => p.hand));
    }
    expect(got).toEqual(["Left", "Left", "Left", "Left"]);
    expect(hands.state.Left.visible).toBe(true);
    expect(hands.state.Right.visible).toBe(true);
  });

  it("화면 위치는 거울 반전한 손바닥 중심이고, 손이 사라지면 마지막 위치를 지킨다", () => {
    const hands = new SmashHands();
    hands.update([input("Right", 300, 400)], VIDEO, VIEWPORT, 0);
    expect(hands.state.Right.screen.x).toBeCloseTo(700, 0);
    expect(hands.state.Right.fist).toBe(false); // 주먹은 잠깐 지켜본 뒤에 켜진다
    hands.update([], VIDEO, VIEWPORT, 1 / 30);
    expect(hands.state.Right.visible).toBe(false);
    expect(hands.state.Right.screen.x).toBeCloseTo(700, 0);
  });

  it("무시한 스윙은 손별 lastRejection 으로 남는다", () => {
    const hands = new SmashHands();
    const lift = (t: number): Vec2 => ({ x: 0, y: t < 1.2 ? -1.4 * Math.sin((t / 1.2) * Math.PI) : 0 });
    for (const f of track(30, 2, lift)) hands.update([input("Right", f.x, f.y)], VIDEO, VIEWPORT, f.t);
    expect(hands.state.Right.lastRejection).not.toBeNull();
    expect(hands.state.Left.lastRejection).toBeNull();
  });
});
