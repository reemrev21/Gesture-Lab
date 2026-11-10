import { getAudioContext } from "@/lib/audio/context";
import { frame } from "@/lib/frame";
import type { Hand } from "@/lib/gesture/two-hand";
import { useStatus } from "@/lib/status-store";
import { INPUT } from "@/lib/table-tennis/constants";
import { TableTennisGame, type GameEvent, type PaddleInput } from "@/lib/table-tennis/game";
import { PaddleHandReader, PaddleTracker } from "@/lib/table-tennis/paddle";
import { mulberry32 } from "@/lib/table-tennis/rng";
import { REASON_LABEL, type Player, type PointReason } from "@/lib/table-tennis/rules";
import { classify, SPIN_LABEL, type ShotKind } from "@/lib/table-tennis/shot";
import { panFromX, TTAudio, type TTSfx, type TTSfxParams } from "./audio";
import type { MatchResult } from "./Result";
import { PULL_S, type SceneFx } from "./Scene";
import type { TTSetup } from "./Setup";

/** 타구 직후 속도·회전 띄우는 시간 */
const SHOT_S = 1.2;
/** 점 끝 이유 띄우는 시간 */
const REASON_S = 1.0;
/** 손이 이만큼 안 보이면 안내 */
const HIDDEN_HINT_S = 0.5;
/** 처음 몇 번의 내 서브에만 서브 요령을 띄운다 */
const SERVE_TIPS = 2;
const RETOSS_S = 1.0;

export function shotText(e: { by: Player; kind: ShotKind; kmh: number }): string {
  return `${e.by === "opp" ? "상대 " : ""}${Math.round(e.kmh)} km/h · ${SPIN_LABEL[e.kind]}!`;
}

/** 실점한 쪽 기준 이유. 상대가 실점했으면 "상대 " 를 붙인다 */
export function reasonText(e: { winner: Player; reason: PointReason }): string {
  return `${e.winner === "player" ? "상대 " : ""}${REASON_LABEL[e.reason]}`;
}

export const HAND_LABEL: Record<Hand, string> = { Right: "오른손", Left: "왼손" };

/** 어느 손이든 라켓이 된다 */
export const HAND_HINT = "라켓 쥘 손을 화면에 보여 주세요";

export function scoreText(s: Record<Player, number>): string {
  return `나 ${s.player} : ${s.opp} 상대`;
}

export interface HudEls {
  score: HTMLElement | null;
  serveMe: HTMLElement | null;
  serveOpp: HTMLElement | null;
  shot: HTMLElement | null;
  reason: HTMLElement | null;
  hint: HTMLElement | null;
  debug: HTMLElement | null;
}

/**
 * 한 경기: 손 읽기 → 경기 진행 → 소리 → HUD. Scene 의 useFrame 이 매 프레임 tick 을 부른다.
 * React 밖의 뮤터블 객체라 리렌더 없이 돈다.
 */
export class MatchRunner {
  readonly game: TableTennisGame;
  readonly paddle = new PaddleTracker();
  readonly fx: SceneFx = { pull: 0, pullTo: null };

  private muted = false;
  private paused = false;
  private onOver: ((r: MatchResult) => void) | null = null;
  private overSent = false;

  private readonly reader = new PaddleHandReader();
  private audio: TTAudio | null = null;
  private audioCtx: AudioContext | null = null;
  private seenDetect = frame.detectCount;
  private clock = 0;
  private hiddenFor = 0;
  private shotUntil = -1;
  private reasonUntil = -1;
  private retossUntil = -1;
  private myServes = 0;
  private shotMsg = "";
  private reasonMsg = "";
  private reasonWin = false;

  private shown = { score: "", server: "", shot: "", reason: "", reasonWin: false, hint: "", debug: "" };

  constructor(setup: TTSetup, seed = Math.floor(Math.random() * 2 ** 32)) {
    this.game = new TableTennisGame({ difficulty: setup.difficulty, rng: mulberry32(seed) });
  }

  /** 지금 라켓인 손. 아직 아무 손도 안 보였으면 null */
  get hand(): Hand | null {
    return this.reader.hand;
  }

  setMuted(m: boolean): void {
    this.muted = m;
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  setOnOver(fn: ((r: MatchResult) => void) | null): void {
    this.onOver = fn;
  }

  dispose(): void {
    this.audio?.dispose();
    this.audio = null;
    this.audioCtx = null;
  }

  private sound(name: TTSfx, p?: TTSfxParams): void {
    if (this.muted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    if (!this.audio || this.audioCtx !== ctx) {
      this.audio?.dispose();
      this.audio = new TTAudio(ctx);
      this.audioCtx = ctx;
    }
    this.audio.play(name, p);
  }

  /** 한 그리기 프레임. 공·라켓 그림에 쓸 시간(일시정지면 0)을 돌려준다 */
  tick(dt: number, els: HudEls): number {
    const fresh = frame.detectCount !== this.seenDetect;
    if (fresh) {
      this.seenDetect = frame.detectCount;
      const read = this.reader.read(frame.hands, frame.frameTimeS);
      // 다른 손으로 넘어가면 순간이동한 거리가 스윙으로 잡히지 않게 필터·속도를 새로 잰다
      if (read?.switched) this.paddle.reset();
      this.paddle.update(read?.pt ?? null, frame.frameTimeS, performance.now(), frame.videoSize);
    }
    if (this.paused) {
      this.renderHud(els);
      return 0;
    }
    this.clock += dt;
    this.hiddenFor = this.paddle.visible ? 0 : this.hiddenFor + dt;
    // 타격 당김은 그리기 시간으로 줄인다. 이번 프레임에 친 공은 아래 handle 이 다시 채운다
    if (this.fx.pull > 0) this.fx.pull = Math.max(0, this.fx.pull - dt);

    const p = this.paddle;
    const input: PaddleInput = {
      visible: p.visible,
      pos: p.pos,
      swinging: p.swinging,
      // 스윙 시작은 인식 프레임에서 한 번만
      started: fresh && p.started,
      swing: p.swing,
    };
    for (const e of this.game.step(dt, input)) this.handle(e);
    this.renderHud(els);
    return dt;
  }

  private handle(e: GameEvent): void {
    const g = this.game;
    switch (e.type) {
      case "hit":
        this.sound("paddle", { speed: e.kmh / 3.6, pan: panFromX(e.p.x) });
        this.shown.shot = "";
        this.shotMsg = shotText(e);
        this.shotUntil = this.clock + SHOT_S;
        if (e.by === "player") {
          this.fx.pull = PULL_S;
          this.fx.pullTo = { ...e.p };
        }
        break;
      case "table":
      case "net":
      case "floor":
        this.sound(e.type, { speed: e.speed, pan: panFromX(e.p.x) });
        break;
      case "toss":
        this.myServes++;
        break;
      case "retoss":
        this.retossUntil = this.clock + RETOSS_S;
        break;
      case "let":
        this.reasonMsg = "렛 — 다시 서브";
        this.reasonWin = false;
        this.reasonUntil = this.clock + REASON_S;
        break;
      case "point":
        this.sound(e.winner === "player" ? "point" : "lose");
        this.reasonMsg = reasonText(e);
        this.reasonWin = e.winner === "player";
        this.reasonUntil = this.clock + REASON_S;
        break;
      case "over":
        this.sound("over");
        if (!this.overSent && this.onOver) {
          this.overSent = true;
          const s = g.stats;
          this.onOver({
            winner: e.winner,
            score: { ...g.score.points },
            longestRally: s.longestRally,
            fastestKmh: s.fastestKmh,
            kinds: { ...s.kinds },
          });
        }
        break;
    }
  }

  private hintText(): string {
    const g = this.game;
    if (useStatus.getState().status !== "running") return "";
    if (g.phase === "over") return "";
    if (this.hiddenFor >= HIDDEN_HINT_S) return HAND_HINT;
    if (this.clock < this.retossUntil) return "다시 띄울게요 — 공이 떨어질 때 휘두르세요";
    if (g.phase === "ready") return this.paddle.visible ? "준비!" : HAND_HINT;
    if (g.phase === "toss" && this.myServes <= SERVE_TIPS) return "공이 떨어질 때 휘두르세요";
    if (g.phase === "opp-serve") return "상대 서브";
    return "";
  }

  private renderHud(els: HudEls): void {
    const g = this.game;
    const sh = this.shown;

    const score = scoreText(g.score.points);
    if (score !== sh.score && els.score) {
      els.score.textContent = score;
      sh.score = score;
    }
    const server = g.server();
    if (server !== sh.server) {
      els.serveMe?.toggleAttribute("data-on", server === "player");
      els.serveOpp?.toggleAttribute("data-on", server === "opp");
      sh.server = server;
    }

    const shot = this.clock < this.shotUntil ? this.shotMsg : "";
    if (shot !== sh.shot && els.shot) {
      if (shot) els.shot.textContent = shot;
      els.shot.toggleAttribute("data-on", shot !== "");
      sh.shot = shot;
    }

    const reason = this.clock < this.reasonUntil ? this.reasonMsg : "";
    if ((reason !== sh.reason || this.reasonWin !== sh.reasonWin) && els.reason) {
      if (reason) els.reason.textContent = reason;
      els.reason.toggleAttribute("data-on", reason !== "");
      els.reason.toggleAttribute("data-win", this.reasonWin);
      sh.reason = reason;
      sh.reasonWin = this.reasonWin;
    }

    const hint = this.hintText();
    if (hint !== sh.hint && els.hint) {
      els.hint.textContent = hint;
      els.hint.toggleAttribute("data-on", hint !== "");
      sh.hint = hint;
    }

    if (els.debug && useStatus.getState().showDebug) {
      const text = this.debugText();
      if (text !== sh.debug) {
        els.debug.textContent = text;
        sh.debug = text;
      }
    } else sh.debug = "";
  }

  private debugText(): string {
    const g = this.game;
    const p = this.paddle;
    const o = INPUT.swing;
    const win = g.hitWindow;
    const b = g.ball;
    return [
      `라켓 ${this.hand ? HAND_LABEL[this.hand] : "-"}  ${p.visible ? `x ${p.pos.x.toFixed(2)}  y ${p.pos.y.toFixed(2)}` : "안 보임"}`,
      `스윙 ${(p.swing?.speed ?? 0).toFixed(2)} / ${o.enter.toFixed(2)}  ${p.swinging ? `스윙 중 · ${classify(p.swing, false)} · 세기 ${(p.swing?.speedNorm ?? 0).toFixed(2)}` : "-"}`,
      `단계 ${g.phase}  서브 ${g.server()}  늦춤 ${g.slowFactor.toFixed(2)}`,
      `창 ${win ? `열림 ${(win.t * 1000).toFixed(0)}ms · 가장 가까움 ${win.closest.toFixed(2)}m` : "-"}  판정 ${g.judge ?? "-"}`,
      b ? `공 (${b.p.x.toFixed(2)}, ${b.p.y.toFixed(2)}, ${b.p.z.toFixed(2)})  회전 ${Math.hypot(b.w.x, b.w.y, b.w.z).toFixed(0)} rad/s` : "공 없음",
      `상대 x ${g.opponent.pos.x.toFixed(2)}  y ${g.opponent.pos.y.toFixed(2)}  ${this.audioCtx ? `소리 ${this.audioCtx.state}` : "소리 없음"}`,
      "─ 기록 ─",
      ...(g.log.length > 0 ? g.log : ["기록 없음"]),
    ].join("\n");
  }
}
