"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { HandGlyph } from "@/components/archive/HandGlyph";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import type { PoseName } from "@/lib/archive/poses";
import { useStatus } from "@/lib/status-store";
import {
  createRuntime,
  createUi,
  DEBUG_ROWS,
  resetUniverse,
  UniverseScene,
  type GuideKey,
  type Runtime,
  type Ui,
} from "./UniverseScene";
import styles from "./particle-universe.module.css";

/** 왼쪽 사용법 카드. 지금 하고 있는 손짓의 줄이 밝아진다 */
const GUIDE: { action: GuideKey; pose: PoseName; pair?: boolean; text: string }[] = [
  { action: "open", pose: "open", text: "편 손을 넣어 휘젓기" },
  { action: "pinch", pose: "pinch", text: "엄지·검지로 끌어모으기" },
  { action: "fist", pose: "fist", text: "주먹 쥐었다 확 펼치기" },
  { action: "two", pose: "open", pair: true, text: "두 손을 함께 벌려 키우기" },
];

/** 입자 우주: 천천히 도는 나선 은하에 손을 넣어 밀고, 끌어모으고, 삼켰다 터뜨린다 */
export default function ParticleUniverse() {
  const showDebug = useStatus((s) => s.showDebug);
  const showVideo = useStatus((s) => s.showVideo);
  const [guideHidden, setGuideHidden] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  // 렌더마다 손 읽기·상태를 새로 만들지 않도록 처음 한 번만 (ref 모양 객체)
  const [rtRef] = useState<RefObject<Runtime>>(() => ({ current: createRuntime() }));
  const [uiRef] = useState<RefObject<Ui>>(() => ({ current: createUi() }));

  const onUnsupported = useCallback(() => setUnsupported(true), []);

  // 어두운 우주가 바탕이라 웹캠 영상은 기본으로 숨기고, 나갈 때 들어올 때의 값으로 되돌린다 (V 키는 그대로 동작)
  useEffect(() => {
    const was = useStatus.getState().showVideo;
    if (was) useStatus.getState().toggleVideo();
    return () => {
      if (useStatus.getState().showVideo !== was) useStatus.getState().toggleVideo();
    };
  }, []);

  useEffect(() => {
    const rt = rtRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "r") resetUniverse(rt, rt.sim);
      else if (key === "h") setGuideHidden((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rtRef]);

  if (unsupported) {
    return (
      <div className={styles.root}>
        <p className={styles.unsupported} role="alert">
          이 브라우저에서는 입자 우주를 돌릴 수 없어요. (WebGL2 부동소수 텍스처가 필요합니다)
        </p>
      </div>
    );
  }

  return (
    <div className={styles.root} data-video={showVideo ? "" : undefined}>
      <UniverseScene rtRef={rtRef} uiRef={uiRef} onUnsupported={onUnsupported} />

      {guideHidden ? (
        <button type="button" className={styles.guideButton} onClick={() => setGuideHidden(false)}>
          <kbd>H</kbd>사용법
        </button>
      ) : (
        <section className={styles.guide} aria-label="사용법">
          <ul className={styles.guideSteps}>
            {GUIDE.map((g) => (
              <li
                key={g.action}
                ref={(el) => {
                  uiRef.current.guide[g.action] = el;
                }}
                className={styles.guideStep}
              >
                <HandGlyph glyph={{ pose: g.pose, pair: g.pair }} className={styles.guideGlyph} />
                <span>{g.text}</span>
              </li>
            ))}
          </ul>
          <p className={styles.guideKeys}>
            <span>
              <kbd>R</kbd>처음 상태
            </span>
            <span>
              <kbd>H</kbd>사용법 숨기기
            </span>
          </p>
        </section>
      )}

      {showDebug && (
        <section className={styles.debug} aria-label="입자 우주 수치">
          {DEBUG_ROWS.map((row) => (
            <p key={row.key} className={styles.debugRow}>
              <span>{row.label}</span>
              <span
                ref={(el) => {
                  uiRef.current.debug[row.key] = el;
                }}
              >
                -
              </span>
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
