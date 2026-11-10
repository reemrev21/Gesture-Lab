import { config } from "../config";
import type { RunnerMode } from "../rank/types";
import { createCourse, distanceAt, speedAt } from "./course";
import type { Lane, Row } from "./types";

/**
 * 한 판의 상태 진행: 레인 이동, 장벽 열기(내려치기), 줄 도착 판정, 점수·콤보, 방식별 충돌 규칙.
 * React·시계·손짓과 무관하다. 바깥(루프)이 흐른 시간과 그 프레임의 동작을 넣어 준다.
 */

export type RunnerAction = { type: "move"; dir: -1 | 1 } | { type: "open" };

export type RunnerEvent =
  | { type: "moved"; lane: Lane }
  | { type: "bumped"; dir: -1 | 1 }
  | { type: "opened"; rowId: number }
  | { type: "evaded"; via: "dodge" | "open"; combo: number }
  | { type: "multUp"; mult: number }
  | { type: "crashed" }
  | { type: "newRecord" }
  | { type: "finished" };

export interface LiveRow extends Row {
  /** 내려치기로 이 줄의 장벽이 열렸는가 */
  opened: boolean;
}

export interface RunnerResult {
  mode: RunnerMode;
  /** 대표 기록: runner30 은 점수, runnerEndless 는 거리(m). 정수 */
  value: number;
  /** runner30 은 최종 점수, runnerEndless 는 콤보 보너스 점수. 정수 */
  score: number;
  /** 달린 거리(m). 정수(내림) */
  distanceM: number;
  maxCombo: number;
  tally: { dodged: number; opened: number; crashed: number };
  /** 저장된 최고가 있었고 그것을 넘었다 */
  newRecord: boolean;
  /** 저장된 최고가 없었고 value > 0 */
  firstRecord: boolean;
}

/** 이보다 짧은 시간은 0 으로 본다 (타이머가 부동소수 오차로 끝나지 않는 것을 막는다) */
const TINY = 1e-9;
/** 거리를 정수로 내릴 때 405 가 404.999… 로 떨어지지 않게 */
const FLOOR_EPS = 1e-6;
const LAST_LANE = 2;

export class RunnerGame {
  readonly mode: RunnerMode;
  private readonly best: number | null;
  private readonly course: { next(): Row };
  private readonly queue: LiveRow[] = [];

  private _timeS = 0;
  private _distanceM = 0;
  private _lane: Lane = 1;
  /** 미끄러지기 시작한 자리와 남은 시간 */
  private slideFrom = 1;
  private slideLeftS = 0;
  private _combo = 0;
  private maxCombo = 0;
  private evadeScore = 0;
  private penaltyTotal = 0;
  private slowLeftS = 0;
  private invulnLeftS = 0;
  private _over = false;
  private recordAnnounced = false;
  private readonly tally = { dodged: 0, opened: 0, crashed: 0 };

  constructor(mode: RunnerMode, seed: number, best: number | null, course?: { next(): Row }) {
    this.mode = mode;
    this.best = best;
    this.course = course ?? createCourse(mode, seed);
    this.fill();
  }

  get timeS(): number {
    return this._timeS;
  }
  get distanceM(): number {
    return this._distanceM;
  }
  get speed(): number {
    return speedAt(this.mode, this._timeS) * (this.slowLeftS > 0 ? config.runner.crash.slowFactor : 1);
  }
  /** 판정용 레인. 쳐내기 확정 즉시 목적지 */
  get lane(): Lane {
    return this._lane;
  }
  /** 그리기용 0~2 실수. laneSlideS 동안 lane 으로 미끄러진다 */
  get laneX(): number {
    const left = this.slideLeftS / config.runner.laneSlideS;
    return this._lane + (this.slideFrom - this._lane) * left;
  }
  get combo(): number {
    return this._combo;
  }
  get mult(): number {
    return multFor(this._combo);
  }
  /** runner30: 회피 점수 + 거리 점수 − 감점. runnerEndless: 회피(보너스) 점수 */
  get score(): number {
    if (this.mode === "runnerEndless") return this.evadeScore;
    return this.evadeScore + config.runner.score.perMeter * this._distanceM - this.penaltyTotal;
  }
  get invulnerable(): boolean {
    return this.invulnLeftS > 0;
  }
  get over(): boolean {
    return this._over;
  }
  /** 아직 지나지 않은 줄 중 viewDistanceM 안의 것, 가까운 순 */
  get rows(): readonly LiveRow[] {
    const limit = this._distanceM + config.runner.viewDistanceM;
    return this.queue.filter((row) => row.z <= limit);
  }
  /** runner30 만. 무한 러닝은 null */
  get remainingS(): number | null {
    if (this.mode !== "runner30") return null;
    return Math.max(0, config.runner.challenge.durationS - this._timeS);
  }

  /** 동작을 먼저 적용하고 dtS 만큼 달린다. 그 사이 지난 줄은 가까운 것부터 차례로 판정한다 */
  step(dtS: number, actions: readonly RunnerAction[]): RunnerEvent[] {
    if (this._over) return [];
    const events: RunnerEvent[] = [];
    for (const action of actions) {
      if (action.type === "move") this.move(action.dir, events);
      else this.open(events);
    }
    const dt = Math.max(0, dtS);
    this.advance(dt, events);
    this.slideLeftS = Math.max(0, this.slideLeftS - dt);
    return events;
  }

  result(): RunnerResult {
    const value = this.value();
    return {
      mode: this.mode,
      value,
      score: Math.round(this.score),
      distanceM: Math.floor(this._distanceM + FLOOR_EPS),
      maxCombo: this.maxCombo,
      tally: { ...this.tally },
      newRecord: this.best !== null && value > this.best,
      firstRecord: this.best === null && value > 0,
    };
  }

  private value(): number {
    return this.mode === "runner30" ? Math.round(this.score) : Math.floor(this._distanceM + FLOOR_EPS);
  }

  private move(dir: -1 | 1, events: RunnerEvent[]): void {
    const target = this._lane + dir;
    if (target < 0 || target > LAST_LANE) {
      events.push({ type: "bumped", dir });
      return;
    }
    this.slideFrom = this.laneX;
    this.slideLeftS = config.runner.laneSlideS;
    this._lane = target as Lane;
    events.push({ type: "moved", lane: this._lane });
  }

  /** 보이는 줄 중 가장 가까운 "닫힌 장벽이 있는 줄"을 연다. 없으면 아무 일도 없다 */
  private open(events: RunnerEvent[]): void {
    const row = this.rows.find((r) => !r.opened && r.cells.includes("barrier"));
    if (!row) return;
    row.opened = true;
    events.push({ type: "opened", rowId: row.id });
  }

  /** 보이는 거리 너머 한 줄까지 미리 받아 둔다 (큐는 비지 않는다) */
  private fill(): void {
    const limit = this._distanceM + config.runner.viewDistanceM;
    while (this.queue.length === 0 || this.queue[this.queue.length - 1].z <= limit) {
      this.queue.push({ ...this.course.next(), opened: false });
    }
  }

  /**
   * 감속·무적이 끝나는 때, 제한 시간, 다음 줄 도착에서 구간을 끊어 가며 달린다.
   * 구간 안의 거리는 distanceAt(닫힌 식) 차이 × 감속 배율이라 dt 가 커도 줄을 건너뛰지 않는다.
   */
  private advance(dtS: number, events: RunnerEvent[]): void {
    const { crash, challenge } = config.runner;
    let remaining = dtS;
    while (remaining > TINY && !this._over) {
      this.fill();
      let seg = remaining;
      if (this.slowLeftS > 0) seg = Math.min(seg, this.slowLeftS);
      if (this.invulnLeftS > 0) seg = Math.min(seg, this.invulnLeftS);
      if (this.mode === "runner30") seg = Math.min(seg, Math.max(0, challenge.durationS - this._timeS));

      const factor = this.slowLeftS > 0 ? crash.slowFactor : 1;
      const from = distanceAt(this.mode, this._timeS);
      const reach = (tau: number) => this._distanceM + factor * (distanceAt(this.mode, this._timeS + tau) - from);

      const next = this.queue[0];
      const hit = next.z <= reach(seg);
      if (hit) {
        // 줄에 닿는 시각을 이분법으로 찾는다 (거리는 시간에 대해 단조 증가)
        let lo = 0;
        let hi = seg;
        for (let i = 0; i < 48; i++) {
          const mid = (lo + hi) / 2;
          if (reach(mid) >= next.z) hi = mid;
          else lo = mid;
        }
        seg = hi;
      }
      this._distanceM = hit ? Math.max(this._distanceM, next.z) : reach(seg);
      this._timeS += seg;
      remaining -= seg;
      this.slowLeftS = tick(this.slowLeftS, seg);
      this.invulnLeftS = tick(this.invulnLeftS, seg);

      this.checkRecord(events);
      if (hit) {
        this.queue.shift();
        this.judge(next, events);
        this.checkRecord(events);
      }
      if (!this._over && this.mode === "runner30" && this._timeS >= challenge.durationS - TINY) {
        this._timeS = challenge.durationS;
        this._over = true;
        events.push({ type: "finished" });
      }
    }
  }

  private judge(row: LiveRow, events: RunnerEvent[]): void {
    // 무적 중 지나간 줄은 회피로도 충돌로도 세지 않는다
    if (this.invulnLeftS > 0) return;
    const cell = row.cells[this._lane];
    if (cell === "empty") this.evade("dodge", events);
    else if (cell === "barrier" && row.opened) this.evade("open", events);
    else this.crash(events);
  }

  private evade(via: "dodge" | "open", events: RunnerEvent[]): void {
    const before = this.mult;
    this._combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this._combo);
    if (via === "dodge") this.tally.dodged += 1;
    else this.tally.opened += 1;
    // 콤보를 올린 뒤의 배율로 준다
    this.evadeScore += config.runner.score.perEvade * this.mult;
    events.push({ type: "evaded", via, combo: this._combo });
    if (this.mult > before) events.push({ type: "multUp", mult: this.mult });
  }

  private crash(events: RunnerEvent[]): void {
    const { crash } = config.runner;
    this.tally.crashed += 1;
    this._combo = 0;
    events.push({ type: "crashed" });
    if (this.mode === "runnerEndless") {
      this._over = true;
      events.push({ type: "finished" });
      return;
    }
    // 0 아래로 내려가지 않게 그 시점 점수까지만 뺀다
    this.penaltyTotal += Math.min(crash.penalty, Math.max(0, this.score));
    this.slowLeftS = crash.slowS;
    this.invulnLeftS = crash.invulnS;
  }

  /** 저장된 최고를 처음 넘는 순간 한 번만 */
  private checkRecord(events: RunnerEvent[]): void {
    if (this.best === null || this.recordAnnounced) return;
    if (this.value() <= this.best) return;
    this.recordAnnounced = true;
    events.push({ type: "newRecord" });
  }
}

function multFor(combo: number): number {
  const { comboStep, multStep, multMax } = config.runner.score;
  return Math.min(multMax, 1 + multStep * Math.floor(combo / comboStep));
}

function tick(leftS: number, dtS: number): number {
  const left = leftS - dtS;
  return left > TINY ? left : 0;
}
