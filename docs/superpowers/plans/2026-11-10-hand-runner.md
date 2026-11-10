# 핸드 러너 (022) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 쓸기로 3레인을 옮기고 손바닥 뒤집기로 장벽을 여는 러닝 게임(30초 챌린지 · 무한 러닝)을 Gesture Lab 실험 022 로 추가한다.

**Architecture:** 게임 규칙(코스 생성·진행·충돌·점수·입력 변환·일시 정지 시계·기록 저장)은 `src/lib/runner/` 의 순수 TS 로 두고 vitest 로 검증한다. 화면(`src/experiments/hand-runner/`)은 rAF 루프에서 `frame.cards` 를 읽어 순수 로직을 한 걸음씩 진행시키고 R3F 장면과 HUD 를 그린다. 랭킹은 기존 `src/lib/rank/` 에 방식 두 개를 덧붙인다.

**Tech Stack:** Next.js 16.4.5 · React 19 · three / @react-three/fiber · vitest · Upstash Redis(기존 랭킹) · Web Audio

**Spec:** `docs/superpowers/specs/2026-11-10-hand-runner-design.md` — 실행자는 계획과 함께 반드시 읽는다.

## Global Constraints

- **커밋·스테이징·push·PR 은 하지 않는다.** 각 작업 끝에서 파일 수정까지만 하고 커밋 메시지는 제안만 남긴다(사용자 개인 규칙). `Co-Authored-By` 줄도 넣지 않는다.
- 워크트리를 만들지 않는다. 작업 트리에 다른 실험의 미커밋 변경이 많다. 공용 파일(`src/lib/config.ts`, `src/lib/archive/experiments.ts`, `src/components/lab/ExperimentView.tsx`, `src/lib/rank/*`)은 `Edit` 로 **덧붙이기만** 하고 남의 줄을 옮기거나 지우지 않는다. `Write` 로 덮어쓰지 않는다.
- `src/lib/gesture/cards.ts`·`swipe.ts`·`palm-turn.ts`, `src/lib/pipeline.ts`, `config.cards` 값은 고치지 않는다. 손짓은 `frame.cards` 를 읽기만 한다.
- 새 의존성 금지. 이미지·모델·소리 파일 금지(전부 코드로 그리고 합성).
- 기준선: `pnpm test` → 95 파일 1063 테스트 통과, `pnpm typecheck` 오류 없음. 어느 작업도 이것을 깨지 않는다.
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다(ref + rAF / `useFrame`).
- 주석·화면 문구는 한국어, 기존 파일의 주석 톤을 따른다.
- 서버 라우트(`src/app/api/rank/[mode]/route.ts`)는 고치지 않는다. 혹시 고쳐야 하면 먼저 `node_modules/next/dist/docs/` 의 해당 안내를 읽는다(`AGENTS.md`).
- 템플런의 이름·캐릭터·그림·음악·코스를 가져오지 않는다.
- 수치는 전부 `config.runner` 에서 읽는다. 로직 파일에 숫자를 박지 않는다.

## Review Focus

명세가 암시하지만 놓치기 쉬운 입력들. 각 줄의 테스트는 괄호 안 작업에 들어 있다.

1. 게임을 시작할 때 `frame.cards` 카운터가 이미 0 이 아니다(앞 판·튜토리얼·006 에서 쌓임) → 시작 직후 유령 이동·유령 열기가 없어야 한다. (Task 4)
2. 파이프라인이 카드 상태를 초기화해 카운터가 **줄어든다** → 입력 변환이 다시 맞추고 아무 동작도 내지 않아야 한다. (Task 4)
3. 탭이 가려졌다 돌아와 rAF 간격이 몇 초가 된다 → 러너가 줄을 건너뛰어 충돌을 피하거나 한 번에 여러 줄을 잃지 않아야 한다. (Task 3: 큰 dt 도 줄을 순서대로 처리, Task 5: 루프가 dt 를 0.1초로 자름)
4. `localStorage` 가 막혀 있거나 값이 깨져 있다(`"abc"`, 음수) → 최고 기록은 "없음"으로 읽히고 게임은 그대로 된다. (Task 4)
5. 무한 러닝 거리가 랭킹 상한(100,000m)을 넘거나 챌린지 점수가 0 이다 → 제출 본문은 상한에서 잘리고, 0 은 닉네임을 묻지 않고 안내한다. (Task 6)

---

## File Structure

| 파일 | 책임 |
|---|---|
| `src/lib/rank/types.ts`·`score.ts`·`store.ts` (수정) | 랭킹 방식 `runner30`·`runnerEndless` |
| `src/lib/config.ts` (수정) | `runner` 블록 |
| `src/lib/runner/types.ts` | 공용 타입 |
| `src/lib/runner/course.ts` | 속도·간격·단계 곡선, 시드 코스 생성, 공정성 검사 |
| `src/lib/runner/game.ts` | 한 판의 상태 진행·충돌·점수·콤보 |
| `src/lib/runner/input.ts` | `CardsFrame` → 게임 동작, 손 상태 |
| `src/lib/runner/clock.ts` | 카운트다운·일시 정지·재개 |
| `src/lib/runner/records.ts` | 브라우저 최고 기록·튜토리얼 완료 표시 |
| `src/experiments/hand-runner/HandRunner.tsx` | 화면 흐름(방식→연습→달리기→결과) |
| `…/ModeSelect.tsx` `PlayHud.tsx` `Scene.tsx` `Tutorial.tsx` `Result.tsx` | 각 화면 |
| `…/useRunnerLoop.ts` | rAF 루프 |
| `…/rank.ts` `share-image.ts` `sfx.ts` `hand-runner.module.css` | 랭킹 본문, 결과 이미지, 소리, 스타일 |

---

### Task 1: 랭킹 방식 두 개

**Files:**
- Modify: `src/lib/rank/types.ts`, `src/lib/rank/score.ts`, `src/lib/rank/store.ts`
- Test: `src/lib/rank/score.test.ts`, `src/lib/rank/store.test.ts` (기존 파일 끝에 `describe("핸드 러너 (runner)")` 덧붙임)

**Interfaces:**
- Produces:
  - `type RunnerMode = "runner30" | "runnerEndless"`, `RUNNER_MODES: readonly RunnerMode[]`, `isRunnerMode(mode: RankMode): mode is RunnerMode` (`types.ts`)
  - `RankMode` 에 `RunnerMode` 포함, `RANK_MODES` 끝에 두 방식 추가
  - `MODE_LABEL.runner30 = "30초 챌린지"`, `MODE_LABEL.runnerEndless = "무한 러닝"`
  - `LIMITS.runner30 = { minScore: 1, maxScore: 40_000 }`, `LIMITS.runnerEndless = { minScore: 1, maxScore: 100_000 }`
  - 제출 본문은 기존 `{ nick, score }` 모양

- [ ] **Step 1: 실패하는 테스트 작성** (기존 blade 테스트 양식을 따른다)

```ts
// score.test.ts
describe("핸드 러너 (runner)", () => {
  it("isRankMode 가 두 방식을 받는다", () => {
    expect(isRankMode("runner30")).toBe(true);
    expect(isRankMode("runnerEndless")).toBe(true);
  });
  it("runner30 은 1~40000 정수 점수만", () => {
    expect(validateSubmission("runner30", { nick: "a", score: 12850 })).toEqual({ ok: true, nick: "a", score: 12850 });
    for (const score of [0, 40001, 1.5, "100"]) expect(validateSubmission("runner30", { nick: "a", score }).ok).toBe(false);
  });
  it("runnerEndless 는 1~100000 정수 거리만", () => {
    expect(validateSubmission("runnerEndless", { nick: "a", score: 2450 })).toEqual({ ok: true, nick: "a", score: 2450 });
    for (const score of [0, 100001, 2.5]) expect(validateSubmission("runnerEndless", { nick: "a", score }).ok).toBe(false);
  });
  it("콩 옮기기 본문({ms}, {count})은 받지 않는다", () => {
    expect(validateSubmission("runner30", { nick: "a", ms: 5000 }).ok).toBe(false);
    expect(validateSubmission("runnerEndless", { nick: "a", count: 3, lastInMs: 10 }).ok).toBe(false);
  });
  it("describeScore", () => {
    expect(describeScore("runner30", 12850)).toBe("12,850점");
    expect(describeScore("runnerEndless", 2450)).toBe("2,450m");
  });
});

// store.test.ts
describe("핸드 러너 (runner)", () => {
  it("키는 runner:rank:<mode> / runner:dev:rank:<mode>", () => {
    expect(rankKey("runner30", "production")).toBe("runner:rank:runner30");
    expect(rankKey("runnerEndless", "preview")).toBe("runner:dev:rank:runnerEndless");
    expect(rankKey("runner30", undefined)).toBe("runner:dev:rank:runner30");
  });
  it("클수록 좋다: 더 큰 기록이 1등", async () => {
    // store.test.ts 의 fakeRedis 와 blade 테스트(117행 근처)를 본떠, 두 방식 각각에 대해
    // 낮은 기존 기록 위에 더 높은 점수를 올리면 rank 1, updated true 임을 확인
  });
});
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/rank` → 새 테스트 FAIL
- [ ] **Step 3: 구현.** `score.ts` 의 `validateSubmission`·`describeScore`, `store.ts` 의 `rankKey`·`lowerIsBetter` 는 모르는 방식을 콩 옮기기 방식으로 조용히 흘려보내는 구조다(타입 오류가 안 난다). **네 곳 모두** 에 `isRunnerMode` 분기를 기존 분기들보다 먼저 명시적으로 넣는다. `rankKey` 주석도 갱신.
- [ ] **Step 4: 통과 확인** — `pnpm vitest run src/lib/rank` PASS, `pnpm typecheck` 오류 없음
- [ ] **Step 5: 커밋 메시지 제안만 남긴다** (커밋하지 않는다)

---

### Task 2: 설정과 코스 생성

**Files:**
- Modify: `src/lib/config.ts` (`config` 객체 끝에 `runner` 블록 덧붙임)
- Create: `src/lib/runner/types.ts`, `src/lib/runner/course.ts`
- Test: `src/lib/runner/course.test.ts`

**Interfaces:**
- Consumes: `RunnerMode` (Task 1), `mulberry32` (`src/lib/table-tennis/rng.ts`)
- Produces:

```ts
// config.ts — 값은 명세 4.4~4.6, 5절의 시작값
runner: {
  laneSlideS: 0.15,
  viewDistanceM: 60,            // 이 거리 안의 줄만 그리고, 여는 뒤집기의 대상이 된다
  challenge: { durationS: 30, stageS: 7.5, speed: { from: 9, to: 18 }, gapS: { from: 2.0, to: 1.2 } },
  endless:   { stageS: 15, speed: { from: 8, perS: 0.1, max: 22 }, gapS: { from: 2.0, to: 1.1, floorAtS: 120 } },
  crash: { penalty: 500, slowS: 0.8, slowFactor: 0.5, invulnS: 1.0 },
  score: { perEvade: 200, perMeter: 10, comboStep: 5, multStep: 0.5, multMax: 4 },
  fair:  { minVisibleS: 1.8, reverseGapS: 1.2, flipGapS: 2.0, doubleMoveGapFactor: 2 },
  clock: { countdownS: 3, lostS: 0.5, resumeS: 1.0, maxDtS: 0.1 },
}

// types.ts
export type Lane = 0 | 1 | 2;                       // 0 = 화면 왼쪽
export type Cell = "empty" | "block" | "barrier";
export type RowKind = "block" | "barrier" | "compound";
export interface Row { id: number; atS: number; z: number; kind: RowKind; cells: [Cell, Cell, Cell] }

// course.ts — tS 는 일시 정지·감속을 뺀 "명목" 플레이 시간
export function speedAt(mode: RunnerMode, tS: number): number;      // m/s
export function gapAt(mode: RunnerMode, tS: number): number;        // 다음 줄까지의 초
export function stageAt(mode: RunnerMode, tS: number): 1 | 2 | 3 | 4;
export function distanceAt(mode: RunnerMode, tS: number): number;   // speedAt 의 적분(닫힌 식)
export function passable(row: Row): Lane[];                         // empty + barrier 레인
export function createCourse(mode: RunnerMode, seed: number): { next(): Row }; // 끝없이, atS 오름차순
export function fairnessViolations(mode: RunnerMode, rows: Row[]): string[];   // 위반 설명, 없으면 []
```

- 첫 줄은 `atS = gapAt(mode, 0)`(2.0초)에 온다. `row.z = distanceAt(mode, row.atS)`.
- 단계별 줄 종류: 1단계 block 만 / 2단계 barrier 만 / 3단계 block·barrier 섞임 / 4단계 block·barrier·compound 섞임(섞는 비율은 구현자 몫, compound 는 4단계 줄의 20~35%).
- 줄 모양: block 줄 = 블록 1~2개 + 빈 레인 1개 이상. barrier 줄 = 장벽 1~2개 + 빈 레인 1개 이상(블록 없음). compound 줄 = 빈 레인 0개, 장벽 1개 이상, **직전 줄의 빈 레인 자리는 전부 블록**.
- `fairnessViolations` 가 검사하는 규칙(명세 5절). `P(i)` = i번째 줄의 지날 수 있는 레인:
  1. 모든 줄의 `P` 가 비어 있지 않고, 줄 모양이 종류별 정의에 맞는다.
  2. `P(i)` 의 **모든** 레인 a 에 대해 `P(i+1)` 에 `|a−b| ≤ 1` 인 b 가 있다. 단 두 줄 간격이 `doubleMoveGapFactor × gapAt(atS_i)` 이상이면 면제.
  3. 두 줄 간격이 `reverseGapS` 미만이면 방향 전환을 강요하지 않는다: `P(i−1)` 의 각 a, a 에서 가장 가까운 `P(i)` 의 각 b 에 대해 `d = sign(b−a) ≠ 0` 이면 `P(i+1)` 에 `|c−b| ≤ 1` 이고 `sign(c−b) ∈ {0, d}` 인 c 가 있다.
  4. compound 줄은 직전 줄과의 간격이 `flipGapS` 이상이고, 장벽이 있는 가장 가까운 앞 줄과도 `flipGapS` 이상 떨어진다.
  5. `viewDistanceM / (그 방식의 최고 속도) ≥ minVisibleS`.
- 생성기는 규칙을 못 맞추는 후보를 버리고 다시 뽑거나 간격을 늘려서 맞춘다(간격을 늘리는 것은 항상 허용).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
describe("곡선", () => {
  it("챌린지 속도 9→18, 간격 2.0→1.2", () => {
    expect(speedAt("runner30", 0)).toBeCloseTo(9); expect(speedAt("runner30", 30)).toBeCloseTo(18);
    expect(speedAt("runner30", 15)).toBeCloseTo(13.5);
    expect(gapAt("runner30", 0)).toBeCloseTo(2.0); expect(gapAt("runner30", 30)).toBeCloseTo(1.2);
  });
  it("무한 속도 8 에서 초당 0.1, 상한 22 / 간격은 120초에 1.1 로 바닥", () => {
    expect(speedAt("runnerEndless", 0)).toBeCloseTo(8); expect(speedAt("runnerEndless", 60)).toBeCloseTo(14);
    expect(speedAt("runnerEndless", 500)).toBe(22);
    expect(gapAt("runnerEndless", 120)).toBeCloseTo(1.1); expect(gapAt("runnerEndless", 999)).toBeCloseTo(1.1);
  });
  it("단계 경계", () => {
    expect([0, 7.4, 7.5, 15, 22.5, 29.9].map((t) => stageAt("runner30", t))).toEqual([1, 1, 2, 3, 4, 4]);
    expect([0, 14.9, 15, 30, 45, 600].map((t) => stageAt("runnerEndless", t))).toEqual([1, 1, 2, 3, 4, 4]);
  });
  it("distanceAt 은 speedAt 의 적분", () => {
    expect(distanceAt("runner30", 30)).toBeCloseTo(405);         // (9+18)/2 × 30
    expect(distanceAt("runnerEndless", 140)).toBeCloseTo(2100);  // 8×140 + 0.05×140²
    expect(distanceAt("runnerEndless", 150)).toBeCloseTo(2320);  // + 22×10
  });
});
describe("코스", () => {
  const take = (mode, seed, n) => { const c = createCourse(mode, seed); return Array.from({ length: n }, () => c.next()); };
  it("같은 시드는 같은 코스, 다른 시드는 다른 코스", () => {
    expect(take("runnerEndless", 7, 200)).toEqual(take("runnerEndless", 7, 200));
    expect(take("runnerEndless", 7, 200)).not.toEqual(take("runnerEndless", 8, 200));
  });
  it("id 는 0부터 1씩, atS 는 오름차순, z = distanceAt(atS), 첫 줄은 2.0초", () => { /* … */ });
  it("단계별 줄 종류: 1단계 block 만, 2단계 barrier 만, compound 는 4단계에서만 나오고 실제로 나온다", () => { /* … */ });
  it("공정성: 시드 1~50 × 두 방식 × 600줄에서 위반 없음", () => {
    for (const mode of ["runner30", "runnerEndless"] as const)
      for (let seed = 1; seed <= 50; seed++) expect(fairnessViolations(mode, take(mode, seed, 600))).toEqual([]);
  });
  it("fairnessViolations 가 실제로 잡는다", () => {
    // 손으로 만든 줄들: (a) 왼쪽 끝만 열린 줄 다음 평소 간격으로 오른쪽 끝만 열린 줄 → 위반
    // (b) barrier 줄 1.0초 뒤 compound 줄 → 위반  (c) 빈 레인 없는 block 줄 → 위반
  });
});
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/runner/course.test.ts` FAIL
- [ ] **Step 3: 구현** (`config.ts` 는 `Edit` 로 블록만 덧붙임)
- [ ] **Step 4: 통과 확인** — 위 명령 PASS, `pnpm typecheck`
- [ ] **Step 5: 커밋 메시지 제안만**

---

### Task 3: 게임 진행 (충돌·점수·콤보)

**Files:**
- Create: `src/lib/runner/game.ts`
- Test: `src/lib/runner/game.test.ts`

**Interfaces:**
- Consumes: Task 2 의 `Row`, `Lane`, `createCourse`, `speedAt`, `config.runner`
- Produces:

```ts
export type RunnerAction = { type: "move"; dir: -1 | 1 } | { type: "open" };
export type RunnerEvent =
  | { type: "moved"; lane: Lane } | { type: "bumped"; dir: -1 | 1 }
  | { type: "opened"; rowId: number }
  | { type: "evaded"; via: "dodge" | "open"; combo: number }
  | { type: "multUp"; mult: number }
  | { type: "crashed" } | { type: "newRecord" } | { type: "finished" };
export interface LiveRow extends Row { opened: boolean }
export interface RunnerResult {
  mode: RunnerMode;
  /** 대표 기록: runner30 은 점수, runnerEndless 는 거리(m). 정수 */
  value: number;
  score: number; distanceM: number; maxCombo: number;
  tally: { dodged: number; opened: number; crashed: number };
  newRecord: boolean;   // 저장된 최고가 있었고 그것을 넘었다
  firstRecord: boolean; // 저장된 최고가 없었고 value > 0
}
export class RunnerGame {
  constructor(mode: RunnerMode, seed: number, best: number | null, course?: { next(): Row });
  step(dtS: number, actions: readonly RunnerAction[]): RunnerEvent[];
  readonly mode: RunnerMode;
  readonly timeS: number; readonly distanceM: number; readonly speed: number;
  readonly lane: Lane;        // 판정용. 쓸기 확정 즉시 목적지
  readonly laneX: number;     // 그리기용 0~2 실수. laneSlideS 동안 lane 으로 미끄러짐
  readonly combo: number; readonly mult: number; readonly score: number;
  readonly invulnerable: boolean; readonly over: boolean;
  readonly rows: readonly LiveRow[]; // 아직 지나지 않은 줄 중 viewDistanceM 안의 것, 가까운 순
  readonly remainingS: number | null; // runner30 만
  result(): RunnerResult;
}
```

규칙(명세 4.2, 4.5, 4.6):
- 시작 레인 1. `move` 는 레인을 한 칸 옮기고 `moved`, 끝 레인에서 바깥이면 `bumped` 만.
- `open` 은 `rows` 중 가장 가까운 "닫힌 장벽이 있는 줄"을 `opened = true` 로 하고 `opened` 이벤트. 그런 줄이 없으면 아무 일도 없다.
- 줄 도착(`distanceM ≥ row.z`) 시 `lane` 의 칸으로 판정: empty → `evaded(dodge)`; barrier + opened → `evaded(open)`; block 또는 닫힌 barrier → 충돌. 무적 중이면 아무것도 세지 않는다.
- `mult = min(multMax, 1 + multStep × ⌊combo / comboStep⌋)`. 회피 점수 `perEvade × mult` 는 콤보를 올린 **뒤의** 배율로 준다. 배율이 오르면 `multUp`.
- `score` 는 두 방식 모두 회피 점수 합. runner30 은 여기에 `perMeter × distanceM` 을 더하고 충돌마다 `penalty` 를 뺀다(0 미만 금지: 감점은 그 시점 점수에서 자른다). `result().score` 는 정수 반올림.
- runner30 충돌: 콤보 0, `slowS` 동안 속도 × `slowFactor`(끝나면 원래 곡선으로), `invulnS` 동안 무적. `timeS ≥ durationS` 에서 `finished`, `over`.
- runnerEndless 충돌: `crashed` 다음 `finished`, `over`. `value = ⌊distanceM⌋`.
- 속도는 `speedAt(mode, timeS)`(× 감속). `over` 뒤의 `step` 은 빈 배열.
- `value` 가 `best`(null 아님)를 처음 넘는 순간 `newRecord` 를 한 번만 낸다.
- 한 번의 `step` 에서 여러 줄을 지나면 가까운 줄부터 차례로 판정한다(동작은 이동 전에 먼저 적용).

- [ ] **Step 1: 실패하는 테스트 작성.** 손으로 만든 코스를 `course` 인자로 넣는다(`rows(…)` 도우미: 배열을 차례로 내주고 끝나면 아주 먼 빈 줄).

```ts
it("빈 레인으로 지나면 dodge, 콤보 1, 200점 (무한)", …);
it("블록에 닿으면 무한 러닝은 crashed → finished, value 는 거리 내림", …);
it("닫힌 장벽은 충돌, open 뒤에는 evaded(open) 이고 tally.opened 1", …);
it("open 은 가장 가까운 닫힌 장벽 줄만 연다: 장벽 줄 둘이 보일 때 한 번 열면 첫 줄만 opened", …);
it("보이는 장벽이 없을 때 open 은 이벤트가 없고 점수·콤보가 그대로", …);
it("viewDistanceM 밖의 장벽 줄은 open 대상이 아니다", …);
it("끝 레인에서 바깥 이동은 bumped, lane 은 0~2 를 벗어나지 않는다 (왼쪽 3번·오른쪽 5번)", …);
it("laneX 는 이동 직후 이전 값, 0.15초 뒤 목적지", …);
it("배율: 콤보 5 에서 ×1.5 와 multUp, 콤보 30 이상은 ×4 고정", …);
it("runner30 충돌: 500점 감점·0 아래로 안 감·콤보 0·0.8초간 속도 절반·1.0초 무적 중 지난 줄은 tally 에 안 잡힘", …);
it("runner30 은 timeS 30 에서 finished, 점수 = 회피 점수 + 10×거리 − 감점 (반올림)", …);
it("newRecord: best 1000 일 때 넘는 순간 한 번만, best null 이면 안 나오고 result.firstRecord", …);
it("큰 dt(5초) 한 번에도 그 사이의 줄을 순서대로 모두 판정한다 (무한: 첫 블록에서 끝남)", …);
it("over 뒤 step 은 [] 이고 상태가 변하지 않는다", …);
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/runner/game.test.ts`
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** + `pnpm typecheck`
- [ ] **Step 5: 커밋 메시지 제안만**

---

### Task 4: 입력 변환 · 시계 · 기록 저장

**Files:**
- Create: `src/lib/runner/input.ts`, `src/lib/runner/clock.ts`, `src/lib/runner/records.ts`
- Test: 각 `*.test.ts`

**Interfaces:**
- Consumes: `CardsFrame`·`emptyCardsFrame` (`src/lib/gesture/cards.ts`), `RunnerAction` (Task 3)
- Produces:

```ts
// input.ts
export interface InputState { swipes: number; flipPalm: number }
export function createInputState(cards: CardsFrame): InputState;           // 지금 카운터를 기준으로
export function readActions(cards: CardsFrame, s: InputState): RunnerAction[]; // s 를 갱신
export type HandStatus = "none" | "ready" | "back" | "busy";
export function handStatus(cards: CardsFrame): HandStatus;

// clock.ts
export type ClockPhase = "countdown" | "run" | "paused" | "resuming";
export class RunClock {
  constructor(nowS: number);
  /** 이번 프레임에 게임을 진행시킬 초(run 이 아니면 0, maxDtS 로 자름)와 현재 단계 */
  update(nowS: number, handVisible: boolean): { phase: ClockPhase; dtS: number; countS: number };
}

// records.ts — storage 를 생략하면 localStorage (접근 실패는 삼킨다)
type Store = Pick<Storage, "getItem" | "setItem">;
export function readBest(mode: RunnerMode, storage?: Store): number | null;
export function writeBest(mode: RunnerMode, value: number, storage?: Store): boolean; // 갱신했으면 true
export function tutorialDone(storage?: Store): boolean;
export function markTutorialDone(storage?: Store): void;
// 키: "gesture-lab:runner:best:<mode>", "gesture-lab:runner:tutorial"
```

규칙:
- `readActions`: `cards.swipes` 가 늘었으면 `cards.lastSwipe.dir`("left" → −1) 로 `move` 하나. `cards.counts.flipPalm` 이 늘었고 `cards.lastFlip?.method === "palm"` 이며 그 손(`cards[lastFlip.hand]`)의 `facing < 0` 이면 `open` 하나. **`cards.flips` 는 쓰지 않는다**(집게 놓기도 올린다). 카운터가 줄었으면(초기화) 기준만 다시 맞추고 동작 없음.
- `handStatus`: 보이는 손이 없으면 `none`. 어느 손이든 `phase === "armed"` 이고 `facing > 0` 이면 `ready`(다음 뒤집기가 여는 뒤집기). 아니고 보이는 손의 `facing < 0` 이면 `back`. 그 밖은 `busy`.
- `RunClock`: `countdownS`(3초) 뒤 run. run 중 손이 `lostS`(0.5초) 넘게 안 보이면 paused. paused 에서 손이 보이면 resuming, `resumeS`(1초) 뒤 run(그 사이 손이 다시 사라지면 paused). countdown·resuming 의 `countS` 는 남은 초. `dtS` 는 `maxDtS`(0.1초)로 자른다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// input.test.ts — emptyCardsFrame() 을 고쳐 가며
it("시작 때 카운터가 이미 쌓여 있어도 첫 readActions 는 [] (Review Focus 1)", …);
it("swipes +1, lastSwipe.dir left → move −1 / right → +1", …);
it("swipes 가 한 프레임에 2 늘어도 move 는 하나", …);
it("flipPalm +1, method palm, 그 손 facing −0.6 → open", …);
it("flipPalm +1 인데 facing +0.9(원위치로 돌아온 뒤집기) → 동작 없음", …);
it("flips 와 counts.flipPinch 만 늘고 lastFlip.method pinch, facing −0.9 → 동작 없음", …);
it("return·slow·short 등 counts 만 늘면 동작 없음", …);
it("카운터가 줄면(초기화) 동작 없이 기준을 다시 맞추고, 그 뒤 +1 은 정상 인식 (Review Focus 2)", …);
it("handStatus: 손 없음 none / armed·facing 0.9 ready / facing −0.8 back / turning busy", …);

// clock.test.ts
it("3초 카운트다운 동안 dtS 0, countS 는 3→0", …);
it("run 중 dtS 는 프레임 간격, 5초 간격이면 0.1 로 자른다 (Review Focus 3)", …);
it("손이 0.4초 사라지면 계속 run, 0.6초면 paused 이고 dtS 0", …);
it("paused 에서 손이 보이면 resuming 1초 뒤 run, 그 사이 다시 사라지면 paused", …);
it("정지·재개 동안 흐른 시간은 dtS 합에 들어가지 않는다", …);

// records.test.ts — 가짜 storage(Map)
it("없으면 null, 쓰면 읽힌다, 방식별로 따로", …);
it("writeBest 는 더 클 때만 갱신하고 true, 같거나 작으면 false", …);
it('깨진 값 "abc"·"-5"·"1.5e3x" 은 null (Review Focus 4)', …);
it("getItem·setItem 이 던져도 예외 없이 null / false", …);
it("tutorialDone 은 markTutorialDone 뒤에만 true", …);
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/runner`
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** + `pnpm typecheck`
- [ ] **Step 5: 커밋 메시지 제안만**

---

### Task 5: 달릴 수 있는 화면 (방식 고르기 → 달리기 → 임시 결과)

**Files:**
- Modify: `src/lib/archive/experiments.ts`(목록 끝에 항목), `src/components/lab/ExperimentView.tsx`(한 줄)
- Create: `src/experiments/hand-runner/HandRunner.tsx`, `ModeSelect.tsx`, `useRunnerLoop.ts`, `PlayHud.tsx`, `Scene.tsx`, `hand-runner.module.css`

**Interfaces:**
- Consumes: Task 2~4 전부, `frame` (`src/lib/frame.ts`), `isTypingTarget`·`shortcutKey` (`src/components/lab/keys.ts`)
- Produces:

```ts
// HandRunner.tsx — default export. 화면 흐름
type Stage =
  | { kind: "select" }
  | { kind: "tutorial"; mode: RunnerMode }            // Task 7 에서 채운다. 지금은 건너뛴다
  | { kind: "play"; mode: RunnerMode; round: number }
  | { kind: "result"; mode: RunnerMode; round: number; result: RunnerResult };

// useRunnerLoop.ts
export interface RunnerLoopHandlers {
  onEvent(e: RunnerEvent): void;          // 소리·연출용 (Task 6, 8 이 쓴다)
  onPhase(p: ClockPhase, countS: number): void; // 바뀔 때만 (countS 는 정수 초 단위로 바뀔 때)
  onHand(s: HandStatus): void;            // 바뀔 때만
  onDone(result: RunnerResult): void;
}
export function useRunnerLoop(game: RunnerGame, refs: HudRefs, handlers: RunnerLoopHandlers): void;

// PlayHud.tsx 가 내보낸다. 루프가 매 프레임 textContent 를 고치는 요소들
export interface HudRefs {
  primary: RefObject<HTMLElement | null>;   // runner30: 남은 시간 / runnerEndless: 거리
  score: RefObject<HTMLElement | null>;     // 점수 (무한은 보너스 점수)
  combo: RefObject<HTMLElement | null>;     // "콤보 12 ×2"
}
```

- 실험 항목: `slug: "hand-runner"`, `no: "022"`, `title: "핸드 러너"`, `kind: "game"`, `status: "live"`, `since: "2026-11"`, `glyph: { pose: "open", rotate: 20 }`, `defaults: { debug: false }`, `summary` 와 `howTo`(카메라 거리 / 쓸기 = 한 칸 / 손바닥을 손등으로 뒤집으면 장벽 열림, 원위치로 돌려야 다음 뒤집기 / 두 방식 설명 / `R` 다시 · `M` 소리)는 명세 4절 내용으로 쓴다.
- `HandRunner` 는 `BeanTransfer.tsx` 의 구조(Stage, 라운드마다 `key` 로 새로 마운트)를 따른다. 판마다 `new RunnerGame(mode, seed, readBest(mode))`, `seed` 는 `Date.now()` 기반 정수.
- `ModeSelect`: 콩 옮기기 `ModeSelect.tsx` 와 같은 카드 두 장·숫자 키 1·2. 카드에 `MODE_LABEL`, 한 줄 설명("30초 동안 최고 점수" / "부딪힐 때까지 최장 거리"), 내 최고(`readBest` → `describeScore`, 없으면 "기록 없음", 라벨 BEST SCORE / BEST DISTANCE). "연습 다시 하기" 버튼은 Task 7 에서 붙인다.
- `useRunnerLoop`: rAF 마다 ① `RunClock.update(now, 손 보임)` ② run 이면 `readActions(frame.cards, input)` + (개발 빌드만) 키보드 큐 → `game.step(dtS, actions)` ③ HUD ref 글자 갱신 ④ 이벤트·단계·손 상태 전달 ⑤ `game.over` 면 `writeBest` 후 `onDone`. run 이 아닌 동안 들어온 손짓은 버린다(재개 순간 `createInputState` 로 기준을 다시 잡는다). "손 보임" = `frame.cards.Left.visible || frame.cards.Right.visible`.
- 개발용 키보드: `process.env.NODE_ENV !== "production"` 일 때만 ←/→ = move, 스페이스 = open. 이때는 손이 안 보여도 정지하지 않는다(키를 한 번이라도 누른 판).
- `PlayHud`: runner30 = 남은 시간(소수 1자리) · 점수 · 콤보(×배율). runnerEndless = 거리(m) · 보너스 점수 · 콤보(×배율). 손 상태 표시(none "손을 보여 주세요" / ready "뒤집기 준비됨" / back "손바닥을 다시 보여 주세요" / busy 표시 없음). 카운트다운 숫자, 일시 정지 문구 "손을 보여 주세요". 소리 켜기/끄기 버튼(M).
- `Scene`(R3F `Canvas`): 러너 뒤 위쪽에서 내려다보는 원근 카메라, 3레인 트랙, `game.rows` 의 블록·장벽(닫힘/열림이 모양과 색 둘 다로 구분), 러너는 `game.laneX` 위치, 무적 중 깜빡임. 바닥 무늬가 `game.distanceM` 에 맞춰 흘러 속도감이 난다. 전부 `useFrame` 안에서 `game` 을 읽어 갱신하고 React state 를 쓰지 않는다. **일시 정지 중에는 장애물을 숨긴다**(명세 4.2). 색·글꼴은 다른 실험의 CSS 변수를 따른다. 생김새의 세부는 구현자 몫이다(탁구 `Scene.tsx` 가 R3F 본보기).
- 결과는 이 작업에서는 임시로 대표 기록과 "다시 하기(R)" · "방식 바꾸기"만 보인다(Task 6 이 교체).

- [ ] **Step 1: 실험 항목과 `ExperimentView` 연결, 빈 `HandRunner` 로 `/lab/hand-runner` 가 뜨는지 확인** — `pnpm dev` 후 페이지가 열리고 목록에 022 카드가 보인다
- [ ] **Step 2: `ModeSelect` + `HandRunner` 화면 흐름 구현**
- [ ] **Step 3: `useRunnerLoop` + `PlayHud` 구현**
- [ ] **Step 4: `Scene` 구현**
- [ ] **Step 5: 검증** — `pnpm test`(기준선 + 새 테스트 전부 통과) · `pnpm typecheck` · `pnpm lint`. `pnpm dev` 에서 키보드(←/→/스페이스)로 두 방식을 끝까지: 카운트다운 → 달리기 → 챌린지는 30.0초에 끝남 / 무한은 충돌 즉시 끝남 → 임시 결과 → R 로 다시. 장벽이 스페이스로 열리고, 방식 카드에 방금 기록이 최고로 보인다.
- [ ] **Step 6: 커밋 메시지 제안만**

---

### Task 6: 결과 · 랭킹 · NEW RECORD · 결과 이미지

**Files:**
- Create: `src/experiments/hand-runner/rank.ts`, `Result.tsx`, `share-image.ts`
- Modify: `HandRunner.tsx`(임시 결과 교체, NEW RECORD 연출 연결), `PlayHud.tsx` 또는 `Scene.tsx`(판 도중 연출), `hand-runner.module.css`
- Test: `src/experiments/hand-runner/rank.test.ts`, `share-image.test.ts`

**Interfaces:**
- Consumes: `RunnerResult` (Task 3), `submitResult`·`readNick`·`writeNick`·`FailReason` (`src/lib/rank/client.ts`), `describeScore`·`normalizeNick`·`LIMITS`·`validateSubmission` (`src/lib/rank/score.ts`)
- Produces:

```ts
// rank.ts
export function toSubmitBody(nick: string, result: RunnerResult): SubmitBody;  // { nick, score: value } 상한에서 자름
export function isRankable(result: RunnerResult): boolean;
export function describeFailure(mode: RunnerMode, reason: FailReason): { message: string; retry: boolean };

// share-image.ts
export interface ShareCard { title: string; mode: string; record: string; lines: string[]; badge: string | null; footer: string }
export function shareCard(result: RunnerResult, nick: string | null, date: Date): ShareCard;
export function drawShareCard(canvas: HTMLCanvasElement, card: ShareCard): void;   // 1080×1350
export function downloadShareImage(card: ShareCard, filename: string): void;       // canvas.toBlob → a[download]
```

- `Result.tsx` 는 `finger-blade/Result.tsx` 의 흐름(닉네임 입력 → 올리기 → 상위 10 · 내 등수 → 실패 안내)을 그대로 따른다. 보이는 것: 대표 기록(`describeScore(mode, value)`), 무한 러닝이면 보너스 점수, 최대 콤보, "피하기 N · 열기 N · 충돌 N", NEW RECORD 또는 "첫 기록" 축하, "이미지 저장", "다시 하기(R)", "방식 바꾸기".
- `shareCard`: `title` "Hand Runner", `mode` = `MODE_LABEL`, `record` = `describeScore`, `lines` = 최대 콤보 · 피하기/열기/충돌 · (무한이면 보너스 점수) · 닉네임(제출했을 때만), `badge` = newRecord 면 "NEW RECORD", firstRecord 면 "첫 기록", 아니면 null, `footer` = "Gesture Lab · 022 Hand Runner · YYYY.MM.DD".
- 이미지 저장은 랭킹에 올린 뒤에는 그 닉네임을 넣고, 올리지 않았으면 닉네임 없이 만든다. 어디에도 보내지 않는다.
- NEW RECORD 연출: 판 도중 `newRecord` 이벤트에서 금빛 파티클과 "NEW RECORD" 문구가 화면 위쪽에 1.5초쯤 터진다(트랙 가운데를 가리지 않는다). 결과 화면에서 `newRecord` 또는 `firstRecord` 면 축하 애니메이션을 한 번 더 보인다. `prefers-reduced-motion` 이면 파티클 없이 문구만.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// rank.test.ts
it("toSubmitBody 는 { nick, score: value }", …);
it("무한 러닝 거리 123456 은 100000 으로, 챌린지 점수 50000 은 40000 으로 자른다 (Review Focus 5)", …);
it("value 0 은 isRankable false, 1 은 true", …);
it("describeFailure: invalid 는 재시도 없음 + 방식별 문구, 그 밖은 '랭킹 서버에 연결할 수 없어요' + 재시도", …);

// share-image.test.ts (shareCard 만. 그리기는 손으로 확인)
it("챌린지: mode '30초 챌린지', record '12,850점', 보너스 줄 없음", …);
it("무한: record '2,450m', 보너스 점수 줄 있음", …);
it("닉네임 null 이면 닉네임 줄이 없다", …);
it("badge: newRecord → 'NEW RECORD', firstRecord → '첫 기록', 둘 다 아니면 null", …);
it("footer 는 'Gesture Lab · 022 Hand Runner · 2026.11.10'", …);
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/hand-runner`
- [ ] **Step 3: `rank.ts`·`share-image.ts` 구현, 통과 확인**
- [ ] **Step 4: `Result.tsx` 구현, `HandRunner` 에 연결**
- [ ] **Step 5: NEW RECORD 연출 구현**
- [ ] **Step 6: 검증** — `pnpm test`·`pnpm typecheck`·`pnpm lint`. `pnpm dev` 에서: 한 판 → 결과에 집계가 맞게 보임 → 닉네임 올리기(환경 변수가 없으면 "랭킹 서버에 연결할 수 없어요"가 보이고 게임은 계속됨) → 이미지 저장으로 PNG 가 내려받아지고 열어서 글자가 잘리지 않는지 확인 → 같은 방식으로 더 높은 기록을 내면 판 도중과 결과에서 NEW RECORD.
- [ ] **Step 7: 커밋 메시지 제안만**

---

### Task 7: 튜토리얼

**Files:**
- Create: `src/experiments/hand-runner/Tutorial.tsx`
- Modify: `HandRunner.tsx`(tutorial 단계 연결), `ModeSelect.tsx`("연습 다시 하기"), `hand-runner.module.css`
- Create/Test: `src/lib/runner/tutorial.ts`, `src/lib/runner/tutorial.test.ts`

**Interfaces:**
- Consumes: `readActions`·`handStatus`·`createInputState` (Task 4), `tutorialDone`·`markTutorialDone` (Task 4), `frame.cards.records`·`seq`, 006 의 이유 문구(`src/experiments/swipe-flip/labels.ts` — 내보내는 함수 이름과 시그니처는 그 파일에서 확인해 그대로 쓴다. 고치지 않는다)
- Produces:

```ts
// tutorial.ts
export type TutorialStep = "left" | "right" | "flip" | "return" | "done";
/** 지금 단계에서 이번 프레임의 동작·손 상태를 보고 다음 단계를 돌려준다 */
export function advanceTutorial(step: TutorialStep, actions: readonly RunnerAction[], hand: HandStatus): TutorialStep;
```

- 순서: left(왼쪽 쓸기) → right(오른쪽 쓸기) → flip(여는 뒤집기) → return(`handStatus === "ready"`) → done. 다른 방향 쓸기나 순서에 안 맞는 동작은 단계를 바꾸지 않는다.
- 화면: 달리기 장면 위에서 한다. 러너는 서 있고 쓸면 실제로 레인이 바뀌며, flip 단계에는 앞에 장벽 하나가 서 있다가 열린다. 충돌은 없다. 단계마다 한 줄 안내("편 손을 왼쪽으로 빠르게 쓸어 보세요" 등)와 진행 표시(1/3 · 2/3 · 3/3, flip 과 return 은 한 묶음). 쓸기가 인정되지 않으면 006 의 이유 문구를 1.5초 보여 준다.
- done 이면 `markTutorialDone()` 후 그 방식으로 달리기 시작. "건너뛰기" 버튼(Esc)도 `markTutorialDone()` 후 시작.
- `HandRunner`: 방식을 골랐을 때 `tutorialDone()` 이 false 면 tutorial 단계로, 아니면 바로 play. `ModeSelect` 의 "연습 다시 하기"는 방식 선택 없이 튜토리얼만 하고 select 로 돌아온다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("left 에서 move −1 → right, move +1 은 그대로 left", …);
it("right 에서 move +1 → flip", …);
it("flip 에서 open → return, open 없이 hand ready 여도 flip 유지", …);
it("return 에서 hand ready → done, back·busy·none 은 return 유지", …);
it("done 은 무엇이 와도 done", …);
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/runner/tutorial.test.ts`
- [ ] **Step 3: `tutorial.ts` 구현, 통과 확인**
- [ ] **Step 4: `Tutorial.tsx` 구현과 흐름 연결**
- [ ] **Step 5: 검증** — `pnpm test`·`pnpm typecheck`·`pnpm lint`. `pnpm dev`: 저장소를 비운 뒤 방식을 고르면 연습이 나오고(키보드로 세 단계 통과), 다음 판부터는 안 나오며, "연습 다시 하기"로 다시 볼 수 있다.
- [ ] **Step 6: 커밋 메시지 제안만**

---

### Task 8: 소리와 최종 검증

**Files:**
- Create: `src/experiments/hand-runner/sfx.ts`
- Modify: `HandRunner.tsx`(이벤트 → 소리, M 키 음소거)

**Interfaces:**
- Consumes: `getAudioContext`·`unlockAudio` (`src/lib/audio/context.ts`), `MUTED_STORAGE_KEY` (`src/lib/audio/sfx.ts`), `RunnerEvent`
- Produces: `createRunnerSfx(): { muted: boolean; setMuted(m: boolean): void; unlock(): void; play(e: RunnerEvent["type"] | "count" | "go"): void }`

- 합성음 여덟 가지: moved, bumped, opened, evaded, multUp, crashed, newRecord, count/go. `src/lib/audio/sfx.ts` 의 합성 방식(오실레이터 + 게인 엔벨로프)을 본뜬다. 음소거 값은 `MUTED_STORAGE_KEY` 를 다른 게임과 같이 쓴다. 방식 선택 클릭에서 `unlock()`.

- [ ] **Step 1: `sfx.ts` 구현과 연결**
- [ ] **Step 2: 전체 자동 검증** — `pnpm test`(기준선 1063 + 새 테스트 전부 통과) · `pnpm typecheck` · `pnpm lint` · `pnpm build` 성공
- [ ] **Step 3: 웹캠 검증(사용자와 함께, 또는 사용자에게 요청).** 명세 2절 안티골을 하나씩 본다.
  - 손을 천천히 옮기거나 쓸기 뒤 되돌릴 때 레인이 안 바뀐다 / 빠르게 쓸면 바뀐다
  - 뒤집어 장벽이 열리고, 원위치로 돌리는 동안 다음 장벽이 열리지 않는다
  - 손을 가리면 0.5초 뒤 멈추고 장애물이 숨겨지며, 다시 보이면 1초 뒤 이어진다
  - 두 방식을 끝까지: 튜토리얼 → 달리기 → 결과 → 랭킹 → 이미지 저장
  - 오작동이 잦으면 명세 3절의 허용 범위(러너 전용 옵션으로 `CardsTracker` 를 하나 더 돌림)를 **사용자에게 먼저 알리고** 진행한다
- [ ] **Step 4: 명세 상태 줄을 "구현 완료"로 고치고, 조정한 `config.runner` 값이 있으면 명세 표에 반영**
- [ ] **Step 5: 전체 변경에 대한 커밋 메시지 제안만** (예: `핸드 러너(022): 쓸기로 3레인을 옮기고 손바닥을 뒤집어 장벽을 여는 러닝 게임, 30초 챌린지·무한 러닝과 온라인 랭킹`)
