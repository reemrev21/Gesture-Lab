import { type PinchOptions, type PinchReleaseReason, PinchTracker } from "@/lib/gesture/pinch";
import type { Vec2 } from "@/lib/gesture/types";
import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import { type BeanGame, formatMs } from "./game";
import type { Layout } from "./layout";

/**
 * 플레이 루프의 한 프레임. rAF/React 와 무관한 순수 함수라 테스트할 수 있다.
 *
 * 집게 판정은 전역 파이프라인(`frame.pinch`)의 결과를 쓰지 않고, 게임이 자체 `PinchTracker` 를
 * `frame.pinchRatio` 로 돌린다. 콩을 들고 빠르게 옮길 때 손끝 좌표가 튀거나 추적이 잠깐
 * 끊겨도 놓지 않도록, 전역 설정보다 너그러운 값을 쓴다.
 */

export type LoopEvent = "grab" | "drop" | "score" | "finish" | "tick";
export type HandHint = "none" | "ready" | "playing";

/**
 * 게임 전용 집게 판정 값. 전역 `config.pinch`(0.25/0.4)는 실측 없이 둔 초기값이라 게임에서는 더 너그럽게 잡는다.
 * - close 0.35: 손끝 랜드마크는 꼭 맞붙여도 2~3.5cm 떨어진 값으로 나오는 일이 많다(손바닥 길이 9~10cm 기준 비율 0.2~0.37).
 *   0.25 는 세게 꼬집어야만 넘던 값이라 올렸다. 실측 뒤 조정할 것 (D 키 디버그 줄에 비율이 보인다)
 * - open 0.55: 들고 있는 동안은 손가락이 꽤 벌어져야 놓는다 (close 와의 히스테리시스 0.2)
 * - releaseFrames 3: 놓기는 세 인식 프레임 연속(약 100ms). 한두 프레임 튀는 비율은 무시
 * - graceMs 800: 추적이 끊겨도 0.8초 안에 돌아오면 계속 든 것으로 본다
 */
export const GAME_PINCH: PinchOptions = { close: 0.35, open: 0.55, frames: 2, releaseFrames: 3, graceMs: 800 };

/** count30 에서 남은 시간이 이 값들을 처음 지날 때 tick 소리 */
const TICK_AT_MS = [3000, 2000, 1000];

/** 루프가 매 프레임 읽는 입력. `frame` 에서 그대로 옮겨 담는다 */
export interface GameInput {
  /** 집게 비율(엄지끝–검지끝 거리 / 손바닥 길이). 손이 없으면 null */
  ratio: number | null;
  /** 집기 지점(뷰포트 px). 손이 사라져도 마지막 값이 유지된다 */
  point: Vec2;
  visible: boolean;
  /** 인식이 돌 때마다 1씩 느는 값. 같은 값이면 새 인식 결과가 아니므로 판정기를 돌리지 않는다 */
  detectCount: number;
}

export interface LoopState {
  tracker: PinchTracker;
  /** 마지막으로 판정기에 넣은 detectCount */
  detectCount: number;
  /** 판정기가 보는 "집고 있음". 콩을 들고 있지 않아도 true 일 수 있다 */
  held: boolean;
  /** 마지막 놓기 이유. 디버그 표시용 */
  lastRelease: PinchReleaseReason | null;
  /** 다음에 울릴 TICK_AT_MS 인덱스 */
  tickIdx: number;
  finished: boolean;
}

/** 라운드마다 새 판정기로 시작한다. 이전 라운드의 집게 상태를 이어받지 않는다 */
export function createLoopState(options: PinchOptions = GAME_PINCH): LoopState {
  return {
    tracker: new PinchTracker(options),
    detectCount: -1,
    held: false,
    lastRelease: null,
    tickIdx: 0,
    finished: false,
  };
}

export function stepGame(
  game: BeanGame,
  input: GameInput,
  now: number,
  state: LoopState,
  onEvent: (e: LoopEvent) => void,
): "done" | null {
  if (state.finished) return null;

  // 새 인식 결과가 있을 때만 판정. rAF(60Hz)가 인식(~30Hz)보다 잦아 같은 비율을 두 번 세지 않게 한다
  if (input.detectCount !== state.detectCount) {
    state.detectCount = input.detectCount;
    const pinch = state.tracker.update(input.ratio, now);
    state.held = pinch.held;

    // 끌어 잡기: 쥐는 순간뿐 아니라 쥔 채 빈손이면 매 인식 프레임 다시 시도한다.
    // 콩 옆에서 먼저 쥐고 끌어와도 집히고, 빈손으로 쥐었을 때 손을 다시 벌려야만 하는 일이 없다
    if (state.held && game.heldId === null && game.grab(input.point, now)) onEvent("grab");

    if (pinch.released) {
      state.lastRelease = pinch.released;
      const landed = game.release(input.point, now, pinch.released);
      if (landed === "bowl") onEvent("score");
      else if (landed === "table") onEvent("drop");
    }
  }

  // 든 콩은 매 프레임 따라온다 (인식이 없는 프레임에도 점은 필터로 보간돼 있다)
  if (state.held) game.move(input.point);

  game.tick(now);

  if (game.phase === "playing") {
    const remaining = game.remaining(now);
    if (remaining !== null && state.tickIdx < TICK_AT_MS.length && remaining <= TICK_AT_MS[state.tickIdx]) {
      onEvent("tick");
      while (state.tickIdx < TICK_AT_MS.length && remaining <= TICK_AT_MS[state.tickIdx]) state.tickIdx += 1;
    }
  }

  if (game.phase === "done") {
    state.finished = true;
    onEvent("finish");
    return "done";
  }
  return null;
}

const TEXT = defineText({
  ko: {
    beans: (n: number) => `${n}알`,
    pinch: "집게",
    bean: "콩",
    release: "놓기",
  },
  en: {
    beans: (n: number) => `${n} ${n === 1 ? "bean" : "beans"}`,
    pinch: "pinch",
    bean: "bean",
    release: "release",
  },
});

/** count30 HUD 의 넣은 개수 글자 (`3알`). 시작 전 HUD 도 이것을 쓴다 */
export function beanCount(n: number, locale: Locale = DEFAULT_LOCALE): string {
  return TEXT[locale].beans(n);
}

/** HUD 글자. time10 은 경과 시간, count30 은 남은 시간 */
export function hudText(game: BeanGame, now: number, locale: Locale = DEFAULT_LOCALE): { timer: string; count: string } {
  if (game.mode === "time10") {
    return { timer: formatMs(game.elapsed(now)), count: `${game.inBowl} / ${game.beans.length}` };
  }
  return { timer: formatMs(game.remaining(now) ?? 0), count: beanCount(game.inBowl, locale) };
}

export function hintFor(game: BeanGame, input: Pick<GameInput, "visible">): HandHint {
  if (!input.visible) return "none";
  return game.phase === "ready" ? "ready" : "playing";
}

/**
 * 디버그 줄. 예: `집게 0.18 ● · 콩 23/36px · 놓기 lost`
 * (● 집고 있음, ○ 벌림, — 손 없음. 콩 = 가장 가까운 탁자 콩까지 거리/집기 반경, 탁자에 콩이 없으면 —)
 */
export function debugText(
  game: Pick<BeanGame, "nearestTableDistance" | "layout">,
  input: Pick<GameInput, "ratio" | "point">,
  state: Pick<LoopState, "held" | "lastRelease">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = TEXT[locale];
  const ratio = input.ratio === null ? "—" : input.ratio.toFixed(2);
  const held = state.held ? "●" : "○";
  const d = game.nearestTableDistance(input.point);
  const bean = d === null ? "—" : `${Math.round(d)}/${Math.round(game.layout.grabR)}px`;
  const release = state.lastRelease ? ` · ${t.release} ${state.lastRelease}` : "";
  return `${t.pinch} ${ratio} ${held} · ${t.bean} ${bean}${release}`;
}

export type EdgeSide = "left" | "right" | "top" | "bottom";

export interface EdgeContact {
  /** 집기 링이 걸친 변. 어느 변에도 닿지 않았으면 null */
  side: EdgeSide | null;
  /** 0(링 가장자리가 변에 닿음) ~ 1(집기 지점이 변 위거나 바깥) */
  strength: number;
}

/**
 * 집기 지점이 놀이 영역 경계(bounds)에 닿았는지. 집기 링(반지름 grabR)이 변에 걸치기 시작하면
 * 그 변과 세기를 돌려준다. 모서리에서는 더 가까운 변. 경계 표시가 이 값으로 밝아진다
 */
export function edgeContact(bounds: Layout["bounds"], point: Vec2, grabR: number): EdgeContact {
  const sides: [EdgeSide, number][] = [
    ["left", point.x - bounds.x0],
    ["right", bounds.x1 - point.x],
    ["top", point.y - bounds.y0],
    ["bottom", bounds.y1 - point.y],
  ];
  let [side, d] = sides[0];
  for (const [s, v] of sides) if (v < d) [side, d] = [s, v];
  if (d >= grabR) return { side: null, strength: 0 };
  return { side, strength: Math.min(1, 1 - d / grabR) };
}
