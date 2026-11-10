import { config } from "../config";
import type { RunnerMode } from "../rank/types";
import { mulberry32 } from "../table-tennis/rng";
import { LANES, type Cell, type Lane, type Row, type RowKind } from "./types";

/**
 * 속도·간격·단계 곡선과 시드 코스 생성, 공정성 검사. 순수 함수만.
 * tS 는 일시 정지·감속을 뺀 "명목" 플레이 시간이다.
 */

/** 부동소수 누적 오차로 "간격이 딱 기준값"인 줄이 위반으로 잡히지 않게 */
const EPS = 1e-6;

/** 한 종류·한 간격에서 줄 모양을 다시 뽑아 보는 횟수 */
const SHAPE_TRIES = 24;

/** 4단계에서 compound 를 뽑는 비율. 못 놓는 자리(앞 줄 모양 탓)가 있어 실제 비율은 이보다 조금 낮다 */
const COMPOUND_RATE = 0.34;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** m/s */
export function speedAt(mode: RunnerMode, tS: number): number {
  const t = Math.max(0, tS);
  if (mode === "runner30") {
    const { durationS, speed } = config.runner.challenge;
    return speed.from + (speed.to - speed.from) * clamp01(t / durationS);
  }
  const { speed } = config.runner.endless;
  return Math.min(speed.max, speed.from + speed.perS * t);
}

/** 다음 줄까지의 초 */
export function gapAt(mode: RunnerMode, tS: number): number {
  const t = Math.max(0, tS);
  if (mode === "runner30") {
    const { durationS, gapS } = config.runner.challenge;
    return gapS.from + (gapS.to - gapS.from) * clamp01(t / durationS);
  }
  const { gapS } = config.runner.endless;
  return gapS.from + (gapS.to - gapS.from) * clamp01(t / gapS.floorAtS);
}

export function stageAt(mode: RunnerMode, tS: number): 1 | 2 | 3 | 4 {
  const stageS = mode === "runner30" ? config.runner.challenge.stageS : config.runner.endless.stageS;
  return Math.min(4, 1 + Math.floor(Math.max(0, tS) / stageS)) as 1 | 2 | 3 | 4;
}

/** speedAt 의 적분(닫힌 식). 직선으로 오르는 구간 + 상한에 머무는 구간 */
export function distanceAt(mode: RunnerMode, tS: number): number {
  const t = Math.max(0, tS);
  let from: number;
  let perS: number;
  let rampS: number;
  if (mode === "runner30") {
    const { durationS, speed } = config.runner.challenge;
    from = speed.from;
    perS = (speed.to - speed.from) / durationS;
    rampS = durationS;
  } else {
    const { speed } = config.runner.endless;
    from = speed.from;
    perS = speed.perS;
    rampS = (speed.max - speed.from) / speed.perS;
  }
  const ramp = Math.min(t, rampS);
  const top = from + perS * rampS;
  return from * ramp + (perS * ramp * ramp) / 2 + top * Math.max(0, t - rampS);
}

/** 그 방식에서 나올 수 있는 최고 속도 */
function topSpeed(mode: RunnerMode): number {
  return mode === "runner30" ? config.runner.challenge.speed.to : config.runner.endless.speed.max;
}

/** 지날 수 있는 레인 = 빈 레인 + 장벽 레인(열면 지나므로) */
export function passable(row: Row): Lane[] {
  return LANES.filter((lane) => row.cells[lane] !== "block");
}

const count = (cells: readonly Cell[], cell: Cell) => cells.filter((c) => c === cell).length;

/** 줄 모양이 종류별 정의에 맞는가 (규칙 1) */
function shapeViolations(prev: Row | null, row: Row): string[] {
  const out: string[] = [];
  const empties = count(row.cells, "empty");
  const blocks = count(row.cells, "block");
  const barriers = count(row.cells, "barrier");
  const where = `줄 ${row.id}(${row.kind})`;

  if (passable(row).length === 0) out.push(`${where}: 지날 수 있는 레인이 없다`);
  if (row.kind === "block") {
    if (barriers > 0 || blocks < 1 || blocks > 2 || empties < 1) out.push(`${where}: 블록 1~2개와 빈 레인이어야 한다`);
  } else if (row.kind === "barrier") {
    if (blocks > 0 || barriers < 1 || barriers > 2 || empties < 1) out.push(`${where}: 장벽 1~2개와 빈 레인이어야 한다`);
  } else {
    if (empties > 0 || barriers < 1) out.push(`${where}: 빈 레인이 없고 장벽이 하나 이상이어야 한다`);
    if (prev && LANES.some((lane) => prev.cells[lane] === "empty" && row.cells[lane] !== "block")) {
      out.push(`${where}: 직전 줄의 빈 레인 자리가 블록이 아니다`);
    }
  }
  return out;
}

/** 줄 하나를 앞의 두 줄에 비춰 본 위반 (규칙 1~4). 생성기와 검사기가 같이 쓴다 */
function rowViolations(mode: RunnerMode, prev2: Row | null, prev: Row | null, row: Row): string[] {
  const out = shapeViolations(prev, row);
  if (!prev) return out;

  const { fair } = config.runner;
  const gap = row.atS - prev.atS;
  const from = passable(prev);
  const to = passable(row);
  const where = `줄 ${prev.id}→${row.id}`;

  // 규칙 2: 앞 줄의 어느 레인에서든 한 칸 안에 닿을 곳이 있어야 한다. 간격이 넉넉하면 면제
  if (gap + EPS < fair.doubleMoveGapFactor * gapAt(mode, prev.atS)) {
    for (const a of from) {
      if (!to.some((b) => Math.abs(a - b) <= 1)) out.push(`${where}: 레인 ${a} 에서 한 칸 안에 닿을 곳이 없다`);
    }
  }

  // 규칙 3: 가까운 줄은 방금 옮긴 방향과 반대로 옮기라고 요구하지 않는다
  if (prev2 && gap + EPS < fair.reverseGapS) {
    for (const a of passable(prev2)) {
      const nearest = Math.min(...from.map((b) => Math.abs(b - a)));
      for (const b of from) {
        const d = Math.sign(b - a);
        if (Math.abs(b - a) !== nearest || d === 0) continue;
        const kept = to.some((c) => Math.abs(c - b) <= 1 && (c === b || Math.sign(c - b) === d));
        if (!kept) out.push(`${where}: 레인 ${a}→${b} 로 옮긴 직후(${gap.toFixed(2)}초) 반대 방향 이동이 필요하다`);
      }
    }
  }

  // 규칙 4: 뒤집기가 필수인 줄 앞에는 손바닥을 원위치로 돌릴 시간이 있다.
  // 직전 줄과 flipGapS 이상 떨어지면 장벽이 있는 더 앞 줄과도 그만큼 떨어진다
  if (row.kind === "compound" && gap + EPS < fair.flipGapS) {
    out.push(`${where}: compound 줄이 앞 줄과 ${gap.toFixed(2)}초밖에 안 떨어져 있다`);
  }
  // 규칙 4-2: 앞 줄의 장벽을 뒤집어 지나온 레인에서 한 칸 안에 빈 레인이 없으면 또 뒤집어야 한다.
  // 그 사이에도 손바닥을 원위치로 돌릴 시간이 있어야 한다
  if (gap + EPS < fair.flipGapS) {
    const forced = LANES.filter(
      (a) => prev.cells[a] === "barrier" && !LANES.some((b) => Math.abs(a - b) <= 1 && row.cells[b] === "empty"),
    );
    if (forced.length > 0) {
      out.push(`${where}: 레인 ${forced.join("·")} 의 장벽을 뒤집어 지난 직후(${gap.toFixed(2)}초) 또 뒤집어야 한다`);
    }
  }
  return out;
}

/** 공정성 규칙(명세 5절) 위반 설명. 없으면 [] */
export function fairnessViolations(mode: RunnerMode, rows: Row[]): string[] {
  const out: string[] = [];
  const { viewDistanceM, fair } = config.runner;
  // 규칙 5: 최고 속도에서도 줄이 충분히 오래 보인다
  const visibleS = viewDistanceM / topSpeed(mode);
  if (visibleS + EPS < fair.minVisibleS) out.push(`최고 속도에서 줄이 ${visibleS.toFixed(2)}초만 보인다`);

  rows.forEach((row, i) => {
    out.push(...rowViolations(mode, rows[i - 2] ?? null, rows[i - 1] ?? null, row));
  });
  return out;
}

function shuffled(rng: () => number): Lane[] {
  const lanes = [...LANES];
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  return lanes;
}

/** 종류에 맞는 줄 모양 하나. compound 를 놓을 수 없으면 null */
function drawCells(kind: RowKind, prev: Row | null, rng: () => number): [Cell, Cell, Cell] | null {
  if (kind !== "compound") {
    const cells: [Cell, Cell, Cell] = ["empty", "empty", "empty"];
    const n = rng() < 0.5 ? 1 : 2;
    for (const lane of shuffled(rng).slice(0, n)) cells[lane] = kind;
    return cells;
  }
  // 직전 줄의 빈 레인은 블록으로 막고, 나머지는 장벽이나 블록(장벽 하나 이상)
  const free = LANES.filter((lane) => prev?.cells[lane] !== "empty");
  if (free.length === 0) return null;
  const cells: [Cell, Cell, Cell] = ["block", "block", "block"];
  const order = shuffled(rng).filter((lane) => free.includes(lane));
  order.forEach((lane, i) => {
    if (i === 0 || rng() < 0.5) cells[lane] = "barrier";
  });
  return cells;
}

/** 그 단계에서 낼 수 있는 종류. 맨 앞이 이번에 뽑힌 종류고, 못 놓으면 뒤의 것으로 바꾼다 */
function kindsFor(stage: 1 | 2 | 3 | 4, u: number): RowKind[] {
  if (stage === 1) return ["block"];
  if (stage === 2) return ["barrier"];
  if (stage === 3) return u < 0.5 ? ["block", "barrier"] : ["barrier", "block"];
  if (u < COMPOUND_RATE) return ["compound", "block", "barrier"];
  return (u - COMPOUND_RATE) / (1 - COMPOUND_RATE) < 0.5 ? ["block", "barrier"] : ["barrier", "block"];
}

/**
 * 끝없는 코스. 줄은 atS 오름차순으로 나오고, 같은 시드는 같은 코스다.
 * 규칙을 못 맞추는 모양은 버리고 다시 뽑는다. 끝내 못 맞추면 간격을 늘린다(넉넉한 간격은 항상 허용).
 */
export function createCourse(mode: RunnerMode, seed: number): { next(): Row } {
  const rng = mulberry32(seed);
  const { fair } = config.runner;
  let prev2: Row | null = null;
  let prev: Row | null = null;

  function build(): Row {
    const id = prev ? prev.id + 1 : 0;
    const base = prev ? prev.atS : 0;
    const gap = gapAt(mode, base);
    const u = rng();
    // 평소 간격에서 먼저 찾고, 안 되면 2칸 이동·방향 전환이 허용되는 간격으로 늘린다
    const gaps = [gap, Math.max(fair.doubleMoveGapFactor * gap, fair.reverseGapS)];
    for (const g of gaps) {
      for (const kind of kindsFor(stageAt(mode, base + g), u)) {
        // compound 앞에는 손바닥을 원위치로 돌릴 시간을 둔다 (첫 줄은 1단계라 compound 가 아니다)
        const atS = base + (kind === "compound" ? Math.max(g, fair.flipGapS) : g);
        for (let i = 0; i < SHAPE_TRIES; i++) {
          const cells = drawCells(kind, prev, rng);
          if (!cells) break;
          const row: Row = { id, atS, z: distanceAt(mode, atS), kind, cells };
          if (rowViolations(mode, prev2, prev, row).length === 0) return row;
        }
      }
    }
    // 여기까지 오는 일은 없어야 하지만, 끝없이 도는 대신 넉넉한 간격의 가장 쉬운 줄을 낸다
    const atS = base + gaps[1];
    const kind: RowKind = stageAt(mode, atS) === 2 ? "barrier" : "block";
    return { id, atS, z: distanceAt(mode, atS), kind, cells: [kind, "empty", "empty"] };
  }

  return {
    next() {
      const row = build();
      prev2 = prev;
      prev = row;
      return row;
    },
  };
}
