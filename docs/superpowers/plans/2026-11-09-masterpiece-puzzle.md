# 명화 퍼즐 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 집게손으로 직소 조각을 집어 제자리에 끼워 랜덤 명화를 완성하는 게임을 만들고, 조각 수(9·16·25·36)별 완성 시간을 기존 랭킹 서버에 쌓는다.

**Architecture:** 파이프라인이 왼손·오른손의 집기 지점(엄지·검지 끝 중점)과 집게 비율을 `frame.pinches` 에 쓴다. 조각 모양·배치·규칙·루프는 `src/experiments/masterpiece-puzzle/` 의 순수 TS(뷰포트 px 좌표)이고, Canvas 2D 한 장이 rAF 마다 그것을 읽어 미리 구워 둔 조각 비트맵을 그린다. 랭킹은 기존 `/api/rank/[mode]` 에 퍼즐 방식 넷을 더해 `puzzle:` 키에 저장한다.

**Tech Stack:** Next.js 16.4.5 (App Router), React 19, Canvas 2D(Path2D), zustand(앱 상태만), vitest(node 환경, DOM 없음), @upstash/redis, WebAudio(기존 `src/lib/audio/sfx.ts`).

**Spec:** `docs/superpowers/specs/2026-11-09-masterpiece-puzzle-design.md`

## Global Constraints

- **커밋·스테이징·push·PR 금지.** 각 Task 의 마지막 "커밋 제안" 단계는 `git status --short` 로 바뀐 파일을 보여 주고 커밋 메시지를 **제안만** 한다. 사용자가 그 자리에서 명시적으로 시킬 때만 커밋한다. (사용자 CLAUDE.md)
- 작업 트리에 이 계획과 무관한 미커밋 변경이 많다. 이 계획의 파일만 고치고, 다른 파일의 변경은 되돌리거나 정리하지 않는다. `src/lib/archive/experiments.ts`·`ExperimentView.tsx`·`pipeline.ts`·`frame.ts` 는 다른 작업도 고치는 중이므로 고치기 직전에 다시 읽고 필요한 줄만 더한다.
- Next.js 16.4.5: 정적 파일 코드를 쓰기 전에 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/public-folder.md` 를 읽는다. Route Handler 는 고치지 않는다(새 방식은 `isRankMode` 로 자동으로 받는다).
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다. rAF 에서 `frame` 과 게임 객체를 직접 읽고 DOM 은 ref 로 고친다.
- `src/lib/**`, `src/experiments/masterpiece-puzzle/{paintings,pieces,layout,game,loop}.ts` 는 React·DOM·Canvas 에 의존하지 않는다. vitest 는 node 환경이라 Path2D·Image 가 없다.
- 테스트: `pnpm vitest run <파일>` (단일), `pnpm test` (전체). 검사: `pnpm typecheck`, `pnpm lint`.
- UI 문구는 한국어, `globals.css` 의 흑백 팔레트 변수, 콩 옮기기와 같은 톤.
- **콩 옮기기의 Redis 키(`bean:rank:*`, `bean:dev:rank:*`)·방식 이름(`time10`, `count30`)·화면 표기는 바꾸지 않는다.** 기존 랭킹 테스트는 그대로 통과해야 한다.
- 서버로 가는 데이터는 닉네임과 기록뿐. 그림은 `public/` 에 넣어 두고 실행 중 외부에서 받지 않는다.
- 전역 키(R·M·1~4)는 `isTypingTarget` 이면 무시하고 `shortcutKey`(자판 위치)로 비교한다 (`src/components/lab/keys.ts`).
- 그림은 퍼블릭 도메인 확인이 된 것만. 공용 파일 페이지 URL 을 목록에 남긴다. 외부 요청의 User-Agent 는 `gesture-lab-asset-fetch/1.0` 처럼 일반 이름을 쓰고 개인 이메일을 넣지 않는다.

## Review Focus

1. 두 손이 같은 조각을 노리면 먼저 집은 손만 가진다. 다른 손은 아무것도 집지 않고, 그 조각 아래의 다른 조각도 집지 않는다 (Task 6 테스트).
2. 손 인식이 끊겨 `lost` 로 놓였을 때 조각이 제자리 바로 위여도 끼우지 않는다 (Task 6 테스트).
3. MediaPipe 가 두 손을 모두 `Right` 로 내놓으면 점수가 높은 손 하나만 쓰이고, 한 손 플레이는 그대로 된다 (Task 2 테스트).
4. 플레이 중 창 크기가 바뀌면 끼운 조각은 새 칸에 그대로 있고, 안 끼운 조각은 놀이 영역 안에 남는다 (Task 6 테스트).
5. 조각을 놀이 영역 밖으로 끌고 가 놓아도 조각 중심이 영역 안에 멈춘다 (Task 6 테스트).

알려진 한계(테스트 없음): 그림 파일을 못 받으면(오프라인 배포 오류·404) 준비 화면에 안내를 띄운다. Task 8 의 수동 확인 항목으로 둔다.

---

### Task 1: 랭킹에 퍼즐 방식 넷 추가

**Files:**
- Modify: `src/lib/rank/types.ts`, `src/lib/rank/score.ts`, `src/lib/rank/store.ts`
- Create: `src/lib/rank/client.ts`
- Modify: `src/experiments/bean-transfer/rank-client.ts` (공용 부분을 `client.ts` 에서 다시 내보냄)
- Modify: `src/experiments/bean-transfer/{layout,game,ModeSelect,PlayHud,Result,BeanTransfer}.ts(x)` (`RankMode` → `BeanMode`, 타입만)
- Test: `src/lib/rank/score.test.ts`, `src/lib/rank/store.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `type BeanMode = "time10" | "count30"`, `type PuzzleMode = "puzzle9" | "puzzle16" | "puzzle25" | "puzzle36"`, `type RankMode = BeanMode | PuzzleMode`
  - `RANK_MODES` 에 퍼즐 넷 추가. `PUZZLE_MODES: readonly PuzzleMode[]`
  - `PUZZLE_PIECES: Record<PuzzleMode, number>` = `{ puzzle9: 9, puzzle16: 16, puzzle25: 25, puzzle36: 36 }`
  - `MODE_LABEL` 에 `"9조각"`, `"16조각"`, `"25조각"`, `"36조각"`
  - `isPuzzleMode(mode: RankMode): mode is PuzzleMode`
- Produces (`score.ts`): `LIMITS.puzzle = { msPerPiece: 1_000, maxMs: 3_600_000 }`. `validateSubmission(mode, body)` 는 퍼즐 방식에서 `{ nick, ms }` 를 받아 `PUZZLE_PIECES[mode] * 1000 ≤ ms ≤ 3_600_000` 정수만 통과. `describeScore(mode, score)` 는 퍼즐이면 `formatDuration(ms)`.
  - `formatDuration(ms: number): string` — 60초 미만 `"48.20초"`, 이상 `"3분 12.37초"`(초는 두 자리 채움).
- Produces (`store.ts`): `rankKey(mode, vercelEnv)` — 퍼즐은 `puzzle:rank:<mode>` / `puzzle:dev:rank:<mode>`, 콩은 그대로. 정렬은 `count30` 만 큰 값이 위, 나머지는 작은 값이 위.
- Produces (`client.ts`): 콩 `rank-client.ts` 에서 옮겨 온 `request`(내부), `fetchTop(mode: RankMode)`, `submitResult(mode: RankMode, body: SubmitBody)`, `type FailReason`, `type RankFetch<T>`, `NICK_STORAGE_KEY`, 그리고 새로 `readNick(): string`, `writeNick(nick: string): void` (localStorage 실패 시 `""`/무시). 콩 `rank-client.ts` 는 이것들을 `export { … } from "@/lib/rank/client"` 로 다시 내보내 기존 import·테스트가 그대로 동작한다.

- [ ] **Step 1: 실패하는 테스트 추가** (`score.test.ts`, `store.test.ts` 에 덧붙임)

```ts
it("퍼즐 방식은 조각 수 × 1초 이상 60분 이하의 정수 ms 만 받는다", () => {
  expect(validateSubmission("puzzle9", { nick: "a", ms: 9_000 })).toEqual({ ok: true, nick: "a", score: 9_000 });
  expect(validateSubmission("puzzle9", { nick: "a", ms: 8_999 }).ok).toBe(false);
  expect(validateSubmission("puzzle36", { nick: "a", ms: 35_999 }).ok).toBe(false);
  expect(validateSubmission("puzzle36", { nick: "a", ms: 3_600_000 }).ok).toBe(true);
  expect(validateSubmission("puzzle36", { nick: "a", ms: 3_600_001 }).ok).toBe(false);
  expect(validateSubmission("puzzle16", { nick: "a", count: 3, lastInMs: 0 }).ok).toBe(false);
});
it("퍼즐 기록은 분·초로 읽는다", () => {
  expect(describeScore("puzzle9", 48_200)).toBe("48.20초");
  expect(describeScore("puzzle25", 192_370)).toBe("3분 12.37초");
  expect(describeScore("puzzle25", 61_050)).toBe("1분 01.05초");
});
it("콩 방식 표기는 그대로다", () => {
  expect(describeScore("time10", 23_410)).toBe("23.41초");
  expect(describeScore("time10", 75_000)).toBe("75.00초");
});
it("isRankMode 는 퍼즐 방식을 받는다", () => {
  expect(isRankMode("puzzle25")).toBe(true);
  expect(isRankMode("puzzle10")).toBe(false);
});
// store.test.ts
it("퍼즐 키는 puzzle: 로 시작하고 콩 키는 그대로다", () => {
  expect(rankKey("puzzle16", "production")).toBe("puzzle:rank:puzzle16");
  expect(rankKey("puzzle16", "preview")).toBe("puzzle:dev:rank:puzzle16");
  expect(rankKey("time10", "production")).toBe("bean:rank:time10");
  expect(rankKey("count30", undefined)).toBe("bean:dev:rank:count30");
});
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/rank` → 새 테스트 FAIL (`puzzle9` 이 알 수 없는 방식).

- [ ] **Step 3: 구현** — 위 Interfaces 대로. `score.ts` 의 `if (mode === "time10")` 분기는 "count30 이 아니면 시간 기록"으로 바꾸고 범위만 방식별로 고른다. 콩 파일의 `Record<RankMode, …>`·`RankMode` 매개변수는 `BeanMode` 로 바꾼다 (동작 변화 없음).

- [ ] **Step 4: 통과 확인** — `pnpm vitest run src/lib/rank src/experiments/bean-transfer` → 모두 PASS. `pnpm typecheck` → 오류 없음.

- [ ] **Step 5: 커밋 제안** — `랭킹: 명화 퍼즐 조각 수별 방식 넷 추가, 콩 옮기기 키는 그대로`

---

### Task 2: 손별 집기 지점을 frame 에 기록

**Files:**
- Create: `src/lib/gesture/two-pinch.ts`, `src/lib/gesture/two-pinch.test.ts`
- Modify: `src/lib/frame.ts` (`pinches` 필드), `src/lib/pipeline.ts` (갱신 한 단락)
- Test: `src/lib/pipeline.two-pinch.test.ts` (`pipeline.pen.test.ts` 와 같은 방식)

**Interfaces:**
- Consumes: `HANDS`, `type Hand` (`two-hand.ts`), `OneEuroFilter2D`, `config.pinchFilter`, `pinchRatio2D`, `cursorAnchor(lms, "pinchMid")`, `videoToScreen`.
- Produces:
  - `interface PinchHandInput { handedness: Hand; score: number; point: Vec2; ratio: number }` — `point` 는 필터 전 뷰포트 px.
  - `interface PinchHandFrame { visible: boolean; point: Vec2; ratio: number | null }` — `point` 는 필터 후, 손이 사라져도 마지막 값 유지.
  - `interface TwoPinchFrame { Left: PinchHandFrame; Right: PinchHandFrame; duplicate: boolean }`, `emptyTwoPinch(): TwoPinchFrame`
  - `class TwoPinchPoints { constructor(filter: OneEuroParams); update(hands: PinchHandInput[], out: TwoPinchFrame, timestampMs: number): void }`
  - `frame.pinches: TwoPinchFrame`

손 자리 배정은 `TwoHandPunchTracker` 와 같다: 같은 손이 둘이면 `score` 가 높은 쪽만 쓰고 `duplicate = true`. 손이 사라지면 그 손의 필터를 초기화해 다시 나타날 때 미끄러져 오지 않게 한다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("같은 손이 둘이면 점수 높은 손만 그 자리에 넣고 duplicate 를 알린다", () => {
  const t = new TwoPinchPoints(config.pinchFilter); const out = emptyTwoPinch();
  t.update([{ handedness: "Right", score: 0.6, point: { x: 100, y: 100 }, ratio: 0.5 },
            { handedness: "Right", score: 0.9, point: { x: 500, y: 300 }, ratio: 0.2 }], out, 0);
  expect(out.duplicate).toBe(true);
  expect(out.Right).toMatchObject({ visible: true, point: { x: 500, y: 300 }, ratio: 0.2 });
  expect(out.Left.visible).toBe(false);
  expect(out.Left.ratio).toBeNull();
});
it("손이 사라지면 ratio 는 null, point 는 마지막 값을 유지한다", () => { /* 한 프레임 보이고 다음 프레임 [] → visible false, point 동일 */ });
it("사라졌다 다시 나타난 손은 새 위치에서 바로 시작한다", () => { /* x=100 → [] → x=900 이면 point.x === 900 */ });
// pipeline.two-pinch.test.ts
it("두 손이 보이면 frame.pinches 의 Left·Right 가 모두 visible 이고 비율이 있다", () => { /* feed(pipe, [right(openHand()), left(openHand())], 2) */ });
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/lib/gesture/two-pinch.test.ts src/lib/pipeline.two-pinch.test.ts` → FAIL.
- [ ] **Step 3: 구현** — `two-pinch.ts` 를 만들고, `frame.ts` 의 `FrameState`·`createInitialFrame` 에 `pinches` 를 더하고, `pipeline.ts` 에서 손 목록으로 `PinchHandInput[]` 을 만들어 `update` 한다(`world` 가 없는 손도 포함, `point` 는 `videoToScreen(cursorAnchor(lms, "pinchMid"), video, viewport)`, `ratio` 는 `pinchRatio2D(lms, video)`).
- [ ] **Step 4: 통과 확인** — `pnpm test` → 전체 PASS (기존 파이프라인 테스트 포함).
- [ ] **Step 5: 커밋 제안** — `파이프라인: 왼손·오른손 집기 지점과 집게 비율을 따로 기록`

---

### Task 3: 명화 이미지와 목록

**Files:**
- Create: `public/puzzle/paintings/<id>.jpg` (10~12장)
- Create: `src/experiments/masterpiece-puzzle/paintings.ts`, `paintings.test.ts`

**Interfaces:**
- Produces:
  - `interface Painting { id: string; src: string; title: string; originalTitle: string; artist: string; year: string; commonsUrl: string; license: string }` — `src` 는 `/puzzle/paintings/<id>.jpg`, `year` 는 표기 그대로(`"1831년경"`, `"1884–1886"`).
  - `PAINTINGS: readonly Painting[]`
  - `pickPainting(list: readonly Painting[], lastId: string | null, rng?: () => number): Painting` — 목록이 2장 이상이면 `lastId` 를 뽑지 않는다.
  - `readLastPaintingId(): string | null`, `writeLastPaintingId(id: string): void` — localStorage 키 `"gesture-lab:puzzle:last-painting"`, 실패 시 null/무시.
  - `PAINTING_CREDIT = "이미지: Wikimedia Commons, 퍼블릭 도메인"`

- [ ] **Step 1: 후보 확인과 내려받기** — 설계 문서 표의 12점마다 공용 API 로 원본 URL 과 라이선스를 본다.

```bash
curl -s -A "gesture-lab-asset-fetch/1.0" "https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=2400&titles=File:<파일명>"
```

`extmetadata.LicenseShortName` 이 Public domain 계열이 아니면 그 그림은 빼고 같은 기준(가로/세로 1.2~1.6, 사후 70년, 누드 중심 아님)의 다른 그림으로 바꾼다. 받은 원본은 스크래치 폴더에 두고, macOS `sips` 로 가운데를 4:3 으로 자른 뒤 긴 변 1600px JPEG 로 줄여 `public/puzzle/paintings/` 에 둔다. 한 장 500KB 를 넘으면 품질을 낮춘다(`sips -s formatOptions 80`). 네트워크가 막혀 받을 수 없으면 여기서 멈추고 사용자에게 알린다.

- [ ] **Step 2: 실패하는 테스트 작성**

```ts
it("목록은 10장 이상이고 id 가 겹치지 않는다", ...);
it("모든 항목의 파일이 public 에 있고 500KB 이하다", () => { /* fs.statSync(path.join("public", p.src)) */ });
it("모든 항목은 공용 파일 페이지 URL 과 라이선스 표기가 있다", () => {
  for (const p of PAINTINGS) { expect(p.commonsUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/); expect(p.license).not.toBe(""); }
});
it("직전 그림은 다시 뽑지 않는다", () => { /* rng 를 0, 0.5, 0.999 로 바꿔 가며 lastId 와 다름 */ });
it("목록이 한 장이면 그 한 장을 돌려준다", ...);
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/masterpiece-puzzle/paintings.test.ts` → FAIL.
- [ ] **Step 4: `paintings.ts` 구현** — 확인한 그림만 넣는다. 작품명·화가·연도는 설계 문서 표를 따르고, 바꾼 그림은 공용 페이지 정보로 채운다.
- [ ] **Step 5: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 6: 커밋 제안** — `명화 퍼즐: 퍼블릭 도메인 명화 이미지와 작품 목록 추가`

---

### Task 4: 조각 모양

**Files:**
- Create: `src/experiments/masterpiece-puzzle/pieces.ts`, `pieces.test.ts`

**Interfaces:**
- Produces:
  - `type Tab = -1 | 0 | 1` (오목·평평·볼록), `interface Tabs { top: Tab; right: Tab; bottom: Tab; left: Tab }`
  - `createTabs(cols: number, rows: number, rng?: () => number): Tabs[]` — 인덱스 `row * cols + col`.
  - `type PathCmd = { op: "M" | "L"; x: number; y: number } | { op: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }`
  - `tabDepth(w: number, h: number): number` — 홈이 몸통 밖으로 나오는 최대 길이. 출발점 `0.22 * Math.min(w, h)`.
  - `piecePath(tabs: Tabs, w: number, h: number): PathCmd[]` — 몸통 왼쪽 위가 (0,0), 시계 방향, 닫힌 경로(첫 M 과 마지막 점이 같음). 볼록은 바깥, 오목은 안쪽으로 `tabDepth` 만큼.
  - `toPath2D(cmds: PathCmd[], dx: number, dy: number): Path2D` 는 Task 8 의 캔버스 파일에 둔다 (node 테스트에 Path2D 가 없음).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("바깥 테두리 변은 평평하고 안쪽 변은 볼록이나 오목이다", ...);
it("이웃한 두 조각의 홈은 서로 맞물린다", () => {
  const t = createTabs(5, 4, seeded(1));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) expect(t[r * 5 + c].right).toBe(-t[r * 5 + c + 1].left as Tab);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) expect(t[r * 5 + c].bottom).toBe(-t[(r + 1) * 5 + c].top as Tab);
});
it("네 변이 평평하면 경로는 몸통 사각형 안에만 있다", ...);
it("볼록 변은 그 방향으로 tabDepth 만큼 나가고, 오목 변은 몸통 안으로 들어간다", () => { /* right:1 → maxX ≈ w + tabDepth, right:-1 → maxX === w 이고 minX 근처 점 존재 */ });
it("경로는 닫혀 있다", ...);
```

`seeded(n)` 은 테스트 파일 안의 작은 결정적 난수 함수.

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/masterpiece-puzzle/pieces.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 변마다 직선 / 베지어 홈(목이 좁고 머리가 둥근 고전 모양) 하나. 곡선 모양은 builder 판단(설계 문서).
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋 제안** — `명화 퍼즐: 맞물리는 직소 조각 모양 생성`

---

### Task 5: 판과 조각 배치

**Files:**
- Create: `src/experiments/masterpiece-puzzle/layout.ts`, `layout.test.ts`

**Interfaces:**
- Consumes: `stageToScreen(s: Vec2, zone: NormRect, video: Size, viewport: Size): Vec2` (`bean-transfer/layout.ts` 에서 import. Task 7 의 `GAME_PINCH` 처럼 옮기지 않고 그대로 가져다 쓴다), `PUZZLE_PIECES`, `tabDepth`.
- Produces:
  - `gridOf(mode: PuzzleMode): { cols: number; rows: number }` — 9→3×3, 16→4×4, 25→5×5, 36→6×6.
  - `interface Rect { x0: number; y0: number; x1: number; y1: number }`
  - `interface PuzzleLayout { board: Rect; cell: { w: number; h: number }; trays: [Rect, Rect]; bounds: Rect; grabR: number; snapR: number; grabMargin: number }` — 전부 뷰포트 px.
  - `PUZZLE_STAGE = { boardWidth: 0.5, trayGap: 0.03 }` — 판 폭은 놀이 영역 폭의 비율. 판은 4:3, 영역 가운데. 높이가 넘치면 높이에 맞춘다. 트레이는 판 양옆의 남은 띠에서 `trayGap` 만큼 띈 영역.
  - `createPuzzleLayout(mode: PuzzleMode, zone: NormRect, video: Size, viewport: Size): PuzzleLayout` — `snapR = 0.3 * min(cell.w, cell.h)`, `grabMargin = tabDepth(cell.w, cell.h)`, `grabR = 0.6 * min(cell.w, cell.h)`, `bounds` = 놀이 영역 px.
  - `targetCenter(layout: PuzzleLayout, col: number, row: number): Vec2`
  - `scatterPieces(count: number, layout: PuzzleLayout, rng?: () => number): Vec2[]` — 조각 중심을 두 트레이에 번갈아 흩는다. 조각 몸통이 트레이 밖으로 나가지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("판은 4:3 이고 놀이 영역 안 가운데에 있다", () => { /* 1440×900 뷰포트, 1280×720 영상, config.activeZone */ });
it("세로로 긴 창에서도 판이 놀이 영역을 넘지 않는다", () => { /* 800×1200 */ });
it("칸 크기는 판 크기 / 격자 수다", ...);
it("흩은 조각은 모두 트레이 안에 있고 판과 겹치지 않는다", () => { /* puzzle36, 몸통 사각형 기준 */ });
it("36조각에서도 1440×900 창의 칸 짧은 변이 48px 이상이다", ...);
```

마지막 테스트는 "집게로 집기 어렵다" 실패 조건의 하한선이다. 통과하지 않으면 `boardWidth` 를 키운다.

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/masterpiece-puzzle/layout.test.ts src/experiments/bean-transfer/layout.test.ts` → 새 테스트 FAIL, 콩 테스트 PASS.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 → 모두 PASS.
- [ ] **Step 5: 커밋 제안** — `명화 퍼즐: 4:3 판·양옆 트레이 배치와 조각 흩기`

---

### Task 6: 퍼즐 규칙

**Files:**
- Create: `src/experiments/masterpiece-puzzle/game.ts`, `game.test.ts`

**Interfaces:**
- Consumes: `PuzzleLayout`, `targetCenter`, `scatterPieces`, `gridOf`, `createTabs`, `Tabs`, `Hand`, `PinchReleaseReason`.
- Produces:
  - `interface Piece { id: number; col: number; row: number; tabs: Tabs; x: number; y: number; locked: boolean; heldBy: Hand | null; lockedAt: number | null }` — `x, y` 는 몸통 중심 px.
  - `type Phase = "ready" | "playing" | "done"`
  - `class PuzzleGame`
    - `constructor(mode: PuzzleMode, layout: PuzzleLayout, rng?: () => number)`
    - 읽기: `mode`, `layout`, `pieces: Piece[]`, `order: number[]`(아래→위 그리기 순서, 안 끼운 조각만), `phase`, `placed: number`, `startedAt`, `endedAt`
    - `elapsed(now: number): number`
    - `pieceAt(point: Vec2): Piece | null` — 안 끼운 조각 중 `order` 위에서부터, 몸통 사각형을 `grabMargin` 만큼 넓힌 범위에 점이 든 첫 조각. 없으면 중심이 `grabR` 안인 가장 가까운 조각. 다른 손이 든 조각은 건너뛰지 않고 **그 자리에서 멈춘다**(아래 조각을 대신 집지 않는다).
    - `grab(hand: Hand, point: Vec2, now: number): Piece | null` — 그 손이 빈손이고 `pieceAt` 이 다른 손에 없는 조각일 때만. 손과 조각 중심 사이 오프셋을 기억하고 조각을 `order` 맨 위로. 첫 집기에 시계 시작.
    - `move(hand: Hand, point: Vec2): void` — 오프셋을 유지해 따라가고, 중심을 `bounds` 안으로 자른다.
    - `release(hand: Hand, now: number, reason: PinchReleaseReason): "snap" | "drop" | null` — `released` 이고 조각 중심이 제자리에서 `snapR` 이하면 제자리로 옮겨 고정. 마지막 조각이면 끝.
    - `relayout(next: PuzzleLayout): void` — 끼운 조각은 새 제자리로, 나머지는 이전 `bounds` 에서 새 `bounds` 로 비율 변환. 든 조각의 오프셋도 같은 비율로.
    - `heldPiece(hand: Hand): Piece | null`
    - `result(): { mode: PuzzleMode; ms: number }`

- [ ] **Step 1: 실패하는 테스트 작성** (고정 레이아웃 하나를 손으로 만든다: 판 (400,200)-(800,500), puzzle9)

```ts
it("첫 집기에 시계가 시작되고 조각이 맨 위로 온다", ...);
it("겹친 조각은 맨 위 조각이 집힌다", ...);
it("제자리에서 snapR 안에서 놓으면 끼워지고 다시 집히지 않는다", ...);
it("snapR 바로 바깥에서 놓으면 그 자리에 남는다", ...);
it("lost 로 놓이면 제자리 위여도 끼우지 않는다", ...);                      // Review Focus 2
it("다른 손이 든 조각은 집지 못하고 그 아래 조각도 집지 않는다", ...);         // Review Focus 1
it("두 손이 서로 다른 조각을 동시에 들 수 있다", ...);
it("영역 밖으로 끌고 가면 조각 중심이 bounds 안에 멈춘다", ...);               // Review Focus 5
it("손과 조각 중심 사이 오프셋을 유지한 채 따라온다", ...);
it("마지막 조각을 끼우면 done 이고 result.ms 가 경과 시간이다", ...);
it("done 뒤의 grab·release 는 아무 일도 하지 않는다", ...);
it("relayout 하면 끼운 조각은 새 제자리, 나머지는 새 bounds 안에 있다", ...); // Review Focus 4
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/masterpiece-puzzle/game.test.ts` → FAIL.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋 제안** — `명화 퍼즐: 집기·끼우기·두 손·창 크기 변경 규칙`

---

### Task 7: 플레이 루프

**Files:**
- Create: `src/experiments/masterpiece-puzzle/loop.ts`, `loop.test.ts`

**Interfaces:**
- Consumes: `PuzzleGame`, `PinchTracker`, `GAME_PINCH` (`bean-transfer/loop.ts` 에서 import), `formatMs` (`bean-transfer/game.ts`), `HANDS`.
- Produces:
  - `PUZZLE_PINCH: PinchOptions = { ...GAME_PINCH }` — 출발점은 콩과 같다. 조정은 builder.
  - `interface HandInput { ratio: number | null; point: Vec2; visible: boolean }`
  - `interface PuzzleInput { Left: HandInput; Right: HandInput; detectCount: number }`
  - `type PuzzleEvent = "grab" | "snap" | "drop" | "finish"`
  - `interface PuzzleLoopState { trackers: Record<Hand, PinchTracker>; held: Record<Hand, boolean>; detectCount: number; finished: boolean }`, `createPuzzleLoopState(options?: PinchOptions): PuzzleLoopState`
  - `stepPuzzle(game: PuzzleGame, input: PuzzleInput, now: number, state: PuzzleLoopState, onEvent: (e: PuzzleEvent) => void): "done" | null` — 새 `detectCount` 에서만 손마다 판정. **끌어 잡기**: 그 손이 쥔 상태이고 빈손이면 매 인식 프레임 `game.grab` 재시도 (콩 `stepGame` 과 같음). 놓기 전이면 `game.release`. 든 조각은 매 프레임 `game.move`.
  - `hudText(game: PuzzleGame, now: number): { timer: string; count: string }` — `"00:12.37"`, `"7 / 16"`.
  - `type PuzzleHint = "loading" | "none" | "ready" | "playing"`, `hintFor(game, input, loaded: boolean): PuzzleHint` — 그림을 받는 중이면 `loading`, 두 손 모두 안 보이면 `none`.
  - `debugText(game, input, state): string` — 손마다 비율·쥠 상태와 가장 가까운 조각의 제자리 거리/`snapR`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("빈 곳에서 쥔 채 조각 위로 가면 그때 집힌다", ...);
it("조각을 든 손은 다른 조각 위를 지나가도 바꿔 잡지 않는다", ...);
it("같은 detectCount 로 두 번 불러도 판정은 한 번이다", ...);
it("왼손·오른손이 각자 조각을 집고 놓는다", ...);
it("마지막 끼우기에 snap 다음 finish 가 한 번 오고 done 을 돌려준다", ...);
it("hudText 는 경과 시간과 끼운 개수를 보여 준다", ...);
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/masterpiece-puzzle/loop.test.ts` → FAIL.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋 제안** — `명화 퍼즐: 손별 집게 판정과 끌어 잡기 플레이 루프`

---

### Task 8: 플레이 화면 (캔버스·고르기·HUD)

**Files:**
- Create: `src/experiments/masterpiece-puzzle/MasterpiecePuzzle.tsx`, `PuzzleCanvas.tsx`, `usePuzzleLoop.ts`, `PieceCountSelect.tsx`, `PlayHud.tsx`, `masterpiece-puzzle.module.css`

**Interfaces:**
- Consumes: Task 1~7 전부, `frame.pinches`, `frame.detectCount`, `frame.videoSize`, `config.activeZone`, `createSfx`, `isTypingTarget`, `shortcutKey`, `useStatus` (디버그 표시 여부).
- Produces:
  - `MasterpiecePuzzle` (default export) — 단계 `select → play → result`. 구조는 `BeanTransfer.tsx` 와 같다: 효과음 하나, `M` 음소거, `R` 조각 수 고르기로, `Round` 를 `key={mode-round}` 로 새로 마운트.
  - `PuzzleCanvas({ game, image, loop }: { game: PuzzleGame; image: HTMLImageElement; loop: PuzzleLoopState })` — 고정 위치 전체 화면 캔버스(`pointer-events: none`, devicePixelRatio 반영). 마운트·`relayout` 때 조각마다 `piecePath` → `toPath2D` 로 잘라 오프스크린 캔버스 비트맵을 굽는다(여백 `tabDepth`). 매 프레임: 판 테두리, 희미한 원본(불투명도 0.25 출발), 끼운 조각, `order` 순서의 조각, 든 조각(1.06배·그림자), 손마다 집기 고리(쥐면 닫힘).
  - `usePuzzleLoop(game, loop, refs, handlers)` — `useGameLoop` 과 같은 모양. `frame.pinches` 를 `PuzzleInput` 으로 옮겨 `stepPuzzle` 을 부르고 HUD 글자를 ref 로 고친다.
  - `PieceCountSelect({ onSelect }: { onSelect: (mode: PuzzleMode) => void })` — 카드 넷, 클릭 또는 `1`~`4` (`shortcutKey`).
- Round 의 흐름: `pickPainting(PAINTINGS, readLastPaintingId())` → `writeLastPaintingId` → `new Image()` 로 받고 `decode()` → 받은 뒤에 `PuzzleGame` 과 캔버스를 만들고 루프 시작. 받는 동안 안내 `"그림을 펼치는 중"`, 실패하면 `"그림을 불러오지 못했어요. R 키로 다시 골라 주세요"`. 창 `resize` 는 rAF 한 번으로 모아 `createPuzzleLayout` → `game.relayout` → 비트맵 다시 굽기.
- 안내 문구: `none` "손이 보이지 않아요", `ready` "집게손으로 조각을 집으면 시작해요".
- 효과음: grab→`sfx.grab()`, snap→`sfx.score(game.placed)`, drop→`sfx.drop()`, finish→`sfx.finish()`. 새 소리는 만들지 않는다.

- [ ] **Step 1: 읽기** — `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/public-folder.md`. 그리고 `BeanTransfer.tsx`, `useGameLoop.ts`, `PlayHud.tsx`, `ModeSelect.tsx` 를 본보기로 연다.
- [ ] **Step 2: 구현** — 위 Interfaces 대로. CSS 는 콩 옮기기 모듈의 구조(오버레이·카드·HUD)를 따라 새 모듈에 둔다.
- [ ] **Step 3: 검사** — `pnpm typecheck && pnpm lint && pnpm test` → 오류 없음, 전체 PASS.
- [ ] **Step 4: 화면 확인** — Task 10 에서 아카이브에 연결한 뒤 함께 확인한다. 이 Task 만 따로 볼 때는 `ExperimentView.tsx` 에 임시로 연결해도 된다(Task 10 에서 정식으로 남긴다).
- [ ] **Step 5: 커밋 제안** — `명화 퍼즐: 조각 수 고르기·캔버스 장면·HUD`

---

### Task 9: 완성 연출과 결과·랭킹

**Files:**
- Create: `src/experiments/masterpiece-puzzle/Result.tsx`, `rank.ts`, `rank.test.ts`
- Modify: `PuzzleCanvas.tsx` (완성 연출), `MasterpiecePuzzle.tsx` (결과 연결), `masterpiece-puzzle.module.css`

**Interfaces:**
- Consumes: `submitResult`, `readNick`, `writeNick`, `FailReason` (`src/lib/rank/client.ts`), `validateSubmission`, `describeScore`, `LIMITS.puzzle`, `PUZZLE_PIECES`, `MODE_LABEL`, `Painting`, `PAINTING_CREDIT`.
- Produces (`rank.ts`, 순수):
  - `toPuzzleBody(nick: string, ms: number): { nick: string; ms: number }` — ms 반올림.
  - `isPuzzleRankable(mode: PuzzleMode, ms: number): boolean`
  - `describePuzzleFailure(mode: PuzzleMode, reason: FailReason): { message: string; retry: boolean }` — 연결 실패 `"랭킹 서버에 연결할 수 없어요"`(재시도 있음), invalid `"이 기록은 랭킹에 올릴 수 없어요 (<조각 수>초~60분 안의 기록만)"`(재시도 없음).
- Produces (`Result.tsx`): `Result({ mode, ms, painting, onRetry, onChangeMode })` — 작품명(크게)·화가·연도, 원제 작게, 기록 `describeScore(mode, ms)`, `MODE_LABEL[mode]`, 출처 한 줄 `PAINTING_CREDIT`(공용 페이지 링크). 아래는 콩 `Result.tsx` 와 같은 닉네임 입력 → 상위 10·내 등수 흐름. 버튼 "다시 하기"(같은 조각 수, 새 그림), "`R` 조각 수 바꾸기".
- 완성 연출: 마지막 조각이 끼워지면 희미한 원본 대신 원본을 또렷하게 그리고 0.8초쯤 밝게 한 번 빛낸 뒤 결과 패널을 띄운다. 패널은 판을 다 가리지 않게 둔다(위치는 builder).

- [ ] **Step 1: 실패하는 테스트 작성** (`rank.test.ts`)

```ts
it("조각 수 × 1초보다 짧으면 랭킹에 올리지 않는다", () => {
  expect(isPuzzleRankable("puzzle16", 15_999)).toBe(false);
  expect(isPuzzleRankable("puzzle16", 16_000)).toBe(true);
  expect(isPuzzleRankable("puzzle9", 3_600_001)).toBe(false);
});
it("invalid 안내는 조각 수에 맞는 범위를 말하고 재시도가 없다", () => {
  expect(describePuzzleFailure("puzzle25", "invalid")).toEqual({ message: "이 기록은 랭킹에 올릴 수 없어요 (25초~60분 안의 기록만)", retry: false });
});
it("toPuzzleBody 는 ms 를 정수로 반올림한다", () => expect(toPuzzleBody("a", 12_345.6)).toEqual({ nick: "a", ms: 12_346 }));
```

- [ ] **Step 2: 실패 확인** — `pnpm vitest run src/experiments/masterpiece-puzzle/rank.test.ts` → FAIL.
- [ ] **Step 3: 구현** — `rank.ts`, `Result.tsx`, 완성 연출.
- [ ] **Step 4: 통과 확인** — `pnpm typecheck && pnpm lint && pnpm test` → 전체 PASS.
- [ ] **Step 5: 커밋 제안** — `명화 퍼즐: 완성 연출과 작품 정보·결과·랭킹 화면`

---

### Task 10: 아카이브 연결과 전체 확인

**Files:**
- Modify: `src/lib/archive/experiments.ts` (새 항목), `src/components/lab/ExperimentView.tsx` (한 줄)

**Interfaces:**
- Consumes: `MasterpiecePuzzle` default export.

- [ ] **Step 1: 항목 추가** — 고치기 직전에 파일을 다시 읽고, 그때의 마지막 번호 다음 번호를 `no` 로 쓴다. 나머지 값은 설계 문서 "아카이브 항목" 블록 그대로. `ExperimentView.tsx` 에 `"masterpiece-puzzle": dynamic(() => import("@/experiments/masterpiece-puzzle/MasterpiecePuzzle"), { ssr: false })`.
- [ ] **Step 2: 검사** — `pnpm typecheck && pnpm lint && pnpm test` → 오류 없음, 전체 PASS.
- [ ] **Step 3: 화면 확인** — `pnpm dev` 를 띄우고 `/lab/masterpiece-puzzle` 이 오류 없이 열리는지, 카메라를 켠 뒤 조각 수 카드가 보이는지, 고르면 그림이 받아지고 조각이 판 양옆에 흩어지는지, 창 크기를 바꿔도 판과 조각이 영역 안에 남는지 본다. 개발자 도구 네트워크 탭에서 그림 파일을 막고 다시 고르면 실패 안내가 뜨는지 본다. 카메라·손 동작은 builder 가 확인할 수 없으므로 사용자에게 아래를 부탁한다: 9조각 한 판 완성, 두 손으로 조각 하나씩 들기, 36조각에서 조각 집기가 어렵지 않은지, 완성 후 작품 정보와 랭킹 올리기.
- [ ] **Step 4: 커밋 제안** — `명화 퍼즐: 아카이브에 등록하고 실험 화면 연결`
