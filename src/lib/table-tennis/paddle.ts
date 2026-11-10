import type { HandSample } from "@/lib/frame";
import { cursorAnchor } from "@/lib/gesture/features";
import { OneEuroFilter2D } from "@/lib/gesture/one-euro";
import type { Hand } from "@/lib/gesture/two-hand";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { INPUT } from "./constants";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const other = (h: Hand): Hand => (h === "Right" ? "Left" : "Right");

interface Sample {
  label: Hand;
  pt: Vec2;
}

/**
 * 프레임마다 라켓 손을 읽는다. 어느 손이든 라켓이 되고, 팔이 지치면 다른 손으로 넘겨 친다.
 *
 * - 처음 보인 손이 라켓이 된다 (두 손이 함께 보이면 오른손).
 * - 라켓 손이 보이는 동안은 다른 손이 같이 보여도 바뀌지 않는다.
 * - 라켓 손을 방금(freshS) 봤으면 좌우 라벨보다 위치를 믿는다: 직전 자리에서 가장 가까운 손을 잇는다.
 *   MediaPipe 가 두 손의 라벨을 서로 바꾸거나 한 손의 라벨이 한 프레임 뒤집혀도 라켓이 튀지 않게.
 * - 라켓 손이 handoffS 이상 계속 안 보이고 다른 손이 보이면 그 손에게 넘긴다 (switched).
 *   세게 휘두르다 흐려져 잠깐 놓친 사이에 쉬는 손이 라켓을 가져가지 않게 유예를 둔다.
 *
 * 시각은 촬영 시각(초).
 */
export class PaddleHandReader {
  /** 지금 라켓인 손. 아직 아무 손도 안 보였으면 null */
  hand: Hand | null = null;
  /** 라켓 손을 마지막으로 본 자리와 시각 */
  private last: { pt: Vec2; t: number } | null = null;

  read(hands: readonly HandSample[], tS: number): { pt: Vec2; switched: boolean } | null {
    const samples: Sample[] = [...hands]
      .filter((h) => h.landmarks.length >= 21)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((h) => ({ label: h.handedness, pt: cursorAnchor(h.landmarks, "palmCenter") }));

    if (this.hand === null) {
      const first = samples.find((s) => s.label === "Right") ?? samples[0];
      if (!first) return null;
      this.hand = first.label;
      return this.seen(first, tS, false);
    }

    const o = INPUT.hands;
    const last = this.last;
    let pick: Sample | null = null;
    if (last && tS - last.t <= o.freshS) {
      let best = Infinity;
      for (const s of samples) {
        const d = Math.hypot(s.pt.x - last.pt.x, s.pt.y - last.pt.y);
        if (d <= o.followDist && d < best) {
          best = d;
          pick = s;
        }
      }
    }
    pick ??= samples.find((s) => s.label === this.hand) ?? null;
    if (pick) return this.seen(pick, tS, false);

    // 라켓 손이 안 보인다. 유예가 지났으면 보이는 다른 손에게 넘긴다
    const since = last?.t ?? -Infinity;
    if (samples.length > 0 && tS - since >= o.handoffS) {
      const next = samples.find((s) => s.label !== this.hand) ?? samples[0];
      this.hand = other(this.hand);
      return this.seen(next, tS, true);
    }
    return null;
  }

  private seen(s: Sample, tS: number, switched: boolean): { pt: Vec2; switched: boolean } {
    this.last = { pt: s.pt, t: tS };
    return { pt: s.pt, switched };
  }
}

/** 거울(1−x) 뒤 손 영역 → 타격면(미터). 화면 위쪽이 높은 y. */
export function toPlane(pt: Vec2): { x: number; y: number } {
  const { zone, plane } = INPUT;
  const u = clamp01((1 - pt.x - zone.x0) / (zone.x1 - zone.x0));
  const v = clamp01((pt.y - zone.y0) / (zone.y1 - zone.y0));
  return {
    x: plane.xMin + u * (plane.xMax - plane.xMin),
    y: plane.yMax - v * (plane.yMax - plane.yMin),
  };
}

export interface SwingSample {
  /** 짧은 변/초 */
  speed: number;
  /** 화면(거울) 기준 단위벡터, y 아래가 + */
  dir: Vec2;
  /** (speed − enter) / (speedMax − enter), 0~1 */
  speedNorm: number;
}

/**
 * 라켓 위치(필터 후 타격면 좌표)와 스윙 상태.
 * 속도는 촬영 시각(frameTimeS) 차로 잰 짧은 변/초. 히스테리시스 enter/exit.
 */
export class PaddleTracker {
  visible = false;
  pos = { x: 0, y: (INPUT.plane.yMin + INPUT.plane.yMax) / 2 };
  swinging = false;
  /** 이번 갱신에 스윙이 시작됐다 */
  started = false;
  /** 스윙 중 최근 avgFrames 표본 평균. 스윙이 아니면 null */
  swing: SwingSample | null = null;

  private filter = new OneEuroFilter2D(INPUT.filter);
  private prev: { px: number; py: number; t: number } | null = null;
  private recent: { vx: number; vy: number; speed: number }[] = [];

  update(pt: Vec2 | null, frameTimeS: number, nowMs: number, video: Size): void {
    this.started = false;
    if (!pt) {
      this.visible = false;
      this.resetSwing();
      this.prev = null;
      this.filter.reset();
      return;
    }
    this.visible = true;
    const plane = toPlane(pt);
    this.pos = this.filter.filter(plane, nowMs);

    const o = INPUT.swing;
    const shortSide = Math.min(video.width, video.height);
    // 거울 화면 픽셀
    const px = (1 - pt.x) * video.width;
    const py = pt.y * video.height;
    const prev = this.prev;
    if (!prev || shortSide <= 0 || frameTimeS - prev.t > o.maxGapS || frameTimeS < prev.t) {
      this.prev = { px, py, t: frameTimeS };
      this.resetSwing();
      return;
    }
    const dt = frameTimeS - prev.t;
    // 같은 촬영 프레임이 다시 들어오면 속도를 잴 수 없다. 상태만 유지
    if (dt <= 0) return;
    this.prev = { px, py, t: frameTimeS };

    const dx = px - prev.px;
    const dy = py - prev.py;
    const dist = Math.hypot(dx, dy);
    if (dist > o.jumpFrac * shortSide) {
      this.resetSwing();
      return;
    }
    const speed = dist / dt / shortSide;
    if (!this.swinging && speed >= o.enter) {
      this.swinging = true;
      this.started = true;
      this.recent = [];
    } else if (this.swinging && speed < o.exit) {
      this.resetSwing();
      return;
    }
    if (!this.swinging) return;

    this.recent.push({ vx: dx / dt / shortSide, vy: dy / dt / shortSide, speed });
    if (this.recent.length > o.avgFrames) this.recent.shift();
    let vx = 0;
    let vy = 0;
    let s = 0;
    for (const r of this.recent) {
      vx += r.vx;
      vy += r.vy;
      s += r.speed;
    }
    const n = this.recent.length;
    const m = Math.hypot(vx, vy);
    const avg = s / n;
    this.swing = {
      speed: avg,
      dir: m > 1e-9 ? { x: vx / m, y: vy / m } : { x: 0, y: 0 },
      speedNorm: clamp01((avg - o.enter) / (o.speedMax - o.enter)),
    };
  }

  private resetSwing(): void {
    this.swinging = false;
    this.swing = null;
    this.recent = [];
  }

  reset(): void {
    this.visible = false;
    this.started = false;
    this.prev = null;
    this.filter.reset();
    this.resetSwing();
  }
}
