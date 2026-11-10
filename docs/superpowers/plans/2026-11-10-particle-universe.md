# 입자 우주 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 손이 은하의 물리 법칙에 개입하는 물체로 작동하는 GPU 입자 은하 실험(`particle-universe`, 016)을 만든다.

**Architecture:** R3F `useFrame` 에서 `frame.hands` 를 읽어 순수 TS 단계를 돌린다: 손 읽기(`hand.ts`: 손별 자리 고정·모양·상대 깊이·속도·회전) → 상호작용(`interact.ts`: 손별 힘의 종류·충전·폭발·합치기·은하 배율) → 소용돌이 씨앗(`vortex.ts`). 그 결과를 유니폼으로 `GPUComputationRenderer`(위치·속도 텍스처) 셰이더에 넘기고, 셰이더가 입자마다 "제 궤도로 돌아가는 힘 + 손의 힘 + 씨앗 + 감쇠"를 적분한다. 화면은 `Points` + `EffectComposer`(`AfterimagePass` → `UnrealBloomPass`)로 그린다.

**Tech Stack:** Next.js 16 (client component, `next/dynamic` ssr false), React 19, `@react-three/fiber` 9, `three` 0.187 (`three/examples/jsm/misc/GPUComputationRenderer.js`, `postprocessing/{EffectComposer,RenderPass,AfterimagePass,UnrealBloomPass,OutputPass}.js`), GLSL ES 3.0, TypeScript, CSS Modules, vitest.

**Spec:** `docs/superpowers/specs/2026-11-10-particle-universe-design.md`

## Global Constraints

- 코드를 쓰기 전에 `node_modules/next/dist/docs/` 에서 client component·`next/dynamic` 문서를 읽는다 (`AGENTS.md`).
- 새 npm 의존성 없음. 필요해 보이면 멈추고 사용자에게 묻는다.
- 공용 파일(`src/lib/config.ts`, `src/lib/archive/experiments.ts`, `src/components/lab/ExperimentView.tsx`)은 **덧붙이기만** 한다. `pipeline.ts`, `frame.ts`, `status-store.ts`, `src/lib/gesture/*` 는 고치지 않는다 (작업 트리에 남의 미커밋 변경이 있다).
- 매 프레임 값은 React state 에 넣지 않는다. React state 는 `guideHidden`, `supported`, `tier` 만.
- 모든 수치는 `config.universe` 아래에 둔다 (Task 1). 이 계획의 수치는 **시작값**이다. 촉감은 사용자와 함께 조정한다.
- **좌표계**: 세계 좌표에서 은하 중심은 원점, 배율 1 일 때 은하 반지름은 1. 카메라는 +z 쪽에서 원점을 본다. 손이 카메라 쪽으로 다가오면 세계 z 가 **줄어든다**(화면 안쪽으로 들어간다). 원반의 기울기는 제 궤도 계산에 넣고, 손 좌표는 기울이지 않는다.
- 시간 단위는 초. 손 시각은 `frame.frameTimeS`, 필터 입력만 ms.
- 화면 문구는 한국어.
- 커밋·스테이징은 사용자가 따로 시킬 때만 한다. 각 태스크의 마지막 단계는 **커밋 메시지 제안**이다. `git add`·`git commit` 을 실행하지 않는다. 커밋 메시지에 `Co-Authored-By` 를 넣지 않는다.
- 테스트는 `pnpm vitest run <경로>`, 마무리 확인은 `pnpm typecheck && pnpm lint && pnpm test`.

## Review Focus

1. **주먹을 쥔 채 손이 화면 밖으로 나감**: 폭발 없이 압축이 풀려야 한다. → Task 4 `fist that leaves the frame releases without explosion`
2. **탭을 가렸다 돌아옴 / 프레임이 길게 끊김**: 입자가 날아가 버리지 않고, 품질 단계가 그 한 번 때문에 내려가지 않아야 한다. → Task 6 `ignores stalls`, Task 7 의 dt 상한 확인
3. **왼손·오른손 라벨이 뒤바뀌거나 두 손이 같은 라벨로 잡힘**: 손의 자리가 순간 이동해 가짜 고속 쓸기·폭발이 나면 안 된다. → Task 3 `keeps slots by position when labels swap`, `two hands with the same label fill both slots`
4. **손이 카메라에 바짝 붙거나 반쯤 잘림**: 상대 깊이가 범위를 넘지 않고 NaN 이 되지 않아야 한다. → Task 2 `clamps depth`, `zero width keeps last depth`
5. **창 크기를 바꿈**: 손 위치와 화면의 은하가 계속 맞고 후처리 버퍼가 새 크기를 따라야 한다. → Task 3 `uses the viewport passed on each update`, Task 9 확인 단계

---

### Task 1: 설정과 은하 초기 배치

**Files:**
- Modify: `src/lib/config.ts` (끝에 `universe` 항목 덧붙임)
- Create: `src/experiments/particle-universe/galaxy.ts`
- Test: `src/experiments/particle-universe/galaxy.test.ts`

**Interfaces:**
- Produces:
  - `config.universe` (아래 값. 이후 태스크가 자기 구역을 덧붙인다)
  - `interface GalaxyOptions { arms: number; twist: number; armWidth: number; coreFraction: number; thickness: number }`
  - `makeGalaxy(count: number, seed: number, o?: GalaxyOptions): Float32Array` — 길이 `4*count`, 입자마다 `[r, phase, height, rand]`. `r` 은 0~1, `phase` 는 라디안(나선 꼬임이 이미 더해진 값), `height` 는 원반 수직 높이, `rand` 는 0~1.
  - `mulberry32(seed: number): () => number`

- [ ] **Step 1: `config.universe` 덧붙이기**

```ts
  /** 입자 우주(016) */
  universe: {
    galaxy: { arms: 2, twist: 2.6 * Math.PI, armWidth: 0.42, coreFraction: 0.22, thickness: 0.06 },
    tiltDeg: 28,
    camera: { fovDeg: 45, fill: 0.55 },
  },
```

- [ ] **Step 2: 실패하는 테스트 쓰기** (`count = 20000, seed = 1`)

```ts
it("is deterministic for a seed", () => expect(makeGalaxy(500, 7)).toEqual(makeGalaxy(500, 7)));
it("concentrates toward the center", () => {
  // r < 0.35 인 입자가 절반 이상
  expect(fraction((r) => r < 0.35)).toBeGreaterThan(0.5);
});
it("has arms with gaps between them", () => {
  // 0.3 < r < 0.9 인 입자에서 꼬임을 푼 각도 (phase - twist*r) 를 arms 주기로 접어 12칸 히스토그램
  expect(maxBin / minBin).toBeGreaterThan(3);
});
it("thins out toward the edge", () => expect(countIn(0.8, 1.0)).toBeLessThan(countIn(0.2, 0.4) / 3));
it("has thickness, thicker at the core", () => {
  expect(rmsHeight(0, 0.2)).toBeGreaterThan(rmsHeight(0.6, 1.0));
  expect(rmsHeight(0.6, 1.0)).toBeGreaterThan(0);
});
it("keeps every value finite and r within 0..1", () => { /* 전수 검사 */ });
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/particle-universe/galaxy.test.ts` → FAIL (모듈 없음)
- [ ] **Step 4: `makeGalaxy` 구현.** `coreFraction` 만큼은 팔 없이 중심 뭉치(반지름 지수 분포), 나머지는 팔 중심선(`2π·k/arms + twist·r`) 둘레에 가우시안(`armWidth`)으로 뿌린다. 반지름 분포는 지수 감소.
- [ ] **Step 5: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 은하 초기 배치와 설정`

---

### Task 2: 손 모양과 상대 깊이

**Files:**
- Modify: `src/lib/config.ts` (`universe.shape`, `universe.depth`)
- Create: `src/experiments/particle-universe/shape.ts`, `depth.ts`
- Test: `shape.test.ts`, `depth.test.ts`

**Interfaces:**
- Consumes: `analyzeFist`, `FistDetector`(`src/lib/gesture/fist.ts`), `config.pinch`
- Produces:
  - `type HandShape = "open" | "pinch" | "fist"`
  - `class ShapeTracker { constructor(o?: typeof config.universe.shape); update(fist: boolean, pinchRatio: number, tS: number): HandShape; reset(): void }` — `fist` 는 호출하는 쪽이 `FistDetector` 로 판정해 넘긴다.
  - `class RelativeDepth { constructor(o?: typeof config.universe.depth); update(palmWidthPx: number): number; reset(): void }` — 세계 z 오프셋을 돌려준다 (다가오면 음수).

- [ ] **Step 1: 설정 덧붙이기**

```ts
    shape: { pinchClose: 0.25, pinchOpen: 0.4, holdS: 0.06 },
    depth: { baselineSamples: 6, gain: 1.6, min: -1.2, max: 0.8 },
```

- [ ] **Step 2: 실패하는 테스트 쓰기**

```ts
// shape.test.ts
it("fist wins over pinch", () => expect(run([{ fist: true, ratio: 0.1 }])).toBe("fist"));
it("pinch needs holdS below pinchClose", () => { /* 0.2 를 0.03초 → open, 0.07초 → pinch */ });
it("stays pinch until ratio passes pinchOpen", () => { /* 0.2 → 0.35 유지 pinch → 0.45 를 holdS → open */ });
it("ambiguous shape is open", () => expect(run([{ fist: false, ratio: 0.32 }])).toBe("open"));
it("fist to open passes through no pinch frame", () => {
  // fist 뒤 ratio 0.2 가 한 프레임 끼어도 holdS 전에는 pinch 가 아니다
});
// depth.test.ts
it("is 0 while the baseline is being taken", () => { /* 첫 6표본 */ });
it("goes negative when the palm gets wider", () => expect(after(base * 1.5)).toBeCloseTo(-1.6 * Math.log(1.5)));
it("clamps depth", () => { expect(after(base * 10)).toBe(-1.2); expect(after(base / 10)).toBe(0.8); });
it("zero width keeps last depth", () => { /* 0 또는 NaN 입력 → 직전 값, 유한 */ });
it("reset takes a new baseline", () => {});
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/particle-universe/shape.test.ts src/experiments/particle-universe/depth.test.ts`
- [ ] **Step 4: 구현.** 기준 폭은 첫 `baselineSamples` 표본의 중앙값. `z = clamp(-gain * ln(width / baseline), min, max)`.
- [ ] **Step 5: 통과 확인**
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 손 모양 판정과 상대 깊이`

---

### Task 3: 손 읽기 (두 손, 세계 좌표, 속도, 회전, 예측)

**Files:**
- Modify: `src/lib/config.ts` (`universe.hand`)
- Create: `src/experiments/particle-universe/hand.ts`
- Test: `hand.test.ts`

**Interfaces:**
- Consumes: `HandSample`(`@/lib/frame`), `ShapeTracker`, `RelativeDepth`, `FistDetector`, `analyzeFist`, `palmFrame`, `pinchRatio2D`, `cursorAnchor`, `palmWidthPx`, `videoToScreen`, `OneEuroFilter`/`OneEuroFilter2D`
- Produces:
  - `interface UHand { visible: boolean; shape: HandShape; pos: Vec3; vel: Vec3; rollRate: number; normal: Vec3; tS: number }` — `pos`·`vel` 은 세계 좌표(단위/초), `rollRate` 는 손바닥 법선 둘레 각속도(rad/s), `normal` 은 세계 좌표 단위 벡터.
  - `screenToWorld(p: Vec2, viewport: Size, cam: { fovDeg: number; fill: number }): Vec2` — z=0 평면 위의 세계 x·y. 화면 가운데가 원점, 화면 위쪽이 +y.
  - `cameraDistance(cam): number` — 반지름 1 인 은하가 화면 높이의 `fill` 을 차지하는 거리.
  - `class UniverseHands { update(hands: readonly HandSample[], video: Size, viewport: Size, tS: number): readonly [UHand, UHand]; reset(): void }` — 자리 0·1 은 한번 잡히면 그 손이 사라질 때까지 같은 손을 가리킨다.
  - `predict(h: UHand, nowS: number, maxAheadS: number): Vec3` — `pos + vel * min(nowS - h.tS, maxAheadS)`

- [ ] **Step 1: 설정 덧붙이기**

```ts
    hand: {
      filter: { minCutoff: 1.5, beta: 0.05, dCutoff: 1.0 },
      velocityTauS: 0.05,
      maxAheadS: 0.05,
      lostGraceS: 0.15,
      /** 자리 잇기: 직전 위치에서 이 거리(화면 높이 비율) 안이면 같은 손 */
      matchRadius: 0.35,
    },
```

- [ ] **Step 2: 실패하는 테스트 쓰기** (랜드마크는 테스트 도우미 `makeHand({ cx, cy, width, shape, handedness })` 로 만든다)

```ts
it("maps screen center to the origin and up to +y", () => {});
it("uses the viewport passed on each update", () => { /* 같은 정규화 좌표, 다른 뷰포트 → 같은 세계 좌표 비율 */ });
it("pinch uses the thumb-index midpoint, open and fist use the palm center", () => {});
it("velocity follows a steady move", () => { /* 30fps 로 x 를 초당 1 단위 → vel.x ≈ 1 (±15%) */ });
it("velocity is zero on the first frame of a hand", () => {});
it("keeps slots by position when labels swap", () => {
  // 두 손의 handedness 가 프레임 사이에 서로 바뀌어도 자리 0·1 의 pos 가 이어지고 속도가 튀지 않는다
});
it("two hands with the same label fill both slots", () => {});
it("a hand missing for less than lostGraceS keeps its slot and state", () => {});
it("a hand missing longer becomes invisible and comes back with a fresh depth baseline", () => {});
it("rollRate is positive for a counter-clockwise turn about the normal and ~0 for a still hand", () => {});
it("predict caps the look-ahead", () => {});
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/particle-universe/hand.test.ts`
- [ ] **Step 4: 구현.** 자리 배정은 handedness 가 아니라 직전 위치와의 거리로 한다(가까운 쌍부터). 필터는 화면 좌표에 걸고 그 뒤 세계 좌표로 바꾼다. 속도는 세계 좌표 차분을 `velocityTauS` 로 평활. `rollRate` 는 손목→중지 MCP 벡터를 손바닥 평면에서 본 각도의 변화율.
- [ ] **Step 5: 통과 확인**
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 두 손 읽기 — 자리 잇기·세계 좌표·속도·회전`

---

### Task 4: 상호작용 상태 (힘의 종류, 충전, 폭발, 합치기, 배율)

**Files:**
- Modify: `src/lib/config.ts` (`universe.interact`)
- Create: `src/experiments/particle-universe/interact.ts`
- Test: `interact.test.ts`

**Interfaces:**
- Consumes: `UHand`
- Produces:
  - `type SourceKind = "none" | "repel" | "attract" | "collapse" | "merged"`
  - `interface Source { kind: SourceKind; pos: Vec3; vel: Vec3; charge: number }` — `charge` 0~1.
  - `interface Burst { pos: Vec3; power: number }` — `power` 0~1 은 한 손, 합쳐진 블랙홀은 최대 `mergedPower`.
  - `type GuideAction = "open" | "pinch" | "fist" | "two" | null`
  - `interface Interaction { sources: readonly [Source, Source]; bursts: Burst[]; scale: number; guide: GuideAction }` — 합쳐졌을 때는 `sources[0]` 이 `merged`, `sources[1]` 이 `none`.
  - `class Interactions { update(hands: readonly [UHand, UHand], dt: number): Interaction; reset(): void }`

- [ ] **Step 1: 설정 덧붙이기**

```ts
    interact: {
      minFistS: 0.25,
      chargeS: 1.5,
      mergeDist: 0.25,
      mergeBreak: 1.5,
      mergedPower: 1.6,
      scaleMin: 0.4,
      scaleMax: 2.5,
      /** 양손 벌리기: 두 손이 각각 이 속도(단위/초) 이상으로 서로 반대 방향이어야 한다 */
      spreadMinSpeed: 0.15,
    },
```

- [ ] **Step 2: 실패하는 테스트 쓰기**

```ts
it("open hand repels, pinch attracts, fist collapses", () => {});
it("fist charge reaches 1 after chargeS and stays there", () => {});
it("opening a fist held 0.25s or more bursts with power equal to charge", () => {
  // 0.75초 쥠 → power ≈ 0.5, burst.pos 는 주먹의 마지막 위치
});
it("a fist shorter than minFistS releases without a burst", () => {});
it("fist that leaves the frame releases without explosion", () => {});
it("fist to pinch does not burst and starts attracting", () => {});
it("releasing a pinch never bursts", () => {});
it("two far fists keep separate charges and burst separately", () => {});
it("two gravity sources closer than mergeDist merge at their midpoint", () => {});
it("merged charge starts from 0 at the merge", () => {});
it("merged bursts when one hand opens, with power up to mergedPower", () => {});
it("merged bursts when the hands move apart past mergeDist * mergeBreak", () => {});
it("merged pinches burst too", () => {});
it("scale grows only while both open hands move apart together", () => {
  // 두 손이 각각 0.3 단위/초로 멀어짐 → scale 이 거리 비율만큼 증가
});
it("one hand moving toward a still hand does not change scale", () => {});
it("two hands moving the same direction do not change scale", () => {});
it("scale is clamped to 0.4..2.5 and kept after a hand leaves", () => {});
it("reset restores scale 1", () => {});
it("guide is two while scaling, else the shape of the most recently changed hand", () => {});
it("ignores a dt of 0 and caps dt at 0.1", () => {});
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/particle-universe/interact.test.ts`
- [ ] **Step 4: 구현.** 배율은 두 손을 잇는 축 위의 속도 성분으로 판정한다: 두 손 모두 바깥쪽 성분 ≥ `spreadMinSpeed`(벌리기) 또는 모두 안쪽 성분 ≥ `spreadMinSpeed`(모으기)일 때만 `scale *= 현재 거리 / 직전 거리`.
- [ ] **Step 5: 통과 확인**
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 손짓 상태 — 충전·폭발·블랙홀 합치기·양손 배율`

---

### Task 5: 소용돌이 씨앗

**Files:**
- Modify: `src/lib/config.ts` (`universe.vortex`)
- Create: `src/experiments/particle-universe/vortex.ts`
- Test: `vortex.test.ts`

**Interfaces:**
- Consumes: `UHand`, `Source`
- Produces:
  - `interface Seed { pos: Vec3; axis: Vec3; strength: number }` — `strength` 0 은 빈 칸.
  - `class VortexSeeds { readonly seeds: readonly Seed[]  /* 길이 config.universe.vortex.max, 고정 */; update(hands: readonly [UHand, UHand], sources: readonly [Source, Source], dt: number): void; reset(): void }`

- [ ] **Step 1: 설정 덧붙이기**

```ts
    vortex: {
      max: 8,
      tauS: 2.5,
      /** 빠른 쓸기: 이 속도 이상으로 spacing 만큼 갈 때마다 하나 */
      sweepSpeed: 1.2,
      spacing: 0.25,
      /** 손목 돌리기: 이 각속도 이상이면 손 위치에 씨앗을 유지 */
      rollRate: 2.0,
      /** 중심에 머무르기: 은하 중심에서 이 거리 안의 편 손 */
      coreRadius: 0.3,
    },
```

- [ ] **Step 2: 실패하는 테스트 쓰기**

```ts
it("a slow open hand leaves no seed", () => {});
it("a fast sweep drops a seed every spacing along the path", () => { /* 1 단위를 2 단위/초로 → 씨앗 4개 */ });
it("sweep seed axis is perpendicular to the motion, alternating sign", () => {});
it("rolling the hand keeps one seed at the hand with the palm normal as axis, signed by roll direction", () => {});
it("an open hand resting in the core seeds a swirl along the galaxy rotation", () => {});
it("seeds decay with tauS and free their slot below 0.02", () => {});
it("never exceeds max; the weakest seed is replaced", () => {});
it("fist and pinch hands drop no seeds", () => {});
it("an invisible hand drops no seeds and existing seeds keep decaying", () => {});
```

- [ ] **Step 3: 실패 확인** — `pnpm vitest run src/experiments/particle-universe/vortex.test.ts`
- [ ] **Step 4: 구현**
- [ ] **Step 5: 통과 확인**
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 손이 지나간 자리에 남는 소용돌이 씨앗`

---

### Task 6: 품질 단계

**Files:**
- Modify: `src/lib/config.ts` (`universe.quality`)
- Create: `src/experiments/particle-universe/quality.ts`
- Test: `quality.test.ts`

**Interfaces:**
- Produces:
  - `const TIERS = [144, 224, 316] as const` (텍스처 한 변. 입자 수 20,736 / 50,176 / 99,856)
  - `class QualityGovernor { constructor(startTier?: number, o?: typeof config.universe.quality); readonly tier: number; sample(dtS: number): number | null }` — 단계가 바뀌면 새 단계, 아니면 `null`.

- [ ] **Step 1: 설정 덧붙이기**

```ts
    quality: { startTier: 1, probeS: 2.5, upBelowMs: 12, downAboveMs: 20, downHoldS: 3, stallMs: 250 },
```

- [ ] **Step 2: 실패하는 테스트 쓰기**

```ts
it("starts at tier 1", () => {});
it("goes up once after the probe if the median frame is under 12ms", () => {});
it("goes down after the probe if the median frame is over 20ms", () => {});
it("after the probe, drops one tier only after 3s above 20ms", () => {});
it("never goes up again after the probe", () => {});   // 오르내림 반복 방지
it("ignores stalls", () => { /* 250ms 넘는 표본은 버린다: 탭 전환 한 번으로 내려가지 않는다 */ });
it("stays within 0..2", () => {});
```

- [ ] **Step 3~5: 실패 확인 → 구현 → 통과 확인** — `pnpm vitest run src/experiments/particle-universe/quality.test.ts`
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 기기 성능에 따른 입자 수 단계`

---

### Task 7: GPU 시뮬레이션과 가만히 도는 은하 (화면에 처음 보이는 단계)

**Files:**
- Modify: `src/lib/config.ts` (`universe.physics`, `universe.look`), `src/lib/archive/experiments.ts` (끝에 항목 추가), `src/components/lab/ExperimentView.tsx` (한 줄 추가)
- Create: `src/experiments/particle-universe/shaders.ts`, `sim.ts`, `UniverseScene.tsx`, `ParticleUniverse.tsx`, `particle-universe.module.css`

**Interfaces:**
- Consumes: `makeGalaxy`, `TIERS`, `cameraDistance`
- Produces:
  - `interface SimUniforms { timeS: number; dt: number; scale: number; sources: readonly [Source, Source]; bursts: readonly Burst[]; seeds: readonly Seed[] }`
  - `class UniverseSim { constructor(gl: WebGLRenderer, size: number, seed: number); step(u: SimUniforms): void; readonly positions: Texture; readonly velocities: Texture; readonly size: number; dispose(): void }`
  - `isSupported(gl: WebGLRenderer): boolean` — WebGL2 이고 `EXT_color_buffer_float` 가 있을 때 true.
  - `default export function ParticleUniverse()`

- [ ] **Step 1: 설정 덧붙이기**

```ts
    physics: {
      maxDt: 1 / 30,
      /** 제 궤도: 각속도 = omega / (r + omegaSoft), 안쪽이 빠르다 */
      omega: 0.22,
      omegaSoft: 0.35,
      /** 제자리로 끌리는 힘 = homeK * d / (1 + d / homeSat). 멀리 간 입자일수록 늦게 돌아온다 */
      homeK: 2.2,
      homeSat: 0.6,
      /** 제 궤도 속도에 맞춰지는 감쇠 (1/초) */
      homeDamp: 1.1,
    },
    look: { pointPx: 2.2, pointJitter: 0.6, exposure: 1.0 },
```

- [ ] **Step 2: `shaders.ts` — 속도·위치 셰이더.** 입자마다 `home = tilt(scale * r * (cos θ, sin θ), height)`, `θ = phase + timeS * omega / (r + omegaSoft)`. 속도 셰이더는 이 태스크에서 제자리 힘과 `homeDamp` 만 적용한다. `dt` 는 `maxDt` 로 자른다 (Review Focus 2). 제 궤도 자료(`[r, phase, height, rand]`)는 별도 `DataTexture`(RGBA32F)로 넘긴다. 초기 위치는 `timeS = 0` 의 제자리, 초기 속도는 제 궤도 속도.
- [ ] **Step 3: `sim.ts` — `UniverseSim`.** `GPUComputationRenderer` 에 변수 두 개(`texturePosition`, `textureVelocity`)를 서로 의존으로 등록한다. `init()` 이 오류 문자열을 돌려주면 던진다.
- [ ] **Step 4: `UniverseScene.tsx`.** `<Canvas>` 는 지구본(`GlobeScene.tsx`)과 같은 옵션에 `camera={{ fov: 45, position: [0, 0, cameraDistance(cam)] }}`. `Points` 는 입자마다 텍스처 좌표(uv) 속성만 갖고, 정점 셰이더가 위치 텍스처를 읽는다. 재질은 `ShaderMaterial`, `AdditiveBlending`, `depthWrite: false`, 둥근 점(가장자리 부드럽게). 색은 이 태스크에서는 `r` 로만 정한다: 중심 금빛(#ffd27a) → 주황 → 청록 → 파랑 → 가장자리 보라(#7a4dff). 점 크기는 `pointPx * (1 + pointJitter * rand)` 에 원근 보정.
- [ ] **Step 5: `ParticleUniverse.tsx` 와 등록.** 루트 `div` 에 검은 배경. `experiments.ts` 끝에 추가:

```ts
  {
    slug: "particle-universe",
    no: "016",
    title: "입자 우주",
    kind: "experience",
    status: "live",
    since: "2026-11",
    summary:
      "천천히 도는 나선 은하에 손을 넣습니다. 편 손은 입자를 물처럼 비켜 흐르게 하고, 집게손은 중력을 만들고, 주먹은 은하를 삼켰다가 초신성으로 터뜨립니다.",
    glyph: { pose: "open", pair: true },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손을 보여 주세요.",
      "손을 펴고 은하 속으로 천천히 넣거나 빠르게 쓸어 보세요.",
      "엄지와 검지를 모으면 입자가 손끝으로 모여듭니다.",
      "주먹을 쥐고 기다렸다가 확 펼쳐 보세요.",
      "두 손을 펴고 함께 벌리면 은하가 커집니다. R 키는 처음 상태, H 는 사용법 숨기기예요.",
    ],
    defaults: { debug: false },
  },
```

`ExperimentView.tsx` 의 `VIEWS` 에 `"particle-universe": dynamic(() => import("@/experiments/particle-universe/ParticleUniverse"), { ssr: false }),` 추가. `experiments.test.ts` 가 번호·slug 중복을 검사하면 통과하는지 본다.

- [ ] **Step 6: 확인.** `pnpm typecheck && pnpm lint && pnpm test` → 모두 통과. `pnpm dev` 로 `/lab/particle-universe` 를 열어 눈으로 확인한다:
  - 검은 화면 가운데에 기울어진 나선 은하가 천천히 돈다. 중심이 촘촘하고 팔과 팔 사이 빈 공간이 보인다. 점이 낱낱이 구분된다 (안티골 1).
  - 1분을 두어도 모양이 무너지거나 퍼지지 않는다.
  - 탭을 10초 가렸다 돌아와도 입자가 튀지 않는다.
  - 카메라가 없는 환경이라 화면을 직접 볼 수 없으면 그 사실을 보고한다. 봤다고 쓰지 않는다.
- [ ] **Step 7: 커밋 메시지 제안** — `입자 우주(016): GPU 입자 은하가 천천히 돎`

---

### Task 8: 손의 힘을 셰이더에 연결

**Files:**
- Modify: `src/lib/config.ts` (`universe.force`), `shaders.ts`, `sim.ts`, `UniverseScene.tsx`

**Interfaces:**
- Consumes: `UniverseHands`, `predict`, `Interactions`, `VortexSeeds`, `SimUniforms`
- Produces: `interface Runtime { hands: UniverseHands; interact: Interactions; vortex: VortexSeeds; last: Interaction | null; lastDetect: number }`, `createRuntime(): Runtime`, `resetUniverse(rt: Runtime, sim: UniverseSim): void` (은하를 처음 상태로: 텍스처 재초기화, 배율 1, 씨앗 비움)

- [ ] **Step 1: 설정 덧붙이기**

```ts
    force: {
      repel: { radius: 0.38, strength: 5.0, deflect: 0.8, drag: 3.0, dragFullSpeed: 1.5 },
      attract: { radius: 0.9, strength: 2.4, soft: 0.07, swirl: 1.4, core: 0.05 },
      collapse: { strength: 7.0, soft: 0.1, core: 0.07, coreDamp: 6.0, swirl: 2.0 },
      merged: { strengthMul: 2.2, coreMul: 1.5, swirlMul: 2.5 },
      burst: { speed: 4.5, radius: 0.6, jitter: 0.35 },
      vortex: { radius: 0.3, strength: 5.0 },
    },
```

- [ ] **Step 2: `useFrame` 순서.** (1) `frame.detectCount` 가 바뀐 프레임에만 `hands.update` → `interact.update` → `vortex.update`. (2) **매 프레임** 손 위치를 `predict(h, 지금 시각, maxAheadS)` 로 다시 구해 유니폼에 넣는다 (안티골 4). (3) `sim.step`. `bursts` 는 생긴 프레임의 `step` 한 번에만 넘긴다.
- [ ] **Step 3: 속도 셰이더에 힘 더하기.** 손 2개, 씨앗 8개, 폭발 2개를 고정 길이 유니폼 배열로 받는다. 종류별 식 (`d` 는 손까지 거리, `n` 은 손에서 입자로 향하는 단위 벡터, `w(x) = (1 - x²)²`, x ≥ 1 이면 0):
  - **repel**: `a += strength * w(d/radius) * n`. 손에 대한 상대 속도 `vr = v - vHand` 가 손을 향하면(`dot(vr, n) < 0`) 그 성분의 `deflect * w` 만큼을 빼서 접선 방향으로 흐르게 한다. `a += drag * w * min(|vHand| / dragFullSpeed, 1) * (vHand - v)`. 반발은 벽이 아니라 기울기다: 중심에서도 `strength` 는 유한하다 (안티골 7).
  - **attract**: `a -= strength * w(d/radius) * n * d / (d² + soft²)` 에 길이 보정. `d < core` 에서는 인력을 0 으로 줄이고, 카메라 축 둘레 접선 가속 `swirl * w` 를 더해 덩어리가 한 점에 겹치지 않고 돈다.
  - **collapse**: 거리 제한 없이 `a -= strength * (0.4 + 0.6 * charge) * n * d / (d² + soft²)`. `d < core * (1.6 - 0.6 * charge)` 에서는 인력을 끄고 `coreDamp` 로 감쇠해 구체를 이룬다 (오래 쥘수록 작고 단단하다). 접선 `swirl`.
  - **merged**: collapse 에 `strengthMul`, `coreMul`, `swirlMul` 을 곱한다.
  - **burst**: `v += power * speed * w(d/(radius * (1 + power))) * normalize(n + jitter * 입자별 난수 벡터)`.
  - **seed**: `a += seed.strength * strength * exp(-(d/radius)²) * cross(axis, 입자 - seed.pos)`.
  - 배율: 제자리 반지름에 `scale` 을 곱한다. 입자는 새 자리로 끌려간다.
- [ ] **Step 4: R 키.** `ParticleUniverse.tsx` 에 지구본과 같은 방식(`isTypingTarget`, `shortcutKey`)으로 R → `resetUniverse`.
- [ ] **Step 5: 확인.** `pnpm typecheck && pnpm lint && pnpm test`. 브라우저에서 설계 4.1 표를 한 줄씩 해 보고 각 줄의 결과를 보고한다. 특히:
  - 편 손을 넣으면 구멍이 아니라 비켜 흐르는 자국이 난다. 손을 빼면 다시 채워진다.
  - 빠르게 쓸면 뒤에 소용돌이가 2~3초 남는다.
  - 주먹 → 구체, 펼침 → 폭발, 3~8초 뒤 나선으로 돌아온다. 0.2초 스친 주먹은 폭발하지 않는다.
  - 양손을 벌려 키운 뒤 한 손을 중심에 넣어도 은하가 줄지 않는다 (설계 1절의 장면).
  - 손이 없는 채로 2분 두면 처음과 같은 은하다.
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 편 손은 밀어내고 집게는 끌어당기고 주먹은 삼켰다 터뜨림`

---

### Task 9: 빛 — 색, 잔상, 번짐, 깊이감

**Files:**
- Modify: `src/lib/config.ts` (`universe.look` 에 덧붙임), `shaders.ts`, `UniverseScene.tsx`

**Interfaces:**
- Consumes: `UniverseSim.positions`, `UniverseSim.velocities`, `Runtime.last`

- [ ] **Step 1: 설정 덧붙이기** (`look` 안)

```ts
      speedBlue: 1.6,          // 이 속도에서 완전히 파랑·보라
      hot: { radius: 0.12, gain: 2.5 },   // 중력원 가까이의 금빛 달아오름
      afterimageDamp: 0.86,
      bloom: { strength: 0.55, radius: 0.5, threshold: 0.82 },
      fog: { near: 0.6, far: 2.4, minBrightness: 0.35 },
      parallax: 0.12,          // 손 위치에 따른 카메라 이동 (세계 단위)
      shadow: { radius: 0.22, dim: 0.35 },
      handGlow: 0.25,
```

- [ ] **Step 2: 색.** 정점 셰이더가 속도 텍스처도 읽는다. 기본색(반지름 그라데이션)에서 속도 `|v - 제 궤도 속도| / speedBlue` 만큼 파랑·보라로 옮긴다. 중력원(attract·collapse·merged)에서 `hot.radius` 안의 입자는 금빛·흰빛으로 `hot.gain` 만큼 밝힌다. 폭발 직후 중심의 느린 입자가 금빛·주황, 멀리 나는 입자가 파랑·보라가 되는 것은 이 두 규칙에서 나온다.
- [ ] **Step 3: 후처리.** `EffectComposer`: `RenderPass` → `AfterimagePass(afterimageDamp)` → `UnrealBloomPass(bloom)` → `OutputPass`. `useFrame(..., 1)` 로 R3F 의 기본 렌더를 대신한다. 창 크기가 바뀌면 `composer.setSize` 와 `setPixelRatio` 를 다시 부른다 (Review Focus 5). 번짐 문턱은 평소 은하에 걸리지 않을 만큼 높게 둔다: 손이 없을 때 점이 뿌옇게 뭉치면 문턱을 올린다 (설계 6절 "또렷한 점이 번짐보다 먼저").
- [ ] **Step 4: 깊이감.** (가) 카메라에서 먼 입자는 `fog` 에 따라 어둡게, 점 크기는 원근. (나) 보이는 손들의 평균 화면 위치에 따라 카메라를 `parallax` 만큼 반대쪽으로 부드럽게(시상수 0.25초) 옮기고 원점을 보게 한다. (다) 보이는 손마다 그 위치에 희미한 빛 덩어리(`handGlow`, 가산 혼합 스프라이트)를 그린다. (라) 정점 셰이더에서 카메라→입자 선분이 손 위치에서 `shadow.radius` 안을 지나고 입자가 손보다 카메라에서 멀면 밝기에 `shadow.dim` 을 곱한다.
- [ ] **Step 5: 확인.** `pnpm typecheck && pnpm lint && pnpm test`. 브라우저에서:
  - 평소에는 꼬리가 거의 없고 점이 또렷하다. 폭발·쓸기에서 긴 꼬리가 난다.
  - 손을 카메라 쪽으로 내밀면 손의 빛 덩어리가 은하 안으로 들어가고, 손 뒤 입자가 어두워지며 손 앞 입자는 밝게 지나간다. 크기만 변하는 2D 확대로 보이지 않는다 (안티골 3).
  - 집게로 모은 덩어리는 금빛으로 달아오르고 편 손 자리는 색이 변하지 않는다 (안티골 5).
  - 창 크기를 바꿔도 손 위치와 화면이 맞고 화면이 늘어나거나 흐려지지 않는다.
- [ ] **Step 6: 커밋 메시지 제안** — `입자 우주(016): 속도에 따른 색, 잔상과 번짐, 손 뒤 입자가 어두워지는 깊이감`

---

### Task 10: 사용법 카드, 품질 전환, 디버그, 마무리

**Files:**
- Modify: `ParticleUniverse.tsx`, `UniverseScene.tsx`, `particle-universe.module.css`

**Interfaces:**
- Consumes: `QualityGovernor`, `TIERS`, `isSupported`, `GuideAction`, `HandGlyph`(`@/components/archive/HandGlyph`), `useStatus`

- [ ] **Step 1: 사용법 카드.** 지구본(`GestureGlobe.tsx` 의 `GUIDE`, `gesture-globe.module.css`)과 같은 모양으로 왼쪽에 둔다. 밝힐 줄은 `Runtime.last.guide` 를 0.1초마다 읽어 DOM 의 `data-active` 를 직접 바꾼다 (React state 아님). H 키로 숨긴다. 줄은 네 개:

| action | pose | 문구 |
|---|---|---|
| `open` | open | 편 손을 넣어 휘젓기 |
| `pinch` | pinch | 엄지·검지로 끌어모으기 |
| `fist` | fist | 주먹 쥐었다 확 펼치기 |
| `two` | open (pair) | 두 손을 함께 벌려 키우기 |

블랙홀 합치기와 "오래 쥘수록 큰 폭발"은 적지 않는다.
- [ ] **Step 2: 웹캠 영상 기본 숨김.** 진입할 때 `useStatus.getState().showVideo` 가 true 면 `toggleVideo()` 하고, 나갈 때 진입 당시 값으로 되돌린다. V 키는 그대로 동작한다.
- [ ] **Step 3: 품질 전환.** `useFrame` 에서 `governor.sample(delta)`. 단계가 바뀌면 React state `tier` 를 바꿔 `UniverseSim` 과 `Points` 를 새 크기로 다시 만든다 (이전 것은 `dispose`). 배율과 씨앗은 유지한다.
- [ ] **Step 4: 미지원 기기.** `isSupported(gl)` 가 false 면 캔버스 대신 `이 브라우저에서는 입자 우주를 돌릴 수 없어요. (WebGL2 부동소수 텍스처가 필요합니다)` 를 보여 준다. `UniverseSim` 생성이 던져도 같은 문구를 보여 준다.
- [ ] **Step 5: 디버그 줄.** 공용 뼈대 오버레이(D)는 그대로 두고, D 가 켜져 있을 때 지구본의 `DEBUG_ROWS` 방식으로 표를 보여 준다: 손 모양(두 손), 충전량, 상대 깊이, 배율, 씨앗 수, 입자 수, fps.
- [ ] **Step 6: 전체 확인.** `pnpm typecheck && pnpm lint && pnpm test && pnpm build` → 모두 통과. 브라우저에서 설계 2절 안티골 10가지와 1절 "가장 중요한 장면"을 하나씩 확인해 항목별로 통과·미흡·확인 못 함을 보고한다. React DevTools Profiler 로 손을 움직이는 동안 리렌더가 없는지 본다 (안티골 10).
- [ ] **Step 7: 커밋 메시지 제안** — `입자 우주(016): 손으로 만지는 나선 은하 — 편 손은 밀어내고 집게는 끌어당기고 주먹은 삼켰다 터뜨림`
