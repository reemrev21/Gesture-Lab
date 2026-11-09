import { describe, expect, it } from "vitest";
import { latheLayout, latheVertexCount, writeLathePositions } from "./lathe";

const RINGS = 4;
const SEGMENTS = 8;
const radii = [1, 1.5, 1.2, 0.8];
const HEIGHT = 3;

function positions(): Float32Array {
  const out = new Float32Array(latheVertexCount(RINGS, SEGMENTS) * 3);
  writeLathePositions(out, radii, HEIGHT, SEGMENTS);
  return out;
}

const at = (p: Float32Array, v: number) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]] as const;

describe("latheVertexCount", () => {
  it("고리 × (분할 + 1, 이음새 중복) + 위·아래 중심점", () => {
    expect(latheVertexCount(RINGS, SEGMENTS)).toBe(4 * 9 + 2);
  });
});

describe("latheLayout", () => {
  const layout = latheLayout(RINGS, SEGMENTS);

  it("옆면 사각형 두 개씩 + 위·아래 뚜껑 부채꼴", () => {
    expect(layout.indices).toHaveLength(((RINGS - 1) * SEGMENTS * 2 + SEGMENTS * 2) * 3);
  });

  it("모든 인덱스가 꼭짓점 범위 안이다", () => {
    const n = latheVertexCount(RINGS, SEGMENTS);
    for (const i of layout.indices) expect(i).toBeLessThan(n);
  });

  it("uv: u 는 둘레, v 는 높이 비율", () => {
    const v = (j: number, i: number) => j * (SEGMENTS + 1) + i;
    expect(layout.uvs[v(0, 0) * 2]).toBe(0);
    expect(layout.uvs[v(0, SEGMENTS) * 2]).toBe(1);
    expect(layout.uvs[v(3, 2) * 2 + 1]).toBe(1);
    expect(layout.uvs[v(1, 2) * 2 + 1]).toBeCloseTo(1 / 3);
  });
});

describe("writeLathePositions", () => {
  const p = positions();
  const v = (j: number, i: number) => j * (SEGMENTS + 1) + i;

  it("고리 j 의 점은 높이 h_j, 축에서 r_j 만큼 떨어져 있다", () => {
    for (let j = 0; j < RINGS; j++) {
      for (let i = 0; i <= SEGMENTS; i++) {
        const [x, y, z] = at(p, v(j, i));
        expect(y).toBeCloseTo((j / (RINGS - 1)) * HEIGHT, 5);
        expect(Math.hypot(x, z)).toBeCloseTo(radii[j], 5);
      }
    }
  });

  it("이음새 열은 첫 열과 같은 자리다", () => {
    expect(at(p, v(2, SEGMENTS))).toEqual(at(p, v(2, 0)));
  });

  it("아래 중심은 원점, 위 중심은 (0, height, 0)", () => {
    const n = latheVertexCount(RINGS, SEGMENTS);
    expect(at(p, n - 2)).toEqual([0, 0, 0]);
    expect(at(p, n - 1)).toEqual([0, HEIGHT, 0]);
  });
});

describe("삼각형 방향 (바깥을 향한다)", () => {
  const p = positions();
  const { indices } = latheLayout(RINGS, SEGMENTS);

  function normalOf(t: number) {
    const [a, b, c] = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]].map((i) => at(p, i));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const centroid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    return { n, centroid };
  }

  const sideTriangles = (RINGS - 1) * SEGMENTS * 2;

  it("옆면 삼각형의 법선은 축에서 바깥쪽", () => {
    for (let t = 0; t < sideTriangles; t++) {
      const { n, centroid } = normalOf(t);
      expect(n[0] * centroid[0] + n[2] * centroid[2]).toBeGreaterThan(0);
    }
  });

  it("아래 뚜껑은 -y, 위 뚜껑은 +y", () => {
    for (let t = sideTriangles; t < sideTriangles + SEGMENTS; t++) expect(normalOf(t).n[1]).toBeLessThan(0);
    for (let t = sideTriangles + SEGMENTS; t < sideTriangles + SEGMENTS * 2; t++) expect(normalOf(t).n[1]).toBeGreaterThan(0);
  });
});
