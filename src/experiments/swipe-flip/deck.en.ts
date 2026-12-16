import type { DeckCard } from "./deck";

/** 영어 화면의 카드 글자. deck.ts 의 카드 id 마다 하나씩 */
export const DECK_EN: Record<string, Pick<DeckCard, "title" | "back">> = {
  open: {
    title: "Open hand",
    back: "Spread all your fingers. This is the hand that swipes this card away and turns it over.",
  },
  pinch: {
    title: "Pinch",
    back: "Touch your thumb and index fingertips together. It picks up beans, grabs the mirror and flips cards.",
  },
  fist: { title: "Fist", back: "Curl all your fingers in. It's the starting pose for a punch." },
  point: { title: "Point", back: "Raise only your index finger. It's the pen that draws lines in the air." },
  "two-pinch": {
    title: "Two-hand pinch",
    back: "Pinch with both hands, then pull them apart or bring them together. The mirror grows and shrinks.",
  },
  swipe: {
    title: "Swipe",
    back: "Move an open hand quickly to the side. Slow or slanted moves don't turn the card.",
  },
  flip: {
    title: "Flip",
    back: "Show your palm, then the back of your hand. Past 100°, the card flips over.",
  },
  poke: { title: "Poke", back: "Jab a pointing finger toward the camera. It picks a color." },
};
