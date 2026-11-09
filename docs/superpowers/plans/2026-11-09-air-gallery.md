# 허공 미술관 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 손 집게로 끌고, 두 손으로 확대하고, 짧게 집어 여는 명화 20점 갤러리 실험(`air-gallery`)을 만든다.

**Architecture:** 화면의 rAF 가 `frame.detectCount` 가 바뀔 때만 `frame.hands` 를 읽어 순수 TS 세 단계를 돌린다: 손 읽기(`hands.ts`, 자리 배정·필터) → 제스처 인식(`gestures.ts`, 집게·얼리기·끌기·줌·탭 → 조작 목록) → 보기 상태(`view.ts`, 이동·배율·고무줄·관성). 격자는 transform 하나로 움직이는 DOM 벽, 단독 보기는 원본 이미지에서 보이는 부분만 그리는 캔버스다. 이미지는 Python 스크립트로 받아 `public/gallery/` 에 넣는다.

**Tech Stack:** Next.js 16 (client component, `dynamic` ssr false), React 19, TypeScript, CSS Modules, vitest, Python 3 + Pillow (받아 오기 스크립트).

**Spec:** `docs/superpowers/specs/2026-11-09-air-gallery-design.md`

## Global Constraints

- 공용 파일(`config.ts`, `two-pen.ts`, `ExperimentView.tsx`, `experiments.ts`)은 덧붙이기만 한다. 남의 줄을 옮기거나 지우지 않는다. 파이프라인·`frame.ts`·`two-hand.ts` 는 고치지 않는다.
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다. rAF 에서 DOM·캔버스에 직접 쓴다.
- 판정 로직은 React·DOM 을 모르는 순수 TS + vitest.
- 집게 시작값: 닫힘 0.35 / 열림 0.55 / 잡기 2프레임 / 놓기 3프레임 / 유지 800ms.
- 탭 시작값: `tapMaxMs` 350, 이동 허용치 손바닥 크기의 0.25배. 탭 위치 = 접촉 시작 지점.
- 단독 보기 `closeBelow` 0.85, 최대 배율 = 원본 1px 이 2 CSS px 을 덮는 배율. 격자 최대 = 기본 배율의 3배.
- 이미지는 소장 미술관이 CC0·퍼블릭 도메인으로 표시한 것만. 스크립트가 다시 확인하고 아니면 멈춘다.
- 실행 중 외부 요청 없음. 커밋·스테이징은 사용자가 따로 시킬 때만 (각 태스크의 커밋 단계는 "커밋 메시지 제안"으로 대신한다).
- 화면 문구는 한국어. 기록 문구는 설계 5.5 그대로.

## Review Focus

- **창 크기 변경**: 격자·단독 보기 중 창을 줄이거나 키우면 내용이 튀지 않고 경계 안으로 다시 맞춰져야 한다 → Task 4 `resize keeps content center` 테스트.
- **느린 카메라(12fps)**: 놓기 직전 속도 표본이 하나뿐이면 관성이 터무니없이 커지지 않아야 한다 → Task 3 `single velocity sample gives no fling` 테스트.
- **같은 손 둘(duplicate)**: 두 손이 모두 "Right" 로 잡히면 점수 높은 손만 쓰고 줌이 시작되지 않아야 한다 → Task 2 `duplicate keeps higher score` 테스트.
- **전환 중 남은 집게**: 탭으로 열거나 Esc 로 닫는 순간 손이 아직 집고 있어도, 새 화면에서 저절로 끌기가 시작되면 안 된다 → Task 3 `reset requires a fresh grab` 테스트.
- **관성이 끝에 부딪힘**: 빠르게 던져 벽 끝을 넘으면 크게 넘지 않고 끝으로 돌아와 멈춰야 한다 → Task 4 `fling into edge settles at bound` 테스트.

---

### Task 1: 공용 덧붙이기 (자리 배정 export, 갤러리 설정)

**Files:**
- Modify: `src/lib/gesture/two-pen.ts` (`assignSlots` 선언부만)
- Modify: `src/lib/config.ts` (끝에 `gallery` 블록)

**Interfaces:**
- Produces: `export function assignSlots<T extends { handedness: Hand; score: number }>(hands: readonly T[], soloSlot: Hand | null): { picked: Record<Hand, T | null>; duplicate: boolean }` — 본문은 그대로, 타입만 제네릭.
- Produces: `config.gallery`:
  ```ts
  gallery: {
    pinch: { close: 0.35, open: 0.55, frames: 2, releaseFrames: 3, graceMs: 800 } satisfies PinchOptions,
    filter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,
    tapMaxMs: 350, tapSlop: 0.25, panGain: 1, zoomGain: 1,
    frictionMs: 325,        // 관성 속도의 지수 감속 시간 상수
    velocityWindowMs: 100, minFlingSpeed: 60, movingSpeed: 40, // px/s
    minZoomDistPx: 80, closeBelow: 0.85, gridMaxZoom: 3, maxCssPerImagePx: 2,
  },
  ```

- [ ] **Step 1:** `two-pen.ts` 의 `assignSlots` 앞에 `export` 를 붙이고 제네릭으로 바꾼다. `TwoPenTracker` 호출부는 그대로 컴파일돼야 한다.
- [ ] **Step 2:** `config.ts` 마지막 항목 뒤에 `gallery` 블록을 덧붙인다.
- [ ] **Step 3:** Run `pnpm vitest run src/lib/gesture/two-pen.test.ts && pnpm typecheck` → PASS.
- [ ] **Step 4:** 커밋 메시지 제안만: `허공 미술관: 손 자리 배정 공개, 갤러리 시작값`.

### Task 2: 손 읽기 (`hands.ts`)

**Files:**
- Create: `src/experiments/air-gallery/hands.ts`, `src/experiments/air-gallery/hands.test.ts`

**Interfaces:**
- Consumes: `assignSlots` (Task 1), `pinchRatio2D`, `LM`, `videoToScreen`, `OneEuroFilter2D`, `HandSample` (`@/lib/frame`), `HANDS`, `Hand`.
- Produces:
  ```ts
  export interface HandReading { visible: boolean; ratio: number | null; point: Vec2; palmPx: number }
  export type HandReadings = Record<Hand, HandReading>;
  export class GalleryHands {
    constructor(filter: OneEuroParams);
    setFilter(filter: OneEuroParams): void;
    update(hands: readonly HandSample[], video: Size, viewport: Size, tMs: number): HandReadings;
    reset(): void;
  }
  ```
  `point` = 엄지 끝·검지 끝 중점을 `videoToScreen`(거울)으로 바꾼 뒤 손별 필터. 손이 사라지면 마지막 값 유지, 필터 reset. `palmPx` = 화면 픽셀로 잰 max(손목~중지 MCP, 검지 MCP~새끼 MCP), 사라지면 마지막 값. `ratio` = `pinchRatio2D`.

- [ ] **Step 1: 실패하는 테스트** (`test-hands.ts` 에 손 랜드마크 도우미가 있으면 쓰고, 없으면 21점 배열을 만드는 작은 도우미를 테스트 안에 둔다)
  - `maps pinch midpoint mirrored to screen px`: 영상 1280×720, 뷰포트 1280×720, 엄지 (0.4,0.5)·검지 (0.4,0.5) → point.x ≈ 768, y ≈ 360 (첫 프레임은 필터 통과값 = 입력).
  - `palmPx is the longer palm span in screen px`.
  - `one hand keeps its slot when label flips`: 1프레임 Right 로 보인 손이 다음 프레임 Left 라벨로 와도 `readings.Right.visible === true`, `Left.visible === false`.
  - `two hands follow labels`.
  - `duplicate keeps higher score`: 두 손 모두 Right, 점수 0.6/0.9 → Right 는 0.9 손 위치, Left 는 안 보임.
  - `missing hand keeps last point and null ratio`.
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/air-gallery/hands.test.ts` → FAIL (모듈 없음).
- [ ] **Step 3:** `GalleryHands` 구현. `soloSlot` 갱신 규칙은 `TwoPenTracker.update` 와 같다 (보인 자리가 하나면 그 자리, 아니면 null).
- [ ] **Step 4:** 같은 명령 → PASS.
- [ ] **Step 5:** 커밋 메시지 제안: `허공 미술관: 손별 집게 지점·손바닥 크기 읽기`.

### Task 3: 제스처 인식 (`gestures.ts`)

**Files:**
- Create: `src/experiments/air-gallery/gestures.ts`, `src/experiments/air-gallery/gestures.test.ts`

**Interfaces:**
- Consumes: `HandReadings` (Task 2), `PinchTracker`·`PinchOptions`.
- Produces:
  ```ts
  export interface GestureSettings { pinch: PinchOptions; tapMaxMs: number; tapSlop: number; panGain: number; zoomGain: number;
    velocityWindowMs: number; minFlingSpeed: number; minZoomDistPx: number }
  export type GestureOp =
    | { kind: "stop" }                                   // 첫 접촉: 관성 멈춤
    | { kind: "pan"; dx: number; dy: number }
    | { kind: "zoomStart"; mid: Vec2 }                   // 보기가 지금 위치·배율을 줌 기준으로 저장
    | { kind: "zoom"; factor: number; mid0: Vec2; mid: Vec2 } // factor = (d/d0)^zoomGain, 기준 대비
    | { kind: "release"; velocity: Vec2 | null }         // 모든 접촉이 끝남. null 이면 관성 없음
    | { kind: "tap"; point: Vec2 };
  export type TapJudgment =
    | { ok: true; ms: number; move: number }
    | { ok: false; reason: "long"; ms: number } | { ok: false; reason: "move"; move: number }
    | { ok: false; reason: "twoHands" | "lost" | "fling" };
  export type CursorState = "hidden" | "open" | "held" | "grace";
  export interface GestureOutput { ops: GestureOp[]; judgment: TapJudgment | null;
    cursors: Record<Hand, { state: CursorState; point: Vec2; ratio: number | null }>; mode: "idle" | "press" | "drag" | "zoom" }
  export class GalleryGestures {
    constructor(settings: GestureSettings);
    setSettings(settings: GestureSettings): void;   // PinchTracker 를 새 값으로 다시 만든다
    update(readings: HandReadings, tMs: number, viewMoving: boolean): GestureOutput;
    reset(): void;
  }
  export function formatJudgment(j: TapJudgment): string;
  ```
- 규칙 (설계 5.2~5.5):
  - **얼리기**: held 인 손의 비율이 `close` 초과면 접촉 지점을 마지막 값에 고정. 다시 `close` 이하가 되면 `offset = frozen - raw` 를 잡아 `raw + offset` 으로 이어 간다. 손이 안 보이는(유예) 동안도 고정이며 커서 상태는 `grace`.
  - **live 접촉** = held 이고 보이는 손. 줌은 live 접촉이 둘일 때만 시작·진행한다. 줌 중 하나가 유예로 가면 조작을 내지 않는다(배율 멈춤). 둘 다 다시 live 가 되면 `zoomStart` 로 기준을 다시 잡는다.
  - **첫 잡기**: `stop` 을 내고 press 시작 (시작점·시각·시작 손바닥 크기 저장, `viewMoving` 이면 fling 표시).
  - **press → drag**: 시작점에서 `tapSlop × palmPx` 를 넘는 순간. 이후 pan 기준 = 시작점 + 방향 × 허용치 (튀지 않음). pan 은 (지금 − 지난 지점) × `panGain`.
  - **한 손 → 두 손**: `zoomStart(mid)`, `d0 = max(거리, minZoomDistPx)`. 이 접촉 묶음은 twoHands 표시.
  - **두 손 → 한 손**: 남은 live 손으로 drag 기준을 다시 잡고(허용치 없이) 속도 표본을 비운다.
  - **속도**: drag 중, 얼지 않은 프레임의 지점만 표본으로 남긴다. 마지막 `velocityWindowMs` 안의 첫·끝 표본으로 계산. 표본이 둘 미만이거나 속도 < `minFlingSpeed` 면 null.
  - **모든 접촉 끝**: `release` (마지막 끝이 `lost` 거나 줌으로 끝났으면 velocity null). 판정 순서: twoHands → lost → fling → long(`ms > tapMaxMs`) → move(`maxMove / palmPx > tapSlop`) → ok. ok 면 `tap(시작점)`.
  - `formatJudgment`: `탭 · 210ms · 0.08` / `탭 아님 · 길다 520ms` / `탭 아님 · 움직임 0.41` / `탭 아님 · 두 손` / `탭 아님 · 놓침` / `탭 아님 · 관성 멈춤` (이동은 소수 둘째 자리).

- [ ] **Step 1: 실패하는 테스트.** 도우미 `step(g, {L?, R?}, t)` 로 손 비율·지점을 넣는다 (프레임 간격 33ms, 손바닥 100px).
  - `no pan without pinch`: 편 손이 움직여도 ops 에 pan 없음.
  - `slop then pan without jump`: 잡고 20px 이동 → pan 없음. 40px 까지 → 첫 pan 의 dx = 40 − 25 = 15, 이후 프레임은 이동량 그대로.
  - `freeze ignores release movement`: drag 중 비율이 0.45(닫힘 초과·열림 미만)로 오른 뒤 지점이 50px 움직여도 pan 없음, 다시 0.2 로 내리면 그 프레임 pan 0.
  - `fling velocity from last 100ms`: 프레임마다 +10px → release velocity.x ≈ 303 px/s (±5%).
  - `single velocity sample gives no fling`: 잡자마자 한 프레임 크게 움직이고 놓기 → velocity null.
  - `lost ends without fling`: 손을 사라지게 해 800ms 뒤 → release velocity null, judgment `lost`.
  - `zoom factor and anchor`: 두 손 거리 200 → 400 → `zoom.factor === 2`, `mid0` 은 시작 가운데 지점.
  - `zoom does not start with a hand in grace`: 왼손 drag 중 오른손이 유예(held, 안 보임) 상태 → zoomStart 없음.
  - `two to one rebaselines without jump`: 줌 중 한 손 놓기 → 다음 프레임 남은 손 이동만큼만 pan.
  - `tap ok`: 200ms·5px → judgment ok, `tap` 지점 = 시작점. `formatJudgment` 문자열 확인.
  - `tap long`, `tap move`, `tap after zoom is twoHands`, `fling stop is not a tap` (`viewMoving=true` 로 잡기).
  - `reset requires a fresh grab`: held 인 채 `reset()` → 다음 프레임 pan 없음, `frames`(2) 프레임 뒤에야 `stop`.
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/air-gallery/gestures.test.ts` → FAIL.
- [ ] **Step 3:** `GalleryGestures` 구현.
- [ ] **Step 4:** 같은 명령 → PASS.
- [ ] **Step 5:** 커밋 메시지 제안: `허공 미술관: 집게 끌기·두 손 줌·탭 인식`.

### Task 4: 보기 상태 (`view.ts`)

**Files:**
- Create: `src/experiments/air-gallery/view.ts`, `src/experiments/air-gallery/view.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Rect { x: number; y: number; width: number; height: number }
  export interface ViewOptions {
    content: Size;          // 내용 크기 (격자: 벽 CSS px, 단독: 원본 이미지 px)
    bounds: Rect;           // 내용이 클 때 끝을 맞추는 영역 (뷰포트)
    fit: Rect;              // 내용이 작을 때 가운데 두는 영역 (격자: 뷰포트, 단독: 왼쪽 64%)
    minScale: number; maxScale: number;
    softMin: boolean;       // true 면 minScale 아래로 저항 없이 내려감 (단독 보기 닫기용, 하한 minScale×0.3)
    frictionMs: number;
  }
  export class PanZoomView {
    constructor(opts: ViewOptions, initial: { scale: number; center?: Vec2 });
    readonly x: number; readonly y: number; readonly scale: number;  // 화면 = 내용 × scale + (x, y)
    setLayout(bounds: Rect, fit: Rect, minScale: number, maxScale: number): void; // 화면 가운데 내용점 유지
    apply(op: GestureOp): void;  // stop · pan · zoomStart · zoom · release (tap 은 무시)
    step(dtMs: number): void;    // 관성·되돌아오기 진행
    readonly moving: boolean;    // 관성 또는 되돌아오는 중
    speed(): number;             // px/s, 관성 중 속도
    toContent(p: Vec2): Vec2;
  }
  export function fitScale(content: Size, fit: Rect): number;
  ```
  고무줄 곡선: 넘은 양 `o`, 영역 크기 `L` 에 대해 표시 넘침 = `L × (1 − 1 / (o × 0.55 / L + 1))`. 배율도 같은 식을 로그 배율에 적용. 놓으면 경계로 지수 접근 (시간 상수 약 120ms).

- [ ] **Step 1: 실패하는 테스트**
  - `pan inside bounds moves exactly`.
  - `pan past edge resists and springs back`: 경계를 100px 넘게 끌면 실제 넘침 < 100, `release(null)` 후 `step` 반복 → 경계에 ±0.5px, `moving` false.
  - `zoom keeps anchor under midpoint`: `zoomStart(m0)` 후 `zoom(factor 2, m0, m)` → `toContent(m)` 가 시작 때 `toContent(m0)` 과 같음 (±0.01).
  - `scale past max resists and returns`.
  - `soft min lets scale go below 1`: softMin true, factor 0.5 → scale ≈ minScale × 0.5.
  - `fling decays and stops`; `stop halts fling`.
  - `fling into edge settles at bound`: 경계 근처에서 큰 속도로 release → 넘침 최대가 화면 폭의 0.15 이하, 결국 경계에서 멈춤.
  - `small content centers in fit`.
  - `resize keeps content center`: `setLayout` 전후로 bounds 가운데의 내용점이 같음 (경계 안일 때).
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/air-gallery/view.test.ts` → FAIL.
- [ ] **Step 3:** 구현. 내부에 고무줄 전 "원시" 위치·배율을 두고 표시값은 그것에서 계산한다. 관성 속도는 `v × exp(−dt/frictionMs)`, 20px/s 아래면 멈춤.
- [ ] **Step 4:** 같은 명령 → PASS.
- [ ] **Step 5:** 커밋 메시지 제안: `허공 미술관: 이동·확대·고무줄·관성 보기 상태`.

### Task 5: 벽돌 배치와 조절값 저장 (`masonry.ts`, `settings.ts`)

**Files:**
- Create: `src/experiments/air-gallery/masonry.ts`, `masonry.test.ts`, `settings.ts`, `settings.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function layoutMasonry(items: readonly Size[], o: { columns: number; columnWidth: number; gap: number }): { rects: Rect[]; size: Size };
  export function itemAt(rects: readonly Rect[], p: Vec2): number; // 없으면 -1
  export interface GallerySettings extends GestureSettings { frictionMs: number; filter: OneEuroParams }
  export const DEFAULT_SETTINGS: GallerySettings;   // config.gallery 에서
  export const SETTINGS_KEY = "gesture-lab:air-gallery:settings";
  export function loadSettings(storage: Pick<Storage, "getItem"> | null): GallerySettings;
  export function saveSettings(storage: Pick<Storage, "setItem"> | null, s: GallerySettings): void;
  ```
  배치: 순서대로 가장 낮은 기둥(같으면 왼쪽)에 놓는다. 저장값은 유한한 숫자 필드만 받아들이고 나머지는 기본값. 읽기·쓰기 모두 try/catch.

- [ ] **Step 1: 실패하는 테스트**
  - masonry: `same input same layout`, `keeps aspect ratio`, `columns stay balanced` (최고·최저 기둥 차 ≤ 가장 긴 그림 높이), `itemAt finds item and gap is -1`.
  - settings: `defaults when storage empty`, `defaults when json broken`, `keeps valid numbers and drops junk` (`{"tapMaxMs":500,"panGain":"x"}` → 500, 기본 panGain), `getItem throws → defaults`, `save writes json`.
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/air-gallery/masonry.test.ts src/experiments/air-gallery/settings.test.ts` → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 같은 명령 → PASS.
- [ ] **Step 5:** 커밋 메시지 제안: `허공 미술관: 벽돌 배치, 감도 저장`.

### Task 6: 작품 이미지와 목록

**Files:**
- Create: `scripts/fetch-gallery.py`, `public/gallery/*.jpg`, `src/experiments/air-gallery/artworks.data.json`, `src/experiments/air-gallery/artworks.ko.ts`, `src/experiments/air-gallery/artworks.ts`, `src/experiments/air-gallery/artworks.test.ts`

**Interfaces:**
- 식별자: 메트로폴리탄 `met-<objectID>`, 클리블랜드 `cma-<id>` (설계 7절 표의 20점).
- `artworks.data.json`: `[{ id, source: "met"|"cma", objectId, accession?, title, artist, date, medium, dimensions, museum, credit, pageUrl, license: "CC0", width, height, thumbWidth, thumbHeight }]` (width·height = `public/gallery/<id>.jpg` 픽셀).
- `artworks.ko.ts`: `export const KO: Record<string, { title: string; artist: string; description: string }>`.
- `artworks.ts`: `export interface Artwork` (data + ko 필드 + `thumb: "/gallery/<id>-s.jpg"`, `full: "/gallery/<id>.jpg"`), `export const ARTWORKS: readonly Artwork[]` (작가가 이웃하지 않게 섞은 순서). 출처 문구: 메트로폴리탄 `메트로폴리탄 미술관 · CC0`, 클리블랜드 `클리블랜드 미술관 · CC0`.
- 스크립트 (`python3 scripts/fetch-gallery.py`): Met `v1/objects/{id}` 재시도·User-Agent, `isPublicDomain` 확인. CMA `api/artworks/{id}` 의 `share_license_status == "CC0"` 확인, `images.full`(TIFF). 아니면 오류로 끝낸다. 작은 이미지 긴 변 640px, 원본은 긴 변 5000px 초과 시만 줄임, 둘 다 프로그레시브 JPEG 품질 82. 이미 있으면 건너뛴다.

- [ ] **Step 1: 실패하는 테스트** `artworks.test.ts`: `has 20 artworks with unique ids`, `every artwork has korean title and description`, `every image file exists with recorded size` (`fs` 로 `public/gallery` 파일 존재, 원본 긴 변 ≥ 2000), `no artist appears twice in a row`.
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/air-gallery/artworks.test.ts` → FAIL.
- [ ] **Step 3:** 스크립트를 쓰고 돌린다. 설명문을 출처(미술관 API·페이지·위키백과)를 바탕으로 새로 쓴다.
- [ ] **Step 4:** 같은 명령 → PASS. `du -sh public/gallery` 가 약 60MB 안팎.
- [ ] **Step 5:** 커밋 메시지 제안: `허공 미술관: 퍼블릭 도메인 명화 20점 이미지와 설명`.

### Task 7: 화면 (`AirGallery.tsx` 외)

**Files:**
- Create: `src/experiments/air-gallery/AirGallery.tsx`, `Wall.tsx`, `SingleView.tsx`, `TuningPanel.tsx`, `air-gallery.module.css`

**Interfaces:**
- Consumes: Task 2~6 전부, `frame`, `useStatus` (`showVideo`), `shortcutKey`·`isTypingTarget`.
- Produces: `export default function AirGallery(): JSX.Element`.
- 구성 (설계 6절):
  - 루트 고정 전체 화면. 바탕 불투명 `--ink`, `showVideo` 면 반투명.
  - rAF: `detectCount` 가 바뀌면 hands → gestures → 현재 보기(격자 또는 단독)의 `apply`. 매 rAF 마다 `view.step(dt)` 후 DOM/캔버스에 쓴다. `viewMoving` 은 `view.speed() > movingSpeed`.
  - 격자: 6기둥, 기둥 너비 = 뷰포트 폭 × 1.25 / 6, 틈 8px. 시작 배율 1, 벽 가운데를 화면 가운데. min = 벽 전체가 보이는 배율, max = 3. 커서 아래 그림 강조(접촉 중엔 고정). 탭 → `itemAt` → 단독 보기 열기.
  - 단독 보기: 캔버스 전체 화면(devicePixelRatio 반영). 보이는 부분만 `drawImage(img, sx,sy,sw,sh, dx,dy,dw,dh)`, `imageSmoothingQuality = "high"`. 열 때 작은 이미지 → 원본 `decode()` 후 교체, 닫으면 원본 참조 해제. fit = 왼쪽 64% (여백 5%), min = fit 배율, max = max(fit, 2) (`maxCssPerImagePx`). `softMin`. 모든 접촉이 끝난 `release` 때 배율/ fit < 0.85 면 닫기, 그 밖은 보기 상태가 되돌린다. Esc 도 닫기. 1 미만이면 바탕 불투명도를 배율에 맞춰 낮춘다.
  - 열기·닫기 300ms: 칸 자리 ↔ 맞춤 자리 사이를 보간한다. 전환 중에는 제스처 조작을 버리고 끝나면 `gestures.reset()`.
  - 정보 패널: 오른쪽 36%, 설계 6.3 순서. 접촉·관성 중 불투명도 0.2, 멈춘 뒤 1초 후 1.
  - 커서: 손마다 고리(open)·채운 점(held)·점선 고리(grace). 줌 중 두 커서 사이 선. 상태 줄과 최근 판정 3줄.
  - `T`: 조절판 토글 (pointer-events auto). 항목은 설계 5.7 표. 손별 비율 막대와 닫힘·열림 눈금. 바꾸면 즉시 `setSettings`·`saveSettings`. "기본값으로", "값 복사"(클립보드 JSON).
- [ ] **Step 1:** 컴포넌트를 쓴다. `<img>` 를 쓰는 곳은 원본 픽셀이 필요해서 `next/image` 대신 쓴다는 주석과 함께 `@next/next/no-img-element` 를 그 줄에서만 끈다.
- [ ] **Step 2:** Run `pnpm typecheck && pnpm lint` → 오류 없음.
- [ ] **Step 3:** 커밋 메시지 제안: `허공 미술관: 벽돌 격자·단독 보기·조절판 화면`.

### Task 8: 아카이브 연결과 전체 확인

**Files:**
- Modify: `src/lib/archive/experiments.ts` (배열 끝에 항목), `src/components/lab/ExperimentView.tsx` (`VIEWS` 끝에 한 줄)

- [ ] **Step 1:** 번호를 정한다: `experiments.ts` 에 없고 다른 설계서가 잡아 두지 않은 가장 작은 번호 (작성 시점 009·010 명화 퍼즐 예정, 012 핑거 블레이드 → 013). 설계 8절 항목을 덧붙인다.
- [ ] **Step 2:** `VIEWS` 에 `"air-gallery": dynamic(() => import("@/experiments/air-gallery/AirGallery"), { ssr: false }),`.
- [ ] **Step 3:** Run `pnpm test && pnpm typecheck && pnpm lint && pnpm build` → 모두 통과 (다른 실험의 테스트 포함).
- [ ] **Step 4:** `pnpm dev` 로 띄워 `/lab/air-gallery` 를 열고 설계 9절 "손으로 확인할 것"을 사용자에게 넘긴다.
- [ ] **Step 5:** 커밋 메시지 제안: `허공 미술관(013): 손으로 명화 20점을 끌고 확대하는 갤러리`.
