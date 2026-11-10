import { describe, expect, it } from "vitest";
import { config } from "../config";
import type { RunnerMode } from "../rank/types";
import { createCourse, distanceAt, fairnessViolations, gapAt, passable, speedAt, stageAt } from "./course";
import type { Cell, Row, RowKind } from "./types";

const MODES = ["runner30", "runnerEndless"] as const;

function take(mode: RunnerMode, seed: number, n: number): Row[] {
  const course = createCourse(mode, seed);
  return Array.from({ length: n }, () => course.next());
}

/** 손으로 만든 줄. z 는 검사에 쓰이지 않으므로 방식의 곡선으로 채운다 */
function row(id: number, atS: number, kind: RowKind, cells: [Cell, Cell, Cell]): Row {
  return { id, atS, z: distanceAt("runnerEndless", atS), kind, cells };
}

describe("곡선", () => {
  it("챌린지 속도 9→18, 간격 2.0→1.2", () => {
    expect(speedAt("runner30", 0)).toBeCloseTo(9);
    expect(speedAt("runner30", 30)).toBeCloseTo(18);
    expect(speedAt("runner30", 15)).toBeCloseTo(13.5);
    expect(gapAt("runner30", 0)).toBeCloseTo(2.0);
    expect(gapAt("runner30", 30)).toBeCloseTo(1.2);
  });

  it("챌린지 곡선은 30초 뒤에도 끝값에 머문다", () => {
    expect(speedAt("runner30", 99)).toBeCloseTo(18);
    expect(gapAt("runner30", 99)).toBeCloseTo(1.2);
  });

  it("무한 속도 8 에서 초당 0.1, 상한 22 / 간격은 120초에 1.1 로 바닥", () => {
    expect(speedAt("runnerEndless", 0)).toBeCloseTo(8);
    expect(speedAt("runnerEndless", 60)).toBeCloseTo(14);
    expect(speedAt("runnerEndless", 500)).toBe(22);
    expect(gapAt("runnerEndless", 0)).toBeCloseTo(2.0);
    expect(gapAt("runnerEndless", 120)).toBeCloseTo(1.1);
    expect(gapAt("runnerEndless", 999)).toBeCloseTo(1.1);
  });

  it("단계 경계", () => {
    expect([0, 7.4, 7.5, 15, 22.5, 29.9].map((t) => stageAt("runner30", t))).toEqual([1, 1, 2, 3, 4, 4]);
    expect([0, 14.9, 15, 30, 45, 600].map((t) => stageAt("runnerEndless", t))).toEqual([1, 1, 2, 3, 4, 4]);
  });

  it("distanceAt 은 speedAt 의 적분", () => {
    expect(distanceAt("runner30", 0)).toBe(0);
    expect(distanceAt("runner30", 30)).toBeCloseTo(405); // (9+18)/2 × 30
    expect(distanceAt("runner30", 40)).toBeCloseTo(585); // + 18×10
    expect(distanceAt("runnerEndless", 140)).toBeCloseTo(2100); // 8×140 + 0.05×140²
    expect(distanceAt("runnerEndless", 150)).toBeCloseTo(2320); // + 22×10
  });
});

describe("passable", () => {
  it("빈 레인과 장벽 레인이 지날 수 있는 레인이다", () => {
    expect(passable(row(0, 2, "block", ["block", "empty", "block"]))).toEqual([1]);
    expect(passable(row(0, 2, "barrier", ["barrier", "empty", "barrier"]))).toEqual([0, 1, 2]);
    expect(passable(row(0, 2, "compound", ["block", "block", "barrier"]))).toEqual([2]);
  });
});

describe("코스", () => {
  it("같은 시드는 같은 코스, 다른 시드는 다른 코스", () => {
    expect(take("runnerEndless", 7, 200)).toEqual(take("runnerEndless", 7, 200));
    expect(take("runnerEndless", 7, 200)).not.toEqual(take("runnerEndless", 8, 200));
  });

  it("id 는 0부터 1씩, atS 는 오름차순, z = distanceAt(atS), 첫 줄은 2.0초", () => {
    for (const mode of MODES) {
      const rows = take(mode, 3, 300);
      expect(rows[0].atS).toBeCloseTo(2.0);
      rows.forEach((r, i) => {
        expect(r.id).toBe(i);
        expect(r.z).toBeCloseTo(distanceAt(mode, r.atS));
        if (i > 0) expect(r.atS).toBeGreaterThan(rows[i - 1].atS);
      });
    }
  });

  it("줄 사이 시간은 그 시점의 평소 간격보다 짧지 않다", () => {
    for (const mode of MODES) {
      const rows = take(mode, 11, 300);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i].atS - rows[i - 1].atS).toBeGreaterThanOrEqual(gapAt(mode, rows[i - 1].atS) - 1e-9);
      }
    }
  });

  it("단계별 줄 종류: 1단계 block 만, 2단계 barrier 만, 3단계는 둘이 섞이고, compound 는 4단계에서만 나오고 실제로 나온다", () => {
    for (const mode of MODES) {
      const seen: Record<number, Set<RowKind>> = { 1: new Set(), 2: new Set(), 3: new Set(), 4: new Set() };
      for (let seed = 1; seed <= 20; seed++) {
        for (const r of take(mode, seed, 120)) seen[stageAt(mode, r.atS)].add(r.kind);
      }
      expect([...seen[1]]).toEqual(["block"]);
      expect([...seen[2]]).toEqual(["barrier"]);
      expect([...seen[3]].sort()).toEqual(["barrier", "block"]);
      expect([...seen[4]].sort()).toEqual(["barrier", "block", "compound"]);
    }
  });

  it("compound 는 4단계 줄의 20~35%", () => {
    for (const mode of MODES) {
      let stage4 = 0;
      let compound = 0;
      for (let seed = 1; seed <= 30; seed++) {
        for (const r of take(mode, seed, 300)) {
          if (stageAt(mode, r.atS) !== 4) continue;
          stage4++;
          if (r.kind === "compound") compound++;
        }
      }
      expect(compound / stage4).toBeGreaterThanOrEqual(0.2);
      expect(compound / stage4).toBeLessThanOrEqual(0.35);
    }
  });

  it("공정성: 시드 1~50 × 두 방식 × 600줄에서 위반 없음", () => {
    for (const mode of MODES) {
      for (let seed = 1; seed <= 50; seed++) expect(fairnessViolations(mode, take(mode, seed, 600))).toEqual([]);
    }
  });
});

describe("fairnessViolations 가 실제로 잡는다", () => {
  const ok = row(0, 2, "block", ["block", "empty", "empty"]);

  it("규칙을 지킨 줄들은 위반이 없다", () => {
    expect(fairnessViolations("runnerEndless", [ok, row(1, 4, "barrier", ["empty", "barrier", "empty"])])).toEqual([]);
  });

  it("왼쪽 끝만 열린 줄 다음 평소 간격으로 오른쪽 끝만 열린 줄 → 위반, 간격이 2배면 허용", () => {
    const left = row(0, 2, "block", ["empty", "block", "block"]);
    const near = row(1, 4, "block", ["block", "block", "empty"]);
    const far = row(1, 6, "block", ["block", "block", "empty"]);
    expect(fairnessViolations("runnerEndless", [left, near])).toHaveLength(1);
    expect(fairnessViolations("runnerEndless", [left, far])).toEqual([]);
  });

  it("앞 줄의 지날 수 있는 레인 중 하나라도 닿을 곳이 없으면 위반 (가운데 블록 → 왼쪽 끝만 열림)", () => {
    const split = row(0, 2, "block", ["empty", "block", "empty"]);
    const leftOnly = row(1, 4, "block", ["empty", "block", "block"]);
    expect(fairnessViolations("runnerEndless", [split, leftOnly])).toHaveLength(1);
  });

  it("barrier 줄 1.0초 뒤 compound 줄 → 위반", () => {
    const barrier = row(0, 2, "barrier", ["barrier", "empty", "barrier"]);
    const compound = row(1, 3, "compound", ["barrier", "block", "barrier"]);
    expect(fairnessViolations("runnerEndless", [barrier, compound]).length).toBeGreaterThan(0);
    const later = row(1, 4, "compound", ["barrier", "block", "barrier"]);
    expect(fairnessViolations("runnerEndless", [barrier, later])).toEqual([]);
  });

  it("뒤집어 지나온 장벽 줄 바로 뒤에 또 뒤집기가 필수면 위반 (1.1초 뒤), 2.0초 뒤면 허용", () => {
    const lead = row(0, 2, "block", ["block", "empty", "block"]);
    const compound = row(1, 4, "compound", ["block", "block", "barrier"]);
    const near = row(2, 5.1, "barrier", ["empty", "barrier", "barrier"]);
    const far = row(2, 6, "barrier", ["empty", "barrier", "barrier"]);
    expect(fairnessViolations("runnerEndless", [lead, compound, near])).toHaveLength(1);
    expect(fairnessViolations("runnerEndless", [lead, compound, far])).toEqual([]);
    // 한 칸 옆에 빈 레인이 있으면 가까워도 된다
    const open = row(2, 5.1, "barrier", ["barrier", "empty", "barrier"]);
    expect(fairnessViolations("runnerEndless", [lead, compound, open])).toEqual([]);
  });

  it("줄 모양: 빈 레인 없는 block 줄, 블록이 낀 barrier 줄, 장벽 없는 compound 줄, 앞 줄의 빈 레인을 막지 않은 compound 줄 → 위반", () => {
    expect(fairnessViolations("runnerEndless", [row(0, 2, "block", ["block", "block", "block"])]).length).toBeGreaterThan(0);
    expect(fairnessViolations("runnerEndless", [row(0, 2, "barrier", ["barrier", "block", "empty"])]).length).toBeGreaterThan(0);
    expect(fairnessViolations("runnerEndless", [row(0, 2, "compound", ["block", "block", "block"])]).length).toBeGreaterThan(0);
    const open = row(1, 5, "compound", ["block", "barrier", "barrier"]);
    expect(fairnessViolations("runnerEndless", [ok, open]).length).toBeGreaterThan(0);
  });

  it("1.2초보다 가까운 줄은 방향 전환을 강요하지 않는다 (왼쪽으로 옮긴 직후 오른쪽으로)", () => {
    // 가운데만 열림 → 왼쪽만 열림(왼쪽으로 이동) → 1.1초 뒤 가운데만 열림(오른쪽으로 되돌아와야 함)
    const a = row(0, 200, "block", ["block", "empty", "block"]);
    const b = row(1, 201.1, "block", ["empty", "block", "block"]);
    const c = row(2, 202.2, "block", ["block", "empty", "block"]);
    expect(fairnessViolations("runnerEndless", [a, b, c]).length).toBeGreaterThan(0);
    const cLate = row(2, 202.4, "block", ["block", "empty", "block"]);
    expect(fairnessViolations("runnerEndless", [a, b, cLate])).toEqual([]);
  });

  it("최고 속도에서 보이는 시간이 1.8초보다 짧으면 위반", () => {
    const saved = config.runner.viewDistanceM;
    try {
      (config.runner as { viewDistanceM: number }).viewDistanceM = 30; // 30 / 22 = 1.36초
      expect(fairnessViolations("runnerEndless", [ok]).length).toBeGreaterThan(0);
    } finally {
      (config.runner as { viewDistanceM: number }).viewDistanceM = saved;
    }
  });
});
