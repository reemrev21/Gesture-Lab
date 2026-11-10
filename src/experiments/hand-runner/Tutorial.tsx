"use client";

import { useEffect, useRef, useState } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import type { LiveRow, RunnerAction } from "@/lib/runner/game";
import { createInputState, handStatus, readActions, type HandStatus } from "@/lib/runner/input";
import { markTutorialDone } from "@/lib/runner/records";
import { advanceTutorial, type TutorialStep } from "@/lib/runner/tutorial";
import { recordLine } from "../swipe-flip/labels";
import { Scene, type SceneFx, type SceneSource } from "./Scene";
import type { RunnerSound } from "./sfx";
import styles from "./hand-runner.module.css";

const GUIDE: Record<TutorialStep, string> = {
  left: "편 손을 왼쪽으로 빠르게 쓸어 보세요",
  right: "이번엔 오른쪽으로 빠르게 쓸어 보세요",
  flip: "손바닥을 뒤집어 손등을 보여 주세요 — 앞의 장벽이 열려요",
  return: "손바닥을 다시 카메라 쪽으로 돌려 주세요",
  done: "좋아요! 이제 달려 봐요",
};

/** flip 과 return 은 한 묶음 */
const PROGRESS: Record<TutorialStep, string> = { left: "1/3", right: "2/3", flip: "3/3", return: "3/3", done: "3/3" };

const HAND: Record<HandStatus, string> = {
  none: "손을 보여 주세요",
  ready: "뒤집기 준비됨",
  back: "손등이 보여요",
  busy: "",
};

/** 연습용 장벽이 서 있는 거리(m) */
const BARRIER_Z = 12;
/** 인정되지 않은 쓸기의 이유를 보여 주는 시간 */
const NOTE_MS = 1500;
/** 마지막 단계를 마친 뒤 넘어가기까지 */
const DONE_MS = 800;
const DEV_KEYS = process.env.NODE_ENV !== "production";

const barrier = (): LiveRow => ({ id: 0, atS: 0, z: BARRIER_Z, kind: "compound", cells: ["barrier", "barrier", "barrier"], opened: false });

/**
 * 연습: 달리기 장면 위에서 왼쪽 쓸기 → 오른쪽 쓸기 → 여는 뒤집기 → 손바닥 되돌리기.
 * 러너는 서 있고 충돌은 없다. 끝나거나 건너뛰면(Esc) 완료 표시를 남기고 onFinish 를 부른다.
 * 개발 빌드에서는 ←/→·스페이스로도 지나갈 수 있다.
 */
export function Tutorial({ onFinish, onSound }: { onFinish: () => void; onSound?: (sound: RunnerSound) => void }) {
  const [source] = useState<{ distanceM: number; laneX: number; invulnerable: boolean; rows: LiveRow[] }>(() => ({
    distanceM: 0,
    laneX: 1,
    invulnerable: false,
    rows: [],
  }));
  const [step, setStep] = useState<TutorialStep>("left");
  const [hand, setHand] = useState<HandStatus>("none");
  const [note, setNote] = useState("");

  const fx = useRef<SceneFx>({ bump: null });
  const finishRef = useRef(onFinish);
  const soundRef = useRef(onSound);
  useEffect(() => {
    finishRef.current = onFinish;
    soundRef.current = onSound;
  });

  useEffect(() => {
    let raf = 0;
    let doneTimer = 0;
    let noteTimer = 0;
    let finished = false;
    let current: TutorialStep = "left";
    let shownHand: HandStatus | null = null;
    let lane = 1;
    let last = performance.now();
    let input = createInputState(frame.cards);
    let seq = frame.cards.seq;
    let keyed = false;
    let keys: RunnerAction[] = [];

    const finish = () => {
      if (finished) return;
      finished = true;
      markTutorialDone();
      finishRef.current();
    };

    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
        return;
      }
      if (!DEV_KEYS) return;
      const action: RunnerAction | null =
        e.key === "ArrowLeft"
          ? { type: "move", dir: -1 }
          : e.key === "ArrowRight"
            ? { type: "move", dir: 1 }
            : e.code === "Space"
              ? { type: "open" }
              : null;
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      keyed = true;
      keys.push(action);
    };
    window.addEventListener("keydown", onKey);

    const showNote = (text: string) => {
      setNote(text);
      window.clearTimeout(noteTimer);
      noteTimer = window.setTimeout(() => setNote(""), NOTE_MS);
    };

    const tick = () => {
      const now = performance.now();
      const dtS = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const cards = frame.cards;

      const actions = readActions(cards, input);
      if (keys.length > 0) {
        actions.push(...keys);
        keys = [];
      }
      input = createInputState(cards);

      // 쓸기는 어느 단계에서든 실제로 레인을 옮긴다. 여는 뒤집기는 장벽이 서 있을 때만 듣는다
      for (const a of actions) {
        if (a.type === "move") {
          const next = Math.min(2, Math.max(0, lane + a.dir));
          soundRef.current?.(next === lane ? "bumped" : "moved");
          if (next === lane) fx.current.bump = { dir: a.dir, atMs: performance.now() };
          lane = next;
        } else if (current === "flip" && source.rows[0] && !source.rows[0].opened) {
          source.rows[0].opened = true;
          soundRef.current?.("opened");
        }
      }
      const slide = dtS / config.runner.laneSlideS;
      source.laneX += Math.max(-slide, Math.min(slide, lane - source.laneX));

      // 쓸기 단계에서 인정되지 않은 쓸기는 006 과 같은 이유 문구로 알려 준다
      const added = Math.min(cards.seq - seq, cards.records.length);
      seq = cards.seq;
      if (added > 0 && (current === "left" || current === "right")) {
        for (const r of cards.records.slice(-added).reverse()) {
          if (r.kind !== "stroke") continue;
          if (r.verdict !== "swipe") showNote(recordLine(r).text);
          break;
        }
      }

      const nextHand: HandStatus = keyed ? "ready" : handStatus(cards);
      if (nextHand !== shownHand) {
        shownHand = nextHand;
        setHand(nextHand);
      }

      const next = advanceTutorial(current, current === "flip" ? actions : actions.filter((a) => a.type === "move"), nextHand);
      if (next !== current) {
        current = next;
        if (next === "flip") source.rows = [barrier()];
        setStep(next);
        setNote("");
        if (next === "done") {
          soundRef.current?.("multUp");
          doneTimer = window.setTimeout(finish, DONE_MS);
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(doneTimer);
      window.clearTimeout(noteTimer);
      window.removeEventListener("keydown", onKey);
    };
  }, [source]);

  const view: SceneSource = source;
  return (
    <>
      <Scene source={view} fx={fx} />
      <div className={styles.tutorial}>
        <div className={styles.guide} aria-live="polite">
          <p className={styles.progress}>연습 {PROGRESS[step]}</p>
          <p className={styles.guideText}>{GUIDE[step]}</p>
          <p className={styles.note}>{note}</p>
        </div>
        <div className={styles.tutorialFoot}>
          <p className={styles.hand} data-status={hand} aria-live="polite">
            {step === "done" ? "" : HAND[hand]}
          </p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              markTutorialDone();
              onFinish();
            }}
          >
            <kbd>Esc</kbd> 건너뛰기
          </button>
        </div>
      </div>
    </>
  );
}
