import { getAudioContext, unlockAudio } from "./context";

/**
 * 콩 옮기기 효과음. 파일 없이 WebAudio 로 합성한다.
 * AudioContext 가 없는 환경(SSR·구형 브라우저)에서는 모든 메서드가 조용히 아무 일도 하지 않는다.
 */

export interface Sfx {
  /** 사용자 동작 안에서 호출: AudioContext 생성·resume */
  unlock(): void;
  grab(): void;
  drop(): void;
  /** nth = 이번 판에서 몇 번째 콩인지 (1부터). 음높이가 반음씩 올라가 12 에서 멈춘다 */
  score(nth: number): void;
  finish(): void;
  tick(): void;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
}

export const MUTED_STORAGE_KEY = "gesture-lab:muted";

/** 도(523Hz)에서 반음씩 올라가 한 옥타브(12반음)에서 멈춘다 */
export function scoreHz(nth: number): number {
  const steps = Math.min(Math.max(nth, 1) - 1, 12);
  return 523 * 2 ** (steps / 12);
}

/** 기본 소리값(Hz, ms, gain) */
const TONES = {
  grab: { type: "sine", hz: 1200, ms: 40, gain: 0.08 },
  drop: { type: "triangle", hz: 180, ms: 90, gain: 0.15 },
  tick: { type: "square", hz: 880, ms: 30, gain: 0.06 },
} as const satisfies Record<string, Tone>;

const FINISH_HZ = [523, 659, 784];
const FINISH_GAP_MS = 90;

interface Tone {
  type: OscillatorType;
  hz: number;
  ms: number;
  gain: number;
}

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
export function createSfx(): Sfx {
  let muted = readMuted();

  /** gain 을 2ms 에 올리고 길이 끝까지 지수 감쇠하는 단음 */
  const play = (tone: Tone, delayMs = 0): void => {
    if (muted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delayMs / 1000;
      const t1 = t0 + tone.ms / 1000;
      const osc = ctx.createOscillator();
      osc.type = tone.type;
      osc.frequency.value = tone.hz;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(tone.gain, t0 + 0.002);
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
    unlock: () => unlockAudio(),
    grab: () => play(TONES.grab),
    drop: () => play(TONES.drop),
    score: (nth) => play({ type: "sine", hz: scoreHz(nth), ms: 120, gain: 0.18 }),
    finish: () => {
      FINISH_HZ.forEach((hz, i) => play({ type: "sine", hz, ms: i === FINISH_HZ.length - 1 ? 180 : 120, gain: 0.16 }, i * FINISH_GAP_MS));
    },
    tick: () => play(TONES.tick),
    get muted() {
      return muted;
    },
    setMuted(next) {
      muted = next;
      writeMuted(next);
    },
  };
}
