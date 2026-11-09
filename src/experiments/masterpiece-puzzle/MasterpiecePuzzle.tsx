"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { createSfx, type Sfx } from "@/lib/audio/sfx";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import type { PuzzleMode } from "@/lib/rank/types";
import { PuzzleGame } from "./game";
import { createPuzzleLayout, type PuzzleLayout } from "./layout";
import { createPuzzleLoopState, type PuzzleEvent, type PuzzleHint } from "./loop";
import { type Painting, PAINTINGS, pickPainting, readLastPaintingId, writeLastPaintingId } from "./paintings";
import { PieceCountSelect } from "./PieceCountSelect";
import { PlayHud } from "./PlayHud";
import { PuzzleCanvas } from "./PuzzleCanvas";
import { Result } from "./Result";
import { usePuzzleLoop } from "./usePuzzleLoop";
import styles from "./masterpiece-puzzle.module.css";

export interface PuzzleResult {
  mode: PuzzleMode;
  ms: number;
}

type Stage =
  | { kind: "select" }
  | { kind: "play"; mode: PuzzleMode; round: number }
  | { kind: "result"; mode: PuzzleMode; round: number; result: PuzzleResult };

/** 명화 퍼즐: 조각 수 고르기 → 플레이 → 결과·랭킹 */
export default function MasterpiecePuzzle() {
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
    (mode: PuzzleMode) => {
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
        <PieceCountSelect onSelect={select} />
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

interface RoundProps {
  mode: PuzzleMode;
  sfx: Sfx;
  muted: boolean;
  onToggleMuted: () => void;
  /** 끝났으면 결과. 판은 그대로 두고 옆에 결과·랭킹을 띄운다 */
  result: PuzzleResult | null;
  onDone: (result: PuzzleResult) => void;
  /** 같은 조각 수, 새 그림 */
  onRetry: () => void;
  onChangeMode: () => void;
}

/** 한 판. 그림을 고르고 받는다. 받기 전에는 조각을 만들지 않는다 */
function Round(props: RoundProps) {
  const { mode, muted, onToggleMuted } = props;
  // 지난 판과 다른 그림. 기록(localStorage 쓰기)은 효과에서 한다
  const [painting] = useState<Painting>(() => pickPainting(PAINTINGS, readLastPaintingId()));
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    writeLastPaintingId(painting.id);
    let cancelled = false;
    const img = new Image();
    img.src = painting.src;
    img.decode().then(
      () => {
        if (!cancelled) setImage(img);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [painting]);

  if (!image) {
    return (
      <PlayHud mode={mode} hint={failed ? "failed" : "loading"} bounds={null} muted={muted} onToggleMuted={onToggleMuted} />
    );
  }
  return <Board {...props} image={image} painting={painting} />;
}

function currentLayout(mode: PuzzleMode): PuzzleLayout {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  // 영상 크기를 아직 모르면(0×0) 뷰포트와 같은 비율로 본다
  const video = frame.videoSize.width > 0 ? frame.videoSize : viewport;
  return createPuzzleLayout(mode, config.activeZone, video, viewport);
}

/** 그림을 받은 뒤의 판: 조각을 만들고 루프를 돌린다 */
function Board({
  mode,
  sfx,
  muted,
  onToggleMuted,
  result,
  onDone,
  onRetry,
  onChangeMode,
  image,
  painting,
}: RoundProps & { image: HTMLImageElement; painting: Painting }) {
  const [game] = useState(() => new PuzzleGame(mode, currentLayout(mode)));
  // 손별 집게 판정 상태. 판마다 새로 만든다
  const [loop] = useState(() => createPuzzleLoopState());
  const [bounds, setBounds] = useState(game.layout.bounds);
  const [hint, setHint] = useState<PuzzleHint>("none");

  const timerRef = useRef<HTMLParagraphElement>(null);
  const countRef = useRef<HTMLParagraphElement>(null);
  const debugRef = useRef<HTMLParagraphElement>(null);

  // snap 은 release 가 이미 placed 를 올린 뒤에 오므로 placed 가 곧 "몇 번째 조각"
  const onEvent = (e: PuzzleEvent) => {
    if (e === "grab") sfx.grab();
    else if (e === "snap") sfx.score(game.placed);
    else if (e === "drop") sfx.drop();
    else if (e === "finish") sfx.finish();
  };

  usePuzzleLoop(game, loop, { timer: timerRef, count: countRef, debug: debugRef }, { onHint: setHint, onEvent, onDone });

  // 창 크기 변경은 rAF 한 번으로 모아 다시 배치한다. 캔버스는 game.layout 이 바뀐 것을 보고 다시 굽는다
  useEffect(() => {
    let raf = 0;
    const onResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        game.relayout(currentLayout(mode));
        setBounds(game.layout.bounds);
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
    };
  }, [game, mode]);

  return (
    <>
      <PuzzleCanvas game={game} image={image} loop={loop} />
      <PlayHud
        mode={mode}
        hint={result ? "playing" : hint}
        bounds={bounds}
        timerRef={timerRef}
        countRef={countRef}
        debugRef={debugRef}
        muted={muted}
        onToggleMuted={onToggleMuted}
      />
      {result && (
        <Result mode={mode} ms={result.ms} painting={painting} onRetry={onRetry} onChangeMode={onChangeMode} />
      )}
    </>
  );
}
