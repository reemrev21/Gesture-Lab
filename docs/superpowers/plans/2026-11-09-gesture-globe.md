# 손짓 지구본 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 편 손으로 돌리고, 엄지·검지로 확대하고, 검지로 나라를 찍어 정보 카드를 보는 위성사진 지구본 실험(`gesture-globe`)을 만든다.

**Architecture:** R3F `useFrame` 안에서 `frame.detectCount` 가 바뀐 프레임에만 `frame.hands` 를 읽어 순수 TS 단계를 돌린다. 단계는 손 읽기(`hand.ts`, 한 손 고르기·필터·손 모양) → 조작(`controls.ts`, 손 모양별 돌리기·핀치·찍기 → 이벤트) → 보기 상태(`orbit.ts`, 회전·배율·관성·되돌리기·날아가기) 순이다. 화면 좌표 ↔ 위경도 계산(`geo.ts`)과 나라 찾기(`borders.ts`·`pick.ts`)도 three 를 모르는 순수 함수로 두고, 렌더러와 판정이 같은 함수를 쓴다. 국경·위성 이미지는 Python 스크립트로 받아 `public/globe/` 에 넣고, 나라 정보는 `countries.ts` 한 파일에 손으로 쓴다.

**Tech Stack:** Next.js 16 (client component, `dynamic` ssr false), React 19, `@react-three/fiber` 9 + `three` 0.187, TypeScript, CSS Modules, vitest, Python 3 + Pillow (데이터 받기 스크립트).

**Spec:** `docs/superpowers/specs/2026-11-09-gesture-globe-design.md`

## Global Constraints

- 코드를 쓰기 전에 `node_modules/next/dist/docs/` 에서 client component·`next/dynamic` 관련 문서를 읽는다 (`AGENTS.md`).
- 공용 파일(`src/lib/config.ts`, `src/lib/archive/experiments.ts`, `src/components/lab/ExperimentView.tsx`, `README.md`)은 **덧붙이기만** 한다. `src/lib/gesture/*`, `frame.ts`, `pipeline.ts` 는 고치지 않는다.
- `src/lib/gesture/open-palm.ts` 는 006 의 미커밋 파일이다. 복제하지 않고 import 한다.
- 새 npm 의존성 없음. 필요해 보이면 멈추고 사용자에게 묻는다.
- 매 프레임 값은 React state 에 넣지 않는다. React state 는 `selected`(나라 코드), `guideHidden`, `textureState` 만.
- 각도 단위: 데이터(`countries.ts`, `borders.json`)는 **도**, `GlobeView`·`geo.ts` 내부는 **라디안**. 바꾸는 곳은 `geo.ts` 의 `deg`/`rad` 두 함수뿐이다.
- 나라 코드는 Natural Earth 의 `ADM0_A3` 를 쓴다. 대부분 ISO alpha-3 와 같다. 다른 곳은 코소보 `KOS`, 팔레스타인 `PSX` 정도다. 설계 6.3 의 "ISO 3166-1 alpha-3"는 이 코드로 대신한다.
- 화면 문구는 한국어다. 카드 아래 두 줄은 설계 5.5 그대로다: `인구: 2024년 추정치` / `정보는 직접 정리한 것이라 틀린 내용이 있을 수 있어요.`
- 커밋·스테이징은 사용자가 따로 시킬 때만 한다. 각 태스크의 커밋 단계는 **커밋 메시지 제안**으로 대신한다.
- 모든 판정 수치는 `config.globe` 아래에 둔다 (Task 1).

## Review Focus

- **느린 카메라(12fps)**: 놓기 직전 속도 표본이 하나뿐이거나 0.04초보다 짧으면 관성이 없어야 한다. → Task 3 `single sample gives no fling`
- **쓰던 손이 사라지고 다른 손만 남음**: 돌리기는 `lost` 로 끝나고, 다음 프레임에 새 손으로 시작할 때 지구본이 튀지 않아야 한다. → Task 2 `switches to the other hand after the kept one leaves`, Task 7 `hand switch does not jump`
- **창 크기를 바꿈**: 카드가 떠 있는 중에도 커서 아래 나라가 바뀐 뷰포트 기준으로 맞아야 한다. → Task 6 `picker follows viewport size`
- **GPU 텍스처 한계가 8192 보다 작음**: 4k 이미지로 내려가야 한다. → Task 8 `textureFor falls back to 4k`
- **날아가는 중이나 관성 중에 R**: 모든 움직임이 멈추고 처음 시점이 되어야 한다. → Task 3 `reset clears fly and inertia`

---

### Task 1: 설정값과 손 모양 판정 (`shape.ts`)

**Files:**
- Modify: `src/lib/config.ts` (끝에 `globe` 블록 덧붙임)
- Create: `src/experiments/gesture-globe/shape.ts`
- Test: `src/experiments/gesture-globe/shape.test.ts`

**Interfaces:**
- Consumes: `OpenPalmDetector`, `OpenPalmOptions` (`@/lib/gesture/open-palm`), `PointDetector`, `PointOptions`, `Curls` (`@/lib/gesture/point`).
- Produces:
  ```ts
  export type HandShape = "open" | "pinch" | "point" | "rest";
  export interface ShapeFeatures { curls: Curls; thumbOut: number; pinchRatio: number }
  export interface ShapeOptions { open: OpenPalmOptions; point: PointOptions; thumbOutEnter: number; thumbOutExit: number; pinchClosed: number; settleS: number }
  export interface ShapeUpdate { shape: HandShape; changed: boolean; settling: boolean }
  export class ShapeTracker { constructor(opts: ShapeOptions); update(f: ShapeFeatures | null, tS: number): ShapeUpdate; reset(): void }
  ```
- Produces `config.globe` (뒤 태스크가 쓰는 전부):
  ```ts
  globe: {
    shape: { open: {enter:0.6, exit:0.4, enterHoldS:0.05, exitHoldS:0.08, maxGapS:0.25},
             point: {enter:0.6, exit:0.4, enterHoldS:0.05, exitHoldS:0.08, maxGapS:0.25},
             thumbOutEnter: 0.6, thumbOutExit: 0.35, pinchClosed: 0.3, settleS: 0.1 },
    filter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 },
    orbit: { fovDeg: 45, fill: 0.7, minZoom: 1, maxZoom: 8, rubber: 0.3, dragSlopPx: 6,
             maxTiltDeg: 70, latCosFloorDeg: 60, velocityWindowS: 0.1, minVelocitySpanS: 0.04,
             minFlingRadS: 0.15, maxFlingRadS: Math.PI, flingTauS: 0.35, stopRadS: 0.02,
             releaseUndoS: 0.15, zoomGain: 1, minPinchRatio: 0.15, settleRate: 8,
             flyS: 0.8, selectOffsetX: -0.1, fitFill: 0.35,
             initial: { latDeg: 30, lonDeg: 127.5 } },
    pick: { dwellS: 0.8, minPickPx: 20, smallDeg: 1.5, historyS: 0.5 },
  },
  ```

판정 규칙: 편 손이면 `open`. 아니고 `PointDetector` 가 켜져 있으면(검지만 폄) 엄지로 가른다. `pinch` 는 `thumbOut ≥ thumbOutEnter` 이거나 `pinchRatio ≤ pinchClosed` 일 때 들어가고, `thumbOut ≤ thumbOutExit` 이면서 `pinchRatio > pinchClosed` 가 될 때까지 유지한다. 그 밖은 `point` 다. 둘 다 아니면 `rest` 다. 모양이 바뀐 뒤 `settleS` 동안은 `settling: true` 다.

- [ ] **Step 1: 실패하는 테스트 작성** (`shape.test.ts`, 시각은 30fps 로 넘김)
  - `null → rest immediately`: `update(null, t).shape === "rest"`
  - `all fingers straight → open`: curls 모두 0 → enterHoldS 뒤 `"open"`
  - `index only, thumb tucked → point`: curls `{index:0, middle:1, ring:1, pinky:1}`, thumbOut 0.1, pinchRatio 0.7 → `"point"`
  - `index only, thumb out → pinch`: 같은 curls, thumbOut 0.8, ratio 1.0 → `"pinch"`
  - `pinch stays pinch while fingers close`: pinch 상태에서 thumbOut 0.1, ratio 0.2 → `"pinch"` 유지
  - `pinch → point needs thumb tucked and fingers apart`: thumbOut 0.3, ratio 0.6 → `"point"`. thumbOut 0.45, ratio 0.6 → `"pinch"` 유지 (히스테리시스)
  - `shape change sets settling for settleS`: 바뀐 프레임에 `changed && settling`, 0.1초 뒤 `settling === false`
  - `real landmarks`: `analyzeFist(pointHand("wrapped")).thumbOut < 0.35`, `analyzeFist(pointHand("open")).thumbOut > 0.6` (`@/lib/gesture/test-hands`). 엄지 문턱이 실제 손 모양과 맞는지 고정한다
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/gesture-globe/shape.test.ts`. Expected: FAIL (모듈 없음)
- [ ] **Step 3:** `config.ts` 끝에 `globe` 블록을 덧붙이고 `ShapeTracker` 를 구현한다.
- [ ] **Step 4:** Run 같은 명령 + `pnpm typecheck`. Expected: PASS
- [ ] **Step 5:** 커밋 메시지 제안: `손짓 지구본: 설정값과 손 모양(편 손·핀치·가리키기) 판정`

### Task 2: 손 읽기 (`hand.ts`)

**Files:**
- Create: `src/experiments/gesture-globe/hand.ts`
- Test: `src/experiments/gesture-globe/hand.test.ts`

**Interfaces:**
- Consumes: `ShapeTracker` (Task 1), `HandSample` (`@/lib/frame`), `analyzeFist` (`@/lib/gesture/fist`), `pinchRatio2D`, `LM` (`@/lib/gesture/features`), `videoToScreen` (`@/lib/gesture/mapping`), `palmCenterPx`, `palmWidthPx`, `depthFromPalmWidth`, `focalLengthPx` (`@/lib/gesture/punch`), `OneEuroFilter2D` (`@/lib/gesture/one-euro`).
- Produces:
  ```ts
  export interface GlobeHand {
    handedness: "Left" | "Right";
    shape: HandShape; settling: boolean; changed: boolean;
    palm: Vec2;          // 손바닥 중심, 뷰포트 px, 필터 후
    tip: Vec2;           // 검지 끝, 뷰포트 px, 필터 후
    pinchRatio: number;  // pinchRatio2D, 필터 없음
    depth: number;       // m
    palmWidthPx: number;
    features: ShapeFeatures;
  }
  export class HandReader {
    constructor(opts?: typeof config.globe);
    update(hands: readonly HandSample[], video: Size, viewport: Size, tS: number): GlobeHand | null;
    reset(): void;
  }
  ```

한 손 규칙: 지금 쓰는 손(handedness)이 보이면 그 손을 계속 쓴다. 안 보이면 이번 프레임은 `null` 이다. 다음 프레임부터 점수가 가장 높은 손을 새로 고르고, 필터와 `ShapeTracker` 를 초기화한다. 같은 손이 둘이면 점수가 높은 쪽을 쓴다.

- [ ] **Step 1: 실패하는 테스트** (`HandSample` 은 `buildHand` world 랜드마크 + 단순 2D 랜드마크로 만든다)
  - `keeps the same hand while visible even if the other scores higher`
  - `switches to the other hand after the kept one leaves`: 사라진 프레임은 `null`, 다음 프레임은 다른 손
  - `palm maps through videoToScreen mirrored`: 정규화 x 0.25 인 손바닥 → 뷰포트 x 가 오른쪽 절반
  - `depth shrinks as the palm grows`: 손바닥 폭 2배 → depth 절반
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/gesture-globe/hand.test.ts`. Expected: FAIL
- [ ] **Step 3:** `HandReader` 를 구현한다.
- [ ] **Step 4:** 같은 명령. Expected: PASS
- [ ] **Step 5:** 커밋 메시지 제안: `손짓 지구본: 한 손 고르기와 손바닥·검지 끝·깊이 읽기`

### Task 3: 화면 ↔ 지구 좌표 (`geo.ts`)와 보기 상태 (`orbit.ts`)

**Files:**
- Create: `src/experiments/gesture-globe/geo.ts`, `src/experiments/gesture-globe/orbit.ts`
- Test: `src/experiments/gesture-globe/geo.test.ts`, `src/experiments/gesture-globe/orbit.test.ts`

**Interfaces:**
- Produces (`geo.ts`):
  ```ts
  export const deg: (r: number) => number; export const rad: (d: number) => number;
  export interface GlobeView { lat: number; lon: number; zoom: number; offsetX: number } // 라디안. lat·lon = 화면 정면 지점, offsetX = 지구 중심 가로 이동(뷰포트 폭 비율)
  export interface LensOptions { fovDeg: number; fill: number }
  export function cameraDistance(zoom: number, o: LensOptions): number      // d1 = 1/(fill·tan(fov/2)), d = 1 + (d1 − 1)/zoom
  export function radPerPx(zoom: number, viewportH: number, o: LensOptions): number // (d − 1)·2·tan(fov/2)/H
  export function globeWorldX(view: GlobeView, viewport: Size, o: LensOptions): number
  export function latLonToUnit(lat: number, lon: number): Vec3             // x = cos·sin(lon), y = sin(lat), z = cos·cos(lon)
  export function unitToLatLon(v: Vec3): { lat: number; lon: number }
  export function toCamera(v: Vec3, view: GlobeView): Vec3                  // 정면 지점이 +z 로 오게 돌림
  export function fromCamera(v: Vec3, view: GlobeView): Vec3
  export function screenToLatLon(p: Vec2, view: GlobeView, viewport: Size, o: LensOptions): { lat: number; lon: number } | null
  export function latLonToScreen(lat: number, lon: number, view: GlobeView, viewport: Size, o: LensOptions): { p: Vec2; front: boolean }
  export function fitZoom(angularRadiusDeg: number, viewportH: number, o: LensOptions & { fitFill: number; minZoom: number; maxZoom: number }): number
  ```
  카메라는 `(0, 0, cameraDistance)` 에서 −z 를 본다. 지구 중심은 `(globeWorldX, 0, 0)`, 반지름은 1 이다. 렌더러(Task 8)도 이 배치를 그대로 쓴다.
- Produces (`orbit.ts`):
  ```ts
  export type EndReason = "released" | "lost";
  export interface FlyTarget { lat: number; lon: number; zoom: number; offsetX: number }
  export class Orbit {
    readonly view: GlobeView;
    constructor(o: typeof config.globe.orbit);
    beginDrag(p: Vec2, tS: number): void;
    drag(p: Vec2, tS: number, viewport: Size): void;
    endDrag(tS: number, reason: EndReason): void;
    beginPinch(ratio: number, tS: number): void;
    pinch(ratio: number, tS: number): void;
    endPinch(tS: number): void;
    flyTo(t: FlyTarget, tS: number): void;
    step(dtS: number, tS: number): void;
    reset(): void;
    get busy(): boolean; // 관성·날아가기·고무줄 복귀 중
  }
  ```

규칙 (설계 5.2·5.3·5.5):
- 끌기는 `dragSlopPx` 를 넘은 뒤부터 따라간다. 넘은 만큼만 반영해서 화면이 튀지 않게 한다.
- `Δlon = −Δx·radPerPx / cos(min(|lat|, latCosFloorDeg))`, `Δlat = +Δy·radPerPx`.
- lat 이 ±`maxTiltDeg` 를 넘으면 넘친 양에 `rubber` 를 곱해 덜 따라가게 한다. 놓은 뒤에는 `step` 이 `settleRate` 로 한계까지 되돌린다.
- 놓을 때 lat 은 `releaseUndoS` 전 값으로 되돌린다.
- lon 속도는 마지막 `velocityWindowS` 의 표본으로 잰다. 표본 폭이 `minVelocitySpanS` 보다 짧거나, 속도가 `minFlingRadS` 보다 작으면 관성이 없다. 속도 상한은 `maxFlingRadS` 다.
- 관성은 `exp(−dt/flingTauS)` 로 줄고, `stopRadS` 밑으로 내려가면 멈춘다. `released` 와 `lost` 를 같게 다룬다.
- 핀치 배율: `z = z0·(max(r, minPinchRatio)/max(r0, minPinchRatio))^zoomGain`. 범위 밖은 로그 공간에서 넘친 양에 `rubber` 를 곱한다. `endPinch` 는 `releaseUndoS` 전 배율로 되돌린다.
- `flyTo` 는 `flyS` 동안 easeInOutCubic 으로 움직인다. lon 은 짧은 쪽으로 돌고, zoom 은 로그 보간, offsetX 는 선형 보간한다. `beginDrag`·`beginPinch` 를 부르면 날아가기와 관성이 멈춘다.
- lon 은 항상 (−π, π] 안에 둔다. `reset()` 은 initial 시점(배율 1, offsetX 0)으로 돌아가고 움직임을 모두 멈춘다.

- [ ] **Step 1: geo 실패 테스트**
  - `unit roundtrip incl. ±180`: (lat, lon) ∈ {(0,0), (37.5°,127°), (−33°,151°), (10°,179.9°), (10°,−179.9°)} 에서 오차 < 1e−9
  - `screen center maps to view center`: offsetX 0 과 −0.1 모두, 지구 중심 화면 좌표 → `{lat: view.lat, lon: view.lon}`
  - `screen ↔ latlon roundtrip`: 지구 원판 안 임의의 점 5개에서 오차 < 0.5px
  - `outside disc → null`, `back-side point → front false`
  - `zoom 1 disc diameter ≈ 70% of height`: 1000×800 뷰포트에서 원판 지름이 560px ±3%
  - `radPerPx at zoom 8 = (d8−1)/(d1−1) of zoom 1`
  - `fitZoom`: 러시아(각반지름 40°) → 1, 룩셈부르크(0.3°) → 8, 프랑스(5°) → 1~8 사이
- [ ] **Step 2: orbit 실패 테스트**
  - `drag within slop does nothing`, `beyond slop moves without jump`
  - `drag right 100px at lat 0 decreases lon by (100 − slop)·radPerPx`
  - `drag down increases lat`, `tilt beyond 70° resists and settles back to 70°`
  - `release fling continues and stops within 1.5 s`, `fling capped at π rad/s`, `slow release → no fling`, `lost also flings`
  - `single sample gives no fling`: 표본 하나, 또는 폭 0.03초 → 관성 0 (Review Focus)
  - `release undoes last 0.15 s of tilt`
  - `pinch ratio ×2 → zoom ×2`, `ratio below 0.15 uses floor`, `zoom beyond 8 resists and settles to 8`, `endPinch reverts last 0.15 s`
  - `flyTo reaches target at 0.8 s via shortest lon across ±180`: lon 170° → −170° 는 20° 만 돈다
  - `beginDrag cancels fly and inertia`
  - `reset clears fly and inertia` (Review Focus)
  - `lon stays in (−π, π] during long fling`
- [ ] **Step 3:** Run `pnpm vitest run src/experiments/gesture-globe/geo.test.ts src/experiments/gesture-globe/orbit.test.ts`. Expected: FAIL
- [ ] **Step 4:** `geo.ts`, `orbit.ts` 를 구현한다. `screenToLatLon` 은 광선-구 교차 → `fromCamera` → `unitToLatLon` 순서다.
- [ ] **Step 5:** 같은 명령. Expected: PASS
- [ ] **Step 6:** 커밋 메시지 제안: `손짓 지구본: 화면↔위경도 변환, 회전·관성·핀치 배율·날아가기`

### Task 4: 국경·위성 이미지 받기 스크립트와 나라 찾기 (`borders.ts`)

**Files:**
- Create: `scripts/fetch-globe.py`
- Create (스크립트 출력, 저장소에 넣음): `public/globe/borders.json`, `public/globe/earth-8k.jpg`, `public/globe/earth-4k.jpg`
- Create: `src/experiments/gesture-globe/borders.ts`
- Test: `src/experiments/gesture-globe/borders.test.ts`

**Interfaces:**
- Produces `borders.json`: `{"v":1,"features":[{"code":"FRA","polys":[{"bbox":[minLon,minLat,maxLon,maxLat],"rings":[[lon,lat,lon,lat,...], ...]}]}]}`. 단위는 도이고 소수 둘째 자리로 반올림한다. 각 다각형의 첫 고리가 바깥 테두리, 나머지는 구멍이다.
- Produces (`borders.ts`):
  ```ts
  export interface Poly { bbox: [number, number, number, number]; rings: number[][] }
  export interface BorderFeature { code: string; polys: Poly[]; angularRadiusDeg: number }
  export interface Borders { features: BorderFeature[]; byCode: Map<string, BorderFeature> }
  export function parseBorders(json: unknown): Borders;           // 형식이 틀리면 throw
  export function featureAt(b: Borders, latDeg: number, lonDeg: number): string | null; // bbox 로 거른 뒤 짝홀 규칙
  export function loadBordersFromDisk(): Borders;                 // 테스트 전용: fs 로 public/globe/borders.json
  ```
  `angularRadiusDeg` 는 모든 다각형 bbox 를 합친 영역에서 계산한 대략의 반지름이다. 작은 나라 판정과 `fitZoom` 에 쓴다.

스크립트 (`scripts/fetch-gallery.py` 와 같은 모양: 맨 위 docstring, `--cache DIR`, `--force`, Python 3 + Pillow):
- 국경: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson`. 실행 전에 이 주소가 살아 있는지 확인한다. 바뀌었으면 같은 저장소의 태그 목록에서 가장 최근 v5 태그로 바꾸고 주석에 적는다.
  - 코드는 `ADM0_A3` 로 붙인다. 합치는 표 `MERGE = {"SOL": "SOM", "CYN": "CYP"}` 를 적용한다 (소말릴란드 → 소말리아, 북키프로스 → 키프로스). 같은 코드의 다각형은 한 피처로 모은다.
- 위성 이미지: NASA Visible Earth 의 Blue Marble Next Generation(지형·수심 포함, 12월) 21600×10800 JPG. 정확한 주소는 visibleearth.nasa.gov 에서 확인해 상수로 둔다.
  - `Image.MAX_IMAGE_PIXELS = None` 으로 큰 이미지를 연다.
  - 8192×4096 과 4096×2048 로 줄여 프로그레시브 JPEG 로 저장한다. 품질은 두 파일 합이 10MB 이하가 되는 가장 높은 값(80부터 내려가며)을 쓴다.
- 끝에 피처 수, 코드 목록, 파일 크기를 출력한다.

- [ ] **Step 1:** 스크립트를 쓰고 실행한다: `python3 scripts/fetch-globe.py --cache ~/.cache/gesture-globe`. Expected: `public/globe/` 에 세 파일이 생기고, 출력된 용량 합이 10MB 이하
- [ ] **Step 2: 실패하는 테스트** (`loadBordersFromDisk()` 로 실제 파일 사용)
  - `parse rejects wrong shape`: `parseBorders({v:2})` throw
  - `Paris → FRA`(48.86, 2.35), `Seoul → KOR`(37.57, 126.98), `Atlantic → null`(30, −40)
  - `Fiji both sides of 180`: (−17.8, 178.0) 과 (−16.6, −179.9) → `FJI`
  - `Russia east of 180`: (66, −172) → `RUS`
  - `Antarctica`: (−85, 0) → `ATA`
  - `hole respected`: (−29.3, 27.5) → `LSO` (남아공 다각형의 구멍 안)
  - `merged`: (9.5, 44) → `SOM`, (35.3, 33.6) → `CYP`
- [ ] **Step 3:** Run `pnpm vitest run src/experiments/gesture-globe/borders.test.ts`. Expected: FAIL
- [ ] **Step 4:** `borders.ts` 를 구현한다.
- [ ] **Step 5:** 같은 명령. Expected: PASS
- [ ] **Step 6:** 커밋 메시지 제안: `손짓 지구본: Natural Earth 국경·NASA 위성 이미지 받기 스크립트와 나라 찾기`

### Task 5: 나라 정보표 (`countries.ts`)와 표시 형식 (`format.ts`)

**Files:**
- Create: `src/experiments/gesture-globe/countries.ts`, `src/experiments/gesture-globe/format.ts`
- Test: `src/experiments/gesture-globe/countries.test.ts`, `src/experiments/gesture-globe/format.test.ts`

**Interfaces:**
- Consumes: `loadBordersFromDisk`, `featureAt` (Task 4).
- Produces:
  ```ts
  export interface LatLon { lat: number; lon: number }                 // 도
  export interface Country {
    code: string; name: string; capital: string; population: number;
    religion: string | null;                                         // null = 국교 없음
    landmark: { name: string } & LatLon;
    capitalAt: LatLon;
    focus?: LatLon;                                                  // 없으면 capitalAt
  }
  export interface Territory { code: string; name: string; sovereign: string | null } // sovereign: "덴마크" 등, 분쟁·남극은 null
  export const POPULATION_YEAR = 2024;
  export const COUNTRIES: readonly Country[];
  export const TERRITORIES: readonly Territory[];
  export function countryByCode(code: string): Country | undefined;
  export function countryIndex(code: string): number;               // COUNTRIES 안 위치, 없으면 −1 (DwellTracker 칸 번호)
  export function territoryByCode(code: string): Territory | undefined;
  export function focusOf(c: Country): LatLon;
  // format.ts
  export function formatPopulation(n: number): string;
  export function religionLabel(r: string | null): string;          // null → "국교 없음"
  export function territoryLabel(t: Territory): string;             // "그린란드 (덴마크령)", sovereign null 이면 이름만
  ```

데이터 작성 규칙 (설계 6.2·6.3):
- 197곳은 유엔 회원국 193개국, 바티칸 `VAT`, 팔레스타인 `PSX`, 대만 `TWN`, 코소보 `KOS` 다.
- 나라 이름은 외교부 표기를 따른다. 인구는 UN WPP 2024 의 2024년 추정치다.
- 국교는 헌법이나 기본법이 국교·공식 종교로 정한 경우만 적는다. 판단이 갈리는 나라에는 그 줄에 `// 국교:` 근거 주석을 단다.
- 파일 맨 위 주석: `직접 정리한 데이터라 틀린 내용이 있을 수 있다. 고칠 때는 이 파일만 고치면 된다.`
- 한 나라는 한 블록으로 쓴다. `TERRITORIES` 에는 `borders.json` 코드 가운데 197곳이 아닌 것을 모두 넣는다 (남극 `ATA` 포함).

- [ ] **Step 1: format 실패 테스트**
  - `68_400_000 → "약 6,840만 명"`, `51_700_000 → "약 5,170만 명"`
  - `1_450_000_000 → "약 14억 5,000만 명"`, `1_000_000_000 → "약 10억 명"`
  - `12_345 → "약 1만 명"`, `764 → "약 800명"`, `9_990 → "약 1만 명"`
  - `religionLabel(null) === "국교 없음"`, `territoryLabel({code:"GRL", name:"그린란드", sovereign:"덴마크"}) === "그린란드 (덴마크령)"`
- [ ] **Step 2: countries 실패 테스트**
  - `197 unique codes incl. VAT PSX TWN KOS`
  - `every border code is a country or a territory`, `no code is both`
  - `fields filled`: 이름·수도·랜드마크 이름이 비어 있지 않음, 인구는 양의 정수, 위경도는 범위 안
  - `points inside own country`: 다각형이 있는 나라는 `featureAt(capitalAt)`·`featureAt(landmark)`·`featureAt(focus)` 가 자기 코드. 다각형이 없는 나라는 `borders` 에 그 코드가 없음을 확인한다. 다각형 없는 나라는 15곳 이하
  - `spot checks`: FRA = 프랑스 / 파리 / null / 에펠탑, KOR = 대한민국 / 서울 / null, SAU religion "이슬람교", VAT religion "가톨릭"
- [ ] **Step 3:** Run `pnpm vitest run src/experiments/gesture-globe/format.test.ts src/experiments/gesture-globe/countries.test.ts`. Expected: FAIL
- [ ] **Step 4:** `format.ts` 를 구현하고 `countries.ts` 데이터를 쓴다. 바다로 빠지는 좌표는 가장 가까운 육지로 옮긴다.
- [ ] **Step 5:** 같은 명령. Expected: PASS
- [ ] **Step 6:** 커밋 메시지 제안: `손짓 지구본: 197개 나라 정보표와 인구·국교 표기`

### Task 6: 커서 아래 나라 고르기 (`pick.ts`)

**Files:**
- Create: `src/experiments/gesture-globe/pick.ts`
- Test: `src/experiments/gesture-globe/pick.test.ts`

**Interfaces:**
- Consumes: `screenToLatLon`, `latLonToScreen`, `radPerPx`, `deg`, `rad` (Task 3), `Borders`, `featureAt` (Task 4), `COUNTRIES`, `countryByCode`, `focusOf` (Task 5).
- Produces:
  ```ts
  export type PickHit = { kind: "country"; code: string } | { kind: "territory"; code: string } | { kind: "ocean" } | { kind: "space" };
  export function makePicker(borders: Borders, view: GlobeView, viewport: Size, o: LensOptions & { minPickPx: number; smallDeg: number }): (p: Vec2) => PickHit;
  ```

순서:
1. 작은 나라 후보부터 본다. 후보는 다각형이 없거나 `angularRadiusDeg < smallDeg` 인 나라 가운데, 지금 배율에서 화면 반지름(`rad(angularRadiusDeg)/radPerPx`)이 `minPickPx` 보다 작은 나라다. `focusOf` 를 화면에 투영해 앞면이고 커서와의 거리가 `minPickPx` 이하인 후보 중 가장 가까운 나라를 고른다.
2. 후보가 없으면 `screenToLatLon` 이 null 일 때 `space` 다. 그 밖에는 `featureAt` 의 코드가 나라면 `country`, 영토면 `territory`, 코드가 없으면 `ocean` 이다.

후보 목록은 `makePicker` 를 부를 때 한 번만 만든다. 부르는 쪽은 매 인식 프레임마다 지금 view·viewport 로 새로 만든다.

- [ ] **Step 1: 실패하는 테스트** (`loadBordersFromDisk`, 1280×800 뷰포트)
  - `France under cursor → FRA`: view 를 프랑스 정면으로 두고 화면 가운데
  - `Atlantic → ocean`, `outside disc → space`, `Greenland → territory GRL`
  - `Monaco within 20px at zoom 1 → MCO`: 모나코 대표점에서 10px 떨어진 커서
  - `small country on back side ignored`
  - `small-country radius no longer applies when zoomed in enough`: 룩셈부르크는 배율 8 에서 다각형으로만 고른다 (대표점에서 18px 떨어진 바다 쪽 점 → `ocean` 또는 이웃 나라)
  - `picker follows viewport size`: 같은 화면 좌표라도 640×400 과 1280×800 에서 각각 그 뷰포트 기준 나라를 돌려준다 (Review Focus)
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/gesture-globe/pick.test.ts`. Expected: FAIL
- [ ] **Step 3:** `makePicker` 를 구현한다.
- [ ] **Step 4:** 같은 명령. Expected: PASS
- [ ] **Step 5:** 커밋 메시지 제안: `손짓 지구본: 커서 아래 나라·영토·바다 고르기와 작은 나라 최소 영역`

### Task 7: 손 모양 → 조작 (`controls.ts`)

**Files:**
- Create: `src/experiments/gesture-globe/controls.ts`
- Test: `src/experiments/gesture-globe/controls.test.ts`

**Interfaces:**
- Consumes: `GlobeHand` (Task 2), `Orbit` (Task 3), `PickHit` (Task 6), `countryIndex` (Task 5), `config.poke` (찌르기 수치는 다른 실험과 같은 값을 그대로 씀), `PokeDetector`, `PokeRejectReason`, `PokePhase` (`@/lib/gesture/poke`), `DwellTracker` (`@/experiments/air-draw/dwell`).
- Produces:
  ```ts
  export type GlobeEvent = { type: "select"; code: string; via: "dwell" | "poke" } | { type: "close" };
  export type GlobeAction = "rotate" | "zoom" | "point" | "none";
  export interface ControlsFrame {
    action: GlobeAction;
    hover: PickHit | null;          // point 일 때만
    dwellProgress: number;          // 0~1
    pokePhase: PokePhase;
    lastReject: PokeRejectReason | null;
    events: GlobeEvent[];
  }
  export class GlobeControls {
    constructor(orbit: Orbit, o: typeof config.globe);
    update(hand: GlobeHand | null, pick: (p: Vec2) => PickHit, viewport: Size, tS: number): ControlsFrame;
    reset(): void;
  }
  ```

규칙 (설계 5.1~5.4):
- `hand.settling` 인 프레임에서는 새 동작을 시작하지 않는다.
- 지금 하던 동작이 다른 모양 때문에 끝나면 `released`, 손이 `null` 이라 끝나면 `lost` 로 `endDrag`/`endPinch` 를 부른다.
- `open` → `beginDrag`/`drag`(`hand.palm`). `pinch` → `beginPinch`/`pinch`(`hand.pinchRatio`).
- `point` 일 때:
  - `hover = pick(hand.tip)` 을 계산하고 `(tS, hit)` 를 `historyS` 동안 쌓아 둔다.
  - 머무르기 칸 번호는 country 일 때 `countryIndex`, 그 밖에는 −1 이다. 바다·영토·우주에서는 고리가 차오르지 않는다.
  - `PokeDetector` 에는 `{ pointing: action === "point", tip, depth, palmWidthPx }` 를 넣는다. 찌르기가 `pushing` 인 동안에는 `DwellTracker.update` 를 부르지 않고 진행도를 유지한다.
  - 찌르기가 확정되면 `poke.startS` 에 가장 가까운 기록의 hit 를 본다. country 면 `select`(via poke) 를 내고 `dwell.suppress(index)` 를 부른다. ocean 이면 `close`, 나머지는 아무 일도 없다.
  - 머무르기가 발동하면 `select`(via dwell) 를 낸다.

- [ ] **Step 1: 실패하는 테스트** (`Orbit` 은 실제 객체, `pick` 은 x 좌표로 나라를 돌려주는 가짜 함수, 30fps)
  - `open hand drag rotates`: 편 손으로 오른쪽 100px → `orbit.view.lon` 감소
  - `settling frames do nothing`
  - `pinch hand changes zoom`
  - `dwell 0.8 s over country selects once; leaving and returning re-arms`
  - `dwell over ocean never fires and never closes`
  - `poke selects the country under the tip at poke start`: 찌르는 동안 hover 가 다른 나라로 바뀌어도 시작 시점 나라
  - `poke on ocean closes; poke on territory or space does nothing`
  - `poke suppresses dwell on the same country`: 찌른 뒤 같은 나라에 계속 머물러도 select 가 다시 나오지 않음
  - `hand lost during drag flings`: 빠르게 끌다가 `null` → `orbit.busy === true`
  - `hand switch does not jump`: 끌던 손이 사라지고 다음 프레임에 다른 손이 편 손으로 들어와도, 그 프레임 lon 변화가 관성 한 프레임 분량을 넘지 않음 (Review Focus)
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/gesture-globe/controls.test.ts`. Expected: FAIL
- [ ] **Step 3:** `GlobeControls` 를 구현한다.
- [ ] **Step 4:** 같은 명령. Expected: PASS
- [ ] **Step 5:** 커밋 메시지 제안: `손짓 지구본: 돌리기·핀치·머무르기·찌르기 조작과 선택·닫기 이벤트`

### Task 8: 화면 (`GestureGlobe.tsx`, `GlobeScene.tsx`, CSS)

**Files:**
- Create: `src/experiments/gesture-globe/GestureGlobe.tsx` (기본 내보내기), `src/experiments/gesture-globe/GlobeScene.tsx`, `src/experiments/gesture-globe/scene-helpers.ts`, `src/experiments/gesture-globe/gesture-globe.module.css`
- Test: `src/experiments/gesture-globe/scene-helpers.test.ts`

**Interfaces:**
- Consumes: Task 1~7 전부, `frame` (`@/lib/frame`), `useStatus` (`@/lib/status-store`), `isTypingTarget`, `shortcutKey` (`@/components/lab/keys`).
- Produces:
  ```ts
  // scene-helpers.ts
  export function textureFor(maxTextureSize: number): "/globe/earth-8k.jpg" | "/globe/earth-4k.jpg";
  export function ringPositions(poly: Poly, lift: number): Float32Array;  // 고리를 구 표면 위 선분 좌표로 (latLonToUnit × lift)
  export function sparkleScale(tS: number): number;                       // 1.2초 주기, 0.8~1.2
  export function selectTarget(c: Country, b: Borders, view: GlobeView, viewportH: number, o: typeof config.globe.orbit): FlyTarget; // focus 위경도, zoom = max(지금, fitZoom), offsetX = selectOffsetX
  export function closeTarget(view: GlobeView): FlyTarget;              // 지금 lat·lon·zoom, offsetX 0
  // GestureGlobe.tsx
  export default function GestureGlobe(): JSX.Element;
  ```

구성 (설계 5.5·5.6·7):
- **데이터 로드**: `fetch("/globe/borders.json")` → `parseBorders`. 로딩 중에는 "지구본을 불러오는 중", 실패하면 "지구본 데이터를 불러오지 못했어요"를 가운데에 띄운다 (`textureState`).
- **R3F `Canvas`**: 카메라 fov 는 `orbit.fovDeg` 다. `useFrame` 에서 카메라 z 는 `cameraDistance(view.zoom)`, 지구 그룹 x 는 `globeWorldX`, 지구 회전은 `toCamera` 와 같은 회전으로 둔다.
- **텍스처 정렬**: (0°, 0°) 기니만이 lon 0 정면에 오고, 서울이 `latLonToUnit(rad(37.57), rad(126.98))` 방향에 오도록 구 UV 를 맞춘다 (Step 5 에서 눈으로 확인).
- **지구 그리기**:
  - 지구는 `textureFor(gl.capabilities.maxTextureSize)` 로 고른 텍스처를 쓰고, 앞면이 고르게 밝게 보이게 한다.
  - 대기는 반지름 1.03 구의 BackSide 프레넬 셰이더로 그린다.
- **테두리 빛**:
  - 가리킨 나라는 불투명도 0.35, 선택한 나라는 1.0 에 빛을 더한다. `ringPositions(poly, 1.002)` 로 만든 선을 나라 코드별로 캐시한다.
  - 다각형이 없는 나라는 대표점에 작은 고리를 그린다.
- **반짝임**: 선택한 나라 랜드마크(반지름 1.01)에 가산 혼합 스프라이트를 두고 크기는 `sparkleScale` 을 따른다. 깊이 테스트로 지구 뒤편에서는 가린다.
- **매 프레임 루프** (`useFrame`):
  - `frame.detectCount` 가 바뀌었을 때만 `reader.update(frame.hands, frame.videoSize, viewport, frame.frameTimeS)` → `controls.update(hand, makePicker(...), viewport, tS)` 를 돌린다.
  - `orbit.step(delta)` 는 매 프레임 돌린다.
  - 이벤트 처리: `select` 는 `setSelected(code)` 와 `orbit.flyTo(selectTarget(...))`, `close` 는 `setSelected(null)` 와 `orbit.flyTo(closeTarget(view))` 다.
- **DOM 오버레이** (rAF 에서 직접 고침): 커서는 손 모양별로 다르다. 편 손은 손바닥 고리, 핀치는 엄지·검지 사이 짧은 선, 가리키기는 점과 머무르기 고리(`--p` CSS 변수로 진행도)다. 가리킨 곳 이름표는 나라 이름, 영토는 `territoryLabel`, 바다·우주는 숨긴다.
- **사용법 카드**: 왼쪽, 세 줄이다. `action` 에 맞는 줄에 `data-active` 를 단다. H 키로 숨긴다.
- **정보 카드**: 오른쪽 가운데, `selected` 가 있을 때만 뜬다. 국가명 / 수도 / 인구(`formatPopulation`) / 국교(`religionLabel`) / 랜드마크를 보여 준다. 아래 두 줄은 Global Constraints 의 문구 그대로다. 스타일은 `air-sculptor.module.css` 의 `.guide` 와 같은 반투명 패널이다.
- **단축키**: R 은 `orbit.reset()` + `controls.reset()` + `setSelected(null)`, Escape 는 `close` 와 같은 처리, H 는 사용법 카드 토글이다. 입력 칸에서는 무시한다.
- **디버그** (`useStatus` 의 `showDebug`): 손 모양, 손가락 접힘 4개, thumbOut, pinchRatio, 배율, 정면 위경도(도), 찌르기 단계·마지막 거절 이유.

- [ ] **Step 1: 실패하는 테스트** (`scene-helpers.test.ts`)
  - `textureFor falls back to 4k`: 16384 → 8k, 8192 → 8k, 4096 → 4k (Review Focus)
  - `ringPositions lies on lifted sphere`: 모든 점의 길이가 1.002 ± 1e−6
  - `sparkleScale stays in 0.8..1.2 with 1.2 s period`
  - `selectTarget never zooms out`: 지금 배율 6 에서 러시아 선택 → zoom 6, offsetX −0.1
- [ ] **Step 2:** Run `pnpm vitest run src/experiments/gesture-globe/scene-helpers.test.ts`. Expected: FAIL
- [ ] **Step 3:** `scene-helpers.ts`, `GlobeScene.tsx`, `GestureGlobe.tsx`, CSS 를 구현한다.
- [ ] **Step 4:** Run `pnpm vitest run src/experiments/gesture-globe && pnpm typecheck && pnpm lint`. Expected: 모두 PASS
- [ ] **Step 5:** Task 9 의 연결을 먼저 해 두고 `pnpm dev` 로 띄운다. `/` 에서 손짓 지구본을 열고 카메라 앞에서 확인한다 (run 스킬 사용 가능). 사람이 확인해야 하는 항목은 사용자에게 넘긴다.
  - 처음 화면에서 한반도가 정면 조금 위에 있다. 기니만(0°, 0°)으로 돌려 텍스처 정렬이 맞는지 본다.
  - 편 손으로 쓸면 손을 따라 돌고, 쓸어 넘기면 관성으로 돌다가 1.5초 안에 멈춘다. 손을 내려도 기울기가 틀어지지 않는다.
  - 엄지·검지를 벌리면 다가가고, 검지만 펴 가리켜도 배율이 바뀌지 않는다.
  - 프랑스에 0.8초 머무르면 선택된다. 지구본이 프랑스를 정면으로 돌리며 왼쪽으로 가고, 카드 내용과 아래 두 줄이 맞고, 에펠탑 자리가 반짝인다.
  - 바다를 찌르면 닫히고, 바다에 머무르기만 하면 안 닫힌다. 그린란드 위에서는 "그린란드 (덴마크령)" 이름표만 뜬다.
  - R·Esc·H·D·V 키가 동작한다.
- [ ] **Step 6:** 커밋 메시지 제안: `손짓 지구본: 위성사진 지구본 화면, 테두리 빛·랜드마크 반짝임, 정보·사용법 카드`

### Task 9: 아카이브 연결, README, 마무리 점검

**Files:**
- Modify: `src/lib/archive/experiments.ts` (끝에 항목 덧붙임)
- Modify: `src/components/lab/ExperimentView.tsx` (`VIEWS` 끝에 한 줄)
- Modify: `README.md` (실험 설명과 데이터 출처 덧붙임)

**Interfaces:**
- Consumes: `GestureGlobe` 기본 내보내기 (Task 8).

- [ ] **Step 1:** `experiments.ts` 를 열어 쓰이지 않은 다음 번호를 정한다. 작성 시점 예상은 014 이고, 010 은 건너뛴다. 설계 8절의 항목(제목·요약·`glyph: { pose: "open" }`·howTo 5줄·`defaults: { debug: false }`)을 끝에 덧붙인다.
- [ ] **Step 2:** `ExperimentView.tsx` 의 `VIEWS` 끝에 `"gesture-globe": dynamic(() => import("@/experiments/gesture-globe/GestureGlobe"), { ssr: false }),` 를 덧붙인다.
- [ ] **Step 3:** README 에 덧붙인다.
  - 이 실험 한 줄 설명.
  - 데이터 출처: Natural Earth(퍼블릭 도메인), NASA Blue Marble(퍼블릭 도메인), 나라 정보는 직접 정리.
  - 문구: "나라 정보(수도·인구·국교·랜드마크)는 직접 정리한 데이터라 틀린 내용이 있을 수 있다. `src/experiments/gesture-globe/countries.ts` 한 파일만 고치면 된다."
  - 다시 받는 명령: `python3 scripts/fetch-globe.py`.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm lint && pnpm build`. Expected: 모두 성공. 다른 실험의 미커밋 작업 때문에 실패하면, 지구본 파일 탓인지 먼저 가려서 보고한다.
- [ ] **Step 5:** 사용자 검수용 목록을 뽑아 대화에 보여 준다. 국교가 있는 나라(코드·이름·국교)와 `// 국교:` 주석이 달린 판단이 갈린 나라다. Run: `grep -n 'religion: "\|// 국교:' src/experiments/gesture-globe/countries.ts` 로 뽑아 표로 정리한다.
- [ ] **Step 6:** 사용자에게 알린다: `open-palm.ts` 때문에 이 실험은 카드 넘기기(006)와 함께, 또는 006 다음에 커밋해야 한다.
- [ ] **Step 7:** 커밋 메시지 제안: `손짓 지구본(0NN): 편 손으로 돌리고 엄지·검지로 다가가고 검지로 나라를 찍어 수도·인구·국교·랜드마크를 봄`
