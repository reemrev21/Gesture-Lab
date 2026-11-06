import { config } from "../config";

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!window.isSecureContext) {
    throw new CameraError("카메라는 HTTPS 또는 localhost 에서만 사용할 수 있습니다.");
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("이 브라우저는 카메라 접근(getUserMedia)을 지원하지 않습니다.");
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: config.camera.width },
        height: { ideal: config.camera.height },
        frameRate: { ideal: config.camera.frameRate },
      },
    });
  } catch (e) {
    throw new CameraError(describeGetUserMediaError(e));
  }

  video.srcObject = stream;
  await video.play();
  return stream;
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export class CameraError extends Error {}

function describeGetUserMediaError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  switch (name) {
    case "NotAllowedError":
      return "카메라 권한이 거부되었습니다. 주소창의 사이트 설정에서 카메라를 허용해 주세요.";
    case "NotFoundError":
      return "사용할 수 있는 카메라가 없습니다.";
    case "NotReadableError":
      return "다른 앱이 카메라를 사용 중입니다.";
    case "OverconstrainedError":
      return "요청한 해상도를 지원하는 카메라가 없습니다.";
    default:
      return `카메라를 열 수 없습니다: ${e instanceof Error ? e.message : String(e)}`;
  }
}
