import type { RunnerMode } from "../rank/types";

/**
 * 이 브라우저의 방식별 최고 기록과 튜토리얼 통과 여부 (localStorage).
 * 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서는 기록이 없는 것으로 보고 게임은 계속된다.
 */

type Store = Pick<Storage, "getItem" | "setItem">;

const BEST_KEY = "gesture-lab:runner:best:";
const TUTORIAL_KEY = "gesture-lab:runner:tutorial";

function resolve(storage?: Store): Store | null {
  if (storage) return storage;
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** 저장된 최고 기록(양의 정수). 없거나 깨졌으면 null */
export function readBest(mode: RunnerMode, storage?: Store): number | null {
  try {
    const raw = resolve(storage)?.getItem(BEST_KEY + mode);
    if (raw == null || !/^[1-9]\d*$/.test(raw)) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? value : null;
  } catch {
    return null;
  }
}

/** 저장된 것보다 클 때만 쓴다. 갱신했으면 true */
export function writeBest(mode: RunnerMode, value: number, storage?: Store): boolean {
  if (!Number.isSafeInteger(value) || value <= 0) return false;
  const best = readBest(mode, storage);
  if (best !== null && value <= best) return false;
  try {
    const store = resolve(storage);
    if (!store) return false;
    store.setItem(BEST_KEY + mode, String(value));
    return true;
  } catch {
    return false;
  }
}

export function tutorialDone(storage?: Store): boolean {
  try {
    return resolve(storage)?.getItem(TUTORIAL_KEY) === "1";
  } catch {
    return false;
  }
}

export function markTutorialDone(storage?: Store): void {
  try {
    resolve(storage)?.setItem(TUTORIAL_KEY, "1");
  } catch {
    // 저장하지 못하면 다음에 연습이 한 번 더 나올 뿐이다
  }
}
