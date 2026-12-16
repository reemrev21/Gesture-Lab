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
import { defineText, INTL_LOCALE } from "@/lib/i18n";
import { useLocale, useText } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import { isTouchFirst } from "./device";
import { BladeAudio, safePan, type BladeSfx, type BladeSfxParams } from "./audio";
import { Effects } from "./effects";
import { BladeRenderer, fuseTip } from "./renderer";
import { Result } from "./Result";
import styles from "./finger-blade.module.css";

const TEXT = defineText({
  ko: {
    hint: {
      start: "검지를 펴고 수박을 빠르게 그어 시작",
      noHand: "손이 안 보여요. 화면 앞으로 손을 들어 주세요",
      fist: "주먹은 아무것도 베지 않아요. 폭탄 옆을 지날 때 쓰세요",
      fever: "피버! 손을 쫙 펴고 휘두르면 넓은 칼날로 베어요",
    },
    combo: (count: number, bonus: number) => `${count} 콤보! +${bonus}`,
    canvas: "과일이 튀어 오르는 도마",
    score: "점수",
    lives: "놓친 수",
    soundOff: "소리 꺼짐",
    soundOn: "소리 켜짐",
    debugLabel: "판정 디버그",
    // 디버그 (D)
    hand: { Left: "왼손", Right: "오른손" } satisfies Record<Hand, string>,
    pose: { point: "가리키기", blade: "손날", fist: "주먹", none: "없음" } satisfies Record<PoseName, string>,
    noHandDebug: "없음",
    cutting: " · 칼날",
    curls: "접힘",
    speed: "속도",
    swinging: "스윙 중",
    jumped: " · 점프 무시",
    fever: (s: string) => `피버 ${s}초  `,
    streak: "연속",
    overlap: "  손 겹침",
    counts: (fruits: number, halves: number, particles: number) => `과일 ${fruits}  반쪽 ${halves}  알갱이 ${particles}`,
    audio: (state: string, rebuilds: number) => `소리 ${state}·복구 ${rebuilds}`,
    noAudio: "소리 없음",
    judgeHead: "─ 판정 ─",
    noJudge: "판정 기록 없음",
  },
  en: {
    hint: {
      start: "Point your index finger and swipe the watermelon fast to start",
      noHand: "Can't see your hand. Raise it in front of the screen",
      fist: "A fist cuts nothing. Use it to slip past bombs",
      fever: "Fever! Open your hand and swing for a wide blade",
    },
    combo: (count: number, bonus: number) => `${count} combo! +${bonus}`,
    canvas: "Cutting board with fruit flying up",
    score: "Score",
    lives: "Misses",
    soundOff: "Sound off",
    soundOn: "Sound on",
    debugLabel: "Judgment debug",
    hand: { Left: "Left", Right: "Right" },
    pose: { point: "point", blade: "flat hand", fist: "fist", none: "none" },
    noHandDebug: "none",
    cutting: " · blade",
    curls: "curl",
    speed: "speed",
    swinging: "swinging",
    jumped: " · jump ignored",
    fever: (s: string) => `fever ${s}s  `,
    streak: "streak",
    overlap: "  hands overlap",
    counts: (fruits: number, halves: number, particles: number) => `fruit ${fruits}  halves ${halves}  particles ${particles}`,
    audio: (state: string, rebuilds: number) => `audio ${state}·rebuilt ${rebuilds}`,
    noAudio: "no audio",
    judgeHead: "─ judgments ─",
    noJudge: "No judgments yet",
  },
});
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

/** 012 핑거 블레이드: 검지로 과일을 베고, 피버 중에는 손을 펴 휘두르면 넓은 칼날이 된다 */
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
  const locale = useLocale();
  const t = useText(TEXT);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLParagraphElement>(null);
  const livesRef = useRef<HTMLDivElement>(null);
  const feverRef = useRef<HTMLDivElement>(null);
  const feverBarRef = useRef<HTMLSpanElement>(null);
  const streakRef = useRef<HTMLDivElement>(null);
  const streakFillRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const debugRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // 언어는 페이지가 살아 있는 동안 바뀌지 않는다 (바꾸면 새로 불러온다)
    const t = TEXT[locale];
    const HINT = t.hint;
    const renderer = new BladeRenderer(canvas);
    renderer.resize(viewport());
    const game = new BladeGame(viewport(), undefined, locale);
    const tracker = new BladeTracker();
    const short0 = Math.min(game.view.width, game.view.height);
    const lite = isTouchFirst();
    const fx = new Effects(short0, game.view.height, lite);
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

    const handle = (e: GameEvent) => {
      const W = game.view.width;
      const short = Math.min(W, game.view.height);
      switch (e.type) {
        case "start":
          fx.doFlash(0.25);
          break;
        case "slice": {
          const spec = KINDS[e.kind];
          // 폰은 알갱이를 줄여 피버 중 여러 개를 한꺼번에 베도 프레임이 버티게
          const n = Math.round((game.fever ? 26 : 14) * (lite ? 0.55 : 1));
          fx.juice(e.x, e.y, spec.juice, e.angle, n, spec.size * short);
          fx.splat(e.x, e.y, spec.juice, spec.size * short * 0.9);
          if (e.points > 0) fx.popup(e.x, e.y - spec.size * short, `+${e.points}`, game.fever ? "#ffd34d" : "#ffffff");
          sound("slice", { pitch: spec.pitch, pan: safePan(e.x, W) });
          break;
        }
        case "combo":
          fx.popup(e.x, e.y - short * 0.1, t.combo(e.count, e.bonus), "#ffe066", 1.3);
          sound("combo", { count: e.count });
          bump(scoreRef.current, styles.bump);
          break;
        case "bomb":
          fx.explode(e.x, e.y);
          fx.doFlash(0.85);
          fx.shake(short * 0.03, 0.4);
          sound("bomb", { pan: safePan(e.x, W) });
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
        case "swish": {
          const x = tracker.hands[e.hand].raw.x;
          const k = Math.min(1, Math.max(0, (e.speed - BLADE.swing.enter) / 2.5));
          sound("swish", { k, pan: safePan(x, W), blade: e.blade });
          break;
        }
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
    let shownFever = -1;
    /** 피버까지 막대에 보이는 연속 수. -1 이면 숨김(준비·피버·끝) */
    let shownStreak = -1;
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
      for (const e of events) handle(e);

      // 심지 불꽃
      for (const f of game.fruits) {
        if (f.kind !== "bomb") continue;
        const tip = fuseTip(f);
        fx.fuse(tip.x, tip.y);
      }
      fx.update(dt);

      const status = useStatus.getState();
      renderer.draw({ game, hands: drawn, fx, showVideo: status.showVideo, debug: status.showDebug, nowMs: now });

      // HUD
      if (game.score !== shownScore && scoreRef.current) {
        scoreRef.current.textContent = game.score.toLocaleString(INTL_LOCALE[locale]);
        if (game.score > shownScore && shownScore >= 0) bump(scoreRef.current, styles.tick);
        shownScore = game.score;
      }
      if (game.strikes !== shownStrikes && livesRef.current) {
        const marks = livesRef.current.children;
        for (let i = 0; i < marks.length; i++) marks[i].toggleAttribute("data-on", i < game.strikes);
        if (game.strikes > shownStrikes && shownStrikes >= 0) bump(livesRef.current, styles.wobble);
        shownStrikes = game.strikes;
      }
      const feverLeft = game.fever ? Math.ceil(game.feverLeft * 20) / 20 : 0;
      if (feverLeft !== shownFever) {
        feverRef.current?.toggleAttribute("data-on", game.fever);
        if (feverBarRef.current) feverBarRef.current.style.transform = `scaleX(${(game.feverLeft / BLADE.fever.durationS).toFixed(3)})`;
        shownFever = feverLeft;
      }
      // 피버까지 막대: 플레이 중 피버가 아닐 때만. 피버가 되면 위의 FEVER 막대가 이어받는다
      const streak = game.phase === "play" && !game.fever ? Math.min(game.streak, BLADE.fever.streak) : -1;
      if (streak !== shownStreak) {
        const box = streakRef.current;
        box?.toggleAttribute("data-on", streak >= 0);
        if (streak >= 0) {
          if (streakFillRef.current) streakFillRef.current.style.transform = `scaleX(${(streak / BLADE.fever.streak).toFixed(3)})`;
          box?.toggleAttribute("data-hot", streak >= BLADE.fever.streak * 0.75);
          // 끊기면 흔들고, 오르면 막대가 톡 (몇 개인지는 보여 주지 않는다)
          if (shownStreak > 0 && streak === 0) bump(box, styles.wobble);
          else if (streak > shownStreak && shownStreak >= 0) bump(box, styles.tick);
        }
        shownStreak = streak;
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
        else if (game.fever) hint = HINT.fever;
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
            lines.push(`${t.hand[hand]}  ${t.noHandDebug}`);
            continue;
          }
          const curls = h.curls ? `${h.curls.index.toFixed(2)} ${h.curls.middle.toFixed(2)} ${h.curls.ring.toFixed(2)} ${h.curls.pinky.toFixed(2)}` : "-";
          lines.push(
            `${t.hand[hand]}  ${t.pose[h.pose]}${h.cutting ? t.cutting : ""}  ${t.curls} ${curls}`,
            `      ${t.speed} ${h.speed.toFixed(2)} / ${BLADE.swing.enter.toFixed(2)}  ${h.swinging ? t.swinging : "-"}${h.jumped ? t.jumped : ""}`,
          );
        }
        lines.push(
          `${game.fever ? t.fever(game.feverLeft.toFixed(1)) : ""}${t.streak} ${game.streak}/${BLADE.fever.streak}  X ${game.strikes}/${BLADE.lives}${tracker.duplicate ? t.overlap : ""}`,
          `${t.counts(game.fruits.length, game.halves.length, fx.particles.length)}  ${audio ? t.audio(audio.status.state, audio.status.rebuilds) : t.noAudio}`,
          t.judgeHead,
          ...(game.log.length > 0 ? game.log : [t.noJudge]),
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
  }, [mutedRef, locale]);

  return (
    <div className={styles.root}>
      <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={t.canvas} />

      <div className={styles.hud}>
        <p ref={scoreRef} className={styles.score} aria-label={t.score}>
          0
        </p>
        <div className={styles.right}>
          <div ref={livesRef} className={styles.lives} aria-label={t.lives}>
            {Array.from({ length: BLADE.lives }, (_, i) => (
              <span key={i} className={styles.life}>
                ✕
              </span>
            ))}
          </div>
          <button type="button" className={styles.mute} onClick={onToggleMuted} aria-pressed={muted}>
            <kbd>M</kbd> {muted ? t.soundOff : t.soundOn}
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
        <div ref={streakRef} className={styles.streak} aria-hidden="true">
          <span className={styles.streakLabel}>FEVER</span>
          <div className={styles.streakTrack}>
            <span ref={streakFillRef} className={styles.streakFill} />
          </div>
        </div>
        <p ref={hintRef} className={styles.hint} />
      </div>

      {showDebug && <pre ref={debugRef} className={styles.debug} aria-label={t.debugLabel} />}

      {result && <Result result={result} onRetry={onRetry} />}
    </div>
  );
}
