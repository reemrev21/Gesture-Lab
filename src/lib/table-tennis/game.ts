import { Opponent } from "./ai";
import { HIT, OPP_SERVE_DELAY_S, POINT_PAUSE_S, TT, type Difficulty } from "./constants";
import type { SwingSample } from "./paddle";
import { stepBall, type Ball, type PhysEvent } from "./physics";
import { MatchScore, Referee, type Player, type PointReason, type Verdict } from "./rules";
import { classify, playerShot, type ShotKind } from "./shot";
import { copy, len, v3, type Vec3 } from "./vec";

export type Phase = "ready" | "toss" | "opp-serve" | "rally" | "point" | "over";

/** PaddleTracker 에서 그대로 옮긴 값 */
export interface PaddleInput {
  visible: boolean;
  pos: { x: number; y: number };
  swinging: boolean;
  started: boolean;
  swing: SwingSample | null;
}

export type GameEvent =
  | { type: "hit"; by: Player; kind: ShotKind; kmh: number; p: Vec3 }
  | { type: "table"; p: Vec3; speed: number }
  | { type: "net"; p: Vec3; speed: number }
  | { type: "floor"; p: Vec3; speed: number }
  | { type: "toss" }
  | { type: "retoss" }
  | { type: "let" }
  | { type: "point"; winner: Player; reason: PointReason; score: Record<Player, number> }
  | { type: "over"; winner: Player };

/** D 디버그용 판정 */
export type Judge = "hit" | "late" | "block" | "whiff";

const READY_S = 0.5;
/** 토스 전 라켓 손이 보여야 하는 시간 */
const TOSS_WAIT_S = 0.4;
/** 친 뒤 이만큼 아무 판정이 없으면(구르는 공 등) 친 쪽 실점 */
const STUCK_S = 6;
const L = TT.table.halfL;

const zeroKinds = (): Record<ShotKind, number> => ({ topspin: 0, backspin: 0, drive: 0, sidespin: 0, block: 0 });

export class TableTennisGame {
  phase: Phase = "ready";
  ball: Ball | null = null;
  readonly opponent: Opponent;
  readonly score: MatchScore;
  slowFactor = 1;
  lastShot: { kind: ShotKind; kmh: number } | null = null;
  stats = { longestRally: 0, fastestKmh: 0, kinds: zeroKinds() };
  log: string[] = [];
  /** 늦추기 창: 벽시계 경과, 창이 열린 뒤 라켓–공 최소 거리 */
  hitWindow: { t: number; closest: number } | null = null;
  judge: Judge | null = null;

  private readonly rng: () => number;
  private readonly ref = new Referee();
  private timer = 0;
  private lastHitter: Player = "player";
  /** 마지막 타구 뒤 받는 쪽 바운드를 마쳤나 */
  private receiverBounced = false;
  private rallyHits = 0;
  private sinceHit = 0;
  private overSent = false;

  constructor(opts: { difficulty: Difficulty; rng: () => number; firstServer?: Player }) {
    this.rng = opts.rng;
    this.opponent = new Opponent(opts.difficulty, opts.rng);
    this.score = new MatchScore(opts.firstServer ?? "player");
  }

  server(): Player {
    return this.score.server();
  }

  step(dtWall: number, input: PaddleInput): GameEvent[] {
    const out: GameEvent[] = [];
    if (!(dtWall > 0)) return out;
    switch (this.phase) {
      case "ready":
        this.timer = input.visible ? this.timer + dtWall : 0;
        if (this.timer >= READY_S) this.startPoint();
        break;
      case "toss":
        this.stepToss(dtWall, input, out);
        break;
      case "opp-serve":
        this.timer += dtWall;
        if (this.timer >= OPP_SERVE_DELAY_S) {
          this.ball = this.opponent.serve();
          this.ref.startServe("opp");
          this.onHitDone("opp", this.opponent.lastKind, this.ball, out);
          this.phase = "rally";
        }
        break;
      case "rally":
        this.stepRally(dtWall, input, out);
        break;
      case "point":
        this.freeFlight(dtWall, out);
        this.timer += dtWall;
        if (this.timer >= POINT_PAUSE_S) {
          const winner = this.score.over();
          if (winner) {
            this.phase = "over";
            if (!this.overSent) {
              this.overSent = true;
              out.push({ type: "over", winner });
              this.note(`over ${winner}`);
            }
          } else this.startPoint();
        }
        break;
      case "over":
        this.freeFlight(dtWall, out);
        break;
    }
    return out;
  }

  private startPoint(): void {
    this.ball = null;
    this.timer = 0;
    this.rallyHits = 0;
    this.hitWindow = null;
    this.slowFactor = 1;
    this.phase = this.server() === "player" ? "toss" : "opp-serve";
  }

  // ── 플레이어 서브 ──────────────────────────────────────────

  private stepToss(dt: number, input: PaddleInput, out: GameEvent[]): void {
    if (!this.ball) {
      this.timer = input.visible ? this.timer + dt : 0;
      if (this.timer < TOSS_WAIT_S) return;
      const vy = Math.sqrt(2 * TT.air.g * HIT.tossRise);
      this.ball = { p: v3(input.pos.x, HIT.tossY, HIT.serveZ), v: v3(0, vy, 0), w: v3(0, 0, 0) };
      out.push({ type: "toss" });
      return;
    }
    const b = this.ball;
    // 내려오는 중 범위 안에서 휘두르면 서브. 이미 휘두르던 중이어도 받아 준다
    if (b.v.y < 0 && input.visible && (input.started || input.swinging) && this.reach(input) <= HIT.radius) {
      const kind = classify(input.swing, true);
      const shot = playerShot({ kind, swing: input.swing, at: copy(b.p), incoming: b, serve: true }, this.rng);
      b.v = shot.v;
      b.w = shot.w;
      this.ref.startServe("player");
      this.onHitDone("player", kind, b, out);
      this.phase = "rally";
      return;
    }
    stepBall(b, dt);
    if (b.p.y < TT.table.top - 0.1) {
      this.ball = null;
      this.timer = 0;
      out.push({ type: "retoss" });
      this.note("retoss");
    }
  }

  // ── 랠리 ──────────────────────────────────────────────────

  private reach(input: PaddleInput): number {
    const b = this.ball!;
    return Math.hypot(b.p.x - input.pos.x, b.p.y - input.pos.y);
  }

  private stepRally(dtWall: number, input: PaddleInput, out: GameEvent[]): void {
    const b = this.ball!;

    // 열린 창: 손 표본을 보고, 스윙이면 지금 자리에서 친다
    if (this.hitWindow) {
      if (input.visible) this.hitWindow.closest = Math.min(this.hitWindow.closest, this.reach(input));
      if (input.visible && (input.started || input.swinging) && input.swing) {
        this.playerHit(input, this.hitWindow.t > 0 ? "late" : "hit", out);
        return;
      }
    }

    // 이번 프레임에 열린 창은 남은 프레임 시간을 유예에 넣지 않는다
    const wasOpen = this.hitWindow !== null;
    const physDt = dtWall * this.slowFactor;
    this.opponent.track(b, physDt);
    const n = Math.max(1, Math.ceil(physDt / TT.dt - 1e-9));
    const h = physDt / n;
    for (let i = 0; i < n && this.phase === "rally"; i++) {
      const events = stepBall(b, h);
      if (!this.handleEvents(events, out)) break;
      // 공이 타격면에 다가오면 창을 연다 (한 프레임 안에서 넘어가도 작은 간격마다 본다)
      if (!this.hitWindow && this.windowCanOpen(input)) {
        this.openWindow(input, out);
        break;
      }
    }
    if (this.phase !== "rally") return;

    if (this.hitWindow && wasOpen) {
      this.hitWindow.t += dtWall;
      if (this.hitWindow.t >= HIT.graceS) {
        // 범위 안이었으니 블록
        this.playerHit({ ...input, swing: null }, "block", out);
        return;
      }
    }

    this.sinceHit += dtWall;
    if (this.sinceHit > STUCK_S) this.award({ kind: "point", winner: otherOf(this.lastHitter), loser: this.lastHitter, reason: "out" }, out);
  }

  private windowCanOpen(input: PaddleInput): boolean {
    const b = this.ball!;
    return (
      this.lastHitter === "opp" &&
      this.receiverBounced &&
      b.v.z > 0 &&
      b.p.z >= L - HIT.approach &&
      input.visible &&
      this.reach(input) <= HIT.radius
    );
  }

  private openWindow(input: PaddleInput, out: GameEvent[]): void {
    this.hitWindow = { t: 0, closest: this.reach(input) };
    this.slowFactor = HIT.slow;
    this.note(`window d=${this.hitWindow.closest.toFixed(2)}`);
    // 이미 휘두르던 중이면 바로 맞는다
    if ((input.started || input.swinging) && input.swing) this.playerHit(input, "hit", out);
  }

  private playerHit(input: PaddleInput, judge: Judge, out: GameEvent[]): void {
    const b = this.ball!;
    const kind = classify(input.swing, false);
    const shot = playerShot({ kind, swing: input.swing, at: copy(b.p), incoming: b, serve: false }, this.rng);
    b.v = shot.v;
    b.w = shot.w;
    this.closeWindow();
    this.judge = judge;
    const v = this.ref.onHit("player");
    this.onHitDone("player", kind, b, out);
    if (v) this.award(v, out);
  }

  private closeWindow(): void {
    this.hitWindow = null;
    this.slowFactor = 1;
  }

  /** 물리 이벤트를 처리한다. 상대가 쳐서 궤적이 바뀌면 false (이 간격의 남은 이벤트는 버림) */
  private handleEvents(events: PhysEvent[], out: GameEvent[]): boolean {
    for (const e of events) {
      this.emitPhys(e, out);
      if (e.type === "table" && e.side !== this.lastHitter) this.receiverBounced = true;

      if (e.type === "cross" && e.plane === "opp" && this.lastHitter === "player" && this.receiverBounced) {
        const b = this.ball!;
        b.p = copy(e.p);
        const shot = this.opponent.tryHit(b);
        if (shot) {
          b.v = shot.v;
          b.w = shot.w;
          const v = this.ref.onHit("opp");
          this.onHitDone("opp", shot.kind, b, out);
          if (v) this.award(v, out);
          return false;
        }
        this.note("opp whiff");
      }
      // 창이 열려 있으면 끝선 통과는 판정을 미룬다 (창이 끝나면 블록이라도 친다)
      if (e.type === "cross" && e.plane === "player" && this.hitWindow) continue;
      if (e.type === "cross" && e.plane === "player" && this.lastHitter === "opp" && this.receiverBounced) this.judge = "whiff";

      const v = this.ref.onPhys(e);
      if (v) {
        this.award(v, out);
        return false;
      }
    }
    return true;
  }

  private emitPhys(e: PhysEvent, out: GameEvent[]): void {
    if (e.type === "table" || e.type === "net" || e.type === "floor") out.push({ type: e.type, p: copy(e.p), speed: e.speed });
  }

  private onHitDone(by: Player, kind: ShotKind, b: Ball, out: GameEvent[]): void {
    const kmh = len(b.v) * 3.6;
    this.lastHitter = by;
    this.receiverBounced = false;
    this.sinceHit = 0;
    this.rallyHits += 1;
    this.stats.longestRally = Math.max(this.stats.longestRally, this.rallyHits);
    if (by === "player") {
      this.lastShot = { kind, kmh };
      this.stats.fastestKmh = Math.max(this.stats.fastestKmh, kmh);
      this.stats.kinds[kind] += 1;
    }
    out.push({ type: "hit", by, kind, kmh, p: copy(b.p) });
    this.note(`hit ${by} ${kind} ${kmh.toFixed(0)}km/h`);
  }

  private award(v: Verdict, out: GameEvent[]): void {
    this.closeWindow();
    this.phase = "point";
    this.timer = 0;
    if (v.kind === "let") {
      out.push({ type: "let" });
      this.note("let");
      return;
    }
    this.score.add(v.winner);
    out.push({ type: "point", winner: v.winner, reason: v.reason, score: { ...this.score.points } });
    this.note(`point ${v.winner} (${v.loser} ${v.reason})`);
  }

  /** 점수가 난 뒤 공은 판정 없이 마저 떨어진다 */
  private freeFlight(dt: number, out: GameEvent[]): void {
    if (!this.ball) return;
    for (const e of stepBall(this.ball, dt)) this.emitPhys(e, out);
    if (this.ball.p.y <= TT.ball.r + 1e-6 && Math.abs(this.ball.v.y) < 0.05) this.ball = null;
  }

  private note(s: string): void {
    this.log.push(s);
    if (this.log.length > 8) this.log.shift();
  }
}

const otherOf = (p: Player): Player => (p === "player" ? "opp" : "player");
