import type { Localized } from "@/lib/i18n";
import { BLADE } from "./options";

export type FruitKind = "watermelon" | "orange" | "apple" | "lemon" | "kiwi" | "strawberry" | "banana";
export type Kind = FruitKind | "bomb";

export interface KindSpec {
  /** 디버그 판정 기록에 쓰는 이름 */
  label: Localized<string>;
  /** 보이는 반지름, 뷰포트 짧은 변 비율 (바나나는 길이의 절반) */
  size: number;
  /** 판정원 반지름, 짧은 변 비율. 과일은 너그럽게 키우고 폭탄은 보이는 그대로 */
  hitR: number;
  /** 즙 알갱이·얼룩 색 */
  juice: string;
  /** 슬라이스 음높이 배수 (작은 과일일수록 높다) */
  pitch: number;
}

/** 과일 정의 표. 새 과일은 여기에 한 줄 + art.ts 에 그림 두 개 */
export const KINDS: Record<Kind, KindSpec> = {
  watermelon: { label: { ko: "수박", en: "watermelon" }, size: 0.13, hitR: 0.13 * BLADE.hitScale, juice: "#e8283f", pitch: 0.75 },
  orange: { label: { ko: "오렌지", en: "orange" }, size: 0.1, hitR: 0.1 * BLADE.hitScale, juice: "#ff8c1a", pitch: 1 },
  apple: { label: { ko: "사과", en: "apple" }, size: 0.1, hitR: 0.1 * BLADE.hitScale, juice: "#f3ecc6", pitch: 1 },
  lemon: { label: { ko: "레몬", en: "lemon" }, size: 0.09, hitR: 0.09 * BLADE.hitScale, juice: "#f6ea6e", pitch: 1.1 },
  kiwi: { label: { ko: "키위", en: "kiwi" }, size: 0.09, hitR: 0.09 * BLADE.hitScale, juice: "#8ed04a", pitch: 1.1 },
  strawberry: { label: { ko: "딸기", en: "strawberry" }, size: 0.08, hitR: 0.08 * BLADE.hitScale, juice: "#ef3d5a", pitch: 1.25 },
  // 바나나는 길쭉해서 판정은 그림 중심의 원(0.07)으로 한다
  banana: { label: { ko: "바나나", en: "banana" }, size: 0.12, hitR: 0.07 * BLADE.hitScale, juice: "#f5e7b0", pitch: 0.95 },
  bomb: { label: { ko: "폭탄", en: "bomb" }, size: 0.085, hitR: 0.085, juice: "#222", pitch: 1 },
};

export const FRUIT_KINDS: readonly FruitKind[] = ["watermelon", "orange", "apple", "lemon", "kiwi", "strawberry", "banana"];

export const isFruit = (k: Kind): k is FruitKind => k !== "bomb";
