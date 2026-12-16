"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { createSfx, type Sfx } from "@/lib/audio/sfx";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import type { BeanMode } from "@/lib/rank/types";
import { BeanScene } from "./BeanScene";
import { BeanGame, type GameResult } from "./game";
import { createLayout } from "./layout";
import { createLoopState, type HandHint, type LoopEvent } from "./loop";
import { ModeSelect } from "./ModeSelect";
import { PlayHud } from "./PlayHud";
import { Result } from "./Result";
import { useGameLoop } from "./useGameLoop";
import styles from "./bean-transfer.module.css";

type Stage =
  | { kind: "select" }
  | { kind: "play"; mode: BeanMode; round: number }
  | { kind: "result"; mode: BeanMode; round: number; result: GameResult };

/** 005 콩 옮기기: 방식 고르기 → 플레이 → 결과·랭킹 */
export default function BeanTransfer() {
  const [stage, setStage] = useState<Stage>({ kind: "select" });
  // 효과음은 페이지에 하나. 초기값(localStorage) 읽기는 한 번만
  const [sfx] = useState<Sfx>(() => createSfx());
  const [muted, setMuted] = useState(() => sfx.muted);

  const toggleMuted = useCallback(() => {
    const next = !sfx.muted;
    sfx.setMuted(next);
    setMuted(next);
  }, [sfx]);

  const select = useCallback(
    (mode: BeanMode) => {
      // 클릭·숫자 키 모두 사용자 동작 안이므로 여기서 AudioContext 를 깨운다
      sfx.unlock();
      setStage({ kind: "play", mode, round: 1 });
    },
    [sfx],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "r") setStage({ kind: "select" });
      else if (key === "m") toggleMuted();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleMuted]);

  return (
    <div className={styles.root}>
      {stage.kind === "select" ? (
        <ModeSelect onSelect={select} />
      ) : (
        <Round
          key={`${stage.mode}-${stage.round}`}
          mode={stage.mode}
          sfx={sfx}
          muted={muted}
          onToggleMuted={toggleMuted}
          result={stage.kind === "result" ? stage.result : null}
          onDone={(result) => setStage({ kind: "result", mode: stage.mode, round: stage.round, result })}
          onRetry={() => setStage({ kind: "play", mode: stage.mode, round: stage.round + 1 })}
          onChangeMode={() => setStage({ kind: "select" })}
        />
      )}
    </div>
  );
}

/** 한 판. 결과가 나와도 장면은 그대로 두고 위에 결과·랭킹을 띄운다 */
function Round({
  mode,
  sfx,
  muted,
  onToggleMuted,
  result,
  onDone,
  onRetry,
  onChangeMode,
}: {
  mode: BeanMode;
  sfx: Sfx;
  muted: boolean;
  onToggleMuted: () => void;
  result: GameResult | null;
  onDone: (result: GameResult) => void;
  onRetry: () => void;
  onChangeMode: () => void;
}) {
  const game = useMemo(() => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    // 영상 크기를 아직 모르면(0×0) 뷰포트와 같은 비율로 본다
    const video = frame.videoSize.width > 0 ? frame.videoSize : viewport;
    return new BeanGame(mode, createLayout(mode, config.activeZone, video, viewport));
  }, [mode]);

  // 게임 전용 집게 판정 상태. Round 는 라운드마다 key 로 새로 마운트되므로 판마다 새로 만들어진다
  const [loop] = useState(createLoopState);

  const timerRef = useRef<HTMLParagraphElement>(null);
  const countRef = useRef<HTMLParagraphElement>(null);
  const debugRef = useRef<HTMLParagraphElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState<HandHint>("none");

  // score 는 release 가 이미 inBowl 을 올린 뒤에 오므로 inBowl 이 곧 "몇 번째 콩"
  const onEvent = (e: LoopEvent) => {
    if (e === "grab") sfx.grab();
    else if (e === "drop") sfx.drop();
    else if (e === "score") sfx.score(game.inBowl);
    else if (e === "finish") sfx.finish();
    else if (e === "tick") sfx.tick();
  };

  useGameLoop(
    game,
    loop,
    { timer: timerRef, count: countRef, debug: debugRef, zone: zoneRef },
    { onHint: setHint, onEvent, onDone },
  );

  return (
    <>
      <BeanScene game={game} loop={loop} />
      <PlayHud
        mode={mode}
        hint={result ? "playing" : hint}
        bounds={game.layout.bounds}
        zoneRef={zoneRef}
        timerRef={timerRef}
        countRef={countRef}
        debugRef={debugRef}
        muted={muted}
        onToggleMuted={onToggleMuted}
      />
      {result && <Result mode={mode} result={result} onRetry={onRetry} onChangeMode={onChangeMode} />}
    </>
  );
}
