import type { Size, Vec2 } from "@/lib/gesture/types";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import { segmentAngle, segmentHitsCircle } from "./geometry";
import { isFruit, KINDS, type FruitKind, type Kind } from "./kinds";
import { BLADE } from "./options";
import { launch, planWave, waveInterval, type Rng } from "./spawn";
import type { Segment } from "./swing";

export type Phase = "ready" | "play" | "over" | "done";

/** 디버그(D) 판정 기록 문구. 화면에 그대로 보이므로 언어별로 둔다 */
const LOG_TEXT = defineText({
  ko: {
    startCut: (hand: Hand, speed: string) => `${hand} 시작 수박 베임 ${speed}`,
    bomb: (hand: Hand) => `${hand} 폭탄!`,
    cut: (hand: Hand, wide: boolean, fruit: string, speed: string) => `${hand} ${wide ? "손날" : "베임"} ${fruit} ${speed}`,
    slow: (hand: Hand, speed: string, enter: number) => `${hand} 느림 ${speed} < ${enter}`,
    notBlade: (hand: Hand) => `${hand} 칼날 아님 (검지만 펴기)`,
    missed: (fruit: string) => `놓침 ${fruit}`,
  },
  en: {
    startCut: (hand: Hand, speed: string) => `${hand} cut start watermelon ${speed}`,
    bomb: (hand: Hand) => `${hand} bomb!`,
    cut: (hand: Hand, wide: boolean, fruit: string, speed: string) => `${hand} ${wide ? "wide cut" : "cut"} ${fruit} ${speed}`,
    slow: (hand: Hand, speed: string, enter: number) => `${hand} slow ${speed} < ${enter}`,
    notBlade: (hand: Hand) => `${hand} not cutting (extend index finger only)`,
    missed: (fruit: string) => `missed ${fruit}`,
  },
});

/** 게임이 손 하나에서 받는 것 (BladeTracker 의 HandBlade 가 그대로 맞는다) */
export interface HandCut {
  hand: Hand;
  /** 칼날 자세 (가리키기·유예) */
  cutting: boolean;
  /** 손날 확정 */
  bladeOn: boolean;
  swinging: boolean;
  started: boolean;
  /** 짧은 변/초 */
  speed: number;
  strokeId: number;
  /** 스윙 중일 때만: 직전 점 → 지금 점 */
  segment: Segment | null;
  /** 스윙과 상관없이 직전 점 → 지금 점 (디버그 "느림" 로그) */
  move?: Segment | null;
}

export interface Fruit {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  /** 보이는 반지름(px) */
  r: number;
  /** 판정원 반지름(px) */
  hitR: number;
  /** 준비 화면의 시작 수박: 중력 없이 둥실거린다 */
  ready: boolean;
  /** 피버 중에 나온 과일: 놓쳐도 세지 않는다 (피버가 끝난 뒤 떨어져도) */
  fever: boolean;
}

export interface Half {
  id: number;
  kind: FruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  r: number;
  /** 과일 자기 좌표계에서 베인 선의 각도 (베인 각도 − 그때 과일 회전) */
  cut: number;
  /** 베인 선의 어느 쪽 반쪽인지. +1 은 법선 (−sin, cos) 쪽 */
  side: 1 | -1;
}

export type GameEvent =
  | { type: "start" }
  | { type: "slice"; kind: FruitKind; x: number; y: number; angle: number; points: number; hand: Hand; wide: boolean }
  | { type: "combo"; count: number; bonus: number; x: number; y: number }
  | { type: "bomb"; x: number; y: number }
  | { type: "miss"; kind: FruitKind; x: number }
  | { type: "fever-in" }
  | { type: "fever-out" }
  | { type: "swish"; hand: Hand; speed: number; blade: boolean }
  | { type: "over" }
  | { type: "done" };

export interface GameResult {
  score: number;
  /** 벤 과일 수 (시작 수박 제외) */
  fruits: number;
  maxCombo: number;
  fevers: number;
}

interface Stroke {
  id: number;
  count: number;
  /** 마지막으로 벤 자리 (콤보 팝업 위치) */
  at: Vec2;
}

const LOG_MAX = 8;
/** 한 step 에 진행할 최대 시간. 탭이 멈췄다 돌아와도 과일이 순간이동하지 않게 */
const MAX_DT = 0.05;

/**
 * 핑거 블레이드 한 판의 규칙. React·캔버스와 무관하다.
 * step(dt, hands): dt 는 벽시계 초, hands 는 새 인식 프레임이 있을 때 넘기고 없으면 null.
 * 인식 사이에도 스윙 중이면 예측으로 늘린 선분을 started: false 로 넘겨 더 일찍 벨 수 있다 (같은 strokeId 라 콤보는 이어진다).
 * 손 판정을 먼저 하고(지금 화면에 보이는 과일 위치 기준) 그다음 물리를 dt 만큼 진행한다.
 */
export class BladeGame {
  phase: Phase = "ready";
  readonly fruits: Fruit[] = [];
  readonly halves: Half[] = [];
  score = 0;
  /** 놓침 + 폭탄 */
  strikes = 0;
  /** 놓침·폭탄 없이 연속으로 벤 수 */
  streak = 0;
  sliced = 0;
  maxCombo = 0;
  fevers = 0;
  /** 플레이 경과(초). 난이도 곡선용 */
  t = 0;
  /** 피버 남은 시간. 0 이면 피버 아님 */
  feverLeft = 0;
  /** 디버그 판정 로그 (최근 8개) */
  readonly log: string[] = [];

  private overLeft = 0;
  private nextWave = 0;
  private pending: { kind: Kind; at: number }[] = [];
  private nextId = 1;
  private readyAge = 0;
  private readonly strokes: Record<Hand, Stroke | null> = { Left: null, Right: null };
  private short: number;
  private viewSize: Size;

  constructor(
    view: Size,
    private readonly rng: Rng = Math.random,
    /** 디버그 판정 기록(log)의 언어 */
    private readonly locale: Locale = DEFAULT_LOCALE,
  ) {
    this.viewSize = { width: view.width, height: view.height };
    this.short = Math.min(view.width, view.height);
    const r = KINDS.watermelon.size * this.short;
    this.fruits.push(this.make("watermelon", { x: view.width / 2, y: view.height / 2, vx: 0, vy: 0, angle: -0.25, spin: 0, r }, true));
  }

  get view(): Size {
    return this.viewSize;
  }

  /**
   * 창 크기·전체 화면이 바뀌면 판 크기를 맞춘다. 떠 있는 과일은 그대로 두고(새 과일부터 새 크기),
   * 준비 화면의 시작 수박만 새 가운데·새 크기로 옮긴다.
   */
  resize(view: Size): void {
    if (!(view.width > 0 && view.height > 0)) return;
    this.viewSize = { width: view.width, height: view.height };
    this.short = Math.min(view.width, view.height);
    for (const f of this.fruits) {
      if (!f.ready) continue;
      f.x = view.width / 2;
      f.y = view.height / 2;
      f.r = KINDS[f.kind].size * this.short;
      f.hitR = KINDS[f.kind].hitR * this.short;
    }
  }

  get fever(): boolean {
    return this.feverLeft > 0;
  }

  result(): GameResult {
    return { score: this.score, fruits: this.sliced, maxCombo: this.maxCombo, fevers: this.fevers };
  }

  step(dt: number, hands: readonly HandCut[] | null): GameEvent[] {
    const ev: GameEvent[] = [];
    dt = Math.min(MAX_DT, Math.max(0, dt));
    if (hands && (this.phase === "ready" || this.phase === "play")) this.handleHands(hands, ev);
    this.advance(dt, ev);
    return ev;
  }

  /** 테스트·디버그용: 원하는 자리에 하나 띄운다 */
  spawnAt(kind: Kind, x: number, y: number, vx = 0, vy = 0): Fruit {
    const f = this.make(kind, { x, y, vx, vy, angle: 0, spin: 0, r: KINDS[kind].size * this.short }, false);
    this.fruits.push(f);
    return f;
  }

  // ── 손 ───────────────────────────────────────────

  private handleHands(hands: readonly HandCut[], ev: GameEvent[]): void {
    for (const hand of HANDS) {
      const h = hands.find((x) => x.hand === hand) ?? null;
      let st = this.strokes[hand];
      if (st && (!h || !h.swinging || h.strokeId !== st.id)) {
        this.finishStroke(st, ev);
        st = this.strokes[hand] = null;
      }
      if (!h) continue;
      if (h.swinging && !st) st = this.strokes[hand] = { id: h.strokeId, count: 0, at: { x: 0, y: 0 } };
      const wide = h.bladeOn && this.fever;
      if (h.started && (h.cutting || wide)) ev.push({ type: "swish", hand, speed: h.speed, blade: wide });
      if (this.phase === "ready" || this.phase === "play") this.cutWith(h, st, ev);
    }
  }

  private cutWith(h: HandCut, st: Stroke | null, ev: GameEvent[]): void {
    if (this.phase === "ready") {
      const f = this.fruits.find((x) => x.ready);
      if (!f) return;
      if (!h.cutting || !h.segment) return this.logMiss(h);
      if (!this.hits(h.segment, f)) return;
      const angle = segmentAngle(h.segment.a, h.segment.b);
      this.slice(f, angle);
      ev.push({ type: "slice", kind: "watermelon", x: f.x, y: f.y, angle, points: 0, hand: h.hand, wide: false });
      ev.push({ type: "start" });
      this.note(LOG_TEXT[this.locale].startCut(h.hand, h.speed.toFixed(2)));
      this.phase = "play";
      this.t = 0;
      this.nextWave = BLADE.spawn.firstWaveS;
      return;
    }

    if (h.bladeOn) {
      // 손날은 피버 중에만 넓은 칼날. 평소 손날은 아무것도 안 벤다
      if (!this.fever) return this.logMiss(h);
      if (!h.swinging || !h.segment || !st) return;
      this.sweep(h, st, h.segment, BLADE.fever.bladeReach * this.short, ev);
      return;
    }

    if (!h.cutting || !h.segment || !st) return this.logMiss(h);
    this.sweep(h, st, h.segment, 0, ev);
  }

  /** 선분이 지나간 과일을 벤다. reach 는 판정원에 더하는 폭(px, 넓은 칼날) */
  private sweep(h: HandCut, st: Stroke, seg: Segment, reach: number, ev: GameEvent[]): void {
    const angle = segmentAngle(seg.a, seg.b);
    const wide = reach > 0;
    for (const f of [...this.fruits]) {
      if (f.ready || !this.hits(seg, f, reach)) continue;
      if (f.kind === "bomb") {
        this.explode(f, ev);
        this.note(LOG_TEXT[this.locale].bomb(h.hand));
        if (this.phase !== "play") return;
        continue;
      }
      this.slice(f, angle);
      const points = this.fever ? BLADE.fever.mul : 1;
      this.score += points;
      this.sliced += 1;
      st.count += 1;
      st.at = { x: f.x, y: f.y };
      ev.push({ type: "slice", kind: f.kind, x: f.x, y: f.y, angle, points, hand: h.hand, wide });
      this.note(LOG_TEXT[this.locale].cut(h.hand, wide, KINDS[f.kind].label[this.locale], h.speed.toFixed(2)));
      this.addStreak(1, ev);
    }
  }

  /** 안 베였는데 과일을 스쳤다면 왜 안 베였는지 남긴다 */
  private logMiss(h: HandCut): void {
    const m = h.move;
    if (!m) return;
    if (!this.fruits.some((f) => this.hits(m, f))) return;
    const t = LOG_TEXT[this.locale];
    if (!h.swinging) this.note(t.slow(h.hand, h.speed.toFixed(2), BLADE.swing.enter));
    else this.note(t.notBlade(h.hand));
  }

  private finishStroke(st: Stroke, ev: GameEvent[]): void {
    this.maxCombo = Math.max(this.maxCombo, st.count);
    if (st.count >= BLADE.comboMin) {
      this.score += st.count;
      ev.push({ type: "combo", count: st.count, bonus: st.count, x: st.at.x, y: st.at.y });
    }
  }

  // ── 점수 · 목숨 · 피버 ───────────────────────────

  private addStreak(n: number, ev: GameEvent[]): void {
    this.streak += n;
    if (!this.fever && this.phase === "play" && this.streak >= BLADE.fever.streak) {
      this.feverLeft = BLADE.fever.durationS;
      this.fevers += 1;
      this.nextWave = 0;
      // 이미 줄 서 있던 폭탄은 버린다 (피버엔 폭탄이 없다)
      this.pending = this.pending.filter((p) => p.kind !== "bomb");
      ev.push({ type: "fever-in" });
    }
  }

  private explode(f: Fruit, ev: GameEvent[]): void {
    this.remove(f);
    ev.push({ type: "bomb", x: f.x, y: f.y });
    this.streak = 0;
    this.strike(ev);
  }

  private strike(ev: GameEvent[]): void {
    this.strikes += 1;
    if (this.strikes < BLADE.lives) return;
    this.phase = "over";
    this.overLeft = BLADE.overDelayS;
    this.pending = [];
    this.feverLeft = 0;
    for (const hand of HANDS) {
      const st = this.strokes[hand];
      if (st) this.finishStroke(st, ev);
      this.strokes[hand] = null;
    }
    ev.push({ type: "over" });
  }

  // ── 시간 · 물리 ──────────────────────────────────

  private advance(dt: number, ev: GameEvent[]): void {
    const H = this.view.height;

    if (this.phase === "ready") {
      this.readyAge += dt;
      for (const f of this.fruits) {
        if (!f.ready) continue;
        f.y = H / 2 + Math.sin(this.readyAge * 2) * 0.015 * this.short;
        f.angle = -0.25 + Math.sin(this.readyAge * 1.3) * 0.08;
      }
    } else if (this.phase === "play") {
      this.t += dt;
      if (this.fever) {
        this.feverLeft -= dt;
        if (this.feverLeft <= 1e-9) {
          this.feverLeft = 0;
          this.streak = 0;
          this.nextWave = BLADE.fever.restS;
          ev.push({ type: "fever-out" });
        }
      }
      this.nextWave -= dt;
      if (this.nextWave <= 0) {
        const fever = this.fever;
        for (const s of planWave(this.t, fever, this.rng)) this.pending.push({ kind: s.kind, at: s.delay });
        this.nextWave = Math.max(0, this.nextWave) + (fever ? BLADE.fever.waveS : waveInterval(this.t));
      }
      const due: Kind[] = [];
      this.pending = this.pending.filter((p) => {
        p.at -= dt;
        if (p.at > 0) return true;
        due.push(p.kind);
        return false;
      });
      for (const kind of due) this.fruits.push(this.make(kind, launch(kind, this.view, this.rng), false));
    } else if (this.phase === "over") {
      this.overLeft -= dt;
      if (this.overLeft <= 1e-9) {
        this.phase = "done";
        ev.push({ type: "done" });
      }
    }

    const g = BLADE.physics.gravity * H;
    for (const f of [...this.fruits]) {
      if (f.ready) continue;
      f.vy += g * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.angle += f.spin * dt;
      if (f.vy <= 0 || f.y - f.r <= H) continue;
      this.remove(f);
      if (this.phase !== "play" || !isFruit(f.kind) || f.fever) continue;
      ev.push({ type: "miss", kind: f.kind, x: f.x });
      this.note(LOG_TEXT[this.locale].missed(KINDS[f.kind].label[this.locale]));
      this.streak = 0;
      this.strike(ev);
    }
    for (let i = this.halves.length - 1; i >= 0; i--) {
      const h = this.halves[i];
      h.vy += g * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.angle += h.spin * dt;
      if (h.vy > 0 && h.y - h.r > H) this.halves.splice(i, 1);
    }
  }

  // ── 도우미 ───────────────────────────────────────

  private make(kind: Kind, b: { x: number; y: number; vx: number; vy: number; angle: number; spin: number; r: number }, ready: boolean): Fruit {
    return {
      id: this.nextId++,
      kind,
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      angle: b.angle,
      spin: b.spin,
      r: b.r,
      hitR: KINDS[kind].hitR * this.short,
      ready,
      fever: this.fever,
    };
  }

  private hits(seg: Segment, f: Fruit, reach = 0): boolean {
    return segmentHitsCircle(seg.a, seg.b, { x: f.x, y: f.y }, f.hitR + reach);
  }

  /** 과일을 두 쪽으로 가른다: 속도를 이어받고, 베인 선에 수직으로 반대로 벌어지며 반대로 돈다 */
  private slice(f: Fruit, angle: number): void {
    this.remove(f);
    if (!isFruit(f.kind)) return;
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const sep = BLADE.physics.split * this.short;
    for (const side of [1, -1] as const) {
      this.halves.push({
        id: this.nextId++,
        kind: f.kind,
        x: f.x + side * nx * f.r * 0.04,
        y: f.y + side * ny * f.r * 0.04,
        vx: f.vx + side * nx * sep,
        vy: f.vy + side * ny * sep,
        angle: f.angle,
        spin: f.spin + side * 1.6,
        r: f.r,
        cut: angle - f.angle,
        side,
      });
    }
  }

  private remove(f: Fruit): void {
    const i = this.fruits.indexOf(f);
    if (i >= 0) this.fruits.splice(i, 1);
  }

  private note(msg: string): void {
    this.log.push(msg);
    if (this.log.length > LOG_MAX) this.log.shift();
  }
}
