"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { getAudioContext } from "@/lib/audio/context";
import { MUTED_STORAGE_KEY } from "@/lib/audio/sfx";
import { BladeGame, type GameEvent, type GameResult } from "@/lib/blade/game";
import { readHandInputs } from "@/lib/blade/hands";
import { KINDS } from "@/lib/blade/kinds";
import { BLADE } from "@/lib/blade/options";
import type { PoseName } from "@/lib/blade/pose";
import { BladeTracker, easePoint, predictHand, type HandBlade } from "@/lib/blade/tracker";
import { frame } from "@/lib/frame";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import { useStatus } from "@/lib/status-store";
import { BladeAudio, safePan, type BladeSfx, type BladeSfxParams } from "./audio";
import { Effects } from "./effects";
import { BladeRenderer, fuseTip } from "./renderer";
import { Result } from "./Result";
import styles from "./finger-blade.module.css";

const HAND_LABEL: Record<Hand, string> = { Left: "왼손", Right: "오른손" };
const POSE_LABEL: Record<PoseName, string> = { point: "가리키기", blade: "손날", fist: "주먹", none: "없음" };

const HINT = {
  start: "검지를 펴고 수박을 빠르게 그어 시작",
  noHand: "손이 안 보여요. 화면 앞으로 손을 들어 주세요",
  gaugeEmpty: "게이지가 다 차면 손날로 한 번에 베어요",
  fist: "주먹은 아무것도 베지 않아요. 폭탄 옆을 지날 때 쓰세요",
  gaugeFull: "손날 준비! 네 손가락을 쭉 펴고 크게 휘두르면 일섬",
} as const;
/** 잠깐 띄우는 안내의 시간 */
const TEMP_HINT_MS = 2500;

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTED_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // 저장소가 막혀 있으면 이번 페이지에서만
  }
}

function viewport() {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** 012 핑거 블레이드: 검지로 과일을 베고, 게이지가 차면 손날로 화면을 한 번에 벤다 */
export default function FingerBlade() {
  const [round, setRound] = useState(1);
  const [muted, setMuted] = useState(readMuted);
  const mutedRef = useRef(muted);

  const toggleMuted = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      mutedRef.current = next;
      writeMuted(next);
      return next;
    });
  }, []);

  const retry = useCallback(() => setRound((r) => r + 1), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "r") retry();
      else if (key === "m") toggleMuted();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [retry, toggleMuted]);

  return <Round key={round} mutedRef={mutedRef} muted={muted} onToggleMuted={toggleMuted} onRetry={retry} />;
}

/** 한 판. 라운드마다 key 로 새로 마운트되어 게임·궤적·효과가 모두 새로 시작한다 */
function Round({
  mutedRef,
  muted,
  onToggleMuted,
  onRetry,
}: {
  mutedRef: React.RefObject<boolean>;
  muted: boolean;
  onToggleMuted: () => void;
  onRetry: () => void;
}) {
  const [result, setResult] = useState<GameResult | null>(null);
  const showDebug = useStatus((s) => s.showDebug);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLParagraphElement>(null);
  const livesRef = useRef<HTMLDivElement>(null);
  const gaugeRef = useRef<HTMLDivElement>(null);
  const gaugeFillRef = useRef<HTMLSpanElement>(null);
  const feverRef = useRef<HTMLDivElement>(null);
  const feverBarRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const debugRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new BladeRenderer(canvas);
    renderer.resize(viewport());
    const game = new BladeGame(viewport());
    const tracker = new BladeTracker();
    const short0 = Math.min(game.view.width, game.view.height);
    const fx = new Effects(short0, game.view.height);
    renderer.warm(game);

    let audio: BladeAudio | null = null;
    const ensureAudio = (): BladeAudio | null => {
      const ctx = getAudioContext();
      if (!ctx) return null;
      if (!audio || audio.context !== ctx) {
        audio?.dispose();
        audio = new BladeAudio(ctx);
      }
      return audio;
    };
    // "카메라 켜기" 클릭에서 이미 잠금 해제됐다. 첫 베기 전에 사슬을 미리 만든다
    ensureAudio();
    const sound = (name: BladeSfx, p?: BladeSfxParams) => {
      if (mutedRef.current) return;
      ensureAudio()?.play(name, p);
    };

    const onResize = () => {
      const vp = viewport();
      renderer.resize(vp);
      game.resize(vp);
      fx.resize(Math.min(vp.width, vp.height), vp.height);
    };
    window.addEventListener("resize", onResize);

    let tempHint: { text: string; until: number } | null = null;
    let fistHinted = false;
    const showTemp = (text: string, now: number) => {
      tempHint = { text, until: now + TEMP_HINT_MS };
    };

    const bump = (el: HTMLElement | null, cls: string) => {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
    };

    let doneTimer: ReturnType<typeof setTimeout> | null = null;

    const handle = (e: GameEvent, now: number) => {
      const W = game.view.width;
      const short = Math.min(W, game.view.height);
      switch (e.type) {
        case "start":
          fx.doFlash(0.25);
          break;
        case "slice": {
          const spec = KINDS[e.kind];
          const n = game.fever ? 26 : e.special ? 16 : 14;
          fx.juice(e.x, e.y, spec.juice, e.angle, n, spec.size * short);
          fx.splat(e.x, e.y, spec.juice, spec.size * short * 0.9);
          if (e.points > 0 && !e.special) fx.popup(e.x, e.y - spec.size * short, `+${e.points}`, game.fever ? "#ffd34d" : "#ffffff");
          if (!e.special) sound("slice", { pitch: spec.pitch, pan: safePan(e.x, W) });
          break;
        }
        case "combo":
          fx.popup(e.x, e.y - short * 0.1, `${e.count} 콤보! +${e.bonus}`, "#ffe066", 1.3);
          sound("combo", { count: e.count });
          bump(scoreRef.current, styles.bump);
          break;
        case "bomb":
          fx.explode(e.x, e.y);
          fx.doFlash(0.85);
          fx.shake(short * 0.03, 0.4);
          sound("bomb", { pan: safePan(e.x, W) });
          break;
        case "defuse":
          sound("defuse", { pan: safePan(e.x, W) });
          break;
        case "miss":
          fx.popup(e.x, game.view.height - short * 0.06, "✕", "#ff4d4d", 1.2);
          sound("miss", { pan: safePan(e.x, W) });
          break;
        case "fever-in":
          fx.doFlash(0.5, "255,210,90");
          sound("fever-in");
          break;
        case "fever-out":
          sound("fever-out");
          break;
        case "special-start":
          fx.doFlash(0.9);
          fx.slash(e.x, e.y, e.angle);
          sound("special-start", { pan: safePan(e.x, W) });
          break;
        case "special":
          fx.popup(W / 2, game.view.height * 0.4, `일섬! +${e.points}`, "#9fe0ff", 1.8);
          fx.shake(short * 0.012, 0.25);
          sound("special", { count: e.count });
          bump(scoreRef.current, styles.bump);
          break;
        case "swish": {
          const x = tracker.hands[e.hand].raw.x;
          const k = Math.min(1, Math.max(0, (e.speed - BLADE.swing.enter) / 2.5));
          sound("swish", { k, pan: safePan(x, W), blade: e.blade });
          break;
        }
        case "gauge-full":
          sound("gauge-full");
          break;
        case "gauge-empty":
          bump(gaugeRef.current, styles.wobble);
          showTemp(HINT.gaugeEmpty, now);
          break;
        case "over":
          sound("over");
          break;
        case "done":
          // 장면은 그대로 두고 결과를 위에 띄운다
          if (doneTimer === null) doneTimer = setTimeout(() => setResult(game.result()), 0);
          break;
      }
    };

    let seenDetect = frame.detectCount;
    let prev = performance.now();
    let shownScore = -1;
    let shownStrikes = -1;
    let shownGauge = -1;
    let shownFever = -1;
    let shownHint = "";
    let shownDebug = "";

    let raf = 0;
    const shown: Record<Hand, { x: number; y: number } | null> = { Left: null, Right: null };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.max(0, (now - prev) / 1000);
      prev = now;

      const vp = viewport();
      const short = Math.min(vp.width, vp.height);
      const fresh = frame.detectCount !== seenDetect;
      if (fresh) {
        seenDetect = frame.detectCount;
        tracker.update(readHandInputs(frame.hands, frame.videoSize, vp), frame.frameTimeS, now, short);
      }
      // 스윙 중인 손은 지금 시각까지 내다본 자리로 그리고 벤다 (인식은 초당 30번이라 그 사이 칼이 멈춰 보이지 않게)
      const view: Record<Hand, HandBlade> = { Left: predictHand(tracker.hands.Left, now, short), Right: predictHand(tracker.hands.Right, now, short) };
      // 그리기용: 커서는 목표 자리로 미끄러지게 (판정은 view 의 선분 그대로)
      const drawn = {} as Record<Hand, HandBlade>;
      for (const h of HANDS) {
        const v = view[h];
        shown[h] = v.visible ? easePoint(shown[h], v.point, dt, BLADE.cursorEaseS) : null;
        drawn[h] = shown[h] ? { ...v, point: shown[h] } : v;
      }
      const visible = HANDS.map((h) => view[h]).filter((h) => h.visible);
      // 인식 사이 프레임: 스윙 중일 때만 늘어난 선분으로 한 번 더 벤다. 시작 소리·느림 로그는 인식 프레임에서만
      const hands: HandBlade[] | null = fresh
        ? visible
        : visible.some((h) => h.swinging)
          ? visible.map((h) => ({ ...h, started: false, move: null }))
          : null;

      const events = game.step(dt, hands);
      for (const e of events) handle(e, now);

      // 심지 불꽃 (일섬 멈춤 중에는 쉰다)
      if (game.freeze <= 0) {
        for (const f of game.fruits) if (f.kind === "bomb" && !f.defused) {
          const tip = fuseTip(f);
          fx.fuse(tip.x, tip.y);
        }
      }
      fx.update(dt);

      const status = useStatus.getState();
      renderer.draw({ game, hands: drawn, fx, showVideo: status.showVideo, debug: status.showDebug, nowMs: now });

      // HUD
      if (game.score !== shownScore && scoreRef.current) {
        scoreRef.current.textContent = game.score.toLocaleString("ko-KR");
        if (game.score > shownScore && shownScore >= 0) bump(scoreRef.current, styles.tick);
        shownScore = game.score;
      }
      if (game.strikes !== shownStrikes && livesRef.current) {
        const marks = livesRef.current.children;
        for (let i = 0; i < marks.length; i++) marks[i].toggleAttribute("data-on", i < game.strikes);
        if (game.strikes > shownStrikes && shownStrikes >= 0) bump(livesRef.current, styles.wobble);
        shownStrikes = game.strikes;
      }
      if (game.gauge !== shownGauge) {
        const ratio = Math.min(1, game.gauge / BLADE.gaugeMax);
        if (gaugeFillRef.current) gaugeFillRef.current.style.transform = `scaleX(${ratio.toFixed(3)})`;
        gaugeRef.current?.toggleAttribute("data-full", game.gaugeFull);
        shownGauge = game.gauge;
      }
      const feverLeft = game.fever ? Math.ceil(game.feverLeft * 20) / 20 : 0;
      if (feverLeft !== shownFever) {
        feverRef.current?.toggleAttribute("data-on", game.fever);
        if (feverBarRef.current) feverBarRef.current.style.transform = `scaleX(${(game.feverLeft / BLADE.fever.durationS).toFixed(3)})`;
        shownFever = feverLeft;
      }

      // 안내 문구
      const anyHand = HANDS.some((h) => tracker.hands[h].visible);
      const fist = HANDS.some((h) => tracker.hands[h].fistOn);
      if (game.phase === "play" && fist && !fistHinted) {
        fistHinted = true;
        showTemp(HINT.fist, now);
      }
      if (tempHint && now > tempHint.until) tempHint = null;
      let hint = "";
      if (game.phase === "ready" || game.phase === "play") {
        if (status.status === "running" && !anyHand) hint = HINT.noHand;
        else if (tempHint) hint = tempHint.text;
        else if (game.phase === "ready") hint = HINT.start;
        else if (game.gaugeFull) hint = HINT.gaugeFull;
      }
      if (hint !== shownHint && hintRef.current) {
        hintRef.current.textContent = hint;
        hintRef.current.toggleAttribute("data-on", hint !== "");
        shownHint = hint;
      }

      // 디버그 (D)
      const dbg = debugRef.current;
      if (dbg && status.showDebug) {
        const lines: string[] = [];
        for (const hand of HANDS) {
          const h = tracker.hands[hand];
          if (!h.visible) {
            lines.push(`${HAND_LABEL[hand]}  없음`);
            continue;
          }
          const curls = h.curls ? `${h.curls.index.toFixed(2)} ${h.curls.middle.toFixed(2)} ${h.curls.ring.toFixed(2)} ${h.curls.pinky.toFixed(2)}` : "-";
          lines.push(
            `${HAND_LABEL[hand]}  ${POSE_LABEL[h.pose]}${h.cutting ? " · 칼날" : ""}  접힘 ${curls}`,
            `      속도 ${h.speed.toFixed(2)} / ${BLADE.swing.enter.toFixed(2)}  ${h.swinging ? "스윙 중" : "-"}${h.jumped ? " · 점프 무시" : ""}`,
          );
        }
        lines.push(
          `게이지 ${game.gauge}/${BLADE.gaugeMax}  연속 ${game.streak}/${BLADE.fever.streak}  X ${game.strikes}/${BLADE.lives}${tracker.duplicate ? "  손 겹침" : ""}`,
          `과일 ${game.fruits.length}  반쪽 ${game.halves.length}  알갱이 ${fx.particles.length}  ${audio ? `소리 ${audio.status.state}·복구 ${audio.status.rebuilds}` : "소리 없음"}`,
          "─ 판정 ─",
          ...(game.log.length > 0 ? game.log : ["판정 기록 없음"]),
        );
        const text = lines.join("\n");
        if (text !== shownDebug) {
          dbg.textContent = text;
          shownDebug = text;
        }
      } else {
        shownDebug = "";
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      if (doneTimer !== null) clearTimeout(doneTimer);
      audio?.dispose();
    };
  }, [mutedRef]);

  return (
    <div className={styles.root}>
      <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label="과일이 튀어 오르는 도마" />

      <div className={styles.hud}>
        <p ref={scoreRef} className={styles.score} aria-label="점수">
          0
        </p>
        <div className={styles.right}>
          <div ref={livesRef} className={styles.lives} aria-label="놓친 수">
            {Array.from({ length: BLADE.lives }, (_, i) => (
              <span key={i} className={styles.life}>
                ✕
              </span>
            ))}
          </div>
          <button type="button" className={styles.mute} onClick={onToggleMuted} aria-pressed={muted}>
            <kbd>M</kbd> {muted ? "소리 꺼짐" : "소리 켜짐"}
          </button>
        </div>
      </div>

      <div ref={feverRef} className={styles.fever} aria-hidden="true">
        <p className={styles.feverText}>FEVER</p>
        <div className={styles.feverTrack}>
          <span ref={feverBarRef} className={styles.feverBar} />
        </div>
      </div>

      <div className={styles.bottom}>
        <div ref={gaugeRef} className={styles.gauge}>
          <div className={styles.gaugeTrack}>
            <span ref={gaugeFillRef} className={styles.gaugeFill} />
          </div>
          <p className={styles.gaugeLabel}>손날 준비</p>
        </div>
        <p ref={hintRef} className={styles.hint} />
      </div>

      {showDebug && <pre ref={debugRef} className={styles.debug} aria-label="판정 디버그" />}

      {result && <Result result={result} onRetry={onRetry} />}
    </div>
  );
}
