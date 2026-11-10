# 쓸기와 뒤집기 (006) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **이 저장소의 규칙:** 커밋·스테이징·push 는 하지 않는다. 각 태스크 끝의 "커밋 제안"은 메시지만 남기고 실행하지 않는다.

**Goal:** 편 손을 옆으로 쓸면 카드가 넘어가고, 손바닥을 돌리거나 집게를 놓으면 카드가 뒤집히며, 인정·무시된 움직임을 이유·수치와 함께 보여 주는 연구 화면(006)을 만든다.

**Architecture:** 판정은 `src/lib/gesture/` 의 순수 TS 네 모듈(편 손 · 손바닥 돌리기 · 쓸기 · 두 손 추적기)로 두고 vitest 로 고정한다. 파이프라인이 매 인식 프레임 `CardsTracker` 를 불러 `frame.cards` 를 채우고, 화면은 rAF 로 읽어 CSS 3D 카드를 돌린다. 덱 상태(몇 번째 카드, 앞뒤)는 화면이 가지고, 추적기는 누적 카운터로 "넘김·뒤집기"만 알린다.

**Tech Stack:** Next.js 16.4.5 App Router (클라이언트 컴포넌트, `next/dynamic`), React 19, TypeScript, CSS Modules, vitest.

**Spec:** `docs/superpowers/specs/2026-11-09-swipe-flip-design.md` (특히 5절 동작 상세, 6절 화면, 10절 "builder 검토 뒤 고친 것")

## Global Constraints

- 공용 파일(`src/lib/config.ts`, `src/lib/frame.ts`, `src/lib/pipeline.ts`, `src/components/lab/ExperimentView.tsx`, `src/lib/archive/experiments.ts`, `README.md`)은 **덧붙이기만** 한다. 남의 줄을 옮기거나 지우거나 파일을 통째로 다시 쓰지 않는다. 같은 트리에서 011(air-sculptor)이 동시에 진행 중이다.
- 가져다 쓰기만 하는 모듈: `fist.ts`(`analyzeFist`, `palmFrame`, `FingerName`), `point.ts`(`Curls` 타입), `punch.ts`(`HandVelocityEstimator`), `pinch.ts`(`PinchTracker`, `PinchOptions`), `features.ts`(`pinchRatio2D`, `cursorAnchor`), `mapping.ts`(`videoToScreen`), `two-hand.ts`(`Hand`, `HANDS`), `keys.ts`(`isTypingTarget`, `shortcutKey`), `archive/poses.ts`, `components/archive/HandGlyph.tsx`. `two-pen.ts` 는 열어 보기만 한다.
- 매 프레임 값은 React state 에 넣지 않는다. 카드 각도·칩·게이지·자 표시는 rAF 에서 DOM 에 직접 쓴다.
- 화면 글은 한국어. 색·글꼴은 `globals.css` 토큰(`--ink --panel --line --muted --rule --level-0..3 --signal --display --body --gutter`)만 쓴다.
- Next 코드를 쓰기 전에 `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` 와 `11-css.md` 를 읽는다 (`AGENTS.md`).
- 기준선(2026-11-09 14:55): vitest 45 파일 / 504 테스트 통과. `tsc` 는 011 의 `AirSculptor` 모듈이 아직 없어 `ExperimentView.tsx(18)` 에러 하나가 있다. 이 에러는 이 작업이 만든 것이 아니므로 고치지 않고, 그 밖의 새 에러는 0 이어야 한다.
- 설정 초기값 (설계 5절 그대로):
  - `open = { enter: 0.6, exit: 0.4, enterHoldS: 0.05, exitHoldS: 0.08, maxGapS: 0.25 }`
  - `turn = { armFacing: 0.85, armHoldS: 0.1, startFacing: 0.7, commitFacing: 0.17, timeoutS: 2.0, facingSmoothing: 0.5, lostGraceS: 0.2 }`
  - `swipe = { minFacing: 0.7, startSpeed: 0.8, endRatio: 0.4, minPeakSpeed: 1.2, minAccel: 8, horizontalRatio: 1.5, minDistance: 0.12, maxDurationS: 0.7, returnWindowS: 0.8, cooldownS: 0.3, maxSpeed: 8, smoothing: 0.6, maxGapS: 0.15 }`
  - `pinchFlip = { minFacing: 0.5 }`, `maxRecords: 200`

## Review Focus

1. **손바닥 돌리기 확정 직후 손이 180° 까지 마저 돌 때** 거짓 "돌다 맒"이나 두 번째 뒤집기가 나오면 안 된다 → Task 2 `after flip the hand finishing its turn records nothing`.
2. **돌리는 중 엄지·검지가 겹쳐 집게로 잡히고, 확정 뒤에 풀릴 때** 두 번 뒤집히면 안 된다 → Task 4 `pinch grabbed while turning is ignored on release`.
3. **쓸고 나서 손을 제자리로 되돌리는 동작**은 반대 방향 넘김이 아니라 "되돌림"이어야 한다 → Task 3 `opposite stroke within returnWindowS is return`.
4. **R 로 초기화한 직후** 카운터가 0 으로 내려가는 것을 "넘김 여러 번"으로 재생하면 안 된다 → Task 6 `counter going down resyncs without firing`.
5. **돌리던 손을 한두 프레임 놓쳤을 때** 카드가 0° 로 튀면 안 된다 → Task 2 `short loss during turning keeps the turn`.

---

### Task 1: 편 손 판정 — `OpenPalmDetector`

**Files:**
- Create: `src/lib/gesture/open-palm.ts`
- Test: `src/lib/gesture/open-palm.test.ts`

**Interfaces:**
- Consumes: `Curls` (from `./point`), `analyzeFist` (테스트에서만)
- Produces:
  - `interface OpenPalmOptions { enter: number; exit: number; enterHoldS: number; exitHoldS: number; maxGapS: number }`
  - `const DEFAULT_OPEN_PALM_OPTIONS: OpenPalmOptions` (= Global Constraints 의 `open`)
  - `function openScore(curls: Curls): number` — `1 − max(index, middle, ring, pinky)`
  - `interface OpenPalmUpdate { open: boolean; started: boolean; ended: boolean; score: number }`
  - `class OpenPalmDetector { constructor(opts?: Partial<OpenPalmOptions>); update(curls: Curls | null, tS: number): OpenPalmUpdate; get open(): boolean; get score(): number; reset(): void }`

- [ ] **Step 1: 실패하는 테스트 작성** — `openHand()`·`fistHand()`·`pointHand()` 의 `analyzeFist(...).curls` 를 30fps(`dt = 1/30`)로 넣는다.

```ts
it("openScore is 1 - the most curled finger", () => {
  expect(openScore({ index: 0.1, middle: 0.3, ring: 0.2, pinky: 0 })).toBeCloseTo(0.7);
});
it("open hand turns on after enterHoldS", () => {
  // t=0 첫 프레임은 pending, t=1/30 은 아직(0.033 < 0.05), t=2/30 에서 started=true
});
it("fist and point hands stay off", () => { /* 10 프레임 동안 open=false */ });
it("keeps state between exit and enter (hysteresis)", () => {
  // 켠 뒤 index curl 0.5 (score 0.5) 를 10 프레임 → open 유지
});
it("turns off after exitHoldS when score <= exit", () => { /* score 0.3 → 3번째 프레임(≥0.08s)에 ended */ });
it("null input turns off immediately", () => { /* 켠 상태에서 update(null) → open=false, ended=true */ });
it("gap longer than maxGapS resets", () => { /* 켠 뒤 0.3s 건너 openHand → 다시 enterHoldS 를 기다린다 */ });
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/gesture/open-palm.test.ts` / Expected: FAIL (모듈 없음)
- [ ] **Step 3: 구현** — `point.ts` 의 `PointDetector` 와 같은 구조(히스테리시스 + 유지 시간, 평활화 없음, `maxGapS`·역행 시각이면 `reset()`)로 쓰고 점수 함수만 `openScore` 로 바꾼다. `point.ts` 는 고치지 않는다.
- [ ] **Step 4: 통과 확인** — 같은 명령 / Expected: PASS
- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 편 손 판정기`

---

### Task 2: 손바닥 방향과 돌리기 — `PalmTurnDetector`

**Files:**
- Create: `src/lib/gesture/palm-turn.ts`
- Test: `src/lib/gesture/palm-turn.test.ts`

**Interfaces:**
- Consumes: `palmFrame` (`./fist`), `Hand` (`./two-hand`), `Vec3` (`./types`)
- Produces:
  - `function palmFacing(world: Vec3[], handedness: Hand): { facing: number; lateral: number } | null` — `P = (Right ? +1 : −1) × palmFrame(world).normal`, `facing = −P.z`, `lateral = −P.x`. `palmFrame` 이 null 이면 null.
  - `function followAngle(tiltDeg: number): number` — `θ ≤ 45 → 0`, `45 < θ < 90 → (θ − 45) × 2`, `θ ≥ 90 → θ`
  - `interface PalmTurnOptions { armFacing; armHoldS; startFacing; commitFacing; timeoutS; facingSmoothing; lostGraceS }` (모두 number), `DEFAULT_PALM_TURN_OPTIONS`
  - `type TurnPhase = "idle" | "armed" | "turning"`
  - `interface TurnInput { facing: number; lateral: number; open: boolean; blocked: boolean }` — `facing` 은 평활화 전 값
  - `interface TurnOutcome { verdict: "flip" | "abort" | "timeout"; maxAngle: number; durationS: number; t: number }`
  - `interface TurnUpdate { phase: TurnPhase; angle: number; facing: number; tiltDeg: number; side: 1 | -1; flip: { dir: 1 | -1 } | null; outcome: TurnOutcome | null }` — `facing` 은 평활화 값, `tiltDeg = acos(clamp(facing × side))`(°, 0~180), `angle` 은 `turning` 일 때 `dir × followAngle(tiltDeg)`, 아니면 0
  - `class PalmTurnDetector { constructor(opts?: Partial<PalmTurnOptions>); update(input: TurnInput | null, tS: number): TurnUpdate; get phase(): TurnPhase; get facing(): number; reset(): void }`

**상태 머신** (설계 5.3 의 고친 판):

```
idle    ──(open && !blocked && |facing| ≥ armFacing 가 armHoldS 동안)──▶ armed, side = sign(facing)
armed   ──(!open || blocked)──▶ idle
armed   ──(facing·side < startFacing)──▶ turning, dir = sign(side × lateral) (0 이면 +1), startT 기록
turning ──(facing·side ≤ −commitFacing)──▶ idle + flip{dir} + outcome "flip"
turning ──(facing·side ≥ startFacing)──▶ armed + outcome "abort"
turning ──(tS − startT > timeoutS)──▶ idle + outcome "timeout"
null 입력: turning 이면 마지막 angle 로 버티다 마지막으로 본 뒤 lostGraceS 를 넘기면 idle(기록 없음). idle/armed 는 즉시 idle.
```

`turning` 은 `open` 을 묻지 않는다. `maxAngle` 은 돌리는 동안 `tiltDeg` 의 최댓값, `durationS = t − startT`. 손이 다시 보이면 `facing` EMA 는 이어 간다(놓침이 `lostGraceS` 를 넘겨 idle 이 되면 EMA 도 버린다).

- [ ] **Step 1: 실패하는 테스트 작성** — 테스트 파일 안에 `rotateY(points: Vec3[], deg: number): Vec3[]` (`x' = x cos + z sin`, `z' = −x sin + z cos`) 와 30fps 로 각도 열을 먹이는 도우미를 둔다. 도우미는 `palmFacing(rotateY(openHand(), deg), "Right")` 를 `TurnInput` 으로 바꾼다.

```ts
it("open hand facing the camera: Right +1, Left -1", () => {
  expect(palmFacing(openHand(), "Right")!.facing).toBeCloseTo(1);
  expect(palmFacing(openHand(), "Left")!.facing).toBeCloseTo(-1);
});
it("facing follows cos of the rotation and lateral its sin", () => {
  const f = palmFacing(rotateY(openHand(), 60), "Right")!;
  expect(f.facing).toBeCloseTo(0.5, 2);
  expect(f.lateral).toBeCloseTo(Math.sin(Math.PI / 3), 2);
});
it("followAngle pulls in the dead zone", () => {
  expect(followAngle(30)).toBe(0); expect(followAngle(45)).toBe(0);
  expect(followAngle(67.5)).toBeCloseTo(45); expect(followAngle(90)).toBe(90); expect(followAngle(100)).toBe(100);
});
it("arms after armHoldS facing the camera", () => { /* 0° 를 4 프레임 → phase "armed", side 1 */ });
it("does not turn without arming", () => { /* 처음부터 70° 를 들고 와서 120° 까지 → phase 는 끝까지 idle, flip 없음 */ });
it("turns past 45° and flips past 100° with dir from lateral", () => {
  // 0° ×6 → 0°..130° 를 프레임당 10° 씩: 어느 프레임에서 phase "turning", 이어서 flip { dir: 1 },
  // outcome.verdict "flip", 그 프레임 phase "idle"
  // 같은 흐름을 −10° 씩 돌리면 dir −1
});
it("returning before 100° is abort with maxAngle", () => {
  // 0° 장전 → 80° 까지 올렸다 0° 로 → outcome { verdict: "abort", maxAngle ≈ 80 (±5, EMA 때문) }, phase "armed"
});
it("staying tilted longer than timeoutS is timeout", () => { /* 장전 → 70° 를 2.1초 유지 → "timeout", phase "idle" */ });
it("blocked hand neither arms nor starts turning", () => { /* blocked=true 로 장전 시도 → idle; armed 에서 blocked → idle */ });
it("turning ignores open", () => { /* 장전 → 60° 에서 open=false 로 바뀌어도 phase "turning" 유지 */ });
it("after flip the hand finishing its turn records nothing", () => {
  // 장전 → 0°..180° 를 프레임당 10° 로 돌리고 180° 에서 10 프레임 머문다:
  // flip 은 정확히 1번, outcome 은 "flip" 1개뿐("abort" 없음), 끝 phase 는 "armed" 이고 side −1
});
it("short loss during turning keeps the turn", () => {
  // 장전 → 70° 에서 turning, update(null) 3 프레임(0.1s) → phase "turning", angle 은 직전 값,
  // 다시 70° → 계속 turning. null 을 0.25s 이어 주면 phase "idle", outcome null
});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/gesture/palm-turn.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현** — 위 상태 머신. 장전 유지 시간은 `armSince` 를 두고 조건이 끊기면 null 로. 벡터 계산은 `palmFrame` 의 `normal` 만 쓰므로 따로 헬퍼가 필요 없다. 파일 머리 주석에 부호 근거(설계 5.3)를 두 줄로 남긴다.
- [ ] **Step 4: 통과 확인** — 같은 명령 / Expected: PASS
- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 손바닥 방향과 돌리기 판정기`

---

### Task 3: 쓸기 — `SwipeDetector`

**Files:**
- Create: `src/lib/gesture/swipe.ts`
- Test: `src/lib/gesture/swipe.test.ts`

**Interfaces:**
- Consumes: `Vec2`, `Vec3` (`./types`)
- Produces:
  - `interface SwipeOptions { minFacing; startSpeed; endRatio; minPeakSpeed; minAccel; horizontalRatio; minDistance; maxDurationS; returnWindowS; cooldownS; maxSpeed; smoothing; maxGapS }` (모두 number), `DEFAULT_SWIPE_OPTIONS`
  - `type StrokeVerdict = "swipe" | "return" | "slow" | "gradual" | "diagonal" | "short"`
  - `interface SwipeSample { t: number; velocity: Vec3; screen: Vec2; open: boolean; facing: number; blocked: boolean }`
  - `interface Stroke { verdict: StrokeVerdict; dir: "left" | "right"; peakSpeed: number; accel: number; distance: number; durationS: number; facingAtPeak: number; t: number }`
  - `class SwipeDetector { constructor(opts?: Partial<SwipeOptions>); push(s: SwipeSample): Stroke | null; lost(t: number): Stroke | null; get state(): "idle" | "swing"; get speed(): number; reset(): void }`

**규칙** (설계 5.4 의 고친 판):
- 속도는 x·y 만 쓴다. `maxSpeed` 로 크기를 자르고 `smoothing` EMA. `speed = hypot(vx, vy)`.
- 시작: `idle` 에서 `open && !blocked && |facing| ≥ minFacing && t ≥ cooldownUntil && speed ≥ startSpeed`. 가속 기준점은 직전 샘플(없으면 `{speed 0, t − 1/30}`), `PunchDetector` 와 같다.
- 스윙 동안 매 샘플 `dx += vx·dt`, `dy += vy·dt` (평활화 속도, 직전 샘플과의 간격, 시작 샘플 포함). `open` 은 묻지 않는다.
- 끝: `speed < peak × endRatio` | 평활화 속도와 최고 속도 때 속도의 내적 ≤ 0 | `t − startT > maxDurationS` | 샘플 간격 > `maxGapS` (직전 시각으로 마무리) | `lost(t)`.
- `dir`: `screen` 경로 끝 x − 처음 x 가 음수면 `"left"`, 아니면 `"right"`.
- 판정 순서: `return`(직전 인정 쓸기의 끝 시각에서 이번 시작까지 ≤ `returnWindowS` 이고 `dir` 반대) → `slow`(`peak < minPeakSpeed`) → `gradual`(`accel < minAccel`) → `diagonal`(`|dx| < horizontalRatio × |dy|`) → `short`(`|dx| < minDistance`) → `swipe`. `distance = |dx|`. `swipe` 일 때만 쿨다운과 "직전 인정 쓸기"를 갱신한다.

- [ ] **Step 1: 실패하는 테스트 작성** — 도우미 `feed(det, vxs: number[], opts)` 가 `dt = 1/30` 으로 `{velocity: {x: vx, y: vy, z: 0}, screen}` 을 넣는다. `screen.x` 는 **거울 화면**이라 `−vx` 쪽으로 움직이게 만든다(속도 부호와 방향 부호가 반대인 것을 고정). 계산이 손으로 맞게 `smoothing: 1` 을 쓴다.

```ts
const FAST = [0, 0, 2.0, 3.0, 3.0, 2.5, 0.5]; // 최고 3 m/s, 가속 (3−0)/(2/30) = 45 m/s², 거리 ≈ 0.35 m
it("fast horizontal stroke is a swipe; dir comes from screen, not velocity", () => {
  // vx 양수(영상 오른쪽) + screen x 감소 → { verdict: "swipe", dir: "left", peakSpeed: 3 }
});
it("slow stroke is slow", () => { /* [0, 0.9, 1.0, 1.1, 1.0, 0.3] → "slow" */ });
it("gentle ramp is gradual", () => { /* 0.8→1.6 을 0.3초에 걸쳐 올렸다 내림 → accel < 8 → "gradual" */ });
it("mostly vertical stroke is diagonal", () => { /* FAST 를 vy 로, vx 는 그 절반 → "diagonal" */ });
it("fast but short stroke is short", () => { /* [0, 2.5, 2.5, 0.5] → 거리 ≈ 0.17? 아니라면 [0, 2.5, 0.5] 처럼 0.12 m 아래가 되게 → "short" */ });
it("opposite stroke within returnWindowS is return", () => {
  // FAST 로 "left" 인정 → 0.5초 쉼(0 속도) → 반대 부호 FAST → "return"
});
it("opposite stroke after returnWindowS is a swipe", () => { /* 쉼 1.0초 → "swipe", dir "right" */ });
it("does not start when not open, blocked, or tilted", () => {
  // open=false / blocked=true / facing=0.5 로 FAST → 모든 push 가 null, state 는 계속 idle
});
it("swing continues when open drops mid-stroke", () => { /* 3번째 샘플부터 open=false → 여전히 "swipe" */ });
it("lost mid-swing judges with the peak so far", () => { /* FAST 앞 4개 뒤 lost(t) → verdict "swipe" 또는 "short" 중 거리 기준대로, null 아님 */ });
it("cooldown only after an accepted swipe", () => {
  // "slow" 바로 뒤(0.1초) 시작한 FAST 는 인정, "swipe" 바로 뒤(0.1초) 같은 방향 FAST 는 null
});
it("clamps speed to maxSpeed", () => { /* vx 30 한 프레임 → peakSpeed ≤ 8 */ });
```

`short` 테스트의 숫자는 구현 전에 손으로 적분해 0.12 m 아래가 되는 열을 고른다 (`smoothing: 1` 이면 `Σ vx/30`).

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/gesture/swipe.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현** — 위 규칙. `punch.ts` 의 `PunchDetector.push`·`lost`·`finish` 흐름을 본뜨되 `lostBonus`·`entryWindow`·`warmup` 은 두지 않는다.
- [ ] **Step 4: 통과 확인** — 같은 명령 / Expected: PASS
- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 쓸기 판정기 (되돌림·느림·완만·비스듬·짧음)`

---

### Task 4: 두 손 추적기 — `CardsTracker`

**Files:**
- Create: `src/lib/gesture/cards.ts`
- Test: `src/lib/gesture/cards.test.ts`

**Interfaces:**
- Consumes: Task 1~3 의 전부, `analyzeFist` (`./fist`), `HandVelocityEstimator` (`./punch`), `PinchTracker`·`PinchOptions` (`./pinch`), `Hand`·`HANDS` (`./two-hand`), `Size`·`Vec2`·`Vec3`
- Produces:
  - `interface CardHandInput { handedness: Hand; score: number; landmarks: Vec2[]; world: Vec3[]; screen: Vec2; pinchRatio: number }`
  - `interface CardsOptions { open: OpenPalmOptions; swipe: SwipeOptions; turn: PalmTurnOptions; pinchFlip: { minFacing: number }; maxRecords: number; pinch: PinchOptions }`
  - `StrokeRecord = Stroke & { kind: "stroke"; hand: Hand }`, `TurnRecord = TurnOutcome & { kind: "turn"; hand: Hand }`, `PinchRecord = { kind: "pinch"; hand: Hand; verdict: "flip" | "turning" | "tilted"; facing: number; t: number }`, `CardRecord`
  - `CardHandState`, `CardsFrame` — 설계 5.8 그대로에 `seq: number` 추가, `lastSwipe: (Stroke & { hand: Hand }) | null`, `CardHandState.angleDeg` 는 `TurnUpdate.tiltDeg`
  - `function emptyCardsFrame(): CardsFrame`
  - `class CardsTracker { constructor(opts: CardsOptions); update(hands: CardHandInput[], video: Size, tS: number, tMs: number): CardsFrame; reset(): void }` — 늘 같은 `CardsFrame` 객체를 고쳐 돌려준다. `reset()` 은 그 객체를 빈 값으로 되돌린다(`Object.assign`).

**손 하나의 한 프레임 순서** (순서를 바꾸면 `blocked` 가 어긋난다):
1. 자리 배정: `two-pen.ts` 의 `assignSlots` 규칙을 그대로 다시 쓴다(혼자 보이던 손의 자리 `soloSlot` 유지, 아니면 라벨별 최고 점수, 같은 라벨 둘이면 `duplicate`). 주석에 "two-pen.ts 와 같은 규칙, 나중에 합칠 것".
2. 손이 없으면: 쓸기 중이었으면 `swipe.lost(tS)` 를 기록, 돌리기는 `turn.update(null, tS)`(유예), 나머지 판정기(편 손·속도·집게)는 `reset()`, `visible=false`, `screen` 은 마지막 값.
3. 손이 있으면: `curls = analyzeFist(world).curls` → `open.update(curls, tS)` → `palmFacing(world, hand)` → `turn.update({facing, lateral, open, blocked: swipe.state === "swing" || (다른 손이 turn 을 잡고 있음)}, tS)` → `velocity.update(landmarks, video, tS)` (null 이면 이번 프레임 쓸기 생략) → `swipe.push({ t: tS, velocity, screen, open, facing: turn.facing, blocked: turn.phase === "turning" })` → 집게.
4. 집게: `pinch.update(pinchRatio, tMs)`. 쥔 순간(`grabbed`)이나 쥐고 있는 동안 `turn.phase === "turning"` 이면 오염 이유 `"turning"`, `|turn.facing| < pinchFlip.minFacing` 이면 `"tilted"` 를 **처음 걸린 것만** 기억한다. `released === "released"` 에서 놓는 순간도 같은 검사를 하고, 이유가 있으면 `PinchRecord` 에 그 이유, 없으면 `"flip"` + `flips += 1`, `lastFlip = { method: "pinch", dir: 1, hand, t: tS }`. `"lost"` 는 아무것도 안 한다.
5. 돌리기 결과: `flip` 이면 `flips += 1`, `lastFlip = { method: "palm", dir, hand, t }`. `outcome` 은 `TurnRecord` 로 기록.
6. `turn.hand`/`turn.angle`: `turning` 인 손이 있으면 그 손과 그 `angle`. 먼저 잡은 손이 끝날 때까지 다른 손은 3번의 `blocked` 로 막힌다.

기록은 `push` 할 때 `counts` 와 `seq` 를 함께 올리고 `maxRecords` 를 넘으면 앞에서 버린다. `counts` 키: `swipe` 는 `dir` 로 `swipeLeft`/`swipeRight`, 무시 이유는 같은 이름, `turn` 은 `flipPalm`/`turnAbort`/`turnTimeout`, 집게는 `flipPinch`/`pinchIgnored`.

- [ ] **Step 1: 실패하는 테스트 작성** — 도우미 `input(hand, opts)` 가 `rotateY(openHand(), deg)`(Task 2 테스트와 같은 회전, 이 파일에 다시 둔다)로 `world` 를, 손바닥 중심이 `cx` 인 사각 랜드마크로 `landmarks` 를 만든다. 속도는 `landmarks` 를 프레임마다 옮겨서 낸다(`video = { width: 640, height: 480 }`). 쓸기만 보는 테스트는 손바닥 폭이 일정하게 유지되는 평행 이동으로 만든다.

```ts
it("assigns slots by label and flags duplicate", () => { /* Right 두 개 → duplicate true, 점수 높은 쪽이 Right.visible */ });
it("keeps a lone hand in its slot when the label flips", () => { /* Right 로 보이던 손 하나가 Left 라벨로 와도 Right 자리 */ });
it("a fast sideways open hand from either hand increments swipes", () => {
  // Left 손으로 쓸기 → swipes 1, lastSwipe.hand "Left", counts.swipeLeft 또는 swipeRight 1, records[0].kind "stroke"
});
it("palm turn flips and exposes turn.hand and angle while turning", () => {
  // Right 손 0° 장전 → 60° 프레임에서 turn.hand "Right", turn.angle > 0 → 130° 에서 flips 1, lastFlip.method "palm", counts.flipPalm 1
});
it("second hand's turn is ignored while one hand is turning", () => {
  // Right turning 중 Left 도 장전·기울임 → turn.hand 는 끝까지 "Right", Left.phase 는 "turning" 이 아니다
});
it("pinch release flips", () => { /* pinchRatio 0.1 ×3 → 0.6 ×3 (openHand, 0°) → flips 1, counts.flipPinch 1 */ });
it("pinch grabbed while turning is ignored on release", () => {
  // 장전 → 60° turning 중 pinchRatio 0.1 → 130° 로 확정 → 180° 로 가며 0.6 으로 놓음
  // → flips 는 palm 의 1 뿐, records 에 { kind: "pinch", verdict: "turning" }, counts.pinchIgnored 1
});
it("pinch released on a tilted palm is ignored as tilted", () => { /* 70° 로 기운 채(장전 없이) 쥐었다 놓음 → verdict "tilted" */ });
it("losing a hand resets it but keeps its last screen", () => { /* 손 사라짐 → visible false, screen 은 마지막 값, phase "idle" */ });
it("caps records at maxRecords while seq keeps counting", () => { /* maxRecords 3 으로 5개 기록 → records.length 3, seq 5 */ });
it("counts match records", () => { /* 여러 판정 뒤 counts 의 합 === seq */ });
it("reset clears the same frame object", () => {
  // const f = tracker.update(...); 쓸기 1번 → tracker.reset() → f.swipes 0, f.records 비어 있음, f.lastSwipe null
});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/lib/gesture/cards.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현** — 위 순서. 손별 판정기 묶음은 `interface HandRig { open; turn; swipe; velocity; pinch; pinchTaint: "turning" | "tilted" | null }` 로 `Record<Hand, HandRig>` 에 둔다. `HandVelocityEstimator` 는 기본 옵션 그대로.
- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/lib/gesture/` / Expected: 새 테스트 포함 전부 PASS
- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 두 손 추적기 (쓸기·돌리기·집게 충돌 규칙, 기록)`

---

### Task 5: 파이프라인 연결 · 설정 · 초기화 요청

**Files:**
- Create: `src/lib/card-reset.ts`
- Modify (끝에 덧붙이기): `src/lib/config.ts`, `src/lib/frame.ts`, `src/lib/pipeline.ts`

**Interfaces:**
- Consumes: `CardsTracker`, `CardsOptions`, `CardHandInput`, `emptyCardsFrame`, `CardsFrame` (Task 4)
- Produces:
  - `requestCardReset(): void`, `takeCardReset(): boolean` — `zoom-reset.ts` 와 같은 대기 카운터
  - `config.cards` — Global Constraints 의 값, `satisfies Omit<CardsOptions, "pinch">`. 각 묶음 위에 한 줄 주석(무엇을 바꾸면 어떻게 되는지)
  - `FrameState.cards: CardsFrame` (`pens` 다음 줄), `createInitialFrame()` 에 `cards: emptyCardsFrame()`
  - `HandPipeline` 필드 `private cards = new CardsTracker({ ...config.cards, pinch: config.pinch })`, `update()` 끝(zoom 블록 뒤)에:

```ts
// 쓸기와 뒤집기(006): 손마다 편 손·손바닥 방향·속도·집게로 쓸기와 뒤집기를 판정한다. 초기화 요청은 여기서 꺼내 간다.
if (takeCardReset()) this.cards.reset();
frame.cards = this.cards.update(
  hands.filter((h) => h.world).map((h): CardHandInput => ({ /* handedness, score, landmarks, world,
    screen: videoToScreen(cursorAnchor(h.landmarks, "palmCenter"), video, viewport), pinchRatio: pinchRatio2D(h.landmarks, video) */ })),
  video, info.frameTimeS, info.timestampMs,
);
```

- [ ] **Step 1: 덧붙이기** — 세 파일 모두 기존 줄은 그대로 두고 import 한 줄씩과 위 블록만 끼운다. `git diff src/lib/config.ts src/lib/frame.ts src/lib/pipeline.ts` 에서 `-` 줄이 이 작업 때문에 생기지 않았는지 본다(011 이 같은 파일을 고치고 있을 수 있으니 이 작업의 hunk 만 확인).
- [ ] **Step 2: 검사** — Run: `pnpm typecheck; pnpm vitest run` / Expected: tsc 에러는 기준선의 `AirSculptor` 한 줄뿐, vitest 전부 PASS (`pipeline.pen.test.ts` 포함)
- [ ] **Step 3: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 파이프라인·설정·frame 에 카드 추적 연결`

---

### Task 6: 덱 내용과 덱 상태 도우미

**Files:**
- Create: `src/experiments/swipe-flip/deck.ts`
- Test: `src/experiments/swipe-flip/deck.test.ts`

**Interfaces:**
- Consumes: `ExperimentGlyph` (`@/lib/archive/experiments`)
- Produces:
  - `interface DeckCard { title: string; glyph: ExperimentGlyph; back: string; refs: string }` — `refs` 는 뒷면 작은 글씨의 실험 번호(예: `"002 · 004"`)
  - `const DECK: readonly DeckCard[]` — 설계 7절 표의 8장. 포즈: 편 손 `open`, 집게 `pinch`, 주먹 `fist`, 가리키기 `point`, 두 손 집게 `{ pose: "pinch", pair: true }`, 쓸기 `{ pose: "open", rotate: -32 }`, 뒤집기 `{ pose: "open", rotate: 90 }`, 찌르기 `{ pose: "point", rotate: -20 }`. 문구는 표 그대로
  - `function stepIndex(index: number, n: number, step: number): number` — 순환
  - `function frontAngle(baseAngle: number): number` — 가장 가까운 360° 배수 (넘긴 새 카드는 앞면)
  - `function faceOf(angle: number): "앞면" | "뒷면"` — `angle` 을 360 으로 나눈 나머지가 90~270 이면 뒷면
  - `function consumeCounter(seen: number, now: number): { fire: number; seen: number }` — `now > seen` 이면 `fire = now − seen`, 아니면 0. `seen` 은 늘 `now`
  - `const SWIPE_STEP = { left: 1, right: -1 } as const`

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("deck has 6 to 8 cards with known poses", () => { /* 6 ≤ DECK.length ≤ 8, pose 는 POSES 키 */ });
it("stepIndex wraps both ways", () => { expect(stepIndex(7, 8, 1)).toBe(0); expect(stepIndex(0, 8, -1)).toBe(7); });
it("frontAngle snaps to the nearest full turn", () => {
  expect(frontAngle(180)).toBe(360); expect(frontAngle(-180)).toBe(-360); expect(frontAngle(540)).toBe(720); expect(frontAngle(170)).toBe(0);
});
it("faceOf reads the shown side", () => { expect(faceOf(0)).toBe("앞면"); expect(faceOf(180)).toBe("뒷면"); expect(faceOf(-180)).toBe("뒷면"); expect(faceOf(360)).toBe("앞면"); });
it("counter going down resyncs without firing", () => {
  expect(consumeCounter(5, 0)).toEqual({ fire: 0, seen: 0 });
  expect(consumeCounter(0, 2)).toEqual({ fire: 2, seen: 2 });
});
```

`frontAngle(180)` 은 360 과 0 이 같은 거리다. 돌던 방향으로 마저 돌도록 **0 에서 먼 쪽**(반올림을 0 반대로)으로 정한다. 테스트가 이것을 고정한다.

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/experiments/swipe-flip/deck.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현** — 위 시그니처.
- [ ] **Step 4: 통과 확인** — 같은 명령 / Expected: PASS
- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 손 모양 사전 덱과 덱 상태 도우미`

---

### Task 7: 화면 · 아카이브 공개 · README

**Files:**
- Create: `src/experiments/swipe-flip/SwipeFlip.tsx`, `src/experiments/swipe-flip/swipe-flip.module.css`
- Modify (덧붙이기): `src/components/lab/ExperimentView.tsx` (`VIEWS` 끝에 `"swipe-flip"` 한 줄), `src/lib/archive/experiments.ts` (006 항목만: 설계 7절의 `status`, `since`, `summary`, `howTo`, `defaults`), `README.md` ("다음 단계"의 "손바닥 펼침(정지 판정) 상태 머신"과 "Day 6: 스와이프 + 제스처 충돌 해소"를 `[x]` 로, 뒤에 `— 쓸기와 뒤집기 (006)` 덧붙임. 키 표에 `| R | 쓸기와 뒤집기 · 두 손 확대: 처음으로 |` 는 넣지 않는다 — 기존 줄을 바꾸게 되므로)

**Interfaces:**
- Consumes: `frame.cards` (Task 5), `requestCardReset` (Task 5), `DECK`·`stepIndex`·`frontAngle`·`faceOf`·`consumeCounter`·`SWIPE_STEP` (Task 6), `config.cards` (눈금 위치), `HandGlyph`, `isTypingTarget`·`shortcutKey`
- Produces: `export default function SwipeFlip()` (`"use client"`)

**화면** (설계 6절 그대로, `TwoHandZoom.tsx`·`two-hand-zoom.module.css` 의 뼈대와 rAF 패턴을 따른다):
- 무대: `perspective: 1200px`, 카드 `aspect-ratio: 5 / 7`, 너비 `min(34vw, 46vh × 5/7)` 쯤, 뒤 두 장 `scale(.96)`·`scale(.92)` 에 `--level-1`·`--level-0`. 앞면·뒷면 `backface-visibility: hidden`, 뒷면은 `rotateY(180deg)`. 카드 아래 `n / 8 · 앞면`.
- 카드 각도: ref 에 `baseAngle`·`shown` 을 두고 rAF 마다 `target = baseAngle + frame.cards.turn.angle`, `shown += (target − shown) × (1 − exp(−dt × 14))`, `style.transform = rotateY(shown deg)`.
- 이벤트: rAF 에서 `consumeCounter` 로 `swipes`·`flips` 를 읽는다. 넘김 `fire` 번 → `lastSwipe.dir` 로 `stepIndex(index, DECK.length, SWIPE_STEP[dir])`, `baseAngle = frontAngle(baseAngle)` 후 `shown` 도 그 값으로, 날아가는 카드(이전 카드 복사본)를 0.4초 `translateX(∓120vw) rotateZ(∓12deg)` 로 보내고 지운다. 뒤집기 → `baseAngle += 180 × lastFlip.dir`. `index` 와 날아가는 카드만 React state.
- 판정 표시줄: `seq` 가 바뀌면 마지막 기록으로 한 줄 만들고 1.5초 뒤 지운다. 문구(설계 6절): `← 넘김 1.8 m/s` / `넘김 → 1.8 m/s` / `뒤집기 · 손바닥 112°` / `뒤집기 · 집게` / `무시 · 느림 0.9 m/s` / `무시 · 완만 5 m/s²` / `무시 · 비스듬` / `무시 · 짧음 0.08 m` / `무시 · 되돌림` / `무시 · 돌다 맒 71°` / `무시 · 머뭇거림` / `무시 · 집게 돌리는 중` / `무시 · 집게 기울어짐`. 인정은 `--signal`, 무시는 `--muted`.
- 손 칩: `frame.cards[hand].screen` 을 `translate3d` 로. 글자: 안 보임 `놓침`, `pinched` `집게`, `turning` `돌리는 중`, `swing` `쓸기`, `open` `편 손`, 그 밖 `주먹 등`.
- 좌우 기둥: 손 이름, 상태, `facing ≥ 0` 이면 `손바닥` 아니면 `손등`, 속도 게이지 0~3 m/s(눈금 `config.cards.swipe.startSpeed` 가는 선, `minPeakSpeed` 굵은 선 "인정 경계"), 각도 게이지 0~180°(`45°`·`100°` 선, 값 `angleDeg`). `turn.hand` 인 기둥은 테두리 `--signal`. 760px 이하에서 숨김(007 과 같음).
- 아래 판: 안내 문구(설계 6절의 여섯 문장, 상태가 바뀔 때만 state), `R 처음으로` 버튼, 손 속도 자 0~4 m/s(스트로크 기록만, 인정은 위 채운 삼각형·무시는 아래 빈 삼각형, 마지막 눈금 `--signal`, `0.8`·`1.2` 기준선), 개수(0 인 항목 `--muted`). 기록·개수는 `seq` 가 바뀔 때만 state 로 복사한다.
- 키: `keydown` 에서 `isTypingTarget(e.target)` 이면 무시, `shortcutKey(e) === "r"` 이면 초기화. 초기화 = `requestCardReset()` + `index 0`, `baseAngle 0`, 날아가는 카드·표시줄 지움. 카운터 `seen` 은 건드리지 않는다(Task 6 의 되감기 규칙이 처리).

- [ ] **Step 1: Next 문서 읽기** — `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`, `11-css.md`
- [ ] **Step 2: 화면·스타일 작성**, `ExperimentView.tsx`·`experiments.ts`·`README.md` 덧붙이기
- [ ] **Step 3: 전체 검증** — Run: `pnpm test && pnpm typecheck; pnpm lint && pnpm build`
  Expected: vitest 전부 PASS (`experiments.test.ts` 포함), tsc 는 기준선의 `AirSculptor` 에러 한 줄 외 0, lint 는 새 파일에서 에러 0. `build` 는 011 파일이 없으면 같은 이유로 실패할 수 있다. 그 경우 실패 원인이 `AirSculptor` 뿐인지 확인해 보고한다.
- [ ] **Step 4: 손으로 확인할 목록을 사용자에게 넘긴다** (설계 8절 "손으로 확인할 것")
- [ ] **Step 5: 커밋 제안 (실행 안 함)** — `쓸기와 뒤집기(006): 카드 화면, 판정 표시줄·속도 자·게이지, 아카이브 공개`

---

## 자체 점검 메모

- 설계 5.1~5.9 → Task 1~5, 6절 → Task 6·7, 7절 → Task 6(덱)·7(아카이브), 8절 README → Task 7.
- 설계에서 계획 단계에 바꾼 것: `CardsTracker.update` 가 자기 frame 을 돌려준다(설계 5.8 아래 [Claude 판단] 로 기록), `CardsFrame.seq` 추가, `lastSwipe` 타입을 `Stroke & { hand }` 로, `StrokeRecord` 에 `durationS` 가 더 있다.
- 이름 맞춤: `palmFacing`·`followAngle`·`PalmTurnDetector`·`TurnOutcome`·`TurnUpdate.tiltDeg` (Task 2) ↔ Task 4 의 `angleDeg`. `Stroke`·`SwipeDetector.state` (Task 3) ↔ Task 4 의 `blocked`. `consumeCounter`·`frontAngle` (Task 6) ↔ Task 7.
