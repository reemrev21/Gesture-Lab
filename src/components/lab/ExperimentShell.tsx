"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { KIND_LABEL, type Experiment } from "@/lib/archive/experiments";
import { unlockAudio } from "@/lib/audio/context";
import { config } from "@/lib/config";
import { defineText } from "@/lib/i18n";
import { useLocalePath, useText } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import { useHandTracking } from "@/lib/vision/use-hand-tracking";
import { HandGlyph } from "../archive/HandGlyph";
import { LocaleSwitch } from "../site/LocaleSwitch";
import { DebugOverlay } from "./DebugOverlay";
import { ExperimentView } from "./ExperimentView";
import { isTypingTarget, shortcutKey } from "./keys";
import styles from "./lab.module.css";

const TEXT = defineText({
  ko: {
    loading: { camera: "카메라에 연결하는 중", model: "손 인식 모델을 불러오는 중" },
    debug: "뼈대",
    video: "영상",
    retry: "다시 시도",
    start: "카메라 켜기",
    privacy: "카메라 영상은 브라우저 안에서만 처리되고 어디로도 보내지 않습니다.",
  },
  en: {
    loading: { camera: "Connecting to the camera", model: "Loading the hand tracking model" },
    debug: "Skeleton",
    video: "Video",
    retry: "Try again",
    start: "Turn on camera",
    privacy: "The camera feed is processed only inside your browser and is never sent anywhere.",
  },
});

/** 모든 실험이 공유하는 틀: 시작 화면, 카메라·인식, 상단 막대, 디버그 오버레이. experiment 는 페이지 언어로 바꾼 것 */
export function ExperimentShell({ experiment }: { experiment: Experiment }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [session, setSession] = useState(0);
  const status = useStatus((s) => s.status);
  const error = useStatus((s) => s.error);
  const showDebug = useStatus((s) => s.showDebug);
  const showVideo = useStatus((s) => s.showVideo);
  const running = status === "running";
  const t = useText(TEXT);
  const home = useLocalePath()("/");

  useHandTracking(videoRef, session);

  useEffect(() => {
    useStatus.getState().setShowDebug(experiment.defaults?.debug ?? false);
    useStatus.getState().setCursorAnchor(experiment.defaults?.cursorAnchor ?? config.cursorAnchor);
  }, [experiment]);

  // 시작하면 시작 화면(누른 버튼 포함)이 사라져 포커스가 body 로 떨어진다. 실험 제목으로 옮겨 스크린리더가 읽게 한다
  useEffect(() => {
    if (!running) return;
    const active = document.activeElement;
    if (!active || active === document.body) headingRef.current?.focus();
  }, [running]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // 자판 위치로 본다: 한글 입력 상태에서도 D·V 가 동작한다
      const key = shortcutKey(e);
      if (key === "d") useStatus.getState().toggleDebug();
      if (key === "v") useStatus.getState().toggleVideo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <main className={styles.root}>
      <video
        ref={videoRef}
        className={styles.video}
        style={{ opacity: running && showVideo ? 0.4 : 0 }}
        playsInline
        muted
      />

      {running && <ExperimentView slug={experiment.slug} />}
      {running && showDebug && <DebugOverlay />}

      {running ? (
        <header className={styles.bar}>
          <div className={styles.barTitle}>
            <Link href={home} className={styles.back}>
              Archive
            </Link>
            <h1 ref={headingRef} className={styles.barHeading} tabIndex={-1}>
              <span className={styles.barNo}>{experiment.no}</span>
              <span>{experiment.title}</span>
            </h1>
          </div>
          <div className={styles.toggles}>
            <button type="button" className={styles.toggle} aria-pressed={showDebug} onClick={() => useStatus.getState().toggleDebug()}>
              <kbd>D</kbd> {t.debug}
            </button>
            <button type="button" className={styles.toggle} aria-pressed={showVideo} onClick={() => useStatus.getState().toggleVideo()}>
              <kbd>V</kbd> {t.video}
            </button>
          </div>
        </header>
      ) : (
        <div className={styles.intro}>
          <Link href={home} className={styles.back}>
            Archive
          </Link>
          <LocaleSwitch />

          <div className={styles.introGrid}>
            <div className={styles.introText}>
              <p className={styles.introMeta}>
                <span className={styles.barNo}>{experiment.no}</span>
                <span>{KIND_LABEL[experiment.kind]}</span>
                {experiment.wip && <span>{experiment.wip}</span>}
              </p>
              <h1 className={styles.introTitle}>{experiment.title}</h1>
              <p className={styles.introSummary}>{experiment.summary}</p>

              {experiment.howTo && (
                <ol className={styles.steps}>
                  {experiment.howTo.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}

              <div className={styles.action} aria-live="polite">
                {status === "error" ? (
                  <>
                    <p className={styles.error}>{error}</p>
                    <button type="button" className={styles.button} onClick={() => {
                      unlockAudio();
                      setSession((n) => n + 1);
                    }}>
                      {t.retry}
                    </button>
                  </>
                ) : status === "camera" || status === "model" ? (
                  <p className={styles.loading}>{t.loading[status]}</p>
                ) : (
                  <button type="button" className={styles.button} onClick={() => {
                    unlockAudio();
                    setSession((n) => n + 1);
                  }}>
                    {t.start}
                  </button>
                )}
                <p className={styles.privacy}>{t.privacy}</p>
              </div>
            </div>

            <HandGlyph glyph={experiment.glyph} className={styles.introGlyph} />
          </div>
        </div>
      )}
    </main>
  );
}
