# 모니터 부수기 (004) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 카메라 펀치로 화면 속 모니터 유리를 부수는 게임을 Gesture Lab 004 로 공개한다. 다 부순 시간을 온라인 랭킹에 올리고, Vercel 주소로 친구들과 겨룬다.

**Architecture:**
- 순수 로직은 `src/lib/smash/` 에 두고 vitest 로 검증한다. 파손 모델, 한 판 진행, 기록 검증, 랭킹 저장소가 여기 속한다.
- 화면은 `src/experiments/monitor-smash/` 에 둔다. Canvas 2D 렌더러와 Web Audio 합성 엔진이 `onHandPunch` 이벤트와 `frame.byHand` 를 읽는다.
- 랭킹은 Next Route Handler(`/api/smash/records`)가 맡는다. Upstash Redis 의 정렬 집합을 쓰고, 환경 변수가 없으면 메모리 저장소로 동작한다.

**Tech Stack:** Next.js 16.4.5 (App Router, `cacheComponents: true`), React 19.3, TypeScript, vitest 5, pnpm 11, Canvas 2D, Web Audio, `@upstash/redis`, Vercel.

**Spec:** `docs/superpowers/specs/2026-11-06-monitor-smash-design.md`. 구현자는 이 계획과 함께 반드시 읽는다.

**연출·소리 참고 시안:** `.superpowers/brainstorm/24245-1793945131/content/glass-styles.html`
- 커밋되지 않은 파일이다. 계획이 끝날 때까지 지우지 않는다.
- 아래 Task 에서 "시안 L123" 은 이 파일의 줄 번호다.

## Global Constraints

- **커밋·스테이징(`git add`)·push·PR 은 사용자의 명시적인 허락 없이 하지 않는다** (사용자 전역 규칙). 각 Task 의 마지막 단계는 커밋 메시지 *제안*이다. 사용자가 허락하면 그때 커밋한다.
- Next 코드를 쓰기 전에 `node_modules/next/dist/docs/` 의 해당 문서를 읽는다 (`AGENTS.md`).
  - Route Handler: `01-app/01-getting-started/15-route-handlers.md`
  - `connection()`: `01-app/03-api-reference/04-functions/connection.md`
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다. rAF 에서 DOM 이나 canvas 를 직접 고친다. 바뀔 때만 state 로 넘기는 패턴은 `src/experiments/two-hand-punch/TwoHandPunch.tsx` 를 따른다.
- 화면 문구와 코드 주석은 한국어로 쓴다. 숫자는 `Intl.NumberFormat("ko-KR")` 로 표시한다.
- 파손 모델 기본값(스펙 5.4): 8×5 칸, 칸 체력 1, `R = min(W,H)·(0.16+0.24k)`, 피해 `(0.5+1.1k)·(1−0.6·d/R)`, 붕괴 기준 85%, `k = clamp((power−300)/2000, 0, 1)`.
- 닉네임은 앞뒤 공백을 제거하고 1~12자(코드 포인트 기준)로 받는다. 제어 문자는 금지한다.
- 랭킹은 `timeMs` 오름차순 상위 50개다. 같은 시간이면 먼저 등록한 기록이 위다. 현재 `RULES_VERSION` 기록만 보여 준다.
- 양손 펀치를 모두 인정한다. 펀치 이벤트는 `onHandPunch` 로 받는다(`onPunch` 아님).
- 비밀 값(토큰, URL)은 코드·문서·출력에 적지 않는다.
- 검증 명령: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`.

## Review Focus

1. **모니터 밖을 치거나 `path` 가 빈 펀치.** 헛방으로 처리한다. 타이머가 시작되지 않고, NaN 이 렌더러나 소리로 흘러가지 않는다. Task 3 테스트 `miss는 시작하지 않는다`, `빈 path는 손 위치로 대신한다`.
2. **두 손이 같은 순간에 친 펀치, 붕괴 직후 들어온 펀치.** 둘 다 한 번씩 센다. 붕괴는 정확히 한 번만 일어나고, 붕괴 뒤의 펀치는 기록을 바꾸지 않는 부스러기 반응이다. Task 3 테스트 `같은 시각 두 펀치`, `붕괴 뒤에는 debris`.
3. **판 도중 창 크기 변경이나 전체 화면 전환.** 판이 초기화되지 않는다. 맞은 자리 계산은 바뀐 뒤의 화면 영역을 쓴다. Task 9 수동 확인 단계.
4. **소리 엔진이 멈추거나 NaN 이 들어간 경우.** 펀치마다 `resume()` 을 부르고, NaN 감시로 출력 사슬을 다시 만든다. pan 이 NaN 이 되지 않는다. Task 7 테스트 `safePan`, Task 10 수동 확인.
5. **기록 등록 중 네트워크 오류나 중복 클릭.** 결과가 사라지지 않고, 다시 시도할 수 있으며, 같은 기록이 두 번 올라가지 않는다. Task 10 수동 확인 단계.

---

## 파일 구조

| 파일 | 책임 |
|---|---|
| `src/lib/smash/damage.ts` (+test) | 파손 모델. 규칙 상수, `RULES_VERSION`, `DamageGrid` |
| `src/lib/smash/run.ts` (+test) | 한 판 진행. 타이머, 펀치 수, 연출 방식 뽑기, 화면 좌표 변환 |
| `src/lib/smash/record.ts` (+test) | 기록 타입, 닉네임 정리, 서버 검증 |
| `src/lib/smash/store.ts` (+test) | 랭킹 저장소 인터페이스와 메모리·Redis 구현 |
| `src/app/api/smash/records/route.ts` (+test) | 랭킹 조회(GET), 등록(POST) |
| `src/lib/audio/context.ts` | 공용 AudioContext 와 "카메라 켜기" 클릭 때의 잠금 해제 |
| `src/experiments/monitor-smash/audio.ts` (+test) | 유리 소리 합성 엔진 `GlassAudio`, `safePan` |
| `src/experiments/monitor-smash/cracks.ts` (+test) | 거미줄 금과 붕괴 조각 도형 생성 |
| `src/experiments/monitor-smash/desk.ts` | 모니터 속 컴퓨터 화면 그림 |
| `src/experiments/monitor-smash/renderer.ts` | 캔버스 레이어, 스타일별 타격 연출, 파편·가루, 붕괴 |
| `src/experiments/monitor-smash/MonitorSmash.tsx` | 게임 화면 컴포넌트. 상태 흐름, 커서, HUD |
| `src/experiments/monitor-smash/ResultPanel.tsx` | 결과, 닉네임 입력, 랭킹 표 |
| `src/experiments/monitor-smash/monitor-smash.module.css` | 화면 스타일 |
| 수정: `src/components/lab/ExperimentShell.tsx` | "카메라 켜기"·"다시 시도" 클릭에서 `unlockAudio()` 호출 |
| 수정: `src/components/lab/ExperimentView.tsx` | `monitor-smash` 연결 |
| 수정: `src/lib/archive/experiments.ts` | 004 를 `live` 로 바꾸고 `howTo` 추가 |
| 수정: `README.md` | 다음 단계 체크, 랭킹 환경 변수 설명 |

---

### Task 1: Vercel 프로젝트 연결과 Upstash Redis 준비

Marketplace 저장소는 코드를 쓰기 전에 먼저 붙인다. 이 Task 에는 사용자 계정이 필요한 단계가 있다. 표시된 지점에서 **멈추고 사용자에게 요청**한 뒤 이어 간다.

**Files:**
- 생성(자동): `.vercel/`, `.env.local`. 둘 다 이미 `.gitignore` 에 있다.

- [ ] **Step 1: CLI 버전과 로그인 상태 확인**

Run: `vercel --version && vercel whoami`
- 현재 59.15.1 이고 토큰이 만료되어 있다(`The specified token is not valid`).
- 🛑 **사용자 요청:** 터미널에서 `! npm i -g vercel@latest` 와 `! vercel login` 을 실행해 달라고 한다.
- 다시 `vercel whoami` 로 계정 이름이 나오는지 확인한다.

- [ ] **Step 2: 프로젝트 연결**

Run: `vercel link`
- 🛑 팀과 프로젝트 이름 선택은 사용자에게 묻는다. 기본 제안 이름은 `gesture-lab` 이다.
- Expected: `.vercel/project.json` 이 생긴다.

- [ ] **Step 3: Upstash Redis 붙이기**

먼저 `vercel integration discover --category storage` 로 Upstash 항목 이름을 확인한다. 그다음 Run: `vercel integration add upstash --yes --no-claim`
- 🛑 약관 동의나 요금제 선택을 브라우저에서 해야 하면 멈추고 사용자에게 요청한다. 무료 요금제를 권한다.
- 저장소는 만들어졌는데 스킬 설치만 실패했다면 이 명령을 **다시 실행하지 않는다**. 다시 실행하면 저장소가 하나 더 생긴다.

- [ ] **Step 4: 환경 변수 받기와 이름 기록**

Run: `vercel env pull .env.local --yes && vercel env ls`
- Expected: Redis REST URL·토큰에 해당하는 변수 이름이 보인다. 보통 `KV_REST_API_URL`·`KV_REST_API_TOKEN` 이나 `UPSTASH_REDIS_REST_URL`·`UPSTASH_REDIS_REST_TOKEN` 이다.
- 실제 이름을 Task 5 의 `getStore()` 에 반영한다. 값은 출력하지 않는다.

- [ ] **Step 5: 기록**

커밋할 파일은 없다. 확인한 변수 이름만 Task 5 구현자에게 넘긴다.

---

### Task 2: 파손 모델

**Files:**
- Create: `src/lib/smash/damage.ts`
- Test: `src/lib/smash/damage.test.ts`

**Interfaces:**
- Produces:
  - `RULES_VERSION = 1`
  - `SCREEN_W = 1600`, `SCREEN_H = 1000`: 모니터 화면의 논리 좌표, 16:10
  - `GRID_COLS = 8`, `GRID_ROWS = 5`, `COLLAPSE_RATIO = 0.85`
  - `strengthFromPower(powerN: number): number`: 0~1. 유한하지 않은 값이면 0
  - `impactRadius(k: number): number`
  - `interface DamageResult { newlyBroken: number[]; brokenRatio: number; collapsed: boolean }`
  - `class DamageGrid`:
    - `hp: Float32Array`: 길이 40, 처음 값은 모두 1
    - `hit(x, y, k): DamageResult`
    - `get brokenRatio(): number`, `get collapsed(): boolean`
    - `cellCenter(i: number): Vec2`, `cellRect(i: number): { x; y; w; h }`
    - `reset(): void`
- 칸 번호는 `i = row * GRID_COLS + col` 이다. 좌표는 논리 좌표(0~1600, 0~1000)다. 화면 픽셀 크기와 무관하므로 서버 검증과 테스트에서 그대로 쓴다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
describe("strengthFromPower", () => {
  it("300N 이하 0, 2300N 이상 1, 1300N 0.5", () => {
    expect(strengthFromPower(300)).toBe(0);
    expect(strengthFromPower(2300)).toBe(1);
    expect(strengthFromPower(9999)).toBe(1);
    expect(strengthFromPower(1300)).toBeCloseTo(0.5);
  });
  it("NaN·음수는 0", () => {
    expect(strengthFromPower(Number.NaN)).toBe(0);
    expect(strengthFromPower(-5)).toBe(0);
  });
});

it("impactRadius: k=0 → 160, k=1 → 400", () => {
  expect(impactRadius(0)).toBeCloseTo(160);
  expect(impactRadius(1)).toBeCloseTo(400);
});

describe("DamageGrid", () => {
  it("가운데를 최대 세기로 치면 가까운 칸은 깨지고 먼 칸은 그대로다", () => {
    const g = new DamageGrid();
    const r = g.hit(800, 500, 1);
    const near = 2 * GRID_COLS + 3; // 중심 (700,500), d=100 → 피해 1.6·(1−0.15)=1.36
    expect(r.newlyBroken).toContain(near);
    expect(g.hp[0]).toBe(1); // (100,100), d≈806 > 400
  });
  it("약한 펀치 두 번에 칸이 깨지고, newlyBroken 은 깨진 그 순간에만 담긴다", () => {
    const g = new DamageGrid();
    expect(g.hit(100, 100, 0).newlyBroken).not.toContain(0); // 피해 0.5
    expect(g.hit(100, 100, 0).newlyBroken).toContain(0);
    expect(g.hit(100, 100, 0).newlyBroken).not.toContain(0);
  });
  it("85% 에 닿으면 collapsed, 이후 hit 은 아무것도 바꾸지 않는다", () => {
    const g = new DamageGrid();
    for (let i = 0; i < 40 && !g.collapsed; i++) { const c = g.cellCenter(i); g.hit(c.x, c.y, 1); }
    expect(g.collapsed).toBe(true);
    expect(g.brokenRatio).toBeGreaterThanOrEqual(COLLAPSE_RATIO);
    const before = Array.from(g.hp);
    expect(g.hit(800, 500, 1)).toMatchObject({ newlyBroken: [], collapsed: true });
    expect(Array.from(g.hp)).toEqual(before);
  });
  it("유한하지 않은 좌표는 무시한다", () => {
    const g = new DamageGrid();
    g.hit(Number.NaN, 500, 1);
    expect(Array.from(g.hp).every((h) => h === 1)).toBe(true);
  });
  it("reset 은 처음 상태로 돌린다", () => { /* hit 후 reset → hp 모두 1, collapsed false */ });
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/lib/smash/damage.test.ts`
Expected: FAIL (`damage` 모듈 없음).

- [ ] **Step 3: `damage.ts` 구현**
  - 칸 중심 거리 `d < R` 인 칸만 피해를 받는다. 이미 깨진 칸(`hp <= 0`)은 다시 세지 않는다.
  - `collapsed` 는 처음 기준에 닿은 hit 에서 true 가 된다.
  - 시안 L434–480 의 `hit()` 과 같은 식이다.

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/lib/smash/damage.test.ts`
Expected: PASS

- [ ] **Step 5: 커밋 메시지 제안 (허락 후에만 커밋)**

`모니터 부수기: 파손 모델(8×5 칸, 85% 붕괴) 추가`

---

### Task 3: 한 판 진행

**Files:**
- Create: `src/lib/smash/run.ts`
- Test: `src/lib/smash/run.test.ts`

**Interfaces:**
- Consumes: Task 2 의 `DamageGrid`, `DamageResult`, `strengthFromPower`, `SCREEN_W`, `SCREEN_H`. `PunchEvent` 는 `@/lib/gesture/punch`, `Vec2` 는 `@/lib/gesture/types` 에서 가져온다.
- Produces:
  - `type BreakStyle = "crack" | "burst" | "lcd"`: 스펙의 A·B·C
  - `type FinaleStyle = "fall" | "burst"`
  - `type RunPhase = "ready" | "playing" | "collapsed"`
  - `interface ScreenRect { left: number; top: number; width: number; height: number }`
  - `toScreenPoint(p: Vec2, rect: ScreenRect): Vec2 | null`: 뷰포트 px 를 논리 좌표로 바꾼다. 영역 밖, 크기 0, NaN 이면 null
  - `impactPoint(punch: Pick<PunchEvent, "path">, fallback: Vec2): Vec2`: `path` 의 마지막 점. 비어 있으면 fallback
  - `type PunchOutcome`:
    - `{ kind: "miss" }`
    - `{ kind: "hit"; at: Vec2; k: number; powerN: number; style: BreakStyle; damage: DamageResult; finale: FinaleStyle | null }`
    - `{ kind: "debris"; at: Vec2; k: number }`
  - `interface RunSummary { timeMs: number; hits: number; bestPowerN: number }`
  - `class SmashRun`:
    - `constructor(rng: () => number = Math.random)`
    - `readonly grid: DamageGrid`, `get phase(): RunPhase`
    - `punch(at: Vec2 | null, powerN: number, nowMs: number): PunchOutcome`
    - `elapsedMs(nowMs: number): number`
    - `summary(): RunSummary | null`
    - `reset(): void`
- 연출 방식은 `["crack","burst","lcd"][Math.floor(rng()*3)]` 로 뽑는다. 붕괴 방식은 붕괴 hit 에서 `rng() < 0.5 ? "fall" : "burst"` 로 뽑는다.
- `hits` 는 모니터에 맞은 펀치만 센다. 헛방과 붕괴 뒤의 debris 는 세지 않는다.
- 시간은 호출자가 주는 `nowMs`(`performance.now()`)만 쓴다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
const C = { x: 800, y: 500 };

it("miss는 시작하지 않는다", () => {
  const run = new SmashRun();
  expect(run.punch(null, 2000, 1000)).toEqual({ kind: "miss" });
  expect(run.phase).toBe("ready");
  expect(run.elapsedMs(5000)).toBe(0);
});
it("첫 hit 에서 타이머가 시작된다", () => {
  const run = new SmashRun();
  run.punch(C, 1000, 1000);
  expect(run.phase).toBe("playing");
  expect(run.elapsedMs(1500)).toBe(500);
});
it("연출 방식은 rng 로 crack·burst·lcd 를 고른다", () => {
  const run = new SmashRun(seq(0, 0.4, 0.9));
  const styles = [0, 1, 2].map((i) => run.punch({ x: 100 + i * 600, y: 100 }, 400, i));
  expect(styles.map((o) => o.kind === "hit" && o.style)).toEqual(["crack", "burst", "lcd"]);
});
it("같은 시각 두 펀치는 둘 다 센다", () => {
  const run = new SmashRun();
  run.punch({ x: 100, y: 100 }, 800, 1000);
  run.punch({ x: 1500, y: 900 }, 1200, 1000);
  // 붕괴할 때까지 친 뒤 summary().hits 가 실제 hit 수와 같은지, bestPowerN 이 최대값인지 확인
});
it("붕괴 hit 에만 finale 이 있고, 시간은 그 순간에 멈춘다", () => {
  const run = new SmashRun(() => 0.1);
  let t = 0; let last: PunchOutcome = { kind: "miss" };
  for (let i = 0; i < 40 && run.phase !== "collapsed"; i++) last = run.punch(run.grid.cellCenter(i), 2300, (t += 300));
  expect(last).toMatchObject({ kind: "hit", finale: "fall" });
  expect(run.summary()).toMatchObject({ timeMs: t - 300 });
  expect(run.elapsedMs(t + 9999)).toBe(t - 300);
});
it("붕괴 뒤에는 debris 이고 기록은 바뀌지 않는다", () => { /* 붕괴 후 punch → kind "debris", summary 동일 */ });
it("reset 은 ready 로 돌아간다", () => { /* phase ready, summary null, grid 초기화 */ });

describe("toScreenPoint", () => {
  const rect = { left: 100, top: 50, width: 800, height: 500 };
  it("영역 안의 점을 논리 좌표로 바꾼다", () => expect(toScreenPoint({ x: 500, y: 300 }, rect)).toEqual({ x: 800, y: 500 }));
  it("영역 밖은 null", () => expect(toScreenPoint({ x: 99, y: 300 }, rect)).toBeNull());
  it("크기 0, NaN 이면 null", () => {
    expect(toScreenPoint({ x: 0, y: 0 }, { ...rect, width: 0 })).toBeNull();
    expect(toScreenPoint({ x: Number.NaN, y: 300 }, rect)).toBeNull();
  });
});
it("빈 path는 손 위치로 대신한다", () => {
  expect(impactPoint({ path: [] }, { x: 3, y: 4 })).toEqual({ x: 3, y: 4 });
  expect(impactPoint({ path: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }, { x: 3, y: 4 })).toEqual({ x: 9, y: 9 });
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/lib/smash/run.test.ts`
Expected: FAIL

- [ ] **Step 3: `run.ts` 구현**

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/lib/smash/run.test.ts`
Expected: PASS

- [ ] **Step 5: 커밋 메시지 제안**

`모니터 부수기: 한 판 진행(타이머·펀치 수·연출 뽑기) 추가`

---

### Task 4: 기록 검증

**Files:**
- Create: `src/lib/smash/record.ts`
- Test: `src/lib/smash/record.test.ts`

**Interfaces:**
- Consumes:
  - Task 2 의 `RULES_VERSION`. 테스트에서는 `DamageGrid` 도 쓴다.
  - `@/lib/gesture/punch` 의 `powerFromSpeed`, `DEFAULT_PUNCH_OPTIONS`
- Produces:
  - `NICKNAME_MAX = 12`, `MIN_HITS = 4`
  - `MIN_GAP_PER_HAND_MS = 200`: 쿨다운 150ms 와 30fps 약 2프레임을 더한 값
  - `MAX_TIME_MS = 1_800_000`, `MAX_HITS = 2000`
  - `MAX_POWER_N = Math.ceil(powerFromSpeed(DEFAULT_PUNCH_OPTIONS.maxSpeed * DEFAULT_PUNCH_OPTIONS.lostBonus))`
  - `normalizeNickname(raw: unknown): string | null`: `trim()` 와 `normalize("NFC")` 를 거친 뒤 `[...s].length` 가 1~12 인지 본다. `/\p{Cc}/u` 가 있으면 null
  - `minTimeMs(hits: number): number`: `(Math.ceil(hits / 2) - 1) * MIN_GAP_PER_HAND_MS`, 하한 0. 두 손을 번갈아 친다고 가정한다
  - `interface RecordInput { nickname: string; timeMs: number; hits: number; bestPowerN: number; rulesVersion: number }`
  - `interface LeaderboardEntry extends RecordInput { id: string; createdAt: number }`
  - `type Validation = { ok: true; value: RecordInput } | { ok: false; error: string }`
  - `validateRecord(body: unknown): Validation`: 수치는 `Math.round` 한 정수로 돌려준다. `error` 는 사용자에게 보여 줄 한국어 문장이다
- 이 모듈은 서버(Route Handler)와 클라이언트(전송 전 확인)가 함께 쓴다. `window` 나 Node 전용 API 를 쓰지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const good = { nickname: "철수", timeMs: 12345, hits: 20, bestPowerN: 2100, rulesVersion: RULES_VERSION };

describe("normalizeNickname", () => {
  it.each([
    ["  철수 ", "철수"], ["가나다라마바사아자차카타", "가나다라마바사아자차카타"], ["👊👊", "👊👊"],
  ])("%j → %j", (raw, out) => expect(normalizeNickname(raw)).toBe(out));
  it.each(["", "   ", "가나다라마바사아자차카타파", "a\u0007b", 42, null])("%j 는 거절", (raw) =>
    expect(normalizeNickname(raw)).toBeNull());
});

it("minTimeMs: 두 손 번갈아 치기 기준", () => {
  expect(minTimeMs(1)).toBe(0);
  expect(minTimeMs(4)).toBe(200);
  expect(minTimeMs(5)).toBe(400);
});

describe("validateRecord", () => {
  it("정상 기록은 통과하고 닉네임이 정리된다", () =>
    expect(validateRecord({ ...good, nickname: " 철수 " })).toEqual({ ok: true, value: good }));
  it.each([
    ["펀치 수 부족", { ...good, hits: MIN_HITS - 1 }],
    ["불가능하게 빠름", { ...good, hits: 20, timeMs: minTimeMs(20) - 1 }],
    ["이전 규칙 버전", { ...good, rulesVersion: RULES_VERSION + 1 }],
    ["타격력 초과", { ...good, bestPowerN: MAX_POWER_N + 1 }],
    ["시간 초과", { ...good, timeMs: MAX_TIME_MS + 1 }],
    ["NaN", { ...good, timeMs: Number.NaN }],
    ["필드 없음", { nickname: "철수" }],
    ["객체 아님", "hello"],
  ])("%s → 거절", (_, body) => expect(validateRecord(body).ok).toBe(false));
});

it("최대 세기로 가장 잘 쳐도 MIN_HITS 번보다 빨리 무너지지 않는다", () => {
  // 탐욕 탐색: 매번 25px 격자 위의 모든 점 중 "새로 깨지는 칸 수, 같으면 총 피해"가 가장 큰 곳을 k=1 로 친다.
  // 붕괴까지 친 횟수가 MIN_HITS 이상이어야 한다. (현재 수치에서 탐욕 결과는 5회)
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/lib/smash/record.test.ts`
Expected: FAIL

- [ ] **Step 3: `record.ts` 구현**

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/lib/smash/record.test.ts`
Expected: PASS

- [ ] **Step 5: 커밋 메시지 제안**

`모니터 부수기: 기록 검증(닉네임·불가능한 기록 거르기) 추가`

---

### Task 5: 랭킹 저장소

**Files:**
- Create: `src/lib/smash/store.ts`
- Test: `src/lib/smash/store.test.ts`
- Modify: `package.json`, `pnpm-lock.yaml`. `pnpm add @upstash/redis` 로 바꾼다.

**Interfaces:**
- Consumes: Task 4 의 `RecordInput`, `LeaderboardEntry`
- Produces:
  - ```ts
    interface LeaderboardStore {
      add(input: RecordInput, now: number): Promise<{ entry: LeaderboardEntry; rank: number }>; // rank 는 1부터
      top(rulesVersion: number, limit: number): Promise<LeaderboardEntry[]>;
    }
    ```
  - `makeEntryId(now: number, rng?: () => number): string`: `` `${String(now).padStart(13, "0")}-${6자리 base36}` ``. 시각이 앞에 붙으므로 사전순이 곧 등록순이다
  - `createMemoryStore(): LeaderboardStore`
  - `createRedisStore(redis: Redis): LeaderboardStore`
  - `getStore(): LeaderboardStore`: 모듈 안에 한 번만 만든다. Task 1 에서 확인한 URL·토큰 변수가 둘 다 있으면 Redis, 없으면 메모리를 쓴다. 메모리일 때 서버 로그에 한 번 경고한다
  - `resetStoreForTests(): void`
- Redis 키:
  - `smash:v{rulesVersion}:board`: 정렬 집합. score 는 `timeMs`, member 는 `id`
  - `smash:entry:{id}`: 기록 JSON
  - 같은 score 는 Redis 가 member 사전순으로 정렬한다. 그래서 "같은 시간이면 먼저 등록한 기록이 위"가 저절로 맞는다.
- 동작:
  - `add`: `set`, 그다음 `zadd`, 그다음 `zrank + 1`
  - `top`: `zrange 0..limit-1`, 그다음 `mget`
- 메모리 저장소도 `(timeMs, id)` 순으로 정렬해 같은 규칙을 지킨다.
- Upstash 클라이언트는 모듈 최상위에서 만들지 않는다. 빌드 때 환경 변수가 없어도 깨지지 않게 하기 위해서다.

- [ ] **Step 1: 실패하는 테스트 작성** (메모리 저장소)

```ts
const rec = (nickname: string, timeMs: number): RecordInput =>
  ({ nickname, timeMs, hits: 10, bestPowerN: 1500, rulesVersion: 1 });

it("시간 오름차순, 같은 시간이면 먼저 등록한 기록이 위", async () => {
  const s = createMemoryStore();
  await s.add(rec("B", 9000), 2);
  await s.add(rec("A", 5000), 3);
  await s.add(rec("C", 9000), 4);
  expect((await s.top(1, 50)).map((e) => e.nickname)).toEqual(["A", "B", "C"]);
});
it("add 는 1부터 센 순위를 돌려준다", async () => { /* 5000 → 1, 이어서 7000 → 2, 3000 → 1 */ });
it("같은 닉네임도 모두 남는다", async () => { /* "철수" 두 번 → top 길이 2 */ });
it("다른 규칙 버전은 보이지 않는다", async () => { /* rulesVersion 2 기록은 top(1, 50) 에 없음 */ });
it("50위 밖 기록은 top 에 없지만 순위는 받는다", async () => { /* 51개 → 마지막 rank 51, top(1,50) 길이 50 */ });
it("makeEntryId 는 시각 순서대로 정렬된다", () => {
  expect(makeEntryId(5, () => 0.5) < makeEntryId(40, () => 0.1)).toBe(true);
  expect(makeEntryId(5, () => 0.5)).toMatch(/^0{12}5-[0-9a-z]{6}$/);
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/lib/smash/store.test.ts`
Expected: FAIL

- [ ] **Step 3: `pnpm add @upstash/redis` 후 `store.ts` 구현**

`@upstash/redis` 는 설치된 패키지의 타입과 README 를 보고 쓴다. 메서드 시그니처를 기억으로 쓰지 않는다. `vercel integration add` 가 Upstash 스킬을 설치했다면 그 스킬을 따른다.

- [ ] **Step 4: 통과와 타입 확인**

Run: `pnpm vitest run src/lib/smash/store.test.ts && pnpm typecheck`
Expected: PASS, 타입 오류 없음.

- [ ] **Step 5: 커밋 메시지 제안**

`모니터 부수기: 랭킹 저장소(Upstash Redis·메모리) 추가`

---

### Task 6: 랭킹 API

**Files:**
- Create: `src/app/api/smash/records/route.ts`
- Test: `src/app/api/smash/records/route.test.ts`

**Interfaces:**
- Consumes: Task 4 의 `validateRecord`, `LeaderboardEntry`. Task 2 의 `RULES_VERSION`. Task 5 의 `getStore`, `resetStoreForTests`.
- Produces (HTTP):
  - `GET /api/smash/records` → `200 { entries: LeaderboardEntry[] }`. 현재 버전 상위 50개
  - `POST /api/smash/records`, 본문은 `RecordInput`:
    - `200 { entry, rank, entries }`
    - `400 { error }`: JSON 이 아니거나 검증에 실패했을 때
    - `503 { error: "랭킹 서버에 연결하지 못했어요" }`: 저장소 예외
  - 모든 응답에 `Cache-Control: no-store`
- `cacheComponents: true` 라서 GET 이 빌드 때 미리 그려질 수 있다. 메모리 저장소는 네트워크를 타지 않으므로 특히 그렇다. 그래서 GET 맨 앞에서 `await connection()`(`next/server`)을 부른다.
- POST 는 캐시되지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성** (POST 만, 메모리 저장소)

```ts
beforeEach(() => resetStoreForTests());
const post = (body: unknown) =>
  POST(new Request("http://x/api/smash/records", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

it("정상 기록은 순위와 목록을 돌려준다", async () => {
  const res = await post({ nickname: "철수", timeMs: 12345, hits: 20, bestPowerN: 2100, rulesVersion: RULES_VERSION });
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.rank).toBe(1);
  expect(json.entries[0].nickname).toBe("철수");
  expect(res.headers.get("cache-control")).toContain("no-store");
});
it("검증 실패는 400 과 한국어 오류", async () => {
  const res = await post({ nickname: "", timeMs: 1, hits: 1, bestPowerN: 1, rulesVersion: RULES_VERSION });
  expect(res.status).toBe(400);
  expect(typeof (await res.json()).error).toBe("string");
});
it("JSON 이 아니면 400", async () => expect((await post("{oops")).status).toBe(400));
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/app/api/smash/records/route.test.ts`
Expected: FAIL

- [ ] **Step 3: `route.ts` 구현** (위 문서 두 개를 먼저 읽는다)

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/app/api/smash/records/route.test.ts`
Expected: PASS

- [ ] **Step 5: 실제 서버로 GET 과 Redis 확인**

`pnpm dev` 를 띄운다. Task 1 의 `.env.local` 이 있으면 Redis 로 붙는다. 아래 명령을 차례로 실행한다.
```bash
curl -s localhost:3000/api/smash/records
curl -s -X POST localhost:3000/api/smash/records -H 'content-type: application/json' \
  -d '{"nickname":"테스트","timeMs":60000,"hits":30,"bestPowerN":1500,"rulesVersion":1}'
curl -s localhost:3000/api/smash/records
```
- Expected: 두 번째 GET 의 `entries` 에 "테스트" 가 있다.
- 서버를 재시작한 뒤에도 남아 있으면 Redis 에 들어간 것이다.
- 확인한 뒤 테스트 기록을 지울지 사용자에게 묻는다. 지우려면 `smash:v1:board` 에서 해당 member 를 빼고 `smash:entry:{id}` 를 지운다.

- [ ] **Step 6: 빌드 확인**

Run: `pnpm build`
Expected: 성공. 출력의 라우트 표에서 `/api/smash/records` 가 정적(○)이 아니다.

- [ ] **Step 7: 커밋 메시지 제안**

`모니터 부수기: 랭킹 API(/api/smash/records) 추가`

---

### Task 7: 소리 엔진과 잠금 해제

**Files:**
- Create: `src/lib/audio/context.ts`
- Create: `src/experiments/monitor-smash/audio.ts`
- Test: `src/experiments/monitor-smash/audio.test.ts`
- Modify: `src/components/lab/ExperimentShell.tsx`. "카메라 켜기" 와 "다시 시도" 버튼의 `onClick` 두 곳을 고친다.

**Interfaces:**
- Consumes: Task 3 의 `BreakStyle`
- Produces:
  - `getAudioContext(): AudioContext | null`: 처음 부를 때 만든다. 브라우저가 지원하지 않거나 서버면 null
  - `unlockAudio(): void`: 만들고 `resume()` 한다. 예외는 삼킨다
  - `safePan(x: number, width: number): number`: `((x / width) * 2 - 1) * 0.8` 을 [-1, 1] 로 자른다. 유한하지 않거나 `width <= 0` 이면 0
  - `type SfxName = "hit" | "finale" | "debris" | "miss"`
  - `interface SfxParams { k?: number; pan?: number; shards?: number; style?: BreakStyle }`
  - `class GlassAudio`:
    - `constructor(ctx: AudioContext)`
    - `play(name: SfxName, p?: SfxParams): void`: 절대 예외를 던지지 않는다
    - `get status(): { state: AudioContextState; rebuilds: number }`
    - `dispose(): void`
- 셸 수정은 버튼 클릭 핸들러에 `unlockAudio()` 한 줄을 넣는 것뿐이다. 다른 실험에는 영향이 없다. AudioContext 를 만들기만 하고 소리는 내지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
describe("safePan", () => {
  it("가운데 0, 왼쪽 끝 -0.8, 오른쪽 끝 0.8", () => {
    expect(safePan(500, 1000)).toBeCloseTo(0);
    expect(safePan(0, 1000)).toBeCloseTo(-0.8);
    expect(safePan(1000, 1000)).toBeCloseTo(0.8);
  });
  it("범위 밖은 자르고, NaN·폭 0 은 0", () => {
    expect(safePan(5000, 1000)).toBe(1);
    expect(safePan(Number.NaN, 1000)).toBe(0);
    expect(safePan(10, 0)).toBe(0);
  });
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/experiments/monitor-smash/audio.test.ts`
Expected: FAIL

- [ ] **Step 3: `context.ts`, `audio.ts` 구현, 셸 수정**
  - 합성 구성은 스펙 5.6 을 따르고 시안을 옮겨 온다.
    - 출력 사슬과 NaN 감시: 시안 L335–366
    - 소리 조각: 시안 L370–432 (`noise`, `tink`, `thump`, `sfxHit`, `sfxDebris`, `sfxFinale`)
  - 스타일별 차이: `burst` 는 쏴아 꼬리와 짤랑을 더 많이 낸다. `lcd` 는 짤랑 대신 짧은 지직 노이즈(1~3 kHz 대역)를 섞는다.
  - `miss` 는 아주 작은 바람 소리다(로우패스 노이즈, 0.08초).
  - 방어 장치:
    - 사슬 끝 AnalyserNode 를 400ms 마다 확인한다. NaN 이면 사슬을 새로 만들고 `rebuilds++` 한다.
    - `play` 때마다 `state !== "running"` 이면 `resume()` 한다.
    - 모든 AudioParam 값은 `Number.isFinite` 로 거른다.
    - `play` 전체를 try/catch 로 감싼다.

- [ ] **Step 4: 통과와 타입 확인**

Run: `pnpm vitest run src/experiments/monitor-smash/audio.test.ts && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: 커밋 메시지 제안**

`모니터 부수기: 유리 소리 합성 엔진, 카메라 켜기에서 소리 잠금 해제`

---

### Task 8: 금과 조각 도형

**Files:**
- Create: `src/experiments/monitor-smash/cracks.ts`
- Test: `src/experiments/monitor-smash/cracks.test.ts`

**Interfaces:**
- Consumes: Task 2 의 `impactRadius`. `Vec2` 는 `@/lib/gesture/types` 에서 가져온다.
- Produces:
  - ```ts
    interface Web {
      cx: number; cy: number;
      rays: Vec2[][];      // 중심에서 뻗는 금 (울퉁불퉁한 꺾은선)
      rings: Vec2[][];     // 동심원 금 (닫힌 꺾은선)
      branches: Vec2[][];  // 가지 금
      cells: Vec2[][];     // 이웃한 두 갈래와 두 고리로 둘러싼 조각 다각형
      cellRing: number[];  // cells[i] 의 고리 번호 (0 = 가장 안쪽)
    }
    ```
  - `makeWeb(cx: number, cy: number, k: number, rng: () => number): Web`: 갈래 수 `9 + round(8k ± 지터)` 를 [9, 17] 로 자른다. 길이는 `impactRadius(k)` 에 비례한다
  - `collapseShards(w: number, h: number, rng: () => number): Vec2[][]`: 11×7 격자 꼭짓점을 흔든 뒤 칸마다 삼각형 2개로 나눈다. 바깥 테두리 꼭짓점은 흔들지 않는다. 결과는 154개다
  - `polygonArea(poly: Vec2[]): number`: 신발끈 공식 절댓값. 테스트와 렌더러가 함께 쓴다
- 시안 L214–258(`jag`, `makeWeb`)과 L490–521(`collapse`)을 옮긴다. 그리기는 하지 않고 도형만 만든다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const rng = mulberry32(7); // 테스트 파일 안에 시드 난수 한 줄 함수
it("갈래 수는 9~17", () => {
  for (const k of [0, 0.5, 1]) {
    const n = makeWeb(800, 500, k, rng).rays.length;
    expect(n).toBeGreaterThanOrEqual(9);
    expect(n).toBeLessThanOrEqual(17);
  }
});
it("세게 칠수록 금이 길다", () => { /* rays 끝점까지 평균 거리: k=1 > k=0 */ });
it("조각은 꼭짓점 3개 이상, 좌표는 모두 유한, 넓이 > 0", () => { /* cells 전부, cellRing 길이 = cells 길이 */ });
it("붕괴 조각 154개가 화면을 빈틈없이 덮는다", () => {
  const shards = collapseShards(1600, 1000, rng);
  expect(shards).toHaveLength(154);
  const sum = shards.reduce((a, p) => a + polygonArea(p), 0);
  expect(sum).toBeCloseTo(1600 * 1000, -2);
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/experiments/monitor-smash/cracks.test.ts`
Expected: FAIL

- [ ] **Step 3: `cracks.ts` 구현**

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/experiments/monitor-smash/cracks.test.ts`
Expected: PASS

- [ ] **Step 5: 커밋 메시지 제안**

`모니터 부수기: 거미줄 금·붕괴 조각 도형 생성`

---

### Task 9: 유리 렌더러

화면 연출이라 단위 테스트 대신 **확인용 임시 페이지**로 검증한다. 렌더러를 손 추적 없이 마우스 클릭으로 돌려 본다.

**Files:**
- Create: `src/experiments/monitor-smash/desk.ts`
- Create: `src/experiments/monitor-smash/renderer.ts`
- 임시: `src/app/dev/smash-render/page.tsx`. 검증용이다. Task 10 이 끝나면 지운다.

**Interfaces:**
- Consumes:
  - Task 2 의 `DamageGrid`, `SCREEN_W`, `SCREEN_H`, `impactRadius`
  - Task 3 의 `PunchOutcome`, `BreakStyle`, `FinaleStyle`
  - Task 8 의 `makeWeb`, `collapseShards`, `Web`
- Produces:
  - `drawDesk(ctx: CanvasRenderingContext2D, w: number, h: number): void`: 컴퓨터 화면을 논리 크기로 그린다
  - ```ts
    class GlassRenderer {
      constructor(opts: { screen: HTMLCanvasElement; fx: HTMLCanvasElement; shake: HTMLElement; rng?: () => number });
      resize(): void;                                  // 판 상태를 유지한 채 캔버스 크기만 맞춘다
      apply(outcome: PunchOutcome, grid: DamageGrid): { shards: number }; // 소리용 조각 수
      setDebug(on: boolean): void;                     // 칸 경계와 남은 체력 표시
      tick(dtS: number): void;                         // 물리 갱신 + 그리기 (rAF 에서 호출)
      reset(): void;
      dispose(): void;
    }
    ```
- 레이어:
  - `screen` 캔버스: 모니터 화면 안, 논리 크기 1600×1000 을 CSS 크기에 맞춰 늘린다. `devicePixelRatio` 를 반영한다. 데스크, 구멍, 잔금, 금을 그린다.
  - `fx` 캔버스: 뷰포트 전체를 덮는 `position: fixed`, `pointer-events: none`. 떨어지는 조각, 가루, 번쩍임을 그린다.
  - 조각에는 데스크 그림을 클립해서 찍는다.
- 스타일별 동작은 스펙 5.5 표 그대로다. 시안 함수와의 대응:
  - `frostCell` L286 → `newlyBroken` 칸 잔금
  - `cutHole`·`makeShard` L299–318 → crack 의 고리 조각 낙하, burst 의 튀어나옴
  - `burst` L319 → 가루
  - `makeBlot` L326 → lcd 의 액정 번짐, 세로 색줄
  - `finale`·`collapse` L483–521 → 붕괴. 약 0.26초 멈칫 뒤 154조각, 전체 번쩍임
  - `update`·`render` L533–621 → `tick`
  - `debris` → 남은 부스러기 몇 개와 가루
  - `miss` → 아무것도 그리지 않는다
- 흔들림은 `shake` 요소의 `transform` 으로 준다. 세기는 `k` 에 비례하고, 붕괴 때는 28px 다.

- [ ] **Step 1: `desk.ts`, `renderer.ts` 구현**

- [ ] **Step 2: 임시 확인 페이지 작성**
  - 모니터 틀과 두 캔버스를 둔다.
  - 클릭 위치를 `toScreenPoint` 로 바꾸고, `SmashRun.punch(at, 파워, performance.now())` 의 결과를 `apply` 한다.
  - 파워는 1~4 키로 고른다: 500 / 1300 / 1900 / 2300 N.
  - 페이지 맨 위에 `"use client"` 와 `"dev 전용"` 주석을 단다.

- [ ] **Step 3: 눈으로 확인**

`pnpm dev` 후 `/dev/smash-render` 를 연다. 확인할 것:
- 세 스타일이 섞여 나온다.
- 약한 펀치는 금만 간다. 강한 crack 은 조각이 떨어지고 검은 구멍이 남는다.
- 붕괴 때 조각에 화면 그림이 찍힌 채로 페이지 전체로 흩어진다.
- D 키(`setDebug`)로 칸과 체력이 보인다.
- **판 도중 창 크기를 바꾸고 전체 화면을 켜도 깨진 상태가 유지되고, 클릭한 자리에 정확히 깨진다** (Review Focus 3).
- 개발자 도구 콘솔에 오류가 없다.
- 확인한 화면 캡처를 사용자에게 보여 준다.

- [ ] **Step 4: 타입·린트 확인**

Run: `pnpm typecheck && pnpm lint`
Expected: 오류 없음.

- [ ] **Step 5: 커밋 메시지 제안** (임시 페이지는 제외)

`모니터 부수기: 유리 렌더러(금·파편·액정 손상·붕괴) 추가`

---

### Task 10: 게임 화면과 공개

**Files:**
- Create: `src/experiments/monitor-smash/MonitorSmash.tsx`
- Create: `src/experiments/monitor-smash/ResultPanel.tsx`
- Create: `src/experiments/monitor-smash/monitor-smash.module.css`
- Modify: `src/components/lab/ExperimentView.tsx`. `"monitor-smash"` 한 줄을 더한다.
- Modify: `src/lib/archive/experiments.ts`. 004 항목을 바꾼다.
- Modify: `README.md`
- Delete: `src/app/dev/smash-render/`

**Interfaces:**
- Consumes:
  - Task 3 `SmashRun`, `RunSummary`, `toScreenPoint`, `impactPoint`
  - Task 2 `COLLAPSE_RATIO` (진행 막대 = `grid.brokenRatio / COLLAPSE_RATIO`)
  - Task 4 `normalizeNickname`, `NICKNAME_MAX`, `RecordInput`, `LeaderboardEntry`
  - Task 7 `getAudioContext`, `GlassAudio`, `safePan`
  - Task 9 `GlassRenderer`
  - `onHandPunch`, `frame.byHand`, `useStatus` 의 `showDebug`, `rankFor`
  - `GET`·`POST /api/smash/records`
- Produces:
  - `export default function MonitorSmash()`
  - `ResultPanel` props:
    ```ts
    { summary: RunSummary;
      onSubmit(nickname: string): Promise<{ rank: number; entries: LeaderboardEntry[]; entry: LeaderboardEntry }>;
      onReplay(): void }
    ```

화면 흐름(스펙 5.1):
- React state 는 `stage: "ready" | "playing" | "collapsing" | "result"` 만 둔다.
- 타이머, 진행 막대, 커서는 rAF 에서 DOM 을 직접 고친다.

동작:
- **펀치 처리:** `onHandPunch((hand, p) => …)` 에서 아래 순서로 처리한다.
  1. `impactPoint(p, frame.byHand[hand].screen)` 로 맞은 자리를 구한다.
  2. 모니터 화면 요소의 `getBoundingClientRect()` 로 `toScreenPoint` 를 부른다.
  3. `run.punch(at, p.power, performance.now())` 를 부른다.
  4. 결과를 `renderer.apply` 에 넘긴다.
  5. 소리 `play`: `hit` 은 `{ k, pan: safePan(뷰포트 x, innerWidth), shards, style }` 로 낸다. `finale` 이 있으면 `finale` 도 낸다. 그 밖에는 `debris` 나 `miss` 를 낸다.
  6. 맞은 자리에 등급과 N 이 떠오른다. 예: `CRITICAL` / `2,140 N`
- **붕괴 hit:** stage 를 `collapsing` 으로 바꾸고, 1.3초 뒤 `result` 로 바꾼다.
- **커서:** `frame.byHand.Left/Right` 마다 하나씩, `visible` 일 때만 보인다. 주먹이면 `data-fist` 로 모양을 바꾼다.
- **안내 문구:** `ready` 에서 "주먹을 쥐고 첫 펀치로 시작" 을 보여 준다.
- **결과 화면:** 기록 시간(`12.34초`), 펀치 수, 최고 타격력을 보여 준다.
  - 닉네임 기본값은 `localStorage["monitor-smash:nickname"]` 이다. 읽기와 쓰기 모두 try/catch 로 감싼다.
  - 입력 칸에는 `maxLength` 를 쓰지 않는다. 코드 포인트로 세야 하므로 `normalizeNickname` 으로 확인하고, 통과하지 못하면 버튼을 끈다.
- **등록:**
  - 전송 중에는 버튼을 끈다(중복 방지).
  - 성공하면 버튼을 다시 켜지 않는다. 같은 판은 한 번만 등록한다.
  - 실패하면 결과를 유지한 채 오류 문구와 "다시 시도" 를 보여 준다.
- **랭킹 표:** 50개를 보여 주고 내 기록 행을 강조한다. 50위 밖이면 표 아래에 "내 기록: N위" 를 따로 보여 준다.
  - 결과 화면이 열릴 때 GET 으로 현재 랭킹을 미리 보여 줘도 된다.
- **"다시 하기":** `run.reset()`, `renderer.reset()` 을 부르고 `ready` 로 돌아간다.
- **디버그:** `showDebug` 일 때 `renderer.setDebug(true)` 를 켜고, 화면 구석에 `audio.status`(state, rebuilds)를 보여 준다.
- **창 크기:** `ResizeObserver` 로 `renderer.resize()` 만 부른다. 판은 초기화하지 않는다.
- **정리:** 언마운트 때 rAF, 구독, ResizeObserver, `renderer.dispose()`, `audio.dispose()` 를 정리한다.

- [ ] **Step 1: 아카이브 테스트로 공개 조건 먼저 확인**

`experiments.ts` 의 004 를 `status: "live"`, `since: "2026-11"`, `defaults: { debug: false }` 로 바꾼다. `howTo` 는 아직 넣지 않는다.

Run: `pnpm vitest run src/lib/archive/experiments.test.ts`
Expected: FAIL (`공개된 실험에는 해 보는 방법이 있다` 에서 monitor-smash)

- [ ] **Step 2: `howTo` 추가**

```ts
howTo: [
  "카메라에서 1m 쯤 떨어져 주먹이 화면에 보이게 서 주세요.",
  "주먹 커서를 모니터에 겨누고 휘두르면 그 자리가 깨집니다.",
  "첫 펀치부터 시간이 흐릅니다. 양손 모두 쓸 수 있어요.",
  "다 부수면 닉네임을 적어 랭킹에 올리세요.",
],
```

Run: `pnpm vitest run src/lib/archive/experiments.test.ts`
Expected: PASS

- [ ] **Step 3: `MonitorSmash.tsx`, `ResultPanel.tsx`, CSS 구현, `ExperimentView` 연결**

- [ ] **Step 4: 임시 확인 페이지 삭제**

`src/app/dev/smash-render/` 를 지운다.

- [ ] **Step 5: 전체 검증**

Run: `pnpm test && pnpm typecheck && pnpm lint && pnpm build`
Expected: 모두 성공. 빌드 라우트 표에 `/lab/monitor-smash` 가 있다.

- [ ] **Step 6: 실제 카메라로 플레이** (사용자와 함께)

`pnpm dev` 를 띄우고 `/lab/monitor-smash` 에서 "카메라 켜기" 를 누른다. 사용자에게 직접 쳐 봐 달라고 하고 아래를 확인한다.
- 첫 펀치부터 소리가 난다.
- 양손 커서가 모두 보이고 양손 펀치가 모두 맞는다.
- 모니터 밖 펀치는 헛방이고 타이머가 시작되지 않는다.
- 붕괴 뒤 빈 화면을 쳐도 소리가 난다.
- 결과 → 닉네임 → 랭킹 → 다시 하기를 두 번 돌린다. 두 번째 판에서도 소리가 난다.
- **네트워크를 끊고(개발자 도구 Offline) 등록하면 오류가 뜨고, 다시 연결 후 "다시 시도" 로 등록된다. 등록 버튼을 연타해도 한 건만 올라간다** (Review Focus 5).
- 한 판이 몇 번, 몇 초 걸렸는지 사용자에게 묻는다. 너무 길거나 짧으면 5.4 수치 조정을 제안한다. 조정할 경우 `RULES_VERSION` 을 올리고 Task 4 의 탐욕 테스트를 다시 돌린다.

- [ ] **Step 7: README 갱신**
  - "다음 단계" 에서 모니터 부수기 줄을 `[x]` 로 바꾸고 번호를 004 로 고친다.
  - 랭킹 환경 변수 설명을 짧게 더한다: 변수 이름, 없으면 메모리 저장소로 동작한다는 점.

- [ ] **Step 8: 커밋 메시지 제안**

`모니터 부수기(004) 공개: 게임 화면·결과·온라인 랭킹`

---

### Task 11: 배포

**Files:** 없음(필요하면 `vercel.ts` 를 만든다. 아래 Step 2 참고).

- [ ] **Step 1: 배포 방식 확인** 🛑

사용자에게 고르게 한다.
- (a) `vercel deploy --prod` 로 로컬에서 바로 올리기. push 가 필요 없다.
- (b) GitHub 연동. 저장소 `reemrev21/Gesture-Lab` 에 push 가 필요하고, push 는 따로 허락을 받는다.

- [ ] **Step 2: 미리보기 배포**

Run: `vercel deploy`
- Expected: 미리보기 URL 이 나온다.
- 빌드 로그 확인:
  - `setup-mediapipe` 가 모델을 받았는가.
  - pnpm 11(`packageManager`)이 인식됐는가.
- pnpm 버전 문제로 실패하면 `vercel-cli`·`deployments-cicd` 스킬을 보고 설정한다. 예: 프로젝트 환경 변수 `ENABLE_EXPERIMENTAL_COREPACK=1`. 원인을 사용자에게 보고한다.

- [ ] **Step 3: 미리보기에서 확인**
  - 미리보기 URL 의 `/api/smash/records` 가 `{"entries":[...]}` 를 돌려준다.
  - 환경 변수가 Preview 에도 들어가 있는지 `vercel env ls` 로 본다.
  - 카메라는 HTTPS 에서만 켜진다. 미리보기 URL 에서 "카메라 켜기" 부터 기록 등록까지 사용자와 한 판 해 본다.
  - Deployment Protection 때문에 친구가 미리보기에 못 들어갈 수 있다. 친구에게는 운영 URL 을 준다.

- [ ] **Step 4: 운영 배포** 🛑 사용자 허락 후

Run: `vercel deploy --prod`. (b) 를 골랐다면 main 에 push 한다.
- Expected: 운영 URL 이 나온다.
- 운영 URL 에서 GET 이 동작하고, 기록 하나를 등록해 보인다.
- 테스트 기록은 사용자에게 물어 지운다.

- [ ] **Step 5: 마무리 보고**

운영 URL, 사용한 저장소(Upstash), 남은 조정 거리(파손 수치, 소리)를 사용자에게 정리한다.
