import type { ExperimentGlyph } from "@/lib/archive/experiments";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { DECK_EN } from "./deck.en";

/**
 * 쓸기와 뒤집기(006)의 덱: 이 연구실에서 쓰는 손 모양 사전.
 * 화면이 덱 상태(몇 번째 카드, 앞뒤)를 가지고, 추적기(frame.cards)는 넘김·뒤집기 카운터만 알린다.
 */

export interface DeckCard {
  /** 언어가 바뀌어도 같은 이름 (deck.en.ts 의 열쇠) */
  id: string;
  /** 앞면 이름 */
  title: string;
  glyph: ExperimentGlyph;
  /** 뒷면 설명 */
  back: string;
  /** 뒷면 작은 글씨: 이 손을 쓰는 실험 번호 */
  refs: string;
}

export const DECK: readonly DeckCard[] = [
  { id: "open", title: "편 손", glyph: { pose: "open" }, back: "손가락을 모두 폅니다. 이 카드를 쓸어 넘기고 돌려서 뒤집는 손입니다.", refs: "006" },
  { id: "pinch", title: "집게", glyph: { pose: "pinch" }, back: "엄지와 검지 끝을 모읍니다. 콩을 집고, 거울을 잡고, 카드를 뒤집습니다.", refs: "005 · 006 · 007" },
  { id: "fist", title: "주먹", glyph: { pose: "fist" }, back: "손가락을 모두 접습니다. 펀치의 시작 자세입니다.", refs: "002 · 004" },
  { id: "point", title: "가리키기", glyph: { pose: "point" }, back: "검지만 폅니다. 허공에 선을 긋는 펜입니다.", refs: "008" },
  { id: "two-pinch", title: "두 손 집게", glyph: { pose: "pinch", pair: true }, back: "양손으로 집게를 만들어 벌리고 모읍니다. 거울이 커지고 작아집니다.", refs: "007" },
  { id: "swipe", title: "쓸기", glyph: { pose: "open", rotate: -32 }, back: "편 손을 옆으로 빠르게 옮깁니다. 느리거나 비스듬하면 넘기지 않습니다.", refs: "006" },
  { id: "flip", title: "뒤집기", glyph: { pose: "open", rotate: 90 }, back: "손바닥을 보이다가 손등을 보입니다. 100° 를 넘기면 카드가 뒤집힙니다.", refs: "006" },
  { id: "poke", title: "찌르기", glyph: { pose: "point", rotate: -20 }, back: "가리키는 손을 카메라 쪽으로 콕 찌릅니다. 색을 고릅니다.", refs: "008" },
];

/** 그 언어로 보일 카드. 영어는 deck.en.ts 에서 앞면 이름·뒷면 설명을 바꿔 끼운다 */
export function localizeCard(card: DeckCard, locale: Locale): DeckCard {
  if (locale === "ko") return card;
  const en = DECK_EN[card.id];
  return en ? { ...card, ...en } : card;
}

/** 거울 화면에서 왼쪽으로 쓸면 다음 카드, 오른쪽으로 쓸면 이전 카드 */
export const SWIPE_STEP = { left: 1, right: -1 } as const;

/** 순환 인덱스 */
export function stepIndex(index: number, n: number, step: number): number {
  return (((index + step) % n) + n) % n;
}

/**
 * 가장 가까운 360° 배수 (넘긴 새 카드는 앞면으로 온다).
 * 딱 중간(180° 등)이면 0 에서 먼 쪽으로 정해 돌던 방향으로 마저 돈다.
 */
export function frontAngle(baseAngle: number): number {
  const q = baseAngle / 360;
  return Math.sign(q) * Math.round(Math.abs(q)) * 360 + 0;
}

const FACE: Record<Locale, { front: string; back: string }> = {
  ko: { front: "앞면", back: "뒷면" },
  en: { front: "Front", back: "Back" },
};

/** 지금 보이는 면 */
export function faceOf(angle: number, locale: Locale = DEFAULT_LOCALE): string {
  const a = ((angle % 360) + 360) % 360;
  return a > 90 && a < 270 ? FACE[locale].back : FACE[locale].front;
}

/**
 * 누적 카운터를 읽는다. 늘었으면 그만큼 일어난 것이고,
 * 줄었으면(초기화) 이벤트로 치지 않고 지난 값만 맞춘다.
 */
export function consumeCounter(seen: number, now: number): { fire: number; seen: number } {
  return { fire: now > seen ? now - seen : 0, seen: now };
}
