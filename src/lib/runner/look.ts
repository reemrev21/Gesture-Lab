/**
 * 러너 장면의 그래픽 단계. 가벼운 것부터:
 * basic = 코드로만 그린 장면, model = 캐릭터·방호벽을 3D 모델로, real = 거기에 실사 질감·환경 조명·빛 번짐.
 * 고른 단계는 이 브라우저에 기억한다 (localStorage). 못 쓰는 환경에서는 기본 단계로 계속 간다.
 */

export type RunnerLook = "basic" | "model" | "real";

export const LOOKS: { look: RunnerLook; label: string; blurb: string }[] = [
  { look: "basic", label: "기본", blurb: "가장 가벼움" },
  { look: "model", label: "모델", blurb: "3D 캐릭터" },
  { look: "real", label: "실사", blurb: "질감·조명, 무거움" },
];

export const DEFAULT_LOOK: RunnerLook = "model";

type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "gesture-lab:runner:look";

function resolve(storage?: Store): Store | null {
  if (storage) return storage;
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readLook(storage?: Store): RunnerLook {
  try {
    const raw = resolve(storage)?.getItem(KEY);
    return LOOKS.find((l) => l.look === raw)?.look ?? DEFAULT_LOOK;
  } catch {
    return DEFAULT_LOOK;
  }
}

export function writeLook(look: RunnerLook, storage?: Store): void {
  try {
    resolve(storage)?.setItem(KEY, look);
  } catch {
    // 저장하지 못하면 다음에 기본 단계로 열릴 뿐이다
  }
}
