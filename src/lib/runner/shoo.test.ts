import { describe, expect, it } from "vitest";
import { config } from "../config";
import { HandGauge, HandMotion, MotionTracker, type HandPose, type MotionRecord, type ShooOptions } from "./shoo";

const OPTS: ShooOptions = {
  flick: { startSpeed: 2.5, minPeakSpeed: 4.5, minAngle: 0.4, endRatio: 0.4, maxDurationS: 0.5, homeTolerance: 0.15 },
  chop: { startSpeed: 2.5, minPeakSpeed: 4.5, minTravel: 0.7, verticalRatio: 1.5, endRatio: 0.4, maxDurationS: 0.5 },
  chopGuardS: 0.15,
  smoothing: 1,
  maxGapS: 0.15,
  minLengthRatio: 0.6,
};
const DT = 1 / 30;

type Key = { angle?: number; x?: number; y?: number; reliable?: boolean };

/** 자세를 이어 붙여 넣는 도우미: hold(초) 로 머물고 to(목표, 초) 로 일정한 속도로 옮긴다 */
function player(motion = new HandMotion(OPTS)) {
  let t = 0;
  const pose: HandPose = { angle: 0, x: 0, y: 0, reliable: true };
  const records: MotionRecord[] = [];
  const push = () => {
    records.push(...motion.push(t, { ...pose }));
    t += DT;
  };
  const api = {
    records,
    hold(s: number) {
      for (let i = 0; i < Math.round(s / DT); i++) push();
      return api;
    },
    to(target: Key, s: number) {
      const n = Math.max(1, Math.round(s / DT));
      const from = { ...pose };
      for (let i = 1; i <= n; i++) {
        pose.angle = from.angle + ((target.angle ?? from.angle) - from.angle) * (i / n);
        pose.x = from.x + ((target.x ?? from.x) - from.x) * (i / n);
        pose.y = from.y + ((target.y ?? from.y) - from.y) * (i / n);
        push();
      }
      return api;
    },
    set(k: Key) {
      Object.assign(pose, k);
      return api;
    },
  };
  return api;
}

const verdicts = (records: MotionRecord[]) => records.map((r) => (r.kind === "flick" ? `${r.verdict}:${r.dir}` : r.verdict));

describe("HandMotion: 쳐내기", () => {
  it("손끝이 오른쪽으로 빠르게 넘어가면 flick +1, 왼쪽이면 −1", () => {
    expect(verdicts(player().hold(0.2).to({ angle: 0.8 }, 0.13).hold(0.2).records)).toEqual(["flick:1"]);
    expect(verdicts(player().hold(0.2).to({ angle: -0.8 }, 0.13).hold(0.2).records)).toEqual(["flick:-1"]);
  });

  it("쳐낸 뒤 제자리로 돌아오는 움직임은 return 이고, 오래 머물다 돌아와도 return", () => {
    const quick = player().hold(0.2).to({ angle: 0.8 }, 0.13).to({ angle: 0 }, 0.13).hold(0.2);
    expect(verdicts(quick.records)).toEqual(["flick:1", "return:-1"]);
    const late = player().hold(0.2).to({ angle: 0.8 }, 0.13).hold(3).to({ angle: 0 }, 0.13).hold(0.2);
    expect(verdicts(late.records)).toEqual(["flick:1", "return:-1"]);
  });

  it("같은 쪽으로 두 번 쳐내면 두 번 다 인정", () => {
    const p = player().hold(0.2).to({ angle: 0.8 }, 0.13).to({ angle: 0 }, 0.13).hold(0.1).to({ angle: 0.8 }, 0.13).hold(0.2);
    expect(verdicts(p.records)).toEqual(["flick:1", "return:-1", "flick:1"]);
  });

  it("쳐낸 자리에서 원래 자리를 지나 반대쪽까지 넘기면 반대쪽 flick", () => {
    const p = player().hold(0.2).to({ angle: 0.8 }, 0.13).hold(0.2).to({ angle: -0.7 }, 0.2).hold(0.2);
    expect(verdicts(p.records)).toEqual(["flick:1", "flick:-1"]);
  });

  it("천천히 돌아온 뒤 반대로 쳐내면 return 이 아니라 flick", () => {
    const p = player().hold(0.2).to({ angle: 0.8 }, 0.13).to({ angle: 0 }, 1.5).hold(0.2).to({ angle: -0.8 }, 0.13).hold(0.2);
    expect(verdicts(p.records)).toEqual(["flick:1", "flick:-1"]);
  });

  it("느리게 넘기면 slow, 조금만 넘기면 short", () => {
    expect(verdicts(player().hold(0.2).to({ angle: 0.8 }, 0.27).hold(0.2).records)).toEqual(["slow:1"]);
    expect(verdicts(player().hold(0.2).to({ angle: 0.3 }, 0.04).hold(0.2).records)).toEqual(["short:1"]);
  });

  it("손 방향을 믿을 수 없는 동안에는 쳐내기를 보지 않는다", () => {
    const p = player().set({ reliable: false }).hold(0.2).to({ angle: 0.8 }, 0.13).hold(0.2);
    expect(p.records).toEqual([]);
  });
});

describe("HandMotion: 내려치기", () => {
  it("손이 빠르게 아래로 내려가면 chop, 다시 올리는 움직임은 기록하지 않는다", () => {
    const p = player().hold(0.2).to({ y: 1.2 }, 0.17).hold(0.2).to({ y: 0 }, 0.17).hold(0.2);
    expect(verdicts(p.records)).toEqual(["chop"]);
  });

  it("느리면 slow, 짧으면 short, 옆으로 많이 흐르면 diagonal", () => {
    expect(verdicts(player().hold(0.2).to({ y: 1.2 }, 0.4).hold(0.2).records)).toEqual(["slow"]);
    expect(verdicts(player().hold(0.2).to({ y: 0.4 }, 0.07).hold(0.2).records)).toEqual(["short"]);
    expect(verdicts(player().hold(0.2).to({ y: 1.2, x: 1.2 }, 0.17).hold(0.2).records)).toEqual(["diagonal"]);
  });

  it("옆으로 쳐내는 동안 손이 조금 내려가도 chop 으로 보지 않는다", () => {
    const p = player().hold(0.2).to({ angle: 0.8, x: 0.7, y: 0.3 }, 0.13).hold(0.2);
    expect(verdicts(p.records)).toEqual(["flick:1"]);
  });
});

describe("HandMotion: 내려치기와 쳐내기 가리기", () => {
  it("내려치며 손끝이 크게 기울어도 쳐내기가 아니라 chop", () => {
    const p = player().hold(0.2).to({ y: 1.2, angle: 0.8 }, 0.17).hold(0.3);
    expect(verdicts(p.records)).toEqual(["chop"]);
  });

  it("내려친 직후(0.15 s 안)에 시작한 기울기는 쳐내기로 세지 않는다", () => {
    const p = player().hold(0.2).to({ y: 1.2 }, 0.17).to({ y: 1.9, angle: 0.8 }, 0.1).hold(0.3);
    expect(verdicts(p.records)).toEqual(["chop"]);
  });

  it("그 뒤에 쳐내면 손이 아직 내려가는 중이어도 그 순간 flick", () => {
    const p = player().hold(0.2).to({ y: 1.2 }, 0.17).to({ y: 1.8 }, 0.1).to({ y: 2.4, angle: 0.8 }, 0.1);
    expect(verdicts(p.records)).toEqual(["chop", "flick:1"]);
  });

  it("내려치는 동안 함께 기운 손끝은 세지 않고, 잠깐 뒤 반대로 쳐내면 flick", () => {
    const p = player().hold(0.2).to({ y: 0.8, angle: 0.3 }, 0.1).to({ y: 1.6, angle: 0.9 }, 0.1);
    expect(verdicts(p.records)).toEqual(["chop"]);
    expect(verdicts(p.hold(0.1).to({ angle: 0.1 }, 0.1).hold(0.2).records)).toEqual(["chop", "flick:-1"]);
  });
});

describe("HandMotion: 실제 설정값(config.runner.shoo)으로 가벼운 손짓", () => {
  const light = () => player(new HandMotion(config.runner.shoo));

  it("손목만 살짝(약 17°) 까딱여도 flick", () => {
    expect(verdicts(light().hold(0.3).to({ angle: 0.3 }, 0.1).hold(0.3).records)).toEqual(["flick:1"]);
    expect(verdicts(light().hold(0.3).to({ angle: -0.3 }, 0.1).hold(0.3).records)).toEqual(["flick:-1"]);
  });

  it("살짝 까딱이고 돌아오는 움직임은 여전히 return", () => {
    const p = light().hold(0.3).to({ angle: 0.3 }, 0.1).to({ angle: 0 }, 0.1).hold(0.3);
    expect(verdicts(p.records)).toEqual(["flick:1", "return:-1"]);
  });

  it("손을 짧게(손 길이의 0.6배) 툭 내려쳐도 chop", () => {
    expect(verdicts(light().hold(0.3).to({ y: 0.6 }, 0.13).hold(0.3).records)).toEqual(["chop"]);
  });

  it("쳐내는 손이 내려치기보다 느리게 아래로 흘러도 쳐내기를 미루지 않는다", () => {
    const p = light().hold(0.3).to({ angle: 0.3, y: 0.2 }, 0.1);
    expect(verdicts(p.records)).toEqual(["flick:1"]);
  });

  it("가만히 든 손의 잔떨림(±1°)은 아무 판정도 내지 않는다", () => {
    const p = light().hold(0.2);
    for (let i = 0; i < 30; i++) p.to({ angle: i % 2 ? 0.02 : -0.02, y: i % 2 ? 0.03 : -0.03 }, DT);
    expect(p.records).toEqual([]);
  });
});

describe("HandMotion: 손이 멈추기를 기다리지 않는다", () => {
  it("쳐내는 도중, 각도와 속도가 차는 순간 flick (멈춘 뒤에 또 세지 않는다)", () => {
    const p = player().hold(0.2).to({ angle: 0.8 }, 0.13);
    expect(verdicts(p.records)).toEqual(["flick:1"]);
    expect(verdicts(p.hold(0.3).records)).toEqual(["flick:1"]);
  });

  it("내려치는 도중, 거리와 속도가 차는 순간 chop (멈춘 뒤에 또 세지 않는다)", () => {
    const p = player().hold(0.2).to({ y: 1.2 }, 0.17);
    expect(verdicts(p.records)).toEqual(["chop"]);
    expect(verdicts(p.hold(0.3).records)).toEqual(["chop"]);
  });

  it("실제 설정값: 크게 쳐내면 두 프레임 안에 flick", () => {
    const p = player(new HandMotion(config.runner.shoo)).hold(0.3).to({ angle: 0.4 }, 2 * DT);
    expect(verdicts(p.records)).toEqual(["flick:1"]);
  });
});

/** 손목(0)·가운데 손가락 뿌리(9)·끝(12)만 의미 있는 21점. 끝을 안 주면 손목 자리(방향에 영향 없음). 영상 좌표(반전 전) */
function landmarks(wrist: { x: number; y: number }, knuckle: { x: number; y: number }, tip?: { x: number; y: number }) {
  const out = Array.from({ length: 21 }, () => ({ ...wrist }));
  out[9] = { ...knuckle };
  if (tip) out[12] = { ...tip };
  return out;
}
const VIDEO = { width: 1000, height: 1000 };

describe("HandGauge", () => {
  it("손끝이 위면 각도 0, 화면(거울) 오른쪽으로 기울면 +", () => {
    const g = new HandGauge(0.6);
    expect(g.update(landmarks({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.5 }), VIDEO).angle).toBeCloseTo(0);
    // 영상에서 x 가 줄면 거울 화면에서는 오른쪽
    expect(g.update(landmarks({ x: 0.5, y: 0.6 }, { x: 0.4, y: 0.5 }), VIDEO).angle).toBeCloseTo(Math.PI / 4);
  });

  it("손바닥은 서 있고 손가락만 옆으로 꺾여도 각도가 난다", () => {
    const g = new HandGauge(0.6);
    // 뿌리는 손목 바로 위, 끝은 뿌리에서 화면 오른쪽(영상 x 감소)으로 꺾임
    const pose = g.update(landmarks({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.5 }, { x: 0.4, y: 0.5 }), VIDEO);
    expect(pose.angle).toBeCloseTo(Math.atan2(100, 200));
    expect(pose.reliable).toBe(true);
  });

  it("위치는 손 길이 단위, 아래가 +", () => {
    const g = new HandGauge(0.6);
    const a = g.update(landmarks({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.5 }), VIDEO);
    const b = g.update(landmarks({ x: 0.5, y: 0.7 }, { x: 0.5, y: 0.6 }), VIDEO);
    expect(b.y - a.y).toBeCloseTo(1);
    expect(b.x - a.x).toBeCloseTo(0);
  });

  it("손이 앞으로 숙여져 길이가 크게 줄면 믿을 수 없음", () => {
    const g = new HandGauge(0.6);
    expect(g.update(landmarks({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.5 }), VIDEO).reliable).toBe(true);
    expect(g.update(landmarks({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.57 }), VIDEO).reliable).toBe(false);
  });

  it("손끝이 아래를 향하면 믿을 수 없음", () => {
    const g = new HandGauge(0.6);
    expect(g.update(landmarks({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.6 }), VIDEO).reliable).toBe(false);
  });
});

describe("MotionTracker", () => {
  const hand = (angleRad: number, handedness: "Left" | "Right" = "Right") => ({
    handedness,
    landmarks: landmarks({ x: 0.5, y: 0.6 }, { x: 0.5 - 0.1 * Math.sin(angleRad), y: 0.6 - 0.1 * Math.cos(angleRad) }),
  });

  it("쳐내기를 세고 방향을 남긴다. 같은 시각의 프레임은 다시 넣지 않는다", () => {
    const tr = new MotionTracker(OPTS);
    let ms = 0;
    const step = (angle: number) => tr.update([hand(angle)], VIDEO, (ms += 1000 / 30));
    for (let i = 0; i < 6; i++) step(0);
    for (const a of [0.2, 0.4, 0.6, 0.8]) step(a);
    let f = step(0.8);
    for (let i = 0; i < 4; i++) f = step(0.8);
    expect(f.flicks).toBe(1);
    expect(f.lastFlickDir).toBe(1);
    expect(f.visible).toBe(true);
    expect(f.last).toMatchObject({ kind: "flick", verdict: "flick", dir: 1 });
    const seq = f.seq;
    expect(tr.update([hand(0)], VIDEO, ms).seq).toBe(seq);
  });

  it("손이 없으면 visible false", () => {
    const tr = new MotionTracker(OPTS);
    expect(tr.update([], VIDEO, 10).visible).toBe(false);
  });
});
