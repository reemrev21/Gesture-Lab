"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import type { RunnerMode } from "@/lib/rank/types";
import type { ClockPhase } from "@/lib/runner/clock";
import { RunnerGame, type RunnerEvent, type RunnerResult } from "@/lib/runner/game";
import type { HandStatus } from "@/lib/runner/input";
import { readLook, writeLook, type RunnerLook } from "@/lib/runner/look";
import { readBest, tutorialDone } from "@/lib/runner/records";
import { ModeSelect } from "./ModeSelect";
import { PlayHud } from "./PlayHud";
import { RecordBurst } from "./RecordBurst";
import { Result } from "./Result";
import { Scene, type SceneFx, type SceneSource } from "./Scene";
import { createRunnerSfx, type RunnerSfx } from "./sfx";
import { Tutorial } from "./Tutorial";
import { useRunnerLoop } from "./useRunnerLoop";
import styles from "./hand-runner.module.css";

type Stage =
  | { kind: "select" }
  /** mode 가 null 이면 "연습 다시 하기": 연습만 하고 방식 고르기로 돌아온다 */
  | { kind: "tutorial"; mode: RunnerMode | null }
  | { kind: "play"; mode: RunnerMode; round: number; seed: number }
  | { kind: "result"; mode: RunnerMode; round: number; seed: number; result: RunnerResult };

/** 판마다 다른 코스. 사용자 동작(클릭·키) 안에서만 부른다 */
const newSeed = () => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

/** 방식 고르기 뒤로 보이는 장면: 장애물 없이 달리기만 한다 (그래픽 단계를 바꾸면 바로 보인다) */
const PREVIEW: SceneSource = {
  get distanceM() {
    return (performance.now() / 1000) * 8;
  },
  laneX: 1,
  invulnerable: false,
  rows: [],
};

/** 022 핸드 러너: 방식 고르기 → (연습) → 달리기 → 결과·랭킹 */
export default function HandRunner() {
  const [stage, setStage] = useState<Stage>({ kind: "select" });
  const [sfx] = useState(createRunnerSfx);
  const [muted, setMuted] = useState(() => sfx.muted);
  const [look, setLook] = useState<RunnerLook>(readLook);

  const chooseLook = useCallback((next: RunnerLook) => {
    writeLook(next);
    setLook(next);
  }, []);

  const start = useCallback((mode: RunnerMode, round: number) => {
    setStage({ kind: "play", mode, round, seed: newSeed() });
  }, []);

  const select = useCallback(
    (mode: RunnerMode) => {
      sfx.unlock();
      if (tutorialDone()) start(mode, 1);
      else setStage({ kind: "tutorial", mode });
    },
    [sfx, start],
  );

  const toggleMuted = useCallback(() => {
    const next = !sfx.muted;
    sfx.setMuted(next);
    setMuted(next);
  }, [sfx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "m") {
        toggleMuted();
        return;
      }
      if (key !== "r") return;
      // 달리는 중이나 결과에서 같은 방식으로 새 판
      setStage((s) =>
        s.kind === "play" || s.kind === "result" ? { kind: "play", mode: s.mode, round: s.round + 1, seed: newSeed() } : s,
      );
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleMuted]);

  return (
    <div className={styles.root}>
      {stage.kind === "select" ? (
        <>
          <Scene source={PREVIEW} look={look} />
          <ModeSelect
          look={look}
          onLook={chooseLook}
          onSelect={select}
          onPractice={() => {
            sfx.unlock();
            setStage({ kind: "tutorial", mode: null });
          }}
        />
        </>
      ) : stage.kind === "tutorial" ? (
        <Tutorial
          look={look}
          onSound={(s) => sfx.play(s)}
          onFinish={() => (stage.mode ? start(stage.mode, 1) : setStage({ kind: "select" }))}
        />
      ) : (
        <Round
          key={`${stage.mode}-${stage.round}`}
          mode={stage.mode}
          seed={stage.seed}
          look={look}
          sfx={sfx}
          muted={muted}
          onToggleMuted={toggleMuted}
          result={stage.kind === "result" ? stage.result : null}
          onDone={(result) => setStage({ kind: "result", mode: stage.mode, round: stage.round, seed: stage.seed, result })}
          onRetry={() => start(stage.mode, stage.round + 1)}
          onChangeMode={() => setStage({ kind: "select" })}
        />
      )}
    </div>
  );
}

/** 한 판. 결과가 나와도 장면은 그대로 두고 위에 결과를 띄운다 */
function Round({
  mode,
  seed,
  look,
  sfx,
  muted,
  onToggleMuted,
  result,
  onDone,
  onRetry,
  onChangeMode,
}: {
  mode: RunnerMode;
  seed: number;
  look: RunnerLook;
  sfx: RunnerSfx;
  muted: boolean;
  onToggleMuted: () => void;
  result: RunnerResult | null;
  onDone: (result: RunnerResult) => void;
  onRetry: () => void;
  onChangeMode: () => void;
}) {
  // Round 는 판마다 key 로 새로 마운트되므로 게임도 판마다 새로 만들어진다
  const [game] = useState(() => new RunnerGame(mode, seed, readBest(mode)));

  const primary = useRef<HTMLSpanElement>(null);
  const score = useRef<HTMLParagraphElement>(null);
  const combo = useRef<HTMLParagraphElement>(null);
  /** 정지 중에는 장애물을 숨긴다 (코스를 미리 읽지 못하게) */
  const hidden = useRef(false);
  const fx = useRef<SceneFx>({ bump: null });
  const [hand, setHand] = useState<HandStatus>("none");
  const [clock, setClock] = useState<{ phase: ClockPhase; countS: number }>({ phase: "countdown", countS: 3 });
  /** 충돌 횟수. 바뀔 때마다 붉은 번쩍임을 다시 튼다 */
  const [crashes, setCrashes] = useState(0);
  const [record, setRecord] = useState(false);

  const onEvent = (e: RunnerEvent) => {
    sfx.play(e.type);
    if (e.type === "bumped") fx.current.bump = { dir: e.dir, atMs: performance.now() };
    else if (e.type === "multUp") {
      // 배율 단계가 오르면 콤보 글자가 금빛으로 커졌다 돌아온다
      combo.current?.animate(
        [
          { transform: "scale(1.6)", color: "#ffd45a" },
          { transform: "scale(1)", color: "#ffd45a", offset: 0.6 },
          { transform: "scale(1)" },
        ],
        { duration: 700, easing: "ease-out" },
      );
    }
    if (e.type === "crashed") setCrashes((n) => n + 1);
    else if (e.type === "newRecord") setRecord(true);
  };

  useRunnerLoop(
    game,
    { primary, score, combo },
    {
      onEvent,
      onPhase: (phase, countS) => {
        hidden.current = phase === "paused";
        if (phase === "run") sfx.play("go");
        else if (phase !== "paused" && countS > 0) sfx.play("count");
        setClock({ phase, countS });
      },
      onHand: setHand,
      onDone,
    },
  );

  return (
    <>
      <Scene source={game} hidden={hidden} fx={fx} look={look} />
      <div key={crashes} className={styles.flash} data-on={crashes > 0 ? "1" : "0"} />
      <PlayHud
        mode={mode}
        primaryRef={primary}
        scoreRef={score}
        comboRef={combo}
        hand={result ? null : hand}
        phase={result ? null : clock.phase}
        countS={clock.countS}
        muted={muted}
        onToggleMuted={onToggleMuted}
      >
        {record && !result && <RecordBurst label="NEW RECORD" at="run" />}
      </PlayHud>
      {result && <Result result={result} onRetry={onRetry} onChangeMode={onChangeMode} />}
    </>
  );
}
