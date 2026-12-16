"use client";

import { useEffect, useRef, useState } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import type { LiveRow, RunnerAction } from "@/lib/runner/game";
import { createInputState, handStatus, readActions, type HandStatus } from "@/lib/runner/input";
import { markTutorialDone } from "@/lib/runner/records";
import { MotionTracker } from "@/lib/runner/shoo";
import { advanceTutorial, motionNote, type TutorialStep } from "@/lib/runner/tutorial";
import type { RunnerLook } from "@/lib/runner/look";
import { Scene, type SceneFx, type SceneSource } from "./Scene";
import type { RunnerSound } from "./sfx";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./hand-runner.module.css";

const TEXT = defineText({
  ko: {
    guide: {
      left: "손날을 세우고, 손목을 꺾어 왼쪽으로 탁 쳐내 보세요",
      right: "이번엔 오른쪽으로 탁 쳐내 보세요",
      chop: "손날을 아래로 내려쳐 보세요 — 앞의 장벽이 열려요",
      done: "좋아요! 이제 달려 봐요",
    } as Record<TutorialStep, string>,
    hand: { none: "손을 보여 주세요", ready: "", busy: "" } as Record<HandStatus, string>,
    practice: (p: string) => `연습 ${p}`,
    skip: "건너뛰기",
  },
  en: {
    guide: {
      left: "Hold your hand edge-up and flick your wrist to the left",
      right: "Now flick to the right",
      chop: "Chop your hand down — the barrier ahead opens",
      done: "Nice! Now let's run",
    },
    hand: { none: "Show your hand", ready: "", busy: "" },
    practice: (p: string) => `Practice ${p}`,
    skip: "Skip",
  },
});

const PROGRESS: Record<TutorialStep, string> = { left: "1/3", right: "2/3", chop: "3/3", done: "3/3" };

/** 연습용 장벽이 서 있는 거리(m) */
const BARRIER_Z = 12;
/** 인정되지 않은 손짓의 이유를 보여 주는 시간 */
const NOTE_MS = 1500;
/** 마지막 단계를 마친 뒤 넘어가기까지 */
const DONE_MS = 800;
const DEV_KEYS = process.env.NODE_ENV !== "production";

const barrier = (): LiveRow => ({ id: 0, atS: 0, z: BARRIER_Z, kind: "compound", cells: ["barrier", "barrier", "barrier"], opened: false });

/**
 * 연습: 달리기 장면 위에서 왼쪽으로 쳐내기 → 오른쪽으로 쳐내기 → 내려쳐서 장벽 열기.
 * 러너는 서 있고 충돌은 없다. 끝나거나 건너뛰면(Esc) 완료 표시를 남기고 onFinish 를 부른다.
 * 개발 빌드에서는 ←/→·스페이스로도 지나갈 수 있다.
 */
export function Tutorial({ onFinish, onSound, look }: { onFinish: () => void; onSound?: (sound: RunnerSound) => void; look?: RunnerLook }) {
  const [source] = useState<{ distanceM: number; laneX: number; invulnerable: boolean; rows: LiveRow[] }>(() => ({
    distanceM: 0,
    laneX: 1,
    invulnerable: false,
    rows: [],
  }));
  const locale = useLocale();
  const t = TEXT[locale];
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
    const tracker = new MotionTracker(config.runner.shoo);
    const input = createInputState(tracker.frame);
    let seq = tracker.frame.seq;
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
      const motion = tracker.update(frame.hands, frame.videoSize, frame.timestampMs);

      const actions = readActions(motion, input);
      if (keys.length > 0) {
        actions.push(...keys);
        keys = [];
      }

      // 쳐내기는 어느 단계에서든 실제로 레인을 옮긴다. 내려치기는 장벽이 서 있을 때만 듣는다
      for (const a of actions) {
        if (a.type === "move") {
          const next = Math.min(2, Math.max(0, lane + a.dir));
          soundRef.current?.(next === lane ? "bumped" : "moved");
          if (next === lane) fx.current.bump = { dir: a.dir, atMs: performance.now() };
          lane = next;
        } else if (current === "chop" && source.rows[0] && !source.rows[0].opened) {
          source.rows[0].opened = true;
          soundRef.current?.("opened");
        }
      }
      const slide = dtS / config.runner.laneSlideS;
      source.laneX += Math.max(-slide, Math.min(slide, lane - source.laneX));

      // 지금 단계의 손짓이 인정되지 않았으면 이유를 알려 준다
      if (motion.seq !== seq && motion.last) {
        const text = motionNote(current, motion.last, locale);
        if (text) showNote(text);
      }
      seq = motion.seq;

      const nextHand: HandStatus = keyed ? "ready" : handStatus(motion);
      if (nextHand !== shownHand) {
        shownHand = nextHand;
        setHand(nextHand);
      }

      const next = advanceTutorial(current, actions);
      if (next !== current) {
        current = next;
        if (next === "chop") source.rows = [barrier()];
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
  }, [source, locale]);

  const view: SceneSource = source;
  return (
    <>
      <Scene source={view} fx={fx} look={look} />
      <div className={styles.tutorial}>
        <div className={styles.guide} aria-live="polite">
          <p className={styles.progress}>{t.practice(PROGRESS[step])}</p>
          <p className={styles.guideText}>{t.guide[step]}</p>
          <p className={styles.note}>{note}</p>
        </div>
        <div className={styles.tutorialFoot}>
          <p className={styles.hand} data-status={hand} aria-live="polite">
            {step === "done" ? "" : t.hand[hand]}
          </p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              markTutorialDone();
              onFinish();
            }}
          >
            <kbd>Esc</kbd> {t.skip}
          </button>
        </div>
      </div>
    </>
  );
}
