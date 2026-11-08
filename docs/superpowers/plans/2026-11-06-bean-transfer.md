# 콩 옮기기 (005) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 집게손으로 콩을 집어 그릇에 옮기는 게임(10알 타임어택 · 30초 챌린지)을 만들고, 여러 사람의 기록을 Upstash Redis 랭킹에 모은다.

**Architecture:** pinch 상태 머신은 `src/lib/gesture/pinch.ts`(순수 TS)에 두고 파이프라인이 매 프레임 `frame.pinch` 에 쓴다. 게임 규칙은 `src/experiments/bean-transfer/game.ts`(순수 TS, 뷰포트 픽셀 좌표)에 두고, R3F 장면과 DOM 오버레이는 rAF 루프에서 그것을 읽기만 한다. 랭킹은 Next Route Handler 가 Redis sorted set 에 닉네임당 최고 기록 하나를 유지한다.

**Tech Stack:** Next.js 16.4.5 (App Router, cacheComponents), React 19, @react-three/fiber + three, zustand(앱 상태만), vitest, @upstash/redis, WebAudio.

**Spec:** `docs/superpowers/specs/2026-11-06-bean-transfer-design.md`

## Global Constraints

- **커밋·스테이징·push·PR 금지.** 각 Task 의 마지막 "커밋 제안" 단계는 `git status --short` 로 바뀐 파일을 보여 주고 커밋 메시지를 **제안만** 한다. 사용자가 그 자리에서 명시적으로 시킬 때만 커밋한다. (사용자 CLAUDE.md)
- Next.js 16.4.5: Route Handler·환경 변수 코드를 쓰기 전에 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`, `.../01-getting-started/15-route-handlers.md`(Cache Components 절), `.../04-functions/connection.md` 를 읽는다.
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다. rAF / `useFrame` 에서 `frame` 과 게임 객체를 직접 읽고 DOM 은 ref 로 고친다.
- `src/lib/**`, `src/experiments/bean-transfer/{layout,game}.ts` 는 React·DOM 에 의존하지 않는다.
- 테스트: `pnpm vitest run <파일>` (단일), `pnpm test` (전체). 검사: `pnpm typecheck`, `pnpm lint`.
- UI 문구는 한국어, 흑백 팔레트(`globals.css` 의 `--ink/--panel/--line/--muted/--rule/--level-*`), 기존 펀치 측정기와 같은 톤.
- 가짜 저장소·샘플 랭킹 데이터 금지. 환경 변수가 없으면 503.
- 서버로 가는 데이터는 닉네임과 점수뿐. 카메라 영상은 브라우저 밖으로 나가지 않는다.
- 전역 키(D·V·R·M·1·2)는 입력란에 포커스가 있으면 무시한다.
- 배포는 builder 가 `vercel deploy`(preview) 까지 해도 된다. `--prod` 는 사용자에게 묻는다.

## Review Focus

1. 손 인식이 끊겨 300ms 뒤 `lost` 로 놓였을 때 마지막 위치가 그릇 위여도 **들어간 것으로 치지 않는다** (Task 4 테스트).
2. 닉네임이 이모지·결합 문자일 때 길이를 코드 포인트로 세어 12자는 통과, 13자는 거절한다 (Task 8 테스트).
3. POST 본문이 JSON 이 아니거나 배열·문자열 숫자(`"123"`)이면 500 이 아니라 400 이다 (Task 8 테스트, Task 9 try/catch).
4. 집기 지점이 그릇 반지름 **정확히 위**면 들어간다(`<=`); 바로 바깥이면 떨어진다 (Task 4 테스트).
5. 끝난 뒤(`done`) 들어오는 grab/release 는 무시되고 결과가 바뀌지 않는다 (Task 4 테스트).

알려진 한계(테스트 없음): 플레이 중 창 크기를 바꾸면 콩·그릇은 시작 때 픽셀 위치에 남는다. 한 판 안에서는 감수하고, 다음 판에서 새로 배치한다.

---

### Task 1: pinch 상태 머신

**Files:**
- Create: `src/lib/gesture/pinch.ts`
- Test: `src/lib/gesture/pinch.test.ts`

**Interfaces:**
- Consumes: 없음 (`features.ts` 의 `pinchRatio` 결과값만 입력으로 받는다)
- Produces:
  ```ts
  export interface PinchOptions { close: number; open: number; frames: number; graceMs: number }
  export const DEFAULT_PINCH_OPTIONS: PinchOptions; // { close: 0.25, open: 0.4, frames: 2, graceMs: 300 }
  export type PinchReleaseReason = "released" | "lost";
  export interface PinchUpdate { held: boolean; grabbed: boolean; released: PinchReleaseReason | null }
  export class PinchTracker {
    constructor(options?: Partial<PinchOptions>);
    /** @param ratio features.pinchRatio 값, 손이 없으면 null. @param tMs 단조 증가 시각(ms) */
    update(ratio: number | null, tMs: number): PinchUpdate;
    reset(): void;
  }
  ```

- [ ] **Step 1: 실패하는 테스트 작성** — `pinch.test.ts`. 30fps 로 `tMs` 를 33ms 씩 올리는 헬퍼 `feed(tracker, ratios: (number|null)[], startMs=0)` 가 마지막 `PinchUpdate` 와 전이 목록을 돌려준다.

```ts
it("벌린 손은 잡지 않는다")            // [0.8,0.8,0.8] → held false, 전이 없음
it("닫힘 값 한 프레임으로는 잡지 않는다") // [0.8,0.2] → held false
it("닫힘 값이 연속 2프레임이면 잡는다")   // [0.8,0.2,0.2] → 마지막 grabbed true, held true
it("연속 카운트는 끊기면 처음부터")       // [0.8,0.2,0.5,0.2] → held false
it("잡은 뒤 사이값(0.3)은 유지한다")      // [0.2,0.2,0.3,0.3,0.3] → held true, released null
it("열림 값이 연속 2프레임이면 놓는다")   // [0.2,0.2,0.5,0.5] → released "released", held false
it("열림 값 한 프레임 뒤 다시 닫히면 유지") // [0.2,0.2,0.5,0.2,0.2] → held true
it("손이 사라져도 graceMs 안에는 유지")   // [0.2,0.2,null×6(=198ms)] → held true
it("graceMs 를 넘기면 lost 로 놓는다")    // [0.2,0.2,null×10(=330ms)] → released "lost"
it("grace 안에 손이 돌아오면 계속 든다")  // [0.2,0.2,null×5,0.2,0.2] → held true, released null
it("벌린 상태에서 null 은 아무 일도 없다") // [0.8,null,null] → held false, 전이 없음
it("reset 뒤에는 처음부터")              // [0.2,0.2] → reset → [0.2] → held false
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/gesture/pinch.test.ts` → "Cannot find module './pinch'" 류의 실패.

- [ ] **Step 3: `PinchTracker` 구현** — 상태 `held`, `streak`(현재 방향으로 연속된 프레임 수), `lostSince: number | null`. 히스테리시스: open 상태는 `ratio < close` 만, held 상태는 `ratio > open` 만 streak 를 올린다. `null` 은 open 상태면 streak 0, held 상태면 `lostSince` 를 기록하고 `tMs - lostSince >= graceMs` 면 `released: "lost"`. 값이 돌아오면 `lostSince = null`.

- [ ] **Step 4: 통과 확인** — `pnpm vitest run src/lib/gesture/pinch.test.ts` → 12 passed.

- [ ] **Step 5: 커밋 제안** — 메시지: `집게 판정: 히스테리시스·연속 프레임·유지 시간으로 잡기/놓기 상태 머신 추가`

---

### Task 2: 파이프라인에 pinch 연결, 기존 미리보기 교체

**Files:**
- Modify: `src/lib/config.ts` (`pinchPreviewThreshold` 제거)
- Modify: `src/lib/frame.ts`, `src/lib/pipeline.ts`
- Modify: `src/experiments/hand-tracking/Scene.tsx:58`, `src/components/lab/Hud.tsx:77`, `src/components/lab/DebugOverlay.tsx` (커서 그리는 블록 뒤)

**Interfaces:**
- Consumes: Task 1 의 `PinchTracker`, `PinchReleaseReason`; `cursorAnchor(lms, "pinchMid")`, `videoToScreen`, `OneEuroFilter2D`
- Produces (`frame.ts`):
  ```ts
  export interface PinchState {
    /** 주 사용 손이 있어 집기 지점이 유효한지 */
    visible: boolean;
    /** 엄지 끝·검지 끝 중점, 뷰포트 픽셀, One Euro 필터 후. 손이 사라져도 마지막 값을 유지 */
    point: Vec2;
    held: boolean;
    /** 잡기 전이 누적 횟수. 읽는 쪽은 지난 값과 비교해 "방금 잡았다"를 안다 */
    grabs: number;
    /** 놓기 전이 누적 횟수 */
    releases: number;
    lastRelease: PinchReleaseReason | null;
  }
  // FrameState 에 pinch: PinchState 추가. 초기값 { visible:false, point:{x:0,y:0}, held:false, grabs:0, releases:0, lastRelease:null }
  ```
  `config.ts`: `pinch: { close: 0.25, open: 0.4, frames: 2, graceMs: 300 } satisfies PinchOptions`, `pinchFilter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams`.

- [ ] **Step 1: `config.ts`·`frame.ts` 수정** — 위 인터페이스대로. `pinchPreviewThreshold` 를 지운다.

- [ ] **Step 2: `pipeline.ts` 수정** — 필드 `pinchFilter = new OneEuroFilter2D(config.pinchFilter)`, `pinch = new PinchTracker(config.pinch)`. `hand` 가 있으면 `point = pinchFilter.filter(videoToScreen(cursorAnchor(hand.landmarks, "pinchMid"), video, viewport), info.timestampMs)`, `visible = true`; 없으면 `visible = false`, `pinchFilter.reset()` (point 는 그대로). 그다음 `const u = this.pinch.update(frame.pinchRatio, info.timestampMs)` → `held`, `grabbed` 면 `grabs++`, `released` 면 `releases++`·`lastRelease`.

- [ ] **Step 3: 소비처 교체** — `Scene.tsx`: 링 색을 `frame.pinch.held ? "#FFFFFF" : "#8A8A8A"`. `Hud.tsx`: `Stats` 에 `held: boolean` 추가, `pinching` 을 `stats.held` 로. `DebugOverlay.tsx`: 커서 블록 뒤에 `frame.pinch.visible` 이면 `point` 에 반지름 6 링, `held` 면 채운 원.

- [ ] **Step 4: 검사** — `pnpm typecheck && pnpm test` → 통과 (`pinchPreviewThreshold` 참조가 남아 있으면 typecheck 가 잡는다).

- [ ] **Step 5: 손으로 확인** — `pnpm dev`, `/lab/hand-tracking` 에서 D 를 켜고 집게손: 링이 흰색이 되고 수치판 "집게 비율"에 ● 가 붙는지, 벌리면 풀리는지, 손을 잠깐 가려도 0.3초 안에는 유지되는지.

- [ ] **Step 6: 커밋 제안** — `파이프라인: 집기 지점(엄지·검지 중점)과 잡기/놓기 상태를 frame 에 기록`

---

### Task 3: 랭킹 타입과 콩·그릇 배치

**Files:**
- Create: `src/lib/rank/types.ts`
- Create: `src/experiments/bean-transfer/layout.ts`
- Test: `src/experiments/bean-transfer/layout.test.ts`

**Interfaces:**
- Consumes: `NormRect`, `Size`, `Vec2` (`gesture/types`), `coverTransform`/`videoToScreen` (`gesture/mapping`)
- Produces:
  ```ts
  // src/lib/rank/types.ts
  export type RankMode = "time10" | "count30";
  export const RANK_MODES: readonly RankMode[];
  export const MODE_LABEL: Record<RankMode, string>; // { time10: "10알 타임어택", count30: "30초 챌린지" }
  export const NICK_MAX = 12;
  export interface RankEntry { rank: number; nick: string; score: number }
  export interface TopResponse { mode: RankMode; total: number; top: RankEntry[] }
  export type SubmitBody = { nick: string; ms: number } | { nick: string; count: number; lastInMs: number };
  export interface SubmitResponse { mode: RankMode; rank: number; total: number; best: number; updated: boolean; top: RankEntry[] }

  // src/experiments/bean-transfer/layout.ts
  export const MODE_RULES: Record<RankMode, { beans: number; limitMs: number | null }>; // time10 {10,null}, count30 {40,30_000}
  /** activeZone 안 비율 좌표 (0~1) */
  export const STAGE = { pile: { x: 0.3, y: 0.5, rx: 0.13, ry: 0.2 }, bowl: { x: 0.76, y: 0.5 } };
  export interface Layout {
    beans: Vec2[];                              // 뷰포트 px
    bowl: { x: number; y: number; r: number };  // px
    beanR: number; grabR: number;               // px
    roll: { min: number; max: number };         // 떨어진 콩이 굴러가는 거리 px
    bounds: { x0: number; y0: number; x1: number; y1: number }; // activeZone 의 px 사각형
  }
  /** zone 비율 좌표(거울 화면 기준) → 뷰포트 px. videoToScreen(…, mirror=false) 를 쓴다 */
  export function stageToScreen(s: Vec2, zone: NormRect, video: Size, viewport: Size): Vec2;
  export function createLayout(mode: RankMode, zone: NormRect, video: Size, viewport: Size, rng?: () => number): Layout;
  ```
  크기: `unit = min(viewport.width, viewport.height) / 720`; `beanR = 12·unit`, `grabR = 24·unit` (콩 반지름의 2배), `bowl.r = 85·unit`, `roll = { min: 25·unit, max: 60·unit }`. 콩은 더미 타원 안에 고르게(각도 `2π·rng`, 반지름 `sqrt(rng)`) 뿌린다.

- [ ] **Step 1: `types.ts` 작성** (테스트 없음, 타입·상수뿐).

- [ ] **Step 2: 실패하는 테스트 작성** — `layout.test.ts`. 고정값: `zone = {x0:0.2,y0:0.15,x1:0.8,y1:0.8}`, `video = 1280×720`, `viewport = 1600×900`(cover scale 1.25, offset 0), 결정적 rng(one-euro.test.ts 의 `noise` 처럼 LCG).

```ts
it("stageToScreen: (0,0) 은 zone 왼쪽 위, (1,1) 은 오른쪽 아래")  // (320,135), (1280,720)
it("콩 개수는 방식 규칙을 따른다")        // time10 → 10, count30 → 40
it("모든 콩이 bounds 안에 있다")
it("콩이 그릇과 겹치지 않는다")           // 모든 콩: dist(bean, bowl) > bowl.r + beanR
it("그릇이 bounds 안에 있다")             // bowl ± r 이 bounds 안
it("크기는 짧은 변 720px 기준으로 비례한다") // 1600×900 → beanR 15, grabR 30, bowl.r 106.25
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/bean-transfer/layout.test.ts`.

- [ ] **Step 4: `layout.ts` 구현** — 위 시그니처·값대로.

- [ ] **Step 5: 통과 확인** — 6 passed. `pnpm typecheck`.

- [ ] **Step 6: 커밋 제안** — `콩 옮기기: 방식·랭킹 타입과 콩·그릇 배치 계산 추가`

---

### Task 4: 게임 규칙

**Files:**
- Create: `src/experiments/bean-transfer/game.ts`
- Test: `src/experiments/bean-transfer/game.test.ts`

**Interfaces:**
- Consumes: Task 3 의 `Layout`, `MODE_RULES`, `RankMode`; `PinchReleaseReason` (Task 1)
- Produces:
  ```ts
  export type BeanState = "table" | "held" | "bowl";
  export interface Bean { id: number; x: number; y: number; state: BeanState; droppedAt: number | null; scoredAt: number | null }
  export type Phase = "ready" | "playing" | "done";
  export type GameResult = { mode: "time10"; ms: number } | { mode: "count30"; count: number; lastInMs: number };
  export class BeanGame {
    readonly mode: RankMode; readonly layout: Layout; readonly beans: Bean[];
    phase: Phase; startedAt: number | null; endedAt: number | null; inBowl: number; lastInMs: number; heldId: number | null;
    constructor(mode: RankMode, layout: Layout, rng?: () => number);
    elapsed(now: number): number;                 // ready 0, playing now-startedAt, done endedAt-startedAt
    remaining(now: number): number | null;        // count30 만, 0 이하로 내려가지 않음
    grab(point: Vec2, now: number): Bean | null;  // 잡기 전이에서 호출
    move(point: Vec2): void;                      // 매 프레임
    release(point: Vec2, now: number, reason: PinchReleaseReason): "bowl" | "table" | null;
    tick(now: number): "done" | null;             // 매 프레임, done 전이는 한 번만
    result(): GameResult;                         // phase === "done" 전제
  }
  export function formatMs(ms: number): string;   // "mm:ss.cc" 예 12370 → "00:12.37"
  ```
  규칙: `grab` 은 `phase !== "done"`, `heldId === null` 일 때 `grabR` 안 가장 가까운 `table` 콩을 `held` 로. 첫 grab 이 `ready → playing`, `startedAt = now`. `release` 는 `reason === "released"` 이고 `dist(point, bowl) <= bowl.r` 이면 `bowl`(`inBowl++`, `lastInMs = now - startedAt`, `scoredAt`), 아니면 `table` 로 `point + roll`(각도 `2π·rng`, 거리 `min + rng·(max-min)`, `bounds` 로 clamp, `droppedAt = now`). `lost` 는 항상 `table`. time10 은 `inBowl === beans.length` 에서 `done`, `endedAt = now`. `tick` 은 count30 에서 `now - startedAt >= 30_000` 이면 `done`, `endedAt = startedAt + 30_000`, 들고 있던 콩은 그 자리에서 `table`.

- [ ] **Step 1: 실패하는 테스트 작성** — 손으로 만든 작은 `Layout`(콩 3개: (100,100), (130,100), (400,400); 그릇 (600,300) r 50; beanR 10, grabR 24, roll 20~40, bounds 0..800). rng 는 고정값 배열을 순서대로 돌려주는 스텁. time10 테스트에는 콩 10개 레이아웃을 따로 만든다.

```ts
it("범위 밖에서 집으면 아무 일도 없고 시계도 돌지 않는다")
it("범위 안에서 집으면 콩이 held 가 되고 시계가 시작된다")   // startedAt === now
it("가장 가까운 콩을 집는다")                                 // (112,100) 에서 → id 0
it("이미 들고 있으면 또 집지 않는다")
it("move 는 든 콩의 좌표를 바꾼다")
it("그릇 위에서 놓으면 들어가고 lastInMs 가 기록된다")
it("그릇 가장자리 정확히 위(dist == r)는 들어간다")           // Review Focus 4
it("가장자리 바로 바깥(dist == r + 0.01)은 떨어진다")        // Review Focus 4
it("그릇 밖에서 놓으면 roll 거리만큼 굴러가고 bounds 안에 머문다")
it("lost 로 놓이면 그릇 위여도 떨어진다")                     // Review Focus 1
it("time10: 10알을 다 넣으면 done 이고 result.ms 가 걸린 시간")
it("count30: 30초가 지나면 tick 이 done 을 한 번만 돌려주고, 들고 있던 콩은 table")
it("count30: 29.9초에 넣은 콩은 센다")
it("done 뒤의 grab/release 는 무시되고 result 가 그대로")     // Review Focus 5
it("remaining 은 0 아래로 내려가지 않는다")
it("formatMs")   // 0 → "00:00.00", 12370 → "00:12.37", 83999 → "01:23.99"
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/bean-transfer/game.test.ts`.

- [ ] **Step 3: `game.ts` 구현.**

- [ ] **Step 4: 통과 확인** — 16 passed. `pnpm typecheck`.

- [ ] **Step 5: 커밋 제안** — `콩 옮기기: 집기·놓기·떨어짐·종료 규칙과 두 방식의 결과 계산`

---

### Task 5: 아카이브 항목, 키 가드, 방식 고르기 화면

**Files:**
- Modify: `src/lib/archive/experiments.ts` (005 항목 교체)
- Modify: `src/components/lab/ExperimentView.tsx` (`"bean-transfer"` 추가)
- Create: `src/components/lab/keys.ts`
- Modify: `src/components/lab/ExperimentShell.tsx:35` (`onKey` 첫 줄에 가드)
- Create: `src/experiments/bean-transfer/BeanTransfer.tsx`, `ModeSelect.tsx`, `bean-transfer.module.css`

**Interfaces:**
- Consumes: `RankMode`, `MODE_LABEL` (Task 3), `GameResult` (Task 4)
- Produces:
  ```ts
  // keys.ts
  /** input·textarea·contenteditable 에 포커스가 있으면 true. 전역 단축키는 이때 무시한다 */
  export function isTypingTarget(target: EventTarget | null): boolean;

  // BeanTransfer.tsx (default export)
  type Stage = { kind: "select" } | { kind: "play"; mode: RankMode; round: number } | { kind: "result"; mode: RankMode; result: GameResult };
  // ModeSelect.tsx
  export function ModeSelect({ onSelect }: { onSelect: (mode: RankMode) => void }): JSX.Element;
  ```

- [ ] **Step 1: 아카이브 005 교체** — 스펙 "아카이브 항목" 절의 값 그대로 (`slug: "bean-transfer"`, `kind: "game"`, `status: "live"`, howTo 4줄, `defaults: { debug: false }`). `ExperimentView.tsx` 에 `"bean-transfer": dynamic(() => import("@/experiments/bean-transfer/BeanTransfer"), { ssr: false })`.

- [ ] **Step 2: `keys.ts` + 가드** — `ExperimentShell.tsx` 의 `onKey` 첫 줄에 `if (isTypingTarget(e.target)) return;`.

- [ ] **Step 3: `ModeSelect.tsx`** — 카드 두 장(`<button>`): 큰 제목 `MODE_LABEL`, 한 줄 설명("10알을 가장 빨리" / "30초 안에 가장 많이"), 모서리에 `<kbd>1</kbd>`·`<kbd>2</kbd>`. keydown 1·2 (`isTypingTarget` 가드) 로도 고른다. 스타일은 `bean-transfer.module.css` 에 `.select`, `.card` (반투명 검정 패널, `--rule` 테두리, hover 시 `--line`).

- [ ] **Step 4: `BeanTransfer.tsx` 뼈대** — `useState<Stage>({ kind: "select" })`. `select` 면 `<ModeSelect onSelect={(mode) => setStage({ kind: "play", mode, round: 1 })} />`. `play`·`result` 는 이 Task 에서는 `<p>` 한 줄 자리표시("준비 중")만. 키 `R`(가드) → `select`.

- [ ] **Step 5: 검사** — `pnpm test`(아카이브 테스트: slug·번호 유일, live 에 howTo) · `pnpm typecheck` · `pnpm lint`.

- [ ] **Step 6: 손으로 확인** — Archive 에 005 "콩 옮기기 · 게임"이 보이고, `/lab/bean-transfer` 시작 화면 → 카메라 켜기 → 카드 두 장 → 클릭 또는 1·2 로 넘어가는지. 디버그 수치판이 안 켜지는지(`defaults.debug: false`).

- [ ] **Step 7: 커밋 제안** — `콩 옮기기(005) 공개: 아카이브 항목, 방식 고르기 화면, 입력 중 단축키 무시`

---

### Task 6: 장면·플레이 루프·플레이 HUD·간단 결과

**Files:**
- Create: `src/experiments/bean-transfer/BeanScene.tsx`, `PlayHud.tsx`, `useGameLoop.ts`
- Modify: `src/experiments/bean-transfer/BeanTransfer.tsx`, `bean-transfer.module.css`

**Interfaces:**
- Consumes: `BeanGame`, `formatMs` (Task 4), `createLayout`, `MODE_RULES` (Task 3), `frame.pinch` (Task 2), `config.activeZone`
- Produces:
  ```ts
  // useGameLoop.ts
  export interface LoopRefs { timer: RefObject<HTMLElement | null>; count: RefObject<HTMLElement | null> }
  export type HandHint = "none" | "ready" | "playing";
  /**
   * rAF 마다 frame.pinch 를 읽어 game 에 grab/move/release/tick 을 보내고 HUD 글자를 고친다.
   * grabs/releases 누적값을 지난 프레임과 비교해 전이를 잡는다. 시각은 performance.now().
   */
  export function useGameLoop(game: BeanGame, refs: LoopRefs, handlers: {
    onHint(h: HandHint): void;            // 바뀔 때만 호출
    onEvent(e: "grab" | "drop" | "score" | "finish" | "tick"): void;   // Task 7 의 소리용. 이 Task 에서는 빈 함수
    onDone(result: GameResult): void;
  }): void;

  // BeanScene.tsx — R3F Canvas. 001 Scene 과 같은 카메라(position [0,0,6], fov 50), fixed, pointer-events none
  export function BeanScene({ game }: { game: BeanGame }): JSX.Element;

  // PlayHud.tsx
  export function PlayHud({ mode, hint, timerRef, countRef }: { mode: RankMode; hint: HandHint; timerRef; countRef }): JSX.Element;
  ```

- [ ] **Step 1: `useGameLoop.ts`** — 루프 한 번: `now = performance.now()`; `grabs` 가 늘었으면 `game.grab(frame.pinch.point, now)` → 잡았으면 `onEvent("grab")`; `releases` 가 늘었으면 `game.release(point, now, frame.pinch.lastRelease ?? "released")` → `"bowl"` 이면 `"score"`, `"table"` 이면 `"drop"`; `held` 면 `game.move(point)`; `game.tick(now)`; 여기까지 하고 `game.phase === "done"` 이면 `onEvent("finish")` 후 `onDone(game.result())` 하고 루프를 멈춘다(rAF 를 다시 걸지 않는다). count30 에서 `remaining` 이 3000·2000·1000 을 처음 지날 때 각각 `onEvent("tick")`. `timer` 글자: time10 `formatMs(elapsed)`, count30 `formatMs(remaining)`. `count` 글자: time10 `` `${inBowl} / 10` ``, count30 `` `${inBowl}알` ``. 힌트: `frame.pinch.visible` 아니면 `"none"`, `phase === "ready"` 면 `"ready"`, 아니면 `"playing"`.

- [ ] **Step 2: `BeanScene.tsx`** — 001 의 `Cursor` 처럼 px→월드 변환(`(px/sw - 0.5)·viewport.width`, 반지름은 `px·viewport.width/sw`). 콩마다 `<mesh>`(`sphereGeometry`, `table` 색 `#C4C4C4`, `held` 흰색, `bowl` 이면 `visible=false`). 표시 위치는 게임 좌표를 향해 `k = 1 - exp(-delta·10)` 로 보간(굴러가는 연출); `held` 는 즉시. `held` 콩: z 0.3 띄우고 scale 1.25, 아래에 `circleGeometry` 검정 반투명 그림자(px 기준 +6,+8 오프셋). `droppedAt` 뒤 350ms 동안 z = `0.25·|sin(π·t/350)|·(1 - t/350)`. 그릇: `circleGeometry`(`#161616`) + `torusGeometry` 테두리(`#555`). `inBowl` 이 늘면 테두리 scale 1→1.08→1 (150ms). 집기 커서: `frame.pinch.point` 에 `torusGeometry` 링, 반지름 `grabR`, `held` 면 scale 0.6, `visible` 아니면 숨김. 조명은 001 과 같다.

- [ ] **Step 3: `PlayHud.tsx`** — 상단 막대 아래 가운데: `timerRef` 큰 숫자(`--display` 글꼴), 옆에 `countRef`. 아래쪽 가운데 힌트 한 줄: `none` "손이 보이지 않아요", `ready` "집게손으로 콩을 집으면 시작해요", `playing` 빈 줄(자리는 유지). `pointer-events: none`.

- [ ] **Step 4: `BeanTransfer.tsx` 조립** — `play` 단계: `useMemo` 로 `new BeanGame(mode, createLayout(mode, config.activeZone, frame.videoSize, { width: innerWidth, height: innerHeight }))` (`round` 가 바뀌면 새로). `<BeanScene game>` + `<PlayHud>` + `useGameLoop`. `onDone` → `setStage({ kind: "result", … })`. `result` 단계(이 Task 의 간단판): 큰 숫자(time10 `` `${(ms/1000).toFixed(2)}초` ``, count30 `` `${count}알` ``) + "다시 하기"(같은 mode, `round+1`) + "방식 바꾸기". 장면은 결과 화면 뒤에 그대로 둔다.

- [ ] **Step 5: 검사** — `pnpm typecheck && pnpm lint && pnpm test`.

- [ ] **Step 6: 손으로 확인(두 방식 모두)** — 콩이 손가락 끝에 붙는가, 그릇 위에서 벌리면 들어가고 개수가 오르는가, 밖에서 벌리면 튀고 굴러가는가, 손을 가려도 0.3초 안에는 안 떨어지는가, 10알 끝·30초 끝에 결과가 뜨는가, R 로 돌아가는가. 어긋나면 `config.pinch`·`pinchFilter`·`STAGE` 값을 조정하고 바뀐 값을 커밋 제안에 적는다.

- [ ] **Step 7: 커밋 제안** — `콩 옮기기: 3D 장면, 플레이 루프, 시계·개수 표시, 두 방식 플레이 가능`

---

### Task 7: 소리

**Files:**
- Create: `src/lib/audio/sfx.ts`
- Modify: `src/experiments/bean-transfer/BeanTransfer.tsx`, `ModeSelect.tsx`, `PlayHud.tsx`, `bean-transfer.module.css`

**Interfaces:**
- Consumes: Task 6 의 `onEvent`
- Produces:
  ```ts
  export interface Sfx {
    /** 사용자 동작 안에서 호출: AudioContext 생성·resume */
    unlock(): void;
    grab(): void; drop(): void;
    /** nth = 이번 판에서 몇 번째 콩인지 (1부터). 음높이가 반음씩 올라가 12 에서 멈춘다 */
    score(nth: number): void;
    finish(): void; tick(): void;
    readonly muted: boolean;
    setMuted(muted: boolean): void;   // localStorage "gesture-lab:muted" 에 저장 (try/catch)
  }
  export function createSfx(): Sfx;   // 초기 muted 는 localStorage 값, 없으면 false
  ```
  소리값(합성, 파일 없음): grab 사인 1200Hz 40ms gain 0.08 · drop 삼각파 180Hz 90ms gain 0.15 · score 사인 `523·2^(min(nth-1,12)/12)` Hz 120ms gain 0.18 · finish 523/659/784Hz 를 90ms 간격 · tick 사각파 880Hz 30ms gain 0.06. 모든 음은 gain 을 2ms 에 올리고 길이 끝까지 지수 감쇠. `muted` 면 아무것도 만들지 않는다. `AudioContext` 가 없는 환경(SSR·구형)에서는 모든 메서드가 조용히 아무 일도 하지 않는다.

- [ ] **Step 1: `sfx.ts` 작성.** 테스트는 요구하지 않는다 (스펙).

- [ ] **Step 2: 연결** — `BeanTransfer` 가 `useRef(createSfx())` 하나를 들고, `ModeSelect` 의 `onSelect` 안에서 `sfx.unlock()`(클릭·키 모두 사용자 동작). `onEvent` 를 `grab/drop/score(game.inBowl)/finish/tick` 으로 연결. 키 `M`(가드) 과 `PlayHud` 의 작은 토글 버튼(`<kbd>M</kbd> 소리`, `aria-pressed`, 상단 막대 토글과 같은 스타일)이 `setMuted` 를 호출하고 React state 로 표시만 갱신한다.

- [ ] **Step 3: 검사·확인** — `pnpm typecheck && pnpm lint`. 손으로: 집기·들어감·떨어짐·끝·마지막 3초 소리가 나고, M 으로 끄면 조용하며 새로고침 뒤에도 꺼진 채인지.

- [ ] **Step 4: 커밋 제안** — `콩 옮기기: WebAudio 로 합성한 효과음과 M 키 끄기`

---

### Task 8: 점수 부호화·검증 (순수)

**Files:**
- Create: `src/lib/rank/score.ts`
- Test: `src/lib/rank/score.test.ts`

**Interfaces:**
- Consumes: Task 3 의 `RankMode`, `NICK_MAX`, `SubmitBody`
- Produces:
  ```ts
  export const LIMITS = { time10: { minMs: 3_000, maxMs: 600_000 }, count30: { minCount: 1, maxCount: 40, maxLastInMs: 30_000 } } as const;
  export function isRankMode(v: string): v is RankMode;
  export function encodeCount30(count: number, lastInMs: number): number;     // count·1_000_000 + (30_000 - lastInMs)
  export function decodeCount30(score: number): { count: number; lastInMs: number };
  /** 앞뒤 공백 제거, 연속 공백→하나, 제어 문자(\p{C}) 제거. 코드 포인트 1~NICK_MAX 자가 아니면 null */
  export function normalizeNick(raw: unknown): string | null;
  export type Validated = { ok: true; nick: string; score: number } | { ok: false; error: string };
  /** body 는 JSON.parse 결과 무엇이든 (객체가 아니어도) 받는다 */
  export function validateSubmission(mode: RankMode, body: unknown): Validated;
  /** 화면용: time10 "23.41초", count30 "14알" */
  export function describeScore(mode: RankMode, score: number): string;
  ```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("encode/decode 가 왕복한다")                       // (14, 25_300) → 14_004_700 → 되돌림
it("개수가 같으면 빨리 채운 쪽이 큰 점수")             // (14, 20_000) > (14, 29_000)
it("normalizeNick: 공백 정리")                          // "  철수   김 " → "철수 김"
it("normalizeNick: 제어 문자 제거")                     // "a\u0007b" → "ab"
it("normalizeNick: 빈 문자열·공백만·문자열 아님 → null")
it("normalizeNick: 코드 포인트 12자는 통과, 13자는 null") // "😀".repeat(12) / .repeat(13)   (Review Focus 2)
it("validate time10: 3000·600000 경계 통과, 2999·600001 거절")
it("validate count30: count 1·40 통과, 0·41 거절, lastInMs 30001 거절, 음수 거절")
it("validate: body 가 배열·null·문자열·숫자 문자열이면 ok:false")   // ["x"], null, "x", {nick:"a", ms:"123"}  (Review Focus 3)
it("validate: NaN·Infinity 거절")
it("describeScore")                                     // time10 23_410 → "23.41초", count30 encode(14,…) → "14알"
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/rank/score.test.ts`.

- [ ] **Step 3: `score.ts` 구현** — 숫자 검증은 `typeof === "number" && Number.isFinite`, 정수 요구(`Number.isInteger`).

- [ ] **Step 4: 통과 확인** — 11 passed.

- [ ] **Step 5: 커밋 제안** — `랭킹: 점수 부호화와 제출 검증 (닉네임 정리, 기록 범위)`

---

### Task 9: Redis 저장소와 Route Handler

**Files:**
- Create: `src/lib/rank/store.ts`, `src/lib/rank/store.test.ts` (`rankKey` 만)
- Create: `src/app/api/rank/[mode]/route.ts`
- Modify: `package.json` (`pnpm add @upstash/redis`)

**Interfaces:**
- Consumes: Task 8 전부, Task 3 타입
- Produces:
  ```ts
  // store.ts
  /** production 이면 bean:rank:<mode>, 아니면 bean:dev:rank:<mode> */
  export function rankKey(mode: RankMode, vercelEnv: string | undefined): string;
  /** 환경 변수가 없으면 null. 모듈 최상위에서 만들지 않는다 */
  export function getRedis(): Redis | null;
  export async function readTop(redis: Redis, mode: RankMode): Promise<TopResponse>;     // 상위 10, total = ZCARD
  export async function submitScore(redis: Redis, mode: RankMode, nick: string, score: number): Promise<SubmitResponse>;
  ```
  `submitScore`: time10 은 `zadd(key, { lt: true }, { score, member: nick })`, count30 은 `{ gt: true }` (새 member 는 옵션과 무관하게 들어간다). 그다음 `best = zscore`, `updated = best === score`, `rank` 는 time10 `zrank`·count30 `zrevrank` + 1, `total = zcard`, `top = readTop`. `readTop` 은 time10 `zrange(key, 0, 9, { withScores: true })`, count30 `{ rev: true, withScores: true }`. **옵션 이름은 설치된 `node_modules/@upstash/redis` 의 타입으로 확인한다.**
  환경 변수 이름은 일단 `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` 으로 두고, Task 10 에서 `vercel env ls` 결과에 맞춘다.

- [ ] **Step 1: 문서 읽기** — Global Constraints 의 Next 문서 세 개.

- [ ] **Step 2: `pnpm add @upstash/redis`**, `store.test.ts` 에 `rankKey` 테스트 두 개("production" → `bean:rank:time10`, `undefined`·"preview"·"development" → `bean:dev:rank:time10`). 실패 확인 → `store.ts` 구현 → 통과.

- [ ] **Step 3: `route.ts`** — `GET(_req: Request, { params }: { params: Promise<{ mode: string }> })`, `POST(req, { params })`. 둘 다 첫 줄 `await connection()` (`next/server`). `mode` 가 `isRankMode` 아니면 404 `{ error: "unknown-mode" }`. `getRedis()` null 이면 503 `{ error: "ranking-unavailable" }`. POST: `req.json()` 을 try/catch 로 감싸 실패 시 400 `{ error: "invalid-json" }`; `validateSubmission` 실패 시 400 `{ error }`. Redis 호출은 try/catch → 503 `{ error: "ranking-unavailable" }` (Review Focus 3 의 서버 쪽). 성공은 `Response.json(...)`.

- [ ] **Step 4: 검사** — `pnpm typecheck && pnpm lint && pnpm test`. `pnpm dev` 에서:
  ```bash
  curl -s -i localhost:3000/api/rank/time10 | head -1          # HTTP/1.1 503
  curl -s -i localhost:3000/api/rank/foo | head -1             # 404
  curl -s -i -X POST localhost:3000/api/rank/time10 -d 'not json' | head -1   # 503 (env 없음이 먼저) 
  ```

- [ ] **Step 5: 커밋 제안** — `랭킹 API: Upstash Redis sorted set 에 닉네임당 최고 기록, 환경 변수 없으면 503`

---

### Task 10: Vercel 연결과 Upstash 프로비저닝 (사용자 작업 포함)

**Files:**
- Modify (필요 시): `src/lib/rank/store.ts` (`getRedis` 의 변수 이름)
- 생성됨(커밋 안 함): `.vercel/`, `.env.local`

- [ ] **Step 1: CLI 올리기** — 사용자에게 `! npm i -g vercel@latest` 를 부탁한다 (nvm 전역). `vercel --version` 이 65 이상인지 확인.

- [ ] **Step 2: 프로젝트 연결** — 사용자가 `! vercel link` (대화형: 새 프로젝트, 이름 `gesture-lab`, 루트 `./`). `.vercel/project.json` 이 생겼는지 확인 (`.gitignore` 에 이미 있음).

- [ ] **Step 3: Upstash 연동** — `vercel integration add upstash` (필요하면 `--yes`). 브라우저 승인 단계가 나오면 사용자가 마친다. **리소스가 생긴 뒤 스킬 설치만 실패해도 다시 실행하지 않는다.**

- [ ] **Step 4: 환경 변수** — `vercel env pull .env.local --yes`, `vercel env ls` 로 **이름만** 확인 (값은 출력하지 않는다). `UPSTASH_REDIS_REST_URL/TOKEN` 이 아니면 `getRedis()` 를 그 이름으로 고친다 (`Redis.fromEnv()` 대신 `new Redis({ url, token })`).

- [ ] **Step 5: 끝까지 확인** — `pnpm dev` 재시작 후:
  ```bash
  curl -s -X POST localhost:3000/api/rank/time10 -H 'content-type: application/json' -d '{"nick":"테스트","ms":12345}'
  # → {"mode":"time10","rank":1,"total":1,"best":12345,"updated":true,"top":[...]}
  curl -s -X POST localhost:3000/api/rank/time10 -H 'content-type: application/json' -d '{"nick":"테스트","ms":20000}'
  # → updated:false, best:12345
  curl -s localhost:3000/api/rank/count30     # {"mode":"count30","total":0,"top":[]}
  curl -s -i -X POST localhost:3000/api/rank/time10 -H 'content-type: application/json' -d 'not json' | head -1   # 400
  curl -s -i -X POST localhost:3000/api/rank/time10 -H 'content-type: application/json' -d '["x"]' | head -1      # 400 (Review Focus 3)
  ```
  로컬이므로 `bean:dev:rank:*` 에 들어간다.

- [ ] **Step 6: 커밋 제안** — 변수 이름을 고쳤을 때만: `랭킹: Marketplace 가 넣어 주는 환경 변수 이름에 맞춤`

---

### Task 11: 결과 화면 — 닉네임, 올리기, 랭킹

**Files:**
- Create: `src/experiments/bean-transfer/rank-client.ts`, `Result.tsx`
- Modify: `src/experiments/bean-transfer/BeanTransfer.tsx`, `bean-transfer.module.css`

**Interfaces:**
- Consumes: Task 3 타입, Task 8 의 `normalizeNick`·`describeScore`·`encodeCount30`, Task 4 의 `GameResult`
- Produces:
  ```ts
  // rank-client.ts
  export type RankFetch<T> = { ok: true; data: T } | { ok: false; reason: "unavailable" | "invalid" | "network" };
  export async function fetchTop(mode: RankMode): Promise<RankFetch<TopResponse>>;        // 503→unavailable, 4xx→invalid, throw→network
  export async function submitResult(mode: RankMode, body: SubmitBody): Promise<RankFetch<SubmitResponse>>;
  export function toSubmitBody(nick: string, result: GameResult): SubmitBody;
  export const NICK_STORAGE_KEY = "gesture-lab:nick";

  // Result.tsx
  export function Result({ mode, result, onRetry, onChangeMode }: { mode: RankMode; result: GameResult; onRetry(): void; onChangeMode(): void }): JSX.Element;
  ```

- [ ] **Step 1: `rank-client.ts`.**

- [ ] **Step 2: `Result.tsx`** — 단계 `enter → submitting → ranked | failed | skipped`. `enter`: 큰 숫자(`describeScore`; time10 은 `ms`, count30 은 `encodeCount30(count, lastInMs)` 로 변환해 넘긴다), 아래 `MODE_LABEL`, 닉네임 `<input maxLength={NICK_MAX·2} autoFocus>`(기본값 localStorage, 입력 시 저장), 버튼 "랭킹에 올리기"(`normalizeNick` 이 null 이면 disabled, Enter 로도 제출) · "건너뛰기". `ranked`: 상위 10 `<ol>`(등수·닉네임·`describeScore`), 내 닉네임 줄은 `--line` 색으로 강조, 아래 "내 등수 N위 / 전체 M명", `updated` 가 false 면 "이번 기록 X · 내 최고 Y". `failed`: "랭킹 서버에 연결할 수 없어요" 한 줄(숫자는 그대로). 모든 단계에 "다시 하기" · "방식 바꾸기".

- [ ] **Step 3: `BeanTransfer.tsx`** — Task 6 의 간단 결과를 `<Result>` 로 교체. `onRetry` → `{ kind: "play", mode, round: round + 1 }`, `onChangeMode` → `select`.

- [ ] **Step 4: 검사·확인** — `pnpm typecheck && pnpm lint && pnpm test`. 손으로: 한 판 끝 → 닉네임에 "d" 를 쳐도 디버그가 안 켜짐 → 올리기 → 내 줄이 강조된 상위 10 → 다시 하기로 같은 방식 재시작 → 방식 바꾸기. 시크릿 창에서 다른 닉네임으로 올려 두 줄이 함께 보이는지. `.env.local` 을 잠시 치우고 "연결할 수 없어요" 가 뜨는지.

- [ ] **Step 5: 커밋 제안** — `콩 옮기기: 결과 화면에서 닉네임으로 랭킹에 올리고 상위 10 과 내 등수 표시`

---

### Task 12: 배포, 끝까지 확인, 문서

**Files:**
- Modify: `README.md` (구조 절에 `src/lib/rank/`, `src/lib/audio/`, `src/app/api/`; 실행 절에 `vercel env pull .env.local`; "다음 단계"의 Day 4–5 pinch 와 005 체크)

- [ ] **Step 1: 빌드** — `pnpm build` 가 통과하는지 (Route Handler 가 프리렌더되지 않는지 빌드 출력에서 `/api/rank/[mode]` 가 dynamic 인지 확인).

- [ ] **Step 2: preview 배포** — `vercel deploy` → URL. 두 브라우저(또는 시크릿 창)에서 각각 한 판 올리고 같은 랭킹이 보이는지. preview 는 `bean:dev:rank:*` 를 쓴다.

- [ ] **Step 3: production** — 사용자에게 `vercel deploy --prod` 를 해도 되는지 묻고, 허락하면 실행. production 에서 한 판 올려 `bean:rank:*` 에 들어가는지(dev 기록이 안 보이는지) 확인.

- [ ] **Step 4: README 갱신.**

- [ ] **Step 5: 커밋 제안** — `README: 콩 옮기기(005)와 랭킹 저장소 설정 방법`
