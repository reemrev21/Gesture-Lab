import { config } from "../config";
import { DEFAULT_LOCALE, defineText, type Locale } from "../i18n";

export type CameraFailure = "insecure" | "unsupported" | "denied" | "missing" | "busy" | "overconstrained" | "other";

const TEXT = defineText<Record<CameraFailure, (detail: string) => string>>({
  ko: {
    insecure: () => "카메라는 HTTPS 또는 localhost 에서만 사용할 수 있습니다.",
    unsupported: () => "이 브라우저는 카메라 접근(getUserMedia)을 지원하지 않습니다.",
    denied: () => "카메라 권한이 거부되었습니다. 주소창의 사이트 설정에서 카메라를 허용해 주세요.",
    missing: () => "사용할 수 있는 카메라가 없습니다.",
    busy: () => "다른 앱이 카메라를 사용 중입니다.",
    overconstrained: () => "요청한 해상도를 지원하는 카메라가 없습니다.",
    other: (detail) => `카메라를 열 수 없습니다: ${detail}`,
  },
  en: {
    insecure: () => "The camera only works over HTTPS or on localhost.",
    unsupported: () => "This browser does not support camera access (getUserMedia).",
    denied: () => "Camera permission was denied. Allow the camera in the site settings next to the address bar.",
    missing: () => "No camera is available.",
    busy: () => "Another app is using the camera.",
    overconstrained: () => "No camera supports the requested resolution.",
    other: (detail) => `Could not open the camera: ${detail}`,
  },
});

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!window.isSecureContext) throw new CameraError("insecure");
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("unsupported");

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
    throw new CameraError(getUserMediaFailure(e), e instanceof Error ? e.message : String(e));
  }

  video.srcObject = stream;
  await video.play();
  return stream;
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export class CameraError extends Error {
  constructor(
    readonly reason: CameraFailure,
    readonly detail = "",
  ) {
    super(TEXT[DEFAULT_LOCALE][reason](detail));
  }

  /** 화면에 보여 줄 문장 */
  describe(locale: Locale): string {
    return TEXT[locale][this.reason](this.detail);
  }
}

function getUserMediaFailure(e: unknown): CameraFailure {
  const name = e instanceof DOMException ? e.name : "";
  switch (name) {
    case "NotAllowedError":
      return "denied";
    case "NotFoundError":
      return "missing";
    case "NotReadableError":
      return "busy";
    case "OverconstrainedError":
      return "overconstrained";
    default:
      return "other";
  }
}
