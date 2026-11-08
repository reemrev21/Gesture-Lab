/** 페이지 전체가 함께 쓰는 AudioContext. 서버·미지원 브라우저에서는 null. */
let shared: AudioContext | null = null;

type WebkitWindow = typeof window & { webkitAudioContext?: typeof AudioContext };

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (shared && shared.state !== "closed") return shared;
  try {
    const Ctor = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!Ctor) return null;
    shared = new Ctor();
    return shared;
  } catch {
    return null;
  }
}

/** 사용자 클릭 안에서 불러 소리를 잠금 해제한다. 만들고 resume 만 하며 소리는 내지 않는다. 예외는 삼킨다. */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
  } catch {
    // 소리 잠금 해제 실패는 게임 진행에 영향을 주지 않는다.
  }
}
