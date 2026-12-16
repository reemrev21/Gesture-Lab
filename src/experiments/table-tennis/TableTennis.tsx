"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { MUTED_STORAGE_KEY } from "@/lib/audio/sfx";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import type { Difficulty } from "@/lib/table-tennis/constants";
import { Result, type MatchResult } from "./Result";
import { MatchRunner, scoreText } from "./runner";
import { Scene } from "./Scene";
import { Setup, type TTSetup } from "./Setup";
import styles from "./table-tennis.module.css";

const TEXT = defineText({
  ko: {
    serveMe: "내 서브",
    score: "점수",
    serveOpp: "상대 서브",
    muted: "소리 꺼짐",
    unmuted: "소리 켜짐",
    paused: "일시정지 · P 로 계속",
    debug: "판정 디버그",
  },
  en: {
    serveMe: "Your serve",
    score: "Score",
    serveOpp: "Opponent's serve",
    muted: "Sound off",
    unmuted: "Sound on",
    paused: "Paused · press P to resume",
    debug: "Hit debug",
  },
});

const SETUP_KEY = "gesture-lab:table-tennis:setup";
const DEFAULT_SETUP: TTSetup = { difficulty: "normal" };
const DIFFS: Difficulty[] = ["easy", "normal", "hard"];

function readSetup(): TTSetup {
  try {
    const raw = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null") as Partial<TTSetup> | null;
    return {
      difficulty: raw?.difficulty && DIFFS.includes(raw.difficulty) ? raw.difficulty : DEFAULT_SETUP.difficulty,
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

function writeSetup(s: TTSetup): void {
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(s));
  } catch {
    // 저장소가 막혀 있으면 이번 페이지에서만
  }
}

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

/** 015 제스처 탁구: 손을 라켓처럼 휘둘러 컴퓨터와 11점 경기 */
export default function TableTennis() {
  const [defaults, setDefaults] = useState(readSetup);
  const [setup, setSetup] = useState<TTSetup | null>(null);
  const [round, setRound] = useState(1);
  const [muted, setMuted] = useState(readMuted);
  const [paused, setPaused] = useState(false);

  const toggleMuted = useCallback(() => {
    setMuted((m) => {
      writeMuted(!m);
      return !m;
    });
  }, []);

  const start = useCallback((s: TTSetup) => {
    writeSetup(s);
    setDefaults(s);
    setSetup(s);
    setPaused(false);
    setRound((r) => r + 1);
  }, []);

  const retry = useCallback(() => {
    setPaused(false);
    setRound((r) => r + 1);
  }, []);

  const change = useCallback(() => {
    setPaused(false);
    setSetup(null);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "m") toggleMuted();
      else if (!setup) return;
      else if (key === "r") retry();
      else if (key === "p" || key === "escape") setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setup, retry, toggleMuted]);

  if (!setup) {
    return (
      <div className={styles.root}>
        <Setup initial={defaults} onStart={start} />
      </div>
    );
  }
  return (
    <Match key={round} setup={setup} muted={muted} paused={paused} onToggleMuted={toggleMuted} onRetry={retry} onChange={change} />
  );
}

/** 한 경기. 경기마다 key 로 새로 마운트되어 점수·공·상대가 모두 새로 시작한다 */
function Match({
  setup,
  muted,
  paused,
  onToggleMuted,
  onRetry,
  onChange,
}: {
  setup: TTSetup;
  muted: boolean;
  paused: boolean;
  onToggleMuted: () => void;
  onRetry: () => void;
  onChange: () => void;
}) {
  const locale = useLocale();
  const t = TEXT[locale];
  const [runner] = useState(() => new MatchRunner(setup, undefined, locale));
  const [result, setResult] = useState<MatchResult | null>(null);
  const showDebug = useStatus((s) => s.showDebug);

  const scoreRef = useRef<HTMLParagraphElement>(null);
  const serveMeRef = useRef<HTMLSpanElement>(null);
  const serveOppRef = useRef<HTMLSpanElement>(null);
  const shotRef = useRef<HTMLParagraphElement>(null);
  const reasonRef = useRef<HTMLParagraphElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const debugRef = useRef<HTMLPreElement>(null);

  useEffect(() => runner.setMuted(muted), [runner, muted]);
  useEffect(() => runner.setPaused(paused || result !== null), [runner, paused, result]);
  useEffect(() => {
    runner.setOnOver(setResult);
    return () => {
      runner.setOnOver(null);
      runner.dispose();
    };
  }, [runner]);

  const tick = useCallback(
    (dt: number) =>
      runner.tick(dt, {
        score: scoreRef.current,
        serveMe: serveMeRef.current,
        serveOpp: serveOppRef.current,
        shot: shotRef.current,
        reason: reasonRef.current,
        hint: hintRef.current,
        debug: debugRef.current,
      }),
    [runner],
  );

  return (
    <div className={styles.root}>
      <Scene game={runner.game} paddle={runner.paddle} getHand={() => runner.hand} fx={runner.fx} tick={tick} />

      <div className={styles.hud}>
        <div className={styles.board}>
          <span ref={serveMeRef} className={styles.serve} aria-label={t.serveMe} />
          <p ref={scoreRef} className={styles.score} aria-label={t.score}>
            {scoreText({ player: 0, opp: 0 }, locale)}
          </p>
          <span ref={serveOppRef} className={styles.serve} aria-label={t.serveOpp} />
        </div>
        <div className={styles.right}>
          <button type="button" className={styles.mute} onClick={onToggleMuted} aria-pressed={muted}>
            <kbd>M</kbd> {muted ? t.muted : t.unmuted}
          </button>
        </div>
      </div>

      <p ref={shotRef} className={styles.shot} aria-live="polite" />
      <p ref={reasonRef} className={styles.reason} aria-live="polite" />
      <p ref={hintRef} className={styles.hint} />

      {paused && !result && <p className={styles.paused}>{t.paused}</p>}
      {showDebug && <pre ref={debugRef} className={styles.debug} aria-label={t.debug} />}
      {result && <Result result={result} onRetry={onRetry} onChange={onChange} />}
    </div>
  );
}
