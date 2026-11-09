import type { Vec2 } from "@/lib/gesture/types";
import { impactRadius } from "../../lib/smash/damage";

/** 충격 지점에서 퍼지는 거미줄 금의 도형. 그리기는 렌더러가 한다. */
export interface Web {
  cx: number;
  cy: number;
  /** 중심에서 뻗는 금 (울퉁불퉁한 꺾은선) */
  rays: Vec2[][];
  /** 동심원 금. 첫 점을 끝에 되풀이하지 않고 저장하므로 렌더러가 closePath() 해야 닫힌다. */
  rings: Vec2[][];
  /** 가지 금 */
  branches: Vec2[][];
  /** 이웃한 두 갈래와 두 고리로 둘러싼 조각 다각형 */
  cells: Vec2[][];
  /** cells[i] 의 고리 번호 (0 = 가장 안쪽) */
  cellRing: number[];
}

type Rng = () => number;

const RING_FRACTIONS = [0.1, 0.24, 0.45];

const range = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

/** 두 점 사이를 법선 방향으로 흔들어 울퉁불퉁한 꺾은선으로 만든다. */
function jag(pts: Vec2[], rng: Rng, segs = 3, amp = 0.07): Vec2[] {
  const out: Vec2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const o = range(rng, -1, 1) * len * amp;
      out.push({ x: a.x + dx * t + nx * o, y: a.y + dy * t + ny * o });
    }
    out.push(b);
  }
  return out;
}

export function makeWeb(cx: number, cy: number, k: number, rng: Rng): Web {
  const kk = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 0;
  const n = Math.min(17, Math.max(9, 9 + Math.round(8 * kk + range(rng, -1.5, 1.5))));
  const base = range(rng, 0, Math.PI * 2);
  const maxR = impactRadius(kk);

  // rayPts[i] = [중심, 고리0, 고리1, 고리2, 끝]
  const angles: number[] = [];
  const rayPts: Vec2[][] = [];
  for (let i = 0; i < n; i++) {
    const a = base + ((i + range(rng, -0.3, 0.3)) / n) * Math.PI * 2;
    angles.push(a);
    const len = maxR * range(rng, 0.6, 1.15);
    const radii = [0, ...RING_FRACTIONS.map((f) => maxR * f * range(rng, 0.85, 1.12)), len];
    rayPts.push(
      radii.map((r, j) => {
        const aa = a + (j ? range(rng, -0.06, 0.06) : 0);
        return { x: cx + Math.cos(aa) * r, y: cy + Math.sin(aa) * r };
      }),
    );
  }

  const rays = rayPts;

  const rings: Vec2[][] = RING_FRACTIONS.map((_, j) => rayPts.map((pts) => pts[j + 1]));

  const branches: Vec2[][] = [];
  rayPts.forEach((pts, i) => {
    if (rng() >= 0.6) return;
    const p = pts[pts.length - 1];
    const nb = rng() < 0.4 ? 2 : 1;
    for (let b = 0; b < nb; b++) {
      const bl = range(rng, 15, 50) * (0.5 + kk);
      const ba = angles[i] + range(rng, 0.3, 0.8) * (rng() < 0.5 ? -1 : 1);
      branches.push(jag([p, { x: p.x + Math.cos(ba) * bl, y: p.y + Math.sin(ba) * bl }], rng, 4));
    }
  });

  // 조각: 고리 0 은 중심과 두 갈래의 삼각형, 이후는 인접 두 고리 사이의 사각형.
  const cells: Vec2[][] = [];
  const cellRing: number[] = [];
  const ringCount = RING_FRACTIONS.length + 1;
  for (let i = 0; i < n; i++) {
    const a = rayPts[i];
    const b = rayPts[(i + 1) % n];
    for (let r = 0; r < ringCount; r++) {
      cells.push(r === 0 ? [a[0], a[1], b[1]] : [a[r], a[r + 1], b[r + 1], b[r]]);
      cellRing.push(r);
    }
  }

  return { cx, cy, rays, rings, branches, cells, cellRing };
}

export const COLLAPSE_COLS = 11;
export const COLLAPSE_ROWS = 7;

/**
 * 11×7 격자를 흔든 뒤 칸마다 삼각형 2개로 나눈다 (154개).
 * 안쪽 꼭짓점의 흔들림은 각 축에서 칸 크기의 1/4 미만(±0.24)으로 묶어
 * 삼각형이 뒤집히지 않게 하고, 그래서 넓이 합이 화면 넓이와 정확히 같다.
 * 바깥 테두리 꼭짓점은 흔들지 않는다.
 */
export function collapseShards(w: number, h: number, rng: Rng): Vec2[][] {
  const cols = COLLAPSE_COLS;
  const rows = COLLAPSE_ROWS;
  const grid: Vec2[] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const edge = c === 0 || c === cols || r === 0 || r === rows;
      const jx = edge ? 0 : range(rng, -0.24, 0.24) * (w / cols);
      const jy = edge ? 0 : range(rng, -0.24, 0.24) * (h / rows);
      grid.push({ x: (c / cols) * w + jx, y: (r / rows) * h + jy });
    }
  }
  const P = (c: number, r: number) => grid[r * (cols + 1) + c];
  const shards: Vec2[][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = P(c, r);
      const b = P(c + 1, r);
      const d = P(c, r + 1);
      const e = P(c + 1, r + 1);
      if (rng() < 0.5) shards.push([a, b, e], [a, e, d]);
      else shards.push([a, b, d], [b, e, d]);
    }
  }
  return shards;
}

/** 신발끈 공식의 절댓값. */
export function polygonArea(poly: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return Math.abs(s) / 2;
}
