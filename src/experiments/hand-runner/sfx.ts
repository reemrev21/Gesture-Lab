import { getAudioContext, unlockAudio } from "@/lib/audio/context";
import { MUTED_STORAGE_KEY } from "@/lib/audio/sfx";
import type { RunnerEvent } from "@/lib/runner/game";

/**
 * 핸드 러너 효과음. 파일 없이 WebAudio 로 합성한다 (콩 옮기기 sfx 와 같은 방식).
 * AudioContext 가 없는 환경에서는 모든 메서드가 조용히 아무 일도 하지 않는다.
 * 음소거 값은 다른 게임과 같은 키를 쓴다.
 */

export type RunnerSound = RunnerEvent["type"] | "count" | "go";

export interface RunnerSfx {
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  /** 사용자 동작 안에서 호출: AudioContext 생성·resume */
  unlock(): void;
  play(sound: RunnerSound): void;
}

interface Tone {
  type: OscillatorType;
  hz: number;
  ms: number;
  gain: number;
  /** 앞 음이 시작한 뒤 이만큼 지나 시작 */
  afterMs?: number;
}

/** 소리마다 단음 하나 또는 짧은 음 여럿 */
export const RUNNER_TONES: Record<RunnerSound, readonly Tone[]> = {
  moved: [{ type: "sine", hz: 660, ms: 50, gain: 0.07 }],
  bumped: [{ type: "triangle", hz: 150, ms: 70, gain: 0.12 }],
  opened: [
    { type: "sine", hz: 587, ms: 80, gain: 0.14 },
    { type: "sine", hz: 880, ms: 140, gain: 0.14, afterMs: 70 },
  ],
  evaded: [{ type: "sine", hz: 988, ms: 60, gain: 0.08 }],
  multUp: [
    { type: "triangle", hz: 784, ms: 80, gain: 0.13 },
    { type: "triangle", hz: 1175, ms: 160, gain: 0.13, afterMs: 80 },
  ],
  crashed: [
    { type: "sawtooth", hz: 110, ms: 220, gain: 0.18 },
    { type: "square", hz: 70, ms: 260, gain: 0.1, afterMs: 20 },
  ],
  newRecord: [
    { type: "sine", hz: 523, ms: 110, gain: 0.16 },
    { type: "sine", hz: 659, ms: 110, gain: 0.16, afterMs: 90 },
    { type: "sine", hz: 784, ms: 110, gain: 0.16, afterMs: 180 },
    { type: "sine", hz: 1047, ms: 260, gain: 0.16, afterMs: 270 },
  ],
  finished: [
    { type: "sine", hz: 784, ms: 120, gain: 0.14 },
    { type: "sine", hz: 523, ms: 240, gain: 0.14, afterMs: 110 },
  ],
  count: [{ type: "square", hz: 660, ms: 70, gain: 0.06 }],
  go: [{ type: "square", hz: 1320, ms: 180, gain: 0.07 }],
};

function readMuted(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(MUTED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTED_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // 저장소가 막혀 있어도 이번 세션 안에서는 동작한다
  }
}

/** 초기 muted 는 localStorage 값, 없으면 false */
export function createRunnerSfx(): RunnerSfx {
  let muted = readMuted();

  /** gain 을 2ms 에 올리고 길이 끝까지 지수 감쇠하는 단음 */
  const tone = (t: Tone): void => {
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + (t.afterMs ?? 0) / 1000;
      const t1 = t0 + t.ms / 1000;
      const osc = ctx.createOscillator();
      osc.type = t.type;
      osc.frequency.value = t.hz;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(t.gain, t0 + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);
      osc.connect(gain).connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(t1 + 0.01);
    } catch {
      // 소리 실패는 게임 진행에 영향을 주지 않는다
    }
  };

  return {
    get muted() {
      return muted;
    },
    setMuted(next) {
      muted = next;
      writeMuted(next);
    },
    unlock: () => unlockAudio(),
    play(sound) {
      if (muted) return;
      for (const t of RUNNER_TONES[sound]) tone(t);
    },
  };
}
