# 두 손 확대 (007) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 두 손 집게로 카메라 거울 영상을 1~4× 확대·축소하고, 두 손이 가까워질 때 인식이 흔들린 거리를 자에 기록하는 연구 항목 007 을 공개한다.

**Architecture:** 순수 TS `ZoomTracker`(`src/lib/gesture/zoom.ts`)가 손별 `PinchTracker` 둘과 1D One Euro 거리 필터를 품고, 파이프라인이 매 인식 프레임 `TwoHandPunchTracker` 결과(`norm`·`pinchRatio` 를 덧붙임)를 넣어 `frame.zoom` 에 쓴다. 화면 `TwoHandZoom.tsx` 는 공용 스트림을 자기 `<video>` 에 붙여 `transform` 으로 확대하고, rAF 에서 `frame.zoom` 을 읽어 DOM 에 직접 쓴다. 초기화 요청은 작은 모듈 `zoom-reset.ts` 의 카운터로 파이프라인에 전달한다.

**Tech Stack:** Next.js 16.4.5 App Router, React 19.3, TypeScript, zustand, @mediapipe/tasks-vision, vitest, CSS Modules.

**Spec:** `docs/superpowers/specs/2026-11-06-two-hand-zoom-design.md`

## Global Constraints

- 공용 파일(`config.ts`, `frame.ts`, `pipeline.ts`, `status-store.ts`, `use-hand-tracking.ts`, `ExperimentView.tsx`, `experiments.ts`)은 **덧붙이기만** 한다. `Write` 로 덮어쓰지 않고 `Edit`(또는 같은 효과의 끼워 넣기)로 줄을 더한다. 남의 줄을 옮기거나 지우지 않는다. 004·005 가 같은 트리에서 미커밋으로 진행 중이다.
- `src/lib/gesture/pinch.ts`, `pinch.test.ts` 는 005 의 것이다. 고치지 않는다. `new PinchTracker(options)`, `update(ratio | null, tMs) → { held, grabbed, released: "released" | "lost" | null }`, `reset()` 를 그대로 쓴다.
- 매 프레임 값은 React state 에 넣지 않는다. `frame` 에 쓰고 rAF 로 읽어 DOM 에 직접 쓴다. React state 는 기록 개수·안내 문구처럼 드물게 바뀌는 것만.
- `getUserMedia` 를 다시 부르지 않는다. `useHandTracking` 이 연 스트림 하나를 같이 쓴다.
- 거리 단위: 두 손바닥 중심의 영상 정규화 좌표로 `sqrt((Δx·W)² + (Δy·H)²) / W`. 0 = 붙음, 1 = 영상 폭.
- 값: `min 1`, `max 4`, `dMin 0.05`, `flickerMs 300`, `edgeMargin 0.1`, 기록 상한 `200`, 띠 백분위 `10~90`, 띠 최소 기록 `3`. 집게 임계는 `config.pinch`(0.25 / 0.40 / 2 / 300).
- UI 문구는 한국어. 스펙 6절·7절의 문구를 글자 그대로 쓴다.
- Next.js 는 학습 데이터와 다를 수 있다. 화면 코드를 쓰기 전에 `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` 와 `02-guides/lazy-loading.md` 를 읽는다.
- 커밋·스테이징은 하지 않는다 (사용자 규칙). 각 작업 끝의 "커밋 제안" 단계는 메시지를 원장에 적어 두는 것으로 끝난다.

## Review Focus

- 두 손이 **같은 프레임에 함께** 사라지면 끊김을 기록하지 않는다 (한 손만 남는 것이 끊김). → Task 2 테스트 "두 손이 함께 사라지면 끊김이 아니다".
- 직전 프레임 거리가 없는데(한 손만 보이다가) 같은 손 분류가 생기면 기록 없이 넘어가고 터지지 않는다. → Task 2 테스트 "거리 없이 같은 손이 되면 기록하지 않는다".
- 영상 크기가 0×0(메타데이터 전)이면 거리 `null`, 배율 불변, NaN 이 새지 않는다. → Task 2 테스트 "영상 크기가 0 이면 거리가 없다".
- 잡는 중 한 손이 유예 안에 사라져 `lost` 로 놓이면 배율이 멈추고 깜빡임으로 세지 않는다. → Task 2 테스트 "사라져서 놓인 것은 깜빡임이 아니다".
- 입력란에 포커스가 있을 때 R 을 눌러도 초기화되지 않는다. → Task 5 는 `isTypingTarget`(005, `keys.test.ts` 가 검증)을 쓴다. 손 확인 목록에 둔다.

---

### Task 1: `HandMeasure` 에 `norm`·`pinchRatio` 덧붙이기

**Files:**
- Modify: `src/lib/gesture/two-hand.ts` (`HandMeasure`, `emptyHandMeasure`, `TwoHandPunchTracker.update` 의 `measure`)
- Test: `src/lib/gesture/two-hand.test.ts` (끝에 `describe` 추가)

**Interfaces:**
- Consumes: `cursorAnchor(lms, "palmCenter"): Vec2`, `pinchRatio(world): number` (`./features`).
- Produces: `HandMeasure.norm: Vec2` (고른 손의 손바닥 중심, 영상 정규화 좌표, 손이 없으면 마지막 값. 초기 `{0,0}`), `HandMeasure.pinchRatio: number | null` (손이 없으면 `null`). Task 3 이 읽는다.

- [ ] **Step 1: 실패하는 테스트 쓰기** — `two-hand.test.ts` 끝에:

```ts
import { pinchRatio } from "./features";

describe("HandMeasure 의 norm·pinchRatio", () => {
  it("고른 손의 손바닥 중심(정규화)과 집게 비율을 낸다", () => {
    const f = new TwoHandPunchTracker().update([hand("Right", 700)], VIDEO, 0);
    expect(f.Right.norm.x).toBeCloseTo(0.7);
    expect(f.Right.norm.y).toBeCloseTo(0.5);
    expect(f.Right.pinchRatio).toBeCloseTo(pinchRatio(FIST));
    expect(f.Left.pinchRatio).toBeNull();
  });

  it("같은 손이 둘이면 점수 높은 쪽의 값이다", () => {
    const f = new TwoHandPunchTracker().update([hand("Right", 300, 0.5), hand("Right", 700, 0.9)], VIDEO, 0);
    expect(f.duplicate).toBe(true);
    expect(f.Right.norm.x).toBeCloseTo(0.7);
  });

  it("손이 사라지면 norm 은 마지막 값, pinchRatio 는 null", () => {
    const t = new TwoHandPunchTracker();
    t.update([hand("Left", 200)], VIDEO, 0);
    const f = t.update([], VIDEO, DT);
    expect(f.Left.visible).toBe(false);
    expect(f.Left.norm.x).toBeCloseTo(0.2);
    expect(f.Left.pinchRatio).toBeNull();
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/gesture/two-hand.test.ts`
  Expected: FAIL, `norm` 이 undefined 라 `toBeCloseTo` 에서 실패 (또는 타입 오류).

- [ ] **Step 3: 구현** — `HandMeasure` 에 `norm: Vec2`, `pinchRatio: number | null` 필드와 주석을 덧붙이고, `emptyHandMeasure()` 에 `norm: { x: 0, y: 0 }, pinchRatio: null` 을 더한다. `TwoHandPunchTracker` 에 `lastNorm: Record<Hand, Vec2>` 를 두고 `measure()` 에서 `input` 이 있으면 `cursorAnchor(input.landmarks, "palmCenter")` 로 갱신, 반환에 `norm: this.lastNorm[hand]`, `pinchRatio: input ? pinchRatio(input.world) : null` 을 넣는다. `./features` 에서 두 함수를 import 한다.

- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/lib/gesture/two-hand.test.ts`
  Expected: PASS (기존 테스트 포함 전부).

- [ ] **Step 5: 타입 확인** — Run: `pnpm typecheck`
  Expected: 오류 없음. (`frame.ts` 의 `emptyHandMeasure()` 로 초기값이 맞춰진다.)

- [ ] **Step 6: 커밋 제안 (실행 안 함)** — `two-hand: 손별 손바닥 중심(정규화)과 집게 비율을 HandMeasure 에 추가`

---

### Task 2: `ZoomTracker` — 확대 배율·기록·띠 (순수 TS)

**Files:**
- Create: `src/lib/gesture/zoom.ts`
- Test: `src/lib/gesture/zoom.test.ts`

**Interfaces:**
- Consumes: `PinchTracker`, `PinchOptions`, `DEFAULT_PINCH_OPTIONS` (`./pinch`); `OneEuroFilter`, `OneEuroParams` (`./one-euro`); `Hand`, `HANDS` (`./two-hand`); `Size`, `Vec2` (`./types`).
- Produces (Task 3·5 가 쓴다):

```ts
export type ZoomRecordKind = "drop" | "duplicate" | "flicker";
export interface ZoomRecord { kind: ZoomRecordKind; distance: number; t: number }
export interface ZoomHandInput { visible: boolean; norm: Vec2 | null; pinchRatio: number | null }
export interface ZoomInput { Left: ZoomHandInput; Right: ZoomHandInput; duplicate: boolean }
export interface ZoomHandState { pinched: boolean; ratio: number | null }
/** total 은 상한과 무관하게 누적된 전체 기록 수. 화면이 "새 기록이 생겼다"를 아는 기준 */
export interface ZoomCounts { drop: number; duplicate: number; flicker: number; total: number }
export interface ZoomFrame {
  scale: number; grabbing: boolean; distance: number | null;
  byHand: Record<Hand, ZoomHandState>; records: readonly ZoomRecord[]; counts: ZoomCounts;
}
export interface ZoomOptions {
  min: number; max: number; dMin: number; flickerMs: number; edgeMargin: number; maxRecords: number;
  distanceFilter: OneEuroParams; pinch: PinchOptions;
}
export const DEFAULT_ZOOM_OPTIONS: ZoomOptions; // 1, 4, 0.05, 300, 0.1, 200, {1.0, 0.007, 1.0}, DEFAULT_PINCH_OPTIONS
export function emptyZoomFrame(): ZoomFrame; // scale 1, grabbing false, distance null, 손별 {false, null}, [] , 0들
export function handDistance(a: Vec2, b: Vec2, video: Size): number; // sqrt((Δx·W)²+(Δy·H)²)/W
export function percentileBand(distances: readonly number[], lo = 0.1, hi = 0.9): [number, number] | null; // 3개 미만 null
export class ZoomTracker {
  constructor(options?: Partial<ZoomOptions>);
  update(input: ZoomInput, video: Size, tMs: number): ZoomFrame;
  reset(): void;
}
```

동작 (스펙 5.2 를 코드 순서로):
1. 손마다 `ratio = visible ? pinchRatio : null` 을 `PinchTracker.update(ratio, tMs)` 에 넣는다.
2. `bothVisible = L.visible && R.visible && video.width > 0`. 그러면 `d = filter(handDistance(L.norm, R.norm, video), tMs)`, 아니면 `d = null` 이고 `filter.reset()`.
3. 기록 (거리는 모두 **직전 프레임의 `d`**, 그것이 `null` 이면 기록하지 않는다):
   - `duplicate`: `input.duplicate && !prev.duplicate`.
   - `drop`: 직전 두 손 보임 && 이번에 **정확히 한 손만** 안 보임 && 이번 프레임에 `duplicate` 기록이 없음 && 사라진 손의 마지막 `norm` 이 가장자리(`x < m || x > 1−m || y < m || y > 1−m`, `m = edgeMargin`) 밖.
   - `flicker`: `prev.grabbing` 이고 어느 손의 `released === "released"` 면 `pending = { hand, t: tMs, distance: d ?? prev.d }` 를 둔다. 이후 프레임에서 같은 손이 `grabbed` 이고 `tMs − pending.t ≤ flickerMs` 면 기록 (`distance: pending.distance`, `t: tMs`), pending 삭제. `flickerMs` 를 넘기면 pending 삭제. `released === "lost"` 는 pending 을 만들지 않는다.
   - 기록이 `maxRecords` 를 넘으면 앞에서 버린다. `counts.total` 은 계속 늘린다.
4. 잡음: `grabbing = bothVisible && d !== null && held.L && held.R && !input.duplicate`. 잡기 시작 프레임에 `d0 = max(d, dMin)`, `s0 = scale`. 잡는 동안 `scale = clamp(s0·d/d0, min, max)`; 결과가 `min` 또는 `max` 에 닿으면 `s0 = scale`, `d0 = max(d, dMin)` 로 옮긴다. 잡음이 끝나면 `scale` 은 그대로.
5. 출력: `byHand[hand] = { pinched: held, ratio: visible ? pinchRatio : null }`, `records` 는 내부 배열 그대로(읽기 전용 타입), `counts` 는 복사.

`reset()`: 기록·개수 비움, `scale = min`, grabbing·prev·pending 초기화, 필터 reset, `PinchTracker` 둘 reset.

`percentileBand`: 오름차순 정렬 후 `idx = p·(n−1)`, 정수부 `i`, 소수부 `f` 로 `v[i] + (v[i+1] − v[i])·f` 선형 보간.

- [ ] **Step 1: 실패하는 테스트 쓰기** — `zoom.test.ts`. 헬퍼:

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_ZOOM_OPTIONS, ZoomTracker, handDistance, percentileBand, type ZoomFrame, type ZoomInput } from "./zoom";

const DT = 33;
const VIDEO = { width: 1000, height: 1000 };
/** 테스트는 필터 지연 없이 본다 */
const NO_FILTER = { minCutoff: 1e6, beta: 0, dCutoff: 1e6 };
const make = (o: Partial<typeof DEFAULT_ZOOM_OPTIONS> = {}) => new ZoomTracker({ distanceFilter: NO_FILTER, ...o });

type H = [x: number, y: number, ratio: number] | null;
const OPEN = 0.8;
const CLOSED = 0.2;
function input(L: H, R: H, duplicate = false): ZoomInput {
  const h = (v: H) => (v ? { visible: true, norm: { x: v[0], y: v[1] }, pinchRatio: v[2] } : { visible: false, norm: null, pinchRatio: null });
  return { Left: h(L), Right: h(R), duplicate };
}
/** 프레임 열을 33ms 간격으로 먹이고 마지막 결과를 돌려준다. t0 로 이어서 먹일 수 있다 */
function feed(t: ZoomTracker, frames: ZoomInput[], t0 = 0): ZoomFrame {
  let f = t.update(frames[0], VIDEO, t0);
  for (let i = 1; i < frames.length; i++) f = t.update(frames[i], VIDEO, t0 + i * DT);
  return f;
}
const rep = (f: ZoomInput, n: number) => Array.from({ length: n }, () => f);
/** 두 손이 x 축으로 d 만큼 떨어져 집게를 잡은 프레임 */
const grab = (d: number) => input([0.5 - d / 2, 0.5, CLOSED], [0.5 + d / 2, 0.5, CLOSED]);
const open = (d: number) => input([0.5 - d / 2, 0.5, OPEN], [0.5 + d / 2, 0.5, OPEN]);
```

테스트 (이름과 핵심 단언):

```ts
describe("handDistance", () => {
  it("영상 폭 기준이고 세로는 종횡비로 보정한다", () => {
    expect(handDistance({ x: 0, y: 0 }, { x: 1, y: 0 }, { width: 1280, height: 720 })).toBeCloseTo(1);
    expect(handDistance({ x: 0, y: 0 }, { x: 0, y: 1 }, { width: 1280, height: 720 })).toBeCloseTo(720 / 1280);
  });
});

describe("percentileBand", () => {
  it("3개 미만이면 없다", () => { expect(percentileBand([0.1, 0.2])).toBeNull(); });
  it("10~90 백분위를 선형 보간한다", () => {
    const b = percentileBand([0.5, 0.1, 0.3, 0.2, 0.4])!;
    expect(b[0]).toBeCloseTo(0.14); expect(b[1]).toBeCloseTo(0.46);
  });
  it("모두 같은 값이면 폭 0 인 띠", () => { expect(percentileBand([0.2, 0.2, 0.2])).toEqual([0.2, 0.2]); });
});

describe("ZoomTracker 배율", () => {
  it("두 손이 보여도 집게가 아니면 배율이 변하지 않는다", () => {
    const f = feed(make(), [...rep(open(0.2), 3), ...rep(open(0.4), 3)]);
    expect(f.grabbing).toBe(false); expect(f.scale).toBe(1); expect(f.distance).toBeCloseTo(0.4);
  });
  it("잡은 뒤 거리가 2배면 배율도 2배", () => {
    const f = feed(make(), [...rep(grab(0.2), 3), ...rep(grab(0.4), 2)]);
    expect(f.grabbing).toBe(true); expect(f.scale).toBeCloseTo(2);
  });
  it("4에서 잘리고, 잘린 뒤 모으면 바로 작아진다", () => {
    const t = make();
    let f = feed(t, [...rep(grab(0.1), 3), ...rep(grab(0.8), 2)]);
    expect(f.scale).toBe(4);
    f = feed(t, [grab(0.4)], 10_000);
    expect(f.scale).toBeCloseTo(2);
  });
  it("1 아래로는 내려가지 않는다", () => {
    expect(feed(make(), [...rep(grab(0.4), 3), ...rep(grab(0.1), 2)]).scale).toBe(1);
  });
  it("놓으면 배율이 유지되고 두 손이 보여도 변하지 않는다", () => {
    const f = feed(make(), [...rep(grab(0.2), 3), ...rep(grab(0.4), 2), ...rep(open(0.4), 3), ...rep(open(0.1), 3)]);
    expect(f.grabbing).toBe(false); expect(f.scale).toBeCloseTo(2);
  });
  it("멀리서 다시 잡아도 첫 프레임 배율이 그대로다", () => {
    const t = make();
    feed(t, [...rep(grab(0.2), 3), ...rep(grab(0.4), 2), ...rep(open(0.4), 3)]);
    const f = feed(t, rep(grab(0.1), 3), 10_000);
    expect(f.grabbing).toBe(true); expect(f.scale).toBeCloseTo(2);
    expect(feed(t, [grab(0.2)], 20_000).scale).toBeCloseTo(4);
  });
  it("붙은 채로 잡으면 dMin 으로 보호한다", () => {
    const f = feed(make(), [...rep(grab(0), 3), ...rep(grab(0.1), 2)]);
    expect(Number.isFinite(f.scale)).toBe(true); expect(f.scale).toBeCloseTo(2); // 0.1 / 0.05
  });
  it("영상 크기가 0 이면 거리가 없다", () => {
    const t = make();
    const f = t.update(grab(0.2), { width: 0, height: 0 }, 0);
    expect(f.distance).toBeNull(); expect(f.scale).toBe(1); expect(f.grabbing).toBe(false);
  });
  it("손별 집게 상태와 비율을 낸다", () => {
    const f = feed(make(), rep(input([0.3, 0.5, CLOSED], null), 3));
    expect(f.byHand.Left).toEqual({ pinched: true, ratio: CLOSED });
    expect(f.byHand.Right).toEqual({ pinched: false, ratio: null });
  });
});

describe("ZoomTracker 기록", () => {
  it("두 손이 보이다 한 손만 남으면 끊김, 거리는 직전 거리", () => {
    const f = feed(make(), [...rep(open(0.3), 3), input([0.35, 0.5, OPEN], null)]);
    expect(f.records).toEqual([{ kind: "drop", distance: expect.closeTo(0.3), t: 3 * DT }]);
    expect(f.counts).toEqual({ drop: 1, duplicate: 0, flicker: 0, total: 1 });
  });
  it("두 손이 함께 사라지면 끊김이 아니다", () => {
    expect(feed(make(), [...rep(open(0.3), 3), input(null, null)]).records).toHaveLength(0);
  });
  it("가장자리에서 사라진 손은 끊김으로 세지 않는다", () => {
    const f = feed(make(), [...rep(input([0.05, 0.5, OPEN], [0.6, 0.5, OPEN]), 3), input(null, [0.6, 0.5, OPEN])]);
    expect(f.records).toHaveLength(0);
  });
  it("같은 손 분류는 거리와 함께 기록한다", () => {
    const f = feed(make(), [...rep(open(0.3), 3), input(null, [0.5, 0.5, OPEN], true), input(null, [0.5, 0.5, OPEN], true)]);
    expect(f.records.map((r) => r.kind)).toEqual(["duplicate"]);
    expect(f.records[0].distance).toBeCloseTo(0.3);
  });
  it("같은 손과 끊김이 한 프레임에 겹치면 같은 손만 남는다", () => {
    const f = feed(make(), [...rep(open(0.3), 3), input([0.35, 0.5, OPEN], null, true)]);
    expect(f.records.map((r) => r.kind)).toEqual(["duplicate"]);
  });
  it("거리 없이 같은 손이 되면 기록하지 않는다", () => {
    const f = feed(make(), [input(null, [0.5, 0.5, OPEN]), input(null, [0.5, 0.5, OPEN], true)]);
    expect(f.records).toHaveLength(0);
  });
  it("잡는 중 놓았다가 300ms 안에 다시 잡으면 깜빡임", () => {
    const t = make();
    feed(t, rep(grab(0.3), 3));
    // 왼손만 벌렸다(놓임) 두 프레임 → 다시 집게 두 프레임 (총 4 프레임 = 132ms)
    const f = feed(t, [...rep(input([0.35, 0.5, OPEN], [0.65, 0.5, CLOSED]), 2), ...rep(grab(0.3), 2)], 3 * DT);
    expect(f.records.map((r) => r.kind)).toEqual(["flicker"]);
    expect(f.records[0].distance).toBeCloseTo(0.3);
    expect(f.grabbing).toBe(true);
  });
  it("300ms 를 넘겨 다시 잡으면 깜빡임이 아니다", () => {
    const t = make();
    feed(t, rep(grab(0.3), 3));
    feed(t, rep(input([0.35, 0.5, OPEN], [0.65, 0.5, CLOSED]), 2), 3 * DT);
    const f = feed(t, rep(grab(0.3), 2), 3 * DT + 400);
    expect(f.records).toHaveLength(0);
  });
  it("사라져서 놓인 것은 깜빡임이 아니다", () => {
    const t = make();
    feed(t, rep(grab(0.3), 3));
    // 왼손이 유예(300ms)보다 오래 사라짐 → lost. 거리 0.3 에서 사라졌으니 끊김 1개만
    let f = feed(t, rep(input(null, [0.65, 0.5, CLOSED]), 12), 3 * DT);
    f = feed(t, rep(grab(0.3), 3), 3 * DT + 12 * DT);
    expect(f.records.map((r) => r.kind)).toEqual(["drop"]);
    expect(f.scale).toBe(1);
  });
  it("기록은 200개까지만 남기고 total 은 계속 센다", () => {
    const t = make();
    for (let i = 0; i < 205; i++) {
      t.update(open(0.3), VIDEO, i * 2 * DT);
      t.update(input([0.35, 0.5, OPEN], null), VIDEO, (i * 2 + 1) * DT);
    }
    const f = t.update(input(null, null), VIDEO, 500 * DT);
    expect(f.records).toHaveLength(200); expect(f.counts.total).toBe(205);
  });
  it("reset 으로 기록·배율·잡음이 모두 지워진다", () => {
    const t = make();
    feed(t, [...rep(grab(0.2), 3), ...rep(grab(0.4), 2), input([0.3, 0.5, CLOSED], null)]);
    t.reset();
    const f = t.update(input(null, null), VIDEO, 10_000);
    expect(f).toEqual({ ...f, scale: 1, grabbing: false, distance: null, records: [], counts: { drop: 0, duplicate: 0, flicker: 0, total: 0 } });
    expect(f.byHand.Left.pinched).toBe(false);
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/gesture/zoom.test.ts`
  Expected: FAIL, `./zoom` 모듈을 찾을 수 없음.

- [ ] **Step 3: `zoom.ts` 구현** — 위 Interfaces 와 동작 1~5 대로. 파일 머리 주석에 연구 목적(두 손이 가까울 때 흔들림을 거리와 함께 기록)을 한 문단 적는다.

- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/lib/gesture/zoom.test.ts`
  Expected: PASS 전부. 깜빡임·끊김 테스트의 프레임 수가 `PinchTracker` 의 2프레임·300ms 유예와 맞지 않아 실패하면 **테스트의 프레임 수를 고치지 말고** 먼저 `pinch.ts` 의 전이 규칙을 읽어 구현을 맞춘다. 그래도 테스트 전제가 틀렸다면 원장에 Ruling 을 남기고 프레임 수를 고친다.

- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `zoom: 두 손 거리로 배율을 잡는 ZoomTracker 와 흔들림 기록·백분위 띠 추가`

---

### Task 3: 설정·프레임·파이프라인 연결과 초기화 요청

**Files:**
- Create: `src/lib/zoom-reset.ts`
- Modify: `src/lib/config.ts` (끝에 `zoom` 항목), `src/lib/frame.ts` (`FrameState.zoom`, `createInitialFrame`), `src/lib/pipeline.ts` (필드 1개, `update` 끝에 블록)
- Test: `src/lib/zoom-reset.test.ts`

**Interfaces:**
- Consumes: Task 2 의 `ZoomTracker`, `ZoomFrame`, `ZoomOptions`, `emptyZoomFrame`; Task 1 의 `HandMeasure.norm`·`pinchRatio`.
- Produces:
  - `config.zoom: Omit<ZoomOptions, "pinch">` = `{ min: 1, max: 4, dMin: 0.05, flickerMs: 300, edgeMargin: 0.1, maxRecords: 200, distanceFilter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } }` (`satisfies`).
  - `frame.zoom: ZoomFrame` (초기 `emptyZoomFrame()`).
  - `zoom-reset.ts`: `requestZoomReset(): void` (요청 카운트 +1), `takeZoomReset(): boolean` (요청이 있었으면 true 를 돌려주고 0 으로). 구독 없이 파이프라인이 매 프레임 꺼내 간다. 세션이 바뀌어도 리스너가 새지 않는다.

- [ ] **Step 1: 실패하는 테스트** — `zoom-reset.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { requestZoomReset, takeZoomReset } from "./zoom-reset";

describe("zoom-reset", () => {
  it("요청이 없으면 false", () => { expect(takeZoomReset()).toBe(false); });
  it("요청은 한 번만 꺼내진다", () => {
    requestZoomReset(); requestZoomReset();
    expect(takeZoomReset()).toBe(true);
    expect(takeZoomReset()).toBe(false);
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/zoom-reset.test.ts` — Expected: FAIL, 모듈 없음.

- [ ] **Step 3: `zoom-reset.ts` 구현** — 모듈 변수 `pending = 0` 과 두 함수. 머리 주석에 "파이프라인 인스턴스가 `useHandTracking` 안에 있어 화면이 직접 못 만지므로 요청만 적어 둔다"를 쓴다.

- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/lib/zoom-reset.test.ts` — Expected: PASS 2/2.

- [ ] **Step 5: `config.ts`** — `pinchFilter` 줄 **뒤에** `zoom` 항목을 덧붙인다. 주석: "두 손 확대(007): 배율 범위, 잡는 순간 최소 거리, 깜빡임 창, 가장자리 제외 폭, 기록 상한, 거리 필터(영상 폭 단위)". `import type { ZoomOptions } from "./gesture/zoom"` 를 import 줄 끝에 더한다.

- [ ] **Step 6: `frame.ts`** — `FrameState` 의 `byHand` 줄 뒤에 `/** 두 손 확대 (007) */ zoom: ZoomFrame;` 을, `createInitialFrame()` 의 `byHand` 줄 뒤에 `zoom: emptyZoomFrame(),` 을 덧붙인다. import 는 `two-hand` import 줄 뒤에 한 줄 추가.

- [ ] **Step 7: `pipeline.ts`** — 필드 `private zoom = new ZoomTracker({ ...config.zoom, pinch: config.pinch });` 를 `twoHand` 줄 뒤에, `update()` 의 `emitHandPunch` 루프 **뒤에**:

```ts
// 두 손 확대: 손별 집게·정규화 위치로 배율과 흔들림 기록을 갱신한다. 초기화 요청은 여기서 꺼내 간다.
if (takeZoomReset()) this.zoom.reset();
const zoomHand = (m: HandMeasure): ZoomHandInput => ({
  visible: m.visible,
  norm: m.visible ? m.norm : null,
  pinchRatio: m.visible ? m.pinchRatio : null,
});
frame.zoom = this.zoom.update(
  { Left: zoomHand(both.Left), Right: zoomHand(both.Right), duplicate: both.duplicate },
  video,
  info.timestampMs,
);
```

import 는 기존 import 줄 사이에 알파벳 순으로 끼워 넣는다 (`./gesture/two-hand` 줄에 `type HandMeasure` 추가, `./gesture/zoom`, `./zoom-reset` 줄 추가).

- [ ] **Step 8: 전체 확인** — Run: `pnpm typecheck && pnpm test`
  Expected: 타입 오류 없음, 004·005 테스트 포함 전부 PASS.

- [ ] **Step 9: 커밋 제안 (실행 안 함)** — `lab: config.zoom·frame.zoom 을 더하고 파이프라인에 ZoomTracker 를 연결`

---

### Task 4: 카메라 스트림을 화면에 노출

**Files:**
- Modify: `src/lib/status-store.ts` (필드·세터 각 1줄), `src/lib/vision/use-hand-tracking.ts` (구조 분해에 `setStream` 추가, `stream = s;` 뒤 1줄, 정리 함수에 1줄)
- Test: `src/lib/status-store.test.ts`

**Interfaces:**
- Produces: `useStatus` 에 `stream: MediaStream | null` (초기 `null`), `setStream(stream: MediaStream | null): void`. 카메라가 열리면 그 스트림, 세션이 끝나면 `null`. Task 5 가 `useStatus((s) => s.stream)` 으로 읽는다.

- [ ] **Step 1: 실패하는 테스트** — `status-store.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { useStatus } from "./status-store";

describe("useStatus.stream", () => {
  it("처음엔 null 이고 setStream 으로 바뀐다", () => {
    expect(useStatus.getState().stream).toBeNull();
    const fake = {} as MediaStream;
    useStatus.getState().setStream(fake);
    expect(useStatus.getState().stream).toBe(fake);
    useStatus.getState().setStream(null);
    expect(useStatus.getState().stream).toBeNull();
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/status-store.test.ts` — Expected: FAIL, `setStream is not a function`.

- [ ] **Step 3: 구현** — `StatusState` 에 `/** useHandTracking 이 연 카메라 스트림. 실험이 자기 <video> 에 같이 붙일 수 있다 */ stream: MediaStream | null;` 과 `setStream`, 초기값과 세터를 **각 블록 끝에** 덧붙인다. `use-hand-tracking.ts`: `const { setStatus, setError, setDelegate, setStream } = ...`, `stream = s;` 다음 줄에 `setStream(s);`, 정리 함수의 `stopStream(stream);` 다음 줄에 `setStream(null);`.

- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/lib/status-store.test.ts && pnpm typecheck` — Expected: PASS, 타입 오류 없음.

- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `lab: 카메라 스트림을 상태 저장소에 두어 실험 화면이 같이 쓸 수 있게`

---

### Task 5: 화면 `TwoHandZoom` — 영상 확대, 배율, 칩, 게이지, 자

**Files:**
- Create: `src/experiments/two-hand-zoom/TwoHandZoom.tsx`, `src/experiments/two-hand-zoom/two-hand-zoom.module.css`
- Read first: `src/experiments/two-hand-punch/TwoHandPunch.tsx`, `two-hand-punch.module.css` (칩·게이지·판의 출발점), `src/components/lab/lab.module.css` (`.bar` 높이, `.video`), 위 Next 문서 두 편.

**Interfaces:**
- Consumes: `frame.zoom` (Task 2 `ZoomFrame`), `frame.byHand[hand].screen`·`visible` (뷰포트 px, 확대와 무관), `useStatus((s) => s.stream)`·`showVideo` (Task 4), `requestZoomReset` (Task 3), `percentileBand` (Task 2), `config.pinch.close`·`open`, `HANDS`·`Hand` (`two-hand.ts`), `isTypingTarget` (`@/components/lab/keys`).
- Produces: `export default function TwoHandZoom(): JSX.Element` ("use client"). Task 6 이 `dynamic(() => import(...))` 로 연결한다.

화면 구조 (스펙 6절). 전부 `styles.root` 안:
1. `<video className={styles.zoomVideo} playsInline muted autoPlay>` — `useEffect([stream])` 에서 `srcObject = stream`, `play().catch(() => {})`. `style.opacity` 는 `showVideo ? 1 : 0` (React, 드물게 바뀜). rAF 에서 `style.transform = \`scaleX(-1) scale(${scale})\``. CSS: `position: fixed; inset: 0; width/height 100%; object-fit: cover; transform-origin: 50% 50%; transition: opacity .3s`.
2. 상단 가운데 `.scaleBox` — `<div ref={scaleRef} className={styles.scale}>` 에 `scale.toFixed(1) + "×"` (글자가 바뀔 때만 `textContent` 갱신), `<p ref={hintRef} className={styles.hint}>` 에 안내: `grabbing` → "벌리면 커지고 모으면 작아집니다"; 아니고 한 손은 `pinched` 인데 다른 손이 `!visible` → "손을 놓쳤어요 · 배율은 그대로"; 그 밖에 "두 손을 집게로 잡고 벌리세요". `.bar` 아래에 오도록 top 을 둔다.
3. `<svg className={styles.link}><line ref={linkRef} /></svg>` — `grabbing` 일 때만 보이고 두 칩 좌표(`frame.byHand.*.screen`)를 잇는 점선.
4. 손별 칩 `.anchor[data-visible]` → `.chip` (`HAND_LABEL[hand]` + 상태 `편 손`/`집게`/`놓침`) + `.ring[data-state="open"|"pinched"|"lost"]` (선 / 채움 / 점선). 002 와 같은 클램프 `CHIP_MARGIN_X = 96`, `CHIP_MIN_Y = 220`, `translate3d`. 손이 없어도 마지막 위치에 "놓침" 칩을 둔다.
5. 좌우 기둥 `.side[data-hand]` — 손 이름, 상태 글자 (`편 손` / `집게` / `집게 · 잡음`(grabbing) / `놓침`), 세로 게이지 `.track` 안 `.fill` 을 `clipPath = inset(${(1 − fill) * 100}% 0 0 0)`, `fill = clamp(1 − ratio, 0, 1)` (ratio null → 0). 눈금 두 개: `config.pinch.close` 위치에 굵은 선 + "잡음 경계", `config.pinch.open` 위치에 가는 선. 숫자 `.readout`: `ratio.toFixed(2)` 또는 `-`.
6. 아래 판 `.panel` — 첫 줄 `.seen[data-seen]` 안내 + `<button className={styles.reset}><kbd>R</kbd> 기록 지우기</button>`. `Seen = "none" | "left" | "right" | "both" | "grabbing" | "duplicate"`; 문구는 002 `TwoHandPunch.tsx` 의 `SEEN_MESSAGE` 다섯 개를 그대로 복사하고 `grabbing: "두 손으로 잡는 중"` 을 더한다 (같은 손·한 손 없음은 경고 색). 둘째 줄 자 `.ruler`: 머리글 "두 손 거리" + 오른쪽 "흔들린 구간 12–31%" (없으면 "-"; `percentileBand` 결과 × 100 을 반올림), `.track` 안에 `.band`(빗금, `left/width` %), 기록마다 `.tick`(`data-kind`), `.marker` 삼각형(rAF 로 `left` %, 거리 null 이면 숨김), 양 끝 글자 `붙음` / `영상 폭`, 오른쪽 `.stats` 에 `끊김` `같은 손` `집게 깜빡임` 개수.

상태 규칙: React state 는 `seen` 과 `summary = { total, counts, band, ticks }` 둘뿐. rAF 루프가 `frame.zoom.counts.total !== lastTotal` 일 때만 `summary` 를 다시 만든다. `seen` 은 값이 바뀔 때만 `setSeen`. R 키(`isTypingTarget` 이면 무시, 수식키 있으면 무시)와 버튼은 `requestZoomReset()` 뒤 `summary` 를 빈 값으로 즉시 둔다.

- [ ] **Step 1: Next 문서 두 편과 002 화면·CSS 를 읽는다** — Expected: `"use client"` 와 `dynamic({ ssr: false })` 관례가 002 와 같음을 확인.

- [ ] **Step 2: `two-hand-zoom.module.css` 작성** — 002 CSS 를 출발점으로 클래스 `.root .zoomVideo .scaleBox .scale .hint .link .side[data-hand] .sideHead .sideName .sideState .gauge .track .fill .tick .tickLabel .readout .anchor[data-visible] .chip .chipName .chipState .ring[data-state] .panel .seenRow .seen[data-seen] .reset .ruler .rulerHead .rulerTitle .band .rulerTrack .band .tick[data-kind] .marker .rulerEnds .stats .stat .statLabel .statValue`. 토큰만 쓴다 (`--ink --panel --line --muted --rule --level-0..3 --signal --display --body --gutter`). 빗금은 `repeating-linear-gradient(45deg, var(--muted) 0 2px, transparent 2px 6px)`. 760px 이하에서 좌우 기둥을 숨기는 002 의 미디어 쿼리를 유지.

- [ ] **Step 3: `TwoHandZoom.tsx` 작성** — 위 구조 1~6 과 상태 규칙대로. rAF 루프는 `useEffect` 하나에서 시작하고 정리에서 `cancelAnimationFrame`. 키 핸들러는 별도 `useEffect`.

- [ ] **Step 4: 정적 확인** — Run: `pnpm lint && pnpm typecheck`
  Expected: 오류·경고 없음.

- [ ] **Step 5: 화면 확인 (카메라 필요, 사용자가 한다)** — `pnpm dev` 후 `/lab/two-hand-zoom`. 확인 목록은 스펙 8절 "손으로 확인할 것" 그대로. Task 6 이 연결을 끝내야 열린다.

- [ ] **Step 6: 커밋 제안 (실행 안 함)** — `two-hand-zoom(007): 두 손 집게로 거울 영상을 확대하고 흔들린 거리를 자에 기록하는 화면`

---

### Task 6: 아카이브 공개와 연결, 전체 검증

**Files:**
- Modify: `src/lib/archive/experiments.ts` (007 항목만), `src/components/lab/ExperimentView.tsx` (`VIEWS` 에 1줄)
- Test: `src/lib/archive/experiments.test.ts` (기존, 수정 없음)

**Interfaces:**
- Consumes: Task 5 의 default export.

- [ ] **Step 1: 아카이브 항목** — 007 객체를 스펙 7절 그대로 바꾼다: `status: "live"`, `since: "2026-11"` 추가, `summary` 를 "두 손 사이 거리로 카메라 속 내 모습을 키우고 줄입니다. 두 손이 가까워질 때 인식이 흔들리는 거리를 기록합니다." 로, `howTo` 5줄과 `defaults: { debug: false }` 추가. 다른 항목은 건드리지 않는다.

- [ ] **Step 2: `ExperimentView.tsx`** — `"bean-transfer"` 줄 뒤에 `"two-hand-zoom": dynamic(() => import("@/experiments/two-hand-zoom/TwoHandZoom"), { ssr: false }),`.

- [ ] **Step 3: 전체 검증** — Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
  Expected: 네 명령 모두 성공. `experiments.test.ts` 의 "공개된 실험에는 해 보는 방법이 있다" 가 007 을 포함해 PASS. 빌드 출력에 `/lab/[slug]` 가 있다.

- [ ] **Step 4: 아카이브 페이지 확인** — Run: `pnpm dev` 를 백그라운드로 띄우고 `curl -s http://localhost:3000/ | grep -o "두 손 확대"`; `curl -s http://localhost:3000/lab/two-hand-zoom | grep -o "카메라 켜기"`.
  Expected: 두 문자열이 각각 나온다. 확인 뒤 dev 서버를 끈다.

- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `아카이브: 두 손 확대(007) 공개`

---

## 자체 점검 메모

- 스펙 5.1 → Task 2 (PinchTracker 둘), 5.2 → Task 2, 5.3 → Task 1·3, 5.4 → Task 4·5, 6 → Task 5, 7 → Task 6, 8 테스트 목록 → Task 1·2 테스트 이름과 1:1.
- 스펙 9절 "builder 에게 맡기는 것" 중 이 계획이 정한 것: 스트림 전달 = zustand `stream`; 초기화 전달 = `zoom-reset.ts` 카운터; 기록은 `frame.zoom.records` 에 그대로 두고 `counts.total` 로 변화를 감지; 열림 경계 가는 선 표시함; 눈금은 `data-kind` 로 구분.
- 직전 거리가 `null` 인 같은 손·끊김은 기록하지 않는다 (스펙이 말하지 않은 입력. Review Focus 2).
