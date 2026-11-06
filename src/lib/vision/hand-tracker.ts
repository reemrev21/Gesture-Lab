import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerOptions,
  type HandLandmarkerResult,
} from "@mediapipe/tasks-vision";
import { config } from "../config";

const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/mediapipe/hand_landmarker.task";

export interface CreatedTracker {
  landmarker: HandLandmarker;
  delegate: "GPU" | "CPU";
}

/** GPU delegate 를 먼저 시도하고, 실패하면 CPU 로 대체한다. */
export async function createHandTracker(): Promise<CreatedTracker> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const options = (delegate: "GPU" | "CPU"): HandLandmarkerOptions => ({
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: "VIDEO",
    ...config.tracker,
  });

  try {
    return { landmarker: await HandLandmarker.createFromOptions(fileset, options("GPU")), delegate: "GPU" };
  } catch (e) {
    console.warn("[hand-tracker] GPU delegate 초기화 실패, CPU 로 대체합니다.", e);
    return { landmarker: await HandLandmarker.createFromOptions(fileset, options("CPU")), delegate: "CPU" };
  }
}

export interface DetectionInfo {
  /** detectForVideo 에 넘긴 타임스탬프(ms, 처리 시각 기준) */
  timestampMs: number;
  /** 인식 1회에 걸린 시간(ms) */
  detectMs: number;
  /**
   * 비디오 프레임 촬영 시각(초). 속도 계산에는 이 값을 써야 한다.
   * 처리 시각은 인식 시간이 들쭉날쭉하면 함께 흔들려서 속도가 왜곡된다.
   */
  frameTimeS: number;
}

export type DetectionCallback = (result: HandLandmarkerResult, info: DetectionInfo) => void;

/**
 * 비디오에 새 프레임이 들어올 때만 손 인식을 실행한다.
 * 카메라는 보통 30fps 이므로 60fps 렌더 루프에서 매번 돌리는 것보다 비용이 절반이다.
 * requestVideoFrameCallback 을 지원하지 않으면 rAF + currentTime 비교로 대체한다.
 *
 * @returns 루프를 멈추는 함수
 */
export function startDetectionLoop(
  video: HTMLVideoElement,
  landmarker: HandLandmarker,
  onResult: DetectionCallback,
): () => void {
  const useRVFC = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
  let stopped = false;
  let handle = 0;
  let lastTs = -1;
  let lastVideoTime = -1;
  let lastFrameTimeS = -1;

  /** 촬영 시각 우선순위: captureTime(카메라) → mediaTime → currentTime. 단조 증가를 보장한다. */
  const resolveFrameTime = (metadata?: VideoFrameCallbackMetadata): number => {
    let t =
      metadata?.captureTime !== undefined
        ? metadata.captureTime / 1000
        : metadata?.mediaTime !== undefined
          ? metadata.mediaTime
          : video.currentTime;
    if (!(t > lastFrameTimeS)) t = lastFrameTimeS < 0 ? performance.now() / 1000 : lastFrameTimeS + 1 / 30;
    lastFrameTimeS = t;
    return t;
  };

  const step = (metadata?: VideoFrameCallbackMetadata) => {
    if (stopped) return;

    const isNewFrame = useRVFC || video.currentTime !== lastVideoTime;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && isNewFrame) {
      lastVideoTime = video.currentTime;
      // detectForVideo 의 타임스탬프는 반드시 단조 증가해야 한다
      let ts = performance.now();
      if (ts <= lastTs) ts = lastTs + 1;
      lastTs = ts;

      const t0 = performance.now();
      const result = landmarker.detectForVideo(video, ts);
      onResult(result, { timestampMs: ts, detectMs: performance.now() - t0, frameTimeS: resolveFrameTime(metadata) });
    }

    schedule();
  };

  const schedule = () => {
    handle = useRVFC
      ? video.requestVideoFrameCallback((_now, metadata) => step(metadata))
      : requestAnimationFrame(() => step());
  };

  schedule();

  return () => {
    stopped = true;
    if (useRVFC) video.cancelVideoFrameCallback(handle);
    else cancelAnimationFrame(handle);
  };
}
