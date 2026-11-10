import { assignSlots } from "@/lib/blade/hands";
import type { HandSample } from "@/lib/frame";
import { cursorAnchor } from "@/lib/gesture/features";
import { OneEuroFilter2D } from "@/lib/gesture/one-euro";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { INPUT } from "./constants";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 라켓 손의 손바닥 중심(정규화 영상 좌표, 거울 전). 고른 손이 안 보이면 null. */
export function readPaddleHand(hands: readonly HandSample[], chosen: Hand, solo: Hand | null): { pt: Vec2 } | null {
  const usable = hands.filter((h) => h.landmarks.length >= 21);
  const h = assignSlots(usable, solo).picked[chosen];
  return h ? { pt: cursorAnchor(h.landmarks, "palmCenter") } : null;
}

/**
 * 프레임마다 라켓 손을 읽는다. 직전 프레임에 손이 하나만 보였으면 그 자리를 이어 가서
 * 좌우 라벨이 한 프레임 뒤바뀌어도 끊기지 않는다. 두 손이 보이다 라켓 손만 사라지면
 * 남은 손을 라켓으로 오인하지 않고 null.
 */
export class PaddleHandReader {
  private solo: Hand | null = null;

  read(hands: readonly HandSample[], chosen: Hand): { pt: Vec2 } | null {
    const usable = hands.filter((h) => h.landmarks.length >= 21);
    const { picked } = assignSlots(usable, this.solo);
    const present = HANDS.filter((hand) => picked[hand] !== null);
    this.solo = present.length === 1 ? present[0] : null;
    const h = picked[chosen];
    return h ? { pt: cursorAnchor(h.landmarks, "palmCenter") } : null;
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
