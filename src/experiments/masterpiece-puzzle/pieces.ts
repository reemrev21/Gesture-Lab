/**
 * 직소 조각 모양. 몸통은 w×h 직사각형이고 변마다 볼록(1)·평평(0)·오목(-1) 홈이 하나 있다.
 * 순수 TS 라 Path2D 로 바꾸는 일은 캔버스 쪽(PuzzleCanvas)이 한다.
 */
export type Tab = -1 | 0 | 1;

export interface Tabs {
  top: Tab;
  right: Tab;
  bottom: Tab;
  left: Tab;
}

export type PathCmd =
  | { op: "M" | "L"; x: number; y: number }
  | { op: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

/** 홈이 몸통 밖(볼록)이나 안(오목)으로 들어가는 최대 길이 */
export function tabDepth(w: number, h: number): number {
  return 0.22 * Math.min(w, h);
}

const randomTab = (rng: () => number): Tab => (rng() < 0.5 ? 1 : -1);

/** 격자 전체의 홈 방향. 인덱스는 row * cols + col. 바깥 테두리는 평평하고 이웃끼리는 맞물린다. */
export function createTabs(cols: number, rows: number, rng: () => number = Math.random): Tabs[] {
  const tabs: Tabs[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const up = r > 0 ? tabs[(r - 1) * cols + c].bottom : 0;
      const before = c > 0 ? tabs[r * cols + c - 1].right : 0;
      tabs.push({
        top: up === 0 ? 0 : ((-up) as Tab),
        left: before === 0 ? 0 : ((-before) as Tab),
        right: c < cols - 1 ? randomTab(rng) : 0,
        bottom: r < rows - 1 ? randomTab(rng) : 0,
      });
    }
  }
  return tabs;
}

/**
 * 홈 하나의 모양. 변 가운데를 u=0 으로, 바깥쪽을 v>0 으로 둔 좌표에서 k(=tabDepth) 배수.
 * 좁은 목과 둥근 머리. 머리 끝 (0, 1) 에서 접선이 수평이고 모든 제어점의 v 가 1 이하라
 * 홈은 정확히 k 만큼 나간다.
 */
const TAB_CURVES: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [-0.2, 0, -0.1, 0.2, -0.2, 0.3],
  [-0.32, 0.48, -0.5, 1, 0, 1],
  [0.5, 1, 0.32, 0.48, 0.2, 0.3],
  [0.1, 0.2, 0.2, 0, 0.35, 0],
];
const TAB_START = -0.35;
/** 홈의 가로 폭 배율. 머리 폭이 짧은 변의 4분의 1 쯤 되게 */
const TAB_WIDTH = 1.5;

function edge(
  out: PathCmd[],
  ax: number,
  ay: number,
  bx: number,
  by: number,
  nx: number,
  ny: number,
  tab: Tab,
  k: number,
): void {
  if (tab !== 0) {
    const len = Math.hypot(bx - ax, by - ay);
    const dx = (bx - ax) / len;
    const dy = (by - ay) / len;
    const mid = len / 2;
    const s = tab * k;
    const at = (u: number, v: number) => ({ x: ax + dx * (mid + u * TAB_WIDTH * k) + nx * v * s, y: ay + dy * (mid + u * TAB_WIDTH * k) + ny * v * s });
    const start = at(TAB_START, 0);
    out.push({ op: "L", x: start.x, y: start.y });
    for (const [u1, v1, u2, v2, u, v] of TAB_CURVES) {
      const p1 = at(u1, v1);
      const p2 = at(u2, v2);
      const p = at(u, v);
      out.push({ op: "C", x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, x: p.x, y: p.y });
    }
  }
  out.push({ op: "L", x: bx, y: by });
}

/** 몸통 왼쪽 위가 (0,0) 인 닫힌 경로. 화면 좌표(y 아래)에서 시계 방향. */
export function piecePath(tabs: Tabs, w: number, h: number): PathCmd[] {
  const k = tabDepth(w, h);
  const out: PathCmd[] = [{ op: "M", x: 0, y: 0 }];
  edge(out, 0, 0, w, 0, 0, -1, tabs.top, k);
  edge(out, w, 0, w, h, 1, 0, tabs.right, k);
  edge(out, w, h, 0, h, 0, 1, tabs.bottom, k);
  edge(out, 0, h, 0, 0, -1, 0, tabs.left, k);
  return out;
}
