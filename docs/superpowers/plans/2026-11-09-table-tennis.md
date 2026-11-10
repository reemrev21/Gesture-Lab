# 제스처 탁구 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 웹캠 앞에서 손을 라켓처럼 휘둘러 컴퓨터 상대와 11점 탁구 경기를 하는 게임을 `/lab/table-tennis` 에 더한다.

**Architecture:** 물리·규칙·입력 해석·타구 계산·상대 AI·경기 진행은 `src/lib/table-tennis/` 의 순수 TS(미터, 초)다. 화면은 `src/experiments/table-tennis/` 의 R3F 장면 + DOM HUD 이고, `useFrame` 루프 하나가 `frame.hands` 를 읽어 라켓을 갱신하고 `TableTennisGame.step()` 을 돌린 뒤 이벤트로 소리·HUD 를 움직이고 메시 위치를 옮긴다.

**Tech Stack:** Next.js 16.4.5, React 19, TypeScript, vitest, @react-three/fiber 9 / drei 10 / three 0.187, Web Audio, MediaPipe 손 랜드마크.

**Spec:** `docs/superpowers/specs/2026-11-09-table-tennis-design.md`

## Global Constraints

- 공용 파일(`experiments.ts`, `ExperimentView.tsx`)은 Edit 로 덧붙이기만 한다. `frame.ts`·`pipeline.ts`·`config.ts`·`src/lib/blade/*` 는 고치지 않는다.
- 새 의존성 금지. 서버 코드·랭킹 없음.
- 매 프레임 값은 React state 에 넣지 않는다 (ref 로 DOM 직접 갱신).
- 무작위는 모두 `rng: () => number` 주입. 테스트는 시드 RNG(`mulberry32(seed)`, Task 1 에서 정의)로 결정적.
- 좌표계(모든 lib 공통): 미터, `y` 위, 바닥 `y=0`, 탁구대 윗면 `y=0.76`. `x` 는 플레이어가 보는 화면 오른쪽이 +. `z` 는 플레이어 쪽이 +: 플레이어 끝선 `z=+1.37`, 네트 `z=0`, 상대 끝선 `z=-1.37`. 카메라 `(0, 1.4, 1.97)`.
- 중력 9.81 그대로, 시뮬레이션 시간 배율 없음 (공 속도로 난이도 조절). 물리 고정 간격 1/240초.
- 단축키는 `shortcutKey`·`isTypingTarget` 로. 음소거 저장 키는 `MUTED_STORAGE_KEY`.
- 기준선(2026-11-09): `pnpm test` 74 파일 813 통과, `pnpm typecheck` 오류 0. 이를 깨지 않는다.
- **커밋·스테이징 하지 않는다** (사용자 규칙). 각 Task 끝의 커밋 단계는 "제안 메시지 기록"으로 대신한다.

## Review Focus

1. 빠른 공(30m/s)이 네트·테이블·타격면을 한 간격에 뛰어넘어 판정이 빠지는 것 → Task 2 "터널링 없음" 테스트, Task 8 "타격면 교차는 간격 사이에서도 잡힌다" 테스트.
2. 웹캠 지연으로 늦게 들어온 스윙이 헛스윙 처리되는 것 → Task 8 "늦추기 창 안에서 시작한 스윙은 맞는다", "창 끝까지 스윙 없으면 블록".
3. 상대가 받을 수 없는 짧은 공(끝선 앞 두 번 튐)을 보내는 것 → Task 7 "AI 목표는 늘 타격면까지 닿는다" (1000회 시드 반복).
4. 손이 잠깐 사라지거나 좌우가 한 프레임 뒤바뀔 때 라켓이 튀고 가짜 스윙이 생기는 것 → Task 5 "끊김 뒤 첫 표본은 스윙이 아니다", "한 손만 보이면 직전 손 유지".
5. 실점 이유가 실제 원인과 다른 것 (안 튀고 끝선 넘은 공에 휘둘러 "못 받음"이 뜨는 것 등) → Task 4 이유별 테스트 전부.

---

### Task 1: 상수 · 벡터 · RNG

**Files:** Create `src/lib/table-tennis/constants.ts`, `src/lib/table-tennis/vec.ts`, `src/lib/table-tennis/rng.ts`, `src/lib/table-tennis/vec.test.ts`.

**Produces:**
- `TT` (constants.ts, `as const`): `table {length 2.74, width 1.525, top 0.76, halfL 1.37, halfW 0.7625}`, `net {height 0.1525}`, `ball {r 0.02, m 0.0027}`, `air {g 9.81, kDrag 0.14, kMagnus 0.0035, spinDecay 0.4}`, `bounce {e 0.89, mu 0.25}`, `dt 1/240`, `camera {pos [0,1.4,1.97], lookAt [0,0.76,-0.6], fov 50}`.
- `INPUT`: `zone {x0 0.15, x1 0.85, y0 0.15, y1 0.85}`(거울 영상 정규화 좌표), `plane {xMin -0.9, xMax 0.9, yMin 0.76, yMax 1.36}`, `filter {minCutoff 1.0, beta 0.5, dCutoff 1.0}`(미터 단위 One Euro), `swing {enter 1.0, exit 0.5, maxGapS 0.25, jumpFrac 0.4, avgFrames 3, speedMax 4.0}`(짧은 변/초), `spinAngleDeg 30`.
- `HIT`: `radius 0.25, approach 0.25, slow 0.35, graceS 0.12, serveZ 1.5, tossRise 0.3, tossY 0.91`.
- `SHOT`: `playerSpeed [4, 14]`, `serveSpeed [3, 7]`, `spinMax 180`, `driveSpin 30`, `sideSpinRally 0.25`(사이드스핀 비율), `blockSpeedK 0.5`, `blockSpinReturn 0.5`.
- `DIFF: Record<Difficulty, {oppSpeed: [number, number]; reactionS; moveSpeed; reach; baseErr; kSpeed; kSpin; kMove; spinMax; cornerBias}>` — easy `{[5,7], 0.35, 1.2, 0.3, 0.08, 0.02, 0.15, 0.1, 60, 0.2}`, normal `{[6,9], 0.25, 1.8, 0.3, 0.05, 0.02, 0.2, 0.08, 120, 0.5}`, hard `{[8,12], 0.15, 2.6, 0.32, 0.03, 0.015, 0.2, 0.05, 200, 0.8}`. `type Difficulty = "easy" | "normal" | "hard"`.
- `POINT_PAUSE_S 1.2`, `OPP_SERVE_DELAY_S 1.0`.
- vec.ts: `Vec3`(= `@/lib/gesture/types` 의 Vec3 재수출), `add, sub, scale, dot, cross, len, norm, v3(x,y,z)` — 새 객체를 돌려주는 순수 함수.
- rng.ts: `mulberry32(seed: number): () => number`, `gauss(rng): number`(Box–Muller).

- [ ] 테스트: `cross(x̂, ŷ) = ẑ`, `len(v3(3,4,0)) = 5`, `mulberry32(1)` 같은 시드 같은 수열, 값 ∈ [0,1), `gauss` 1만 개 평균 |m|<0.05·표준편차 0.95~1.05.
- [ ] `pnpm vitest run src/lib/table-tennis` → FAIL → 구현 → PASS.
- [ ] 제안 커밋: `탁구: 상수·벡터·시드 난수`

### Task 2: 공 물리

**Files:** Create `src/lib/table-tennis/physics.ts`, `physics.test.ts`.

**Consumes:** `TT`, vec.

**Produces:**
- `interface Ball { p: Vec3; v: Vec3; w: Vec3 }` (w: 회전 rad/s, 오른손 법칙. 톱스핀으로 +z→−z 로 가는 공은 w.x < 0).
- `type Side = "player" | "opp"`; `sideOf(z): Side` (z>0 플레이어).
- `type PhysEvent = { type: "table"; side: Side; p: Vec3; speed: number } | { type: "net"; p: Vec3; speed: number; cord: boolean } | { type: "floor"; p: Vec3; speed: number } | { type: "cross"; plane: "player" | "opp"; p: Vec3; tFrac: number }`. `cross` 는 공이 `z=±1.37` 평면을 바깥쪽으로 지날 때.
- `stepBall(ball: Ball, dt: number): PhysEvent[]` — `ball` 을 제자리에서 갱신, 내부에서 `TT.dt` 로 쪼갠다. 힘: 중력, `−kDrag|v|v`, `kMagnus (w × v)`, 회전 감쇠 `w *= exp(−spinDecay·dt)`.
- 테이블 바운드: 공 아래 끝이 윗면을 지나고 `|x|≤halfW, |z|≤halfL` 이면. 수직 `v.y = −e·v.y`. 접촉점 미끄럼 속도 `v_t + w × (−r ŷ)` 에 마찰 충격(최대 `mu(1+e)|v_y|`, 속이 빈 구 I=⅔mr² 로 굴림 조건까지)으로 수평 속도·회전을 함께 바꾼다. 네트: `|z| ≤ r` 이고 `y ≤ top+net.height` 이면 z 반사(반발 0.1)·속도 손실, 윗변 r 이내면 `cord: true`(z 속도 50% 유지, y 위로 소량). 바닥: `y ≤ r` 에서 반발 0.6, 이벤트.
- 한 간격 안에서 평면을 넘으면 선형 보간으로 접촉 시점을 잡아 판정한다 (터널링 방지).
- `simulate(ball: Ball, maxS: number, stopOn?: (e: PhysEvent) => boolean): { events: PhysEvent[]; ball: Ball }` — 복사본으로 미리 굴려 보기 (Task 3·7 이 씀).

- [ ] 테스트(스펙 6절 성질):
  - 무회전 공을 `(0,1.0,1.2)` 에서 `v=(0,1,−6)` 으로: 첫 table 이벤트 side `"opp"`.
  - 같은 발사에 톱스핀 `w=(−150,0,0)` 은 첫 바운드 z 가 무회전보다 큼(덜 감), 백스핀 `(150,0,0)` 은 작음(더 감).
  - 연직 낙하(0.3m→테이블) 무회전: 튀어 오른 높이 비 ≈ e² (0.79±0.03, 공기저항 고려).
  - 바운드 직후 수평 속도: 톱스핀 공은 늘고, 백스핀 공은 준다(같은 입사).
  - 사이드스핀 `w=(0,100,0)` 공은 x 로 휜다 (부호 확인: `w × v` 방향).
  - 터널링 없음: `v=(0,0,−30)`, 높이 top+0.05 에서 네트 이벤트가 반드시 1번.
  - `cross` 이벤트: 플레이어 쪽으로 오는 공이 `z=1.37` 을 지날 때 1번.
  - 중력: 진공 비교용으로 kDrag=kMagnus=0 상태가 아니어도 `TT.air.g === 9.81`.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 공 물리 (공기저항·마그누스·바운드 마찰·네트)`

### Task 3: 목표 지점 역산

**Files:** Create `src/lib/table-tennis/aim.ts`, `aim.test.ts`.

**Consumes:** `simulate`, `Ball`.

**Produces:**
- `solveLaunch(from: Vec3, target: { x: number; z: number }, speed: number, w: Vec3): Vec3 | null` — 속력 `speed` 고정, 위아래 각(−20°~+45°)과 좌우 각을 반복(이분법/할선)으로 맞춰 **첫 테이블 바운드**가 target 에서 2cm 이내가 되는 속도 벡터. 못 맞추면 null.
- `solveServe(from: Vec3, firstBounce: { x; z }, speed, w): Vec3 | null` — 같은 방식, 첫 바운드가 서버 쪽 target.
- `landsDeep(ball: Ball, receiver: Side): boolean` — 첫 바운드가 receiver 쪽이고, 그 뒤 receiver 끝선 평면을 테이블 윗면보다 높게 지나면 true (두 번째 바운드가 끝선 앞이면 false).

- [ ] 테스트: 무회전·톱스핀·백스핀 각각 `from (0,1.0,1.37)`, target `(0.3,−0.8)`, speed 8 → 결과로 simulate 한 첫 바운드가 target 2cm 이내. speed 2 로 target `(0,−1.3)` 은 null(도달 불가). `solveServe` 가 첫 바운드 플레이어 쪽 `z=0.8` 에 맞춘다. `landsDeep`: 네트 근처 짧은 백스핀 공 false, 보통 드라이브 true.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 목표 지점 역산`

### Task 4: 심판 · 경기 점수

**Files:** Create `src/lib/table-tennis/rules.ts`, `rules.test.ts`.

**Consumes:** `PhysEvent`, `Side`.

**Produces:**
- `type Player = "player" | "opp"`. `type PointReason = "net" | "out" | "double" | "missed" | "no-own-bounce" | "volley"`. `REASON_LABEL: Record<PointReason, string>` = `{ net: "네트", out: "아웃", double: "두 번 튐", missed: "못 받음", "no-own-bounce": "내 쪽에 안 튐", volley: "튀기 전에 침" }` (실점한 쪽 기준 문구; 상대 실점이면 HUD 가 "상대 " 를 앞에 붙인다).
- `class Referee` — `startServe(server: Player)`, `onHit(by: Player): Verdict | null`, `onPhys(e: PhysEvent): Verdict | null`. `type Verdict = { kind: "point"; winner: Player; loser: Player; reason: PointReason } | { kind: "let" }`. 상태: 서브 단계(서버 쪽 바운드 1 → 네트 넘어 리시버 쪽 바운드 1), 랠리 단계(친 쪽의 반대 쪽에 바운드 1회 기대).
- 규칙 (스펙 5절):
  - 서브: 서버 쪽 바운드 없이 리시버 쪽/밖 → `no-own-bounce`. 서버 쪽 두 번 → `double`. 네트에 cord 로 닿고 리시버 쪽 들어가면 `let`, 네트 맞고 못 넘으면 `net`.
  - 랠리: 친 공이 상대 쪽에 안 떨어지고 floor·cross → 친 쪽 `out`; 네트 막힘 → `net`(네트 맞고 넘어가 바운드하면 유효). 리시버 쪽 바운드 뒤 리시버가 못 치고 끝선 cross 또는 floor → 리시버 `missed`; 리시버 쪽 두 번 → 리시버 `double`.
  - 리시버 쪽 바운드 없이 리시버 끝선 `cross` → 친 쪽 `out` (휘둘렀든 아니든; 게임은 이 공에 타격 판정을 하지 않는다, Task 8).
  - `onHit` 가 리시버 쪽 바운드 전에 오면 `volley` (타격면이 끝선이라 정상 흐름엔 없지만 방어).
- `class MatchScore` — `points: Record<Player, number>`, `add(winner)`, `server(): Player` (첫 서버 플레이어, 합계 2점마다 교대, 둘 다 10 이상이면 1점마다), `over(): Player | null` (11 이상 & 2점 차).

- [ ] 테스트: 위 각 이유마다 이벤트 열 → Verdict 1개씩. let. 정상 서브→리턴→리턴 랠리에서 verdict null 유지. `MatchScore`: 0:0 플레이어, 2점 뒤 상대, 4점 뒤 플레이어, 10:10 이후 매 점 교대, 11:9 끝, 11:10 안 끝, 12:10 끝.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 심판과 11점 경기 점수`

### Task 5: 라켓 입력 (손 → 타격면 · 스윙)

**Files:** Create `src/lib/table-tennis/paddle.ts`, `paddle.test.ts`.

**Consumes:** `HandSample`(`@/lib/frame`), `cursorAnchor`, `assignSlots`(`@/lib/blade/hands`, 가져다 쓰기만), `OneEuroFilter2D`, `INPUT`, `Hand`.

**Produces:**
- `readPaddleHand(hands: readonly HandSample[], chosen: Hand, solo: Hand | null): { pt: Vec2 /* 정규화 영상 좌표, 거울 전 */ } | null` — `assignSlots` 결과의 `picked[chosen]`, 손바닥 중심(`palmCenter`).
- `toPlane(pt: Vec2): { x: number; y: number }` — 거울(`1−x`) 후 `INPUT.zone` → `INPUT.plane` 선형, 범위 밖은 자름. 화면 위쪽이 높은 y.
- `interface SwingSample { speed: number; dir: Vec2 /* 화면 단위벡터, y 아래 + */; speedNorm: number /* (speed−enter)/(speedMax−enter) 0~1 */ }`.
- `class PaddleTracker` — `update(pt: Vec2 | null, frameTimeS: number, nowMs: number, video: Size): void`; 필드 `visible`, `pos {x,y}`(필터 후 평면 좌표), `swinging`, `started`(이번 갱신에 시작), `swing: SwingSample | null`(스윙 중 최근 `avgFrames` 평균), `reset()`. 속도 = 정규화 좌표 차를 영상 픽셀로 바꿔 짧은 변으로 나눈 값/초 (`frameTimeS` 차). 히스테리시스 `enter/exit`, `maxGapS` 초과 끊김·`jumpFrac` 넘는 점프 뒤 첫 표본은 속도 0.

- [ ] 테스트: zone 모서리 → plane 모서리 (거울 확인: 영상 x=0.15 → plane xMax). 1.2 속도 이동 → `started` true 1번, 0.7 유지, 0.4 해제. 0.3초 끊김 뒤 첫 표본 swinging false. 점프 무시. 한 손만 보이고 라벨이 뒤바뀌어도 solo 손이면 계속 잡힘. 위로 빠르게 움직이면 `dir.y < 0`.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 손바닥 중심으로 라켓 위치와 스윙 읽기`

### Task 6: 스윙 → 타구

**Files:** Create `src/lib/table-tennis/shot.ts`, `shot.test.ts`.

**Consumes:** `SwingSample`, `solveLaunch`, `solveServe`, `Ball`, `SHOT`, `INPUT.spinAngleDeg`, `gauss`.

**Produces:**
- `type ShotKind = "topspin" | "backspin" | "drive" | "sidespin" | "block"`. `SPIN_LABEL: Record<ShotKind, string>` = `{ topspin: "톱스핀", backspin: "백스핀", drive: "드라이브", sidespin: "사이드스핀", block: "블록" }`.
- `classify(swing: SwingSample | null, serve: boolean): ShotKind` — null → block. 수평에서 30° 이상: 위(`dir.y<0`) topspin, 아래 backspin. 그 밖 serve 면 sidespin, 랠리면 drive.
- `playerShot(input: { kind: ShotKind; swing: SwingSample | null; at: Vec3; incoming: Ball; serve: boolean }, rng): { v: Vec3; w: Vec3; kind: ShotKind; speed: number }`.
  - 속력: 랠리 `lerp(playerSpeed, speedNorm)`, 서브 `lerp(serveSpeed, speedNorm)`, block `blockSpeedK·|incoming.v|`.
  - 회전: top/back `spinMax·(0.3+0.7·speedNorm)` 를 x 축(톱 −, 백 +; 공이 −z 로 갈 때), drive `driveSpin` 톱, sidespin y 축 `spinMax·speedNorm`·좌우 부호, 랠리 좌우 성분엔 `sideSpinRally` 배, block `−blockSpinReturn·incoming.w`.
  - 목표(랠리): `x = clamp(0.3·at.x + 0.5·dir.x·sign, ±0.65)`, `z = −(0.35 + 0.9·speedNorm)`; 오차 `σ = 0.06 + 0.4·max(0, speedNorm−0.8)` 를 x·z 에 gauss 로. speedNorm > 0.85 면 z 쪽 오차를 바깥(더 음수)으로 치우쳐 아웃 가능. backspin 이고 speedNorm < 0.25 면 발사 각을 낮춰 네트 가능 (역산 뒤 위아래 각 −4°).
  - 서브: 첫 바운드 목표 `z = 0.55 + 0.4·(1−speedNorm)`, x 는 좌우 성분. 같은 오차 규칙.
  - 역산 실패(null) 시 목표를 테이블 가운데 쪽으로 20% 당겨 최대 3회 재시도, 그래도 실패면 그 방향 그대로 발사(실패 공이 된다).

- [ ] 테스트(시드 1000회, 각각 `simulate` 로 확인): 보통 드라이브(speedNorm 0.5) 상대 쪽 착지 ≥ 95%. speedNorm 1.0 은 아웃 비율 > 5% 이고 < 50%. 약한 백스핀(0.15) 네트 비율 > 5%. 보통 서브(0.5)는 플레이어 쪽→상대 쪽 성공 ≥ 90%. 분류: 수평 40° 위 → topspin, 20° → drive(랠리)/sidespin(서브), null → block.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 스윙 방향·빠르기로 회전과 목표 정하기`

### Task 7: 상대 AI

**Files:** Create `src/lib/table-tennis/ai.ts`, `ai.test.ts`.

**Consumes:** `DIFF`, `simulate`, `solveLaunch`, `solveServe`, `landsDeep`, `Ball`, `PhysEvent`, `ShotKind`(Task 6).

**Produces:**
- `class Opponent` — `constructor(diff: Difficulty, rng)`, `pos {x,y}`(z=−1.37 평면), `swingT`(그리기용 0~1), `track(ball: Ball, dt: number): void`(공이 상대 쪽으로 오면 반응 지연 뒤 예측 교차점으로 `moveSpeed` 로 이동, 아니면 가운데 복귀), `tryHit(ball: Ball): { v: Vec3; w: Vec3; kind: ShotKind; error: boolean } | null`(교차 순간 호출; 거리 > reach 면 null = 헛침), `serve(): Ball`.
- 실수 확률 `p = baseErr + kSpeed·max(0,|v|−8) + kSpin·|w|/200 + kMove·이동거리`, 최대 0.9. 실수면: 들어온 공이 백스핀(w.x>0 이 플레이어→상대 방향 기준 백스핀)이면 네트 공(발사 각 아래로), 톱스핀이면 아웃 공(z 목표 −1.6), 그 밖 둘 중 무작위. 실제로 그 궤적을 만든다.
- 정상 리턴 목표: 플레이어 쪽 `z ∈ [0.5, 1.2]`, `x` 는 `cornerBias` 확률로 ±0.6, 아니면 ±0.3 안. 회전 kind 는 난이도 `spinMax` 안에서 무작위. 결과를 `simulate` 해 `landsDeep(…, "player")` 가 false 면 목표를 다시 고른다 (최대 8회, 그래도 실패면 가운데 깊은 드라이브).
- 상대 서브: `solveServe` 로 상대 쪽 첫 바운드, easy 무회전·속도 `oppSpeed[0]`, 어려울수록 회전·코스 섞기, `landsDeep` 보장.

- [ ] 테스트: 각 난이도 시드 1000회 정상 리턴·서브의 `landsDeep` 100%. reach 밖이면 null. 같은 들어온 공에서 hard 실수 비율 < easy. 백스핀 공 실수는 네트 쪽, 톱스핀 공 실수는 아웃 쪽으로 끝난다(simulate 로 확인). 반응 지연 동안은 움직이지 않는다.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 회전에 반응하는 컴퓨터 상대`

### Task 8: 경기 진행 (게임 오케스트레이터)

**Files:** Create `src/lib/table-tennis/game.ts`, `game.test.ts`.

**Consumes:** 위 전부.

**Produces:**
- `type Phase = "ready" | "toss" | "opp-serve" | "rally" | "point" | "over"`.
- `interface PaddleInput { visible: boolean; pos: { x: number; y: number }; swinging: boolean; started: boolean; swing: SwingSample | null }` (PaddleTracker 에서 그대로 옮김).
- `type GameEvent = { type: "hit"; by: Player; kind: ShotKind; kmh: number; p: Vec3 } | { type: "table"; p: Vec3; speed: number } | { type: "net"; p: Vec3; speed: number } | { type: "floor"; p: Vec3; speed: number } | { type: "toss" } | { type: "retoss" } | { type: "let" } | { type: "point"; winner: Player; reason: PointReason; score: Record<Player, number> } | { type: "over"; winner: Player }`.
- `class TableTennisGame` — `constructor(opts: { difficulty: Difficulty; rng })`, `step(dtWall: number, input: PaddleInput): GameEvent[]`, 읽기 필드 `phase, ball: Ball | null, opponent, score: MatchScore, server(): Player, slowFactor: number, lastShot: { kind; kmh } | null, stats: { longestRally: number; fastestKmh: number; kinds: Record<ShotKind, number> }`, `log: string[]`(디버그, 최근 8줄).
- 흐름: `ready` 는 `input.visible` 이 0.5초 이어지면 첫 서브로. 플레이어 서브 `toss`: 공을 `(input.pos.x, HIT.tossY, HIT.serveZ)` 에서 `tossRise` 만큼 오르게 띄움. 공이 내려오는 중 `input.started` 이고 공–라켓 평면 거리(x,y) ≤ `radius` 면 `playerShot(serve)`. 공이 `top − 0.1` 아래로 떨어지면 `retoss`(실점 없음). 상대 서브: `OPP_SERVE_DELAY_S` 뒤 `opponent.serve`.
- **타격 판정 (스펙 7절 너그러운 판정):** 플레이어 쪽으로 오는 공이, Referee 기준 플레이어 쪽 바운드를 마친 상태로, 타격면 `z=1.37` 에서 `approach` 안에 들어오고 라켓이 `radius` 안이면 늦추기 창을 연다: `slowFactor = HIT.slow` 로 물리 dt 를 줄이고 벽시계 `graceS` 동안 유지. 창이 열린 뒤 표본 중 공과 가장 가까웠던 라켓 거리가 radius 안이면 "닿을 수 있음". 창 안에서 `input.started`(또는 이미 swinging) → 공이 **지금 자리에서** `playerShot` 으로 발사. 창이 끝날 때까지 스윙 없으면 block. 라켓이 radius 밖이면 창을 열지 않고 공은 지나간다(missed). 플레이어 쪽 바운드 전에 끝선을 넘은 공은 창을 열지 않는다 (Referee 가 out 처리).
- 상대 쪽: 공이 `z=−1.37` 을 지날 때 `opponent.tryHit`.
- Verdict point → `point` 단계 `POINT_PAUSE_S` 뒤 다음 서브(또는 `over`). let → 같은 서버 다시.
- 통계: 랠리 타구 수 최대, 플레이어 타구 km/h 최대(`|v|·3.6`), 플레이어 타구 kind 횟수.

- [ ] 테스트(가짜 PaddleInput 스크립트, 시드 RNG):
  - 서브 토스 중 라켓을 공 위치에 두고 started → `hit` 이벤트·phase `rally`.
  - 토스에 헛스윙(멀리서 started) → `retoss`, 점수 그대로.
  - 상대 공이 오는데 라켓이 공 경로에 있고 창 안 0.08초 뒤 started → hit (늦은 스윙 봐줌). 창 동안 `slowFactor === 0.35`, 끝나면 1.
  - 같은 상황에서 스윙 없음 → `hit` kind `block`.
  - 라켓이 멀리 → `point` reason `missed`, winner opp.
  - 타격면 교차가 한 프레임(dtWall 1/30) 사이에 일어나도 창이 열린다.
  - 11점 먼저 낸 쪽에서 `over` 이벤트 1번, stats.longestRally ≥ 1.
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 서브·랠리·늦은 스윙 봐주기로 경기 진행`

### Task 9: 소리

**Files:** Create `src/experiments/table-tennis/audio.ts`, `audio.test.ts`.

**Produces:** `class TTAudio { constructor(ctx: AudioContext); play(name: TTSfx, p?: { speed?: number; pan?: number }): void; dispose(): void }`, `type TTSfx = "paddle" | "table" | "net" | "floor" | "point" | "lose" | "over"`, `panFromX(x: number): number`(x ±0.9 → ±0.8 로 자름), `paddleHz(speed: number): number`(속도에 따라 단조 증가). 합성: 라켓은 짧은 고역 노이즈+공진 클릭, 테이블은 더 높고 짧은 "똑", 네트는 낮고 둔함, 바닥은 둔한 소리 3회 잦아듦. 핑거 블레이드 `audio.ts` 의 사슬 구성과 dispose 방식을 참고.

- [ ] 테스트: `panFromX` 경계·자름, `paddleHz` 단조 증가, `play` 가 음소거 무관하게 예외 없이 동작(가짜 AudioContext 는 기존 `src/experiments/finger-blade/audio.test.ts` 방식 그대로).
- [ ] FAIL → 구현 → PASS. 제안 커밋: `탁구: 합성 타구음·바운드음`

### Task 10: 화면 · 고르기 · 결과 · 등록

**Files:** Create `src/experiments/table-tennis/TableTennis.tsx`, `Setup.tsx`, `Scene.tsx`, `Result.tsx`, `table-tennis.module.css`. Modify `src/components/lab/ExperimentView.tsx`(한 줄), `src/lib/archive/experiments.ts`(항목 하나).

**Consumes:** `TableTennisGame`, `PaddleTracker`, `readPaddleHand`, `TTAudio`, `REASON_LABEL`, `SPIN_LABEL`, `frame`, `useStatus`, `getAudioContext`, `MUTED_STORAGE_KEY`, `shortcutKey`, `isTypingTarget`.

- **TableTennis.tsx** (default export): 상태 `setup: { hand: Hand; difficulty: Difficulty } | null`, `round`, `muted`. 저장 키 `gesture-lab:table-tennis:setup`(try/catch). setup 없으면 `<Setup>`, 있으면 `<Match key={round}>`. 키: R 다시(같은 설정), M 음소거, P/Esc 일시정지(Match 에 ref 로 전달). 핑거 블레이드 `FingerBlade.tsx` 의 muted·키 처리 구조를 따른다.
- **Setup.tsx:** 라켓 손 두 버튼(오른손/왼손), 난이도 세 버튼, "시작". 스펙 문구.
- **Scene.tsx:** R3F `<Canvas camera={{ position: TT.camera.pos, fov: TT.camera.fov }}>`, `lookAt`. 탁구대(파랑 `#1f4fa0`, 흰 선 2cm, 가운데 선), 다리, 네트+지지대, 어두운 바닥, 조명(위 방향광 + 약한 환경광, 테이블 그림자 받음). 공: 반지름 0.02 흰 구 + `CanvasTexture` 로 그린 띠/로고 무늬, 회전은 `w` 를 적분하되 표시 각속도 최대 40 rad/s. 짧은 꼬리(최근 8 위치 라인, 투명도 감소). **공 그림자:** 공이 테이블 위면 테이블 윗면 +1mm 에 반투명 검은 원(높이에 따라 커지고 옅어짐). 내 라켓: 반지름 0.08 빨간 원판 + 나무 손잡이, opacity 0.75, 손잡이 방향은 고른 손 쪽 아래로, 위치 `(pos.x, pos.y, 1.37)`; 타격 순간 0.08초 동안 공 쪽으로 끌어당겨 그림. 상대: 검은 면 라켓 + 단순한 몸통(캡슐), `opponent.pos`.
- **Match (TableTennis.tsx 안):** `useFrame` 한 곳에서 — `frame.detectCount` 가 바뀌면 `readPaddleHand` → `PaddleTracker.update(…, frame.frameTimeS, now, frame.videoSize)`; `game.step(delta, input)`; 이벤트 → 소리(`panFromX`), HUD ref 갱신; 메시 위치 갱신. 일시정지면 step 생략.
- **HUD (DOM, ref 갱신):** 위 가운데 `나 3 : 2 상대` + 서브권 점. 타구 직후 1.2초 `"34 km/h · 백스핀!"`. 점 끝 1.0초 큰 글씨 이유(상대 실점이면 `"상대 " + 이유`). 손이 0.5초 이상 안 보이면 `"오른손을 화면에 보여 주세요"`(고른 손 이름). 오른쪽 위 `M` 소리 버튼. D 키(`useStatus.showDebug`) 시 디버그 `<pre>`: 라켓 평면 좌표·스윙 속도/enter·kind·slowFactor·phase·`game.log`.
- **Result.tsx:** 승패 문구, 최종 점수, 가장 긴 랠리 `N번`, 가장 빠른 공 `N km/h`, 회전별 횟수, 버튼 "다시 하기"(R) · "설정 바꾸기".
- **CSS 모듈:** 핑거 블레이드 `finger-blade.module.css` 의 HUD·결과 패턴을 따른다.
- **등록:** `ExperimentView.tsx` 에 `"table-tennis": dynamic(() => import("@/experiments/table-tennis/TableTennis"), { ssr: false }),` 한 줄. `experiments.ts` 끝에 항목: `slug "table-tennis"`, `no` = 구현 시점에 `experiments.ts` 와 `docs/superpowers/specs/` 를 보고 비어 있는 다음 번호, `title "제스처 탁구"`, `kind "game"`, `status "live"`, `since "2026-11"`, `glyph { pose: "fist", rotate: -20 }`, `defaults { debug: false }`, `summary` "손을 라켓처럼 휘둘러 컴퓨터와 11점 탁구 경기를 합니다. 아래로 깎으면 백스핀, 위로 쓸면 톱스핀 — 휘두른 방향대로 공이 진짜처럼 휘고 튑니다.", `howTo`:
  1. "카메라에서 50cm~1m 떨어져 앉고, 라켓 쥘 손을 고르세요."
  2. "그 손을 화면에 보여 주면 라켓이 따라 움직입니다. 손 모양은 상관없어요."
  3. "서브: 공이 저절로 떠오르면 떨어질 때 휘두르세요. 내 쪽에 한 번, 상대 쪽에 한 번 튀어야 합니다."
  4. "공이 내 쪽에 튄 뒤 라켓 근처로 오면 휘두르세요. 위로 쓸면 톱스핀, 아래로 깎으면 백스핀, 가만히 대면 블록이에요."
  5. "11점을 먼저 내면 이깁니다. R 다시, M 소리, P 일시정지, D 판정 보기."

- [ ] `pnpm test` → 기준선 813 + 새 테스트 모두 통과. `pnpm typecheck` → 오류 0. `pnpm lint` → 새 파일 경고 없음.
- [ ] `pnpm dev` 로 `/lab/table-tennis` 를 열어 확인: 고르기 → 손 인식 → 서브 성공/실패/재토스 → 상대 리턴 → 백스핀·톱스핀 궤적 차이가 눈에 보임 → 점 이유 표시 → 11점 → 결과. D 키 디버그에서 늦은 스윙 봐줌이 기록되는지. (웹캠 실제 플레이 확인은 사용자에게 요청)
- [ ] 제안 커밋: `제스처 탁구(0NN): 손으로 휘둘러 컴퓨터와 11점 경기, 회전이 살아 있는 공 물리`
