"use client";

import { useEffect, useRef, type RefObject } from "react";
import { resetFrame } from "../frame";
import { HandPipeline } from "../pipeline";
import { useStatus } from "../status-store";
import { useLocale } from "../i18n/react";
import { CameraError, openCamera, stopStream } from "./camera";

/**
 * session 이 0 보다 크면 카메라 → 모델 → 인식 루프를 시작하고, 결과를 frame 에 쓴다.
 * 0 이면 멈춘다. 값을 바꾸면 처음부터 다시 시작한다 (다시 시도).
 * StrictMode 에서 effect 가 두 번 돌거나 도중에 페이지를 떠나도 자원이 새지 않게 한다.
 * MediaPipe 는 시작할 때 불러와서 아카이브·시작 화면의 번들에 포함되지 않는다.
 */
export function useHandTracking(videoRef: RefObject<HTMLVideoElement | null>, session: number): void {
  // 오류 문장에만 쓴다. 언어가 바뀌어도 세션을 다시 시작하지 않게 ref 로 읽는다
  const locale = useLocale();
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    const video = videoRef.current;
    if (session <= 0 || !video) return;

    const { setStatus, setError, setDelegate, setStream } = useStatus.getState();
    let cancelled = false;
    let stream: MediaStream | null = null;
    let landmarker: { close(): void } | null = null;
    let stopLoop: (() => void) | null = null;

    (async () => {
      try {
        setStatus("camera");
        const trackerModule = import("./hand-tracker"); // 카메라 권한을 기다리는 동안 미리 받는다
        const s = await openCamera(video);
        if (cancelled) return stopStream(s);
        stream = s;
        setStream(s);

        setStatus("model");
        const { createHandTracker, startDetectionLoop } = await trackerModule;
        const tracker = await createHandTracker();
        if (cancelled) return tracker.landmarker.close();
        landmarker = tracker.landmarker;
        setDelegate(tracker.delegate);

        const pipeline = new HandPipeline();
        stopLoop = startDetectionLoop(video, tracker.landmarker, (result, info) => {
          pipeline.update(
            result,
            info,
            { width: video.videoWidth, height: video.videoHeight },
            { width: window.innerWidth, height: window.innerHeight },
          );
        });
        setStatus("running");
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof CameraError ? e.describe(localeRef.current) : e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      stopLoop?.();
      landmarker?.close();
      stopStream(stream);
      setStream(null);
      video.srcObject = null;
      resetFrame();
      setDelegate(null);
      setStatus("idle");
    };
  }, [videoRef, session]);
}
