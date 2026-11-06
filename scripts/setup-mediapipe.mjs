// MediaPipe WASM 런타임과 손 랜드마크 모델을 public/mediapipe 로 준비한다.
// - WASM: node_modules 에서 복사 (패키지 버전과 항상 일치하도록 매번 복사)
// - 모델: 없을 때만 다운로드
import { access, cp, mkdir, writeFile } from "node:fs/promises";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";

const root = new URL("../", import.meta.url);
const wasmSrc = new URL("node_modules/@mediapipe/tasks-vision/wasm/", root);
const outDir = new URL("public/mediapipe/", root);
const wasmDest = new URL("wasm/", outDir);
const modelDest = new URL("hand_landmarker.task", outDir);

await mkdir(wasmDest, { recursive: true });
await cp(wasmSrc, wasmDest, { recursive: true });

try {
  await access(modelDest);
} catch {
  console.log("[mediapipe] 모델 다운로드 중…");
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`모델 다운로드 실패: ${res.status} ${res.statusText}`);
  await writeFile(modelDest, new Uint8Array(await res.arrayBuffer()));
  console.log("[mediapipe] 모델 저장 완료");
}
