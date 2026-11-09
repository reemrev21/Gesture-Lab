# 핑거 블레이드 (012) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 검지를 빠르게 그어 날아오는 과일을 베는 프루트 닌자 식 게임 012 를 `/lab/finger-blade` 에 더한다.

**Architecture:** 판정·게임 규칙은 `src/lib/blade/` 의 순수 TS(뷰포트 px, 촬영 시각 초)다. 화면은 `src/experiments/finger-blade/` 의 Canvas 2D 한 장 + DOM HUD 이고, rAF 가 `frame.hands` 를 읽어 인식 프레임마다 손별 판정을 갱신한 뒤 게임을 진행하고 그린다. 랭킹은 기존 `/api/rank/[mode]` 에 `blade` 방식을 덧붙인다.

**Tech Stack:** Next.js 16.4.5, React 19, TypeScript, vitest, Canvas 2D, Web Audio, MediaPipe 손 랜드마크, Upstash Redis.

**Spec:** `docs/superpowers/specs/2026-11-09-finger-blade-design.md`

## Global Constraints

- 공용 파일(`frame.ts`, `pipeline.ts`, `ExperimentView.tsx`, `experiments.ts`, `src/lib/rank/*`)은 Edit 로 덧붙이기만 한다. 통째로 다시 쓰지 않는다.
- `two-pen.ts`, `frame.pens` 는 쓰지도 고치지도 않는다. 손별 입력은 `frame.hands` 에서 직접 계산한다.
- 파이프라인 변경은 `frame.frameTimeS = info.frameTimeS` 한 줄뿐.
- 콩 옮기기 Redis 키(`bean:rank:*`, `bean:dev:rank:*`)와 방식 이름은 그대로. 퍼즐(`puzzle:`)도 그대로.
- 매 프레임 값은 React state 에 넣지 않는다.
- 기준선(2026-11-09 15:02): `pnpm test` 1 실패(`palm-turn.test.ts` "short loss during turning keeps the turn"), `pnpm typecheck` 1 오류(`palm-turn.ts(127,89)`). 둘 다 다른 세션 작업. 이 외의 실패를 만들지 않는다.
- 커밋·스테이징 하지 않는다. 커밋 메시지는 제안만.

## Review Focus

1. 손이 한 프레임 사라졌다 돌아올 때(또는 다른 손으로 추적이 넘어갈 때) 긴 선분이 생겨 과일·폭탄이 베이면 안 된다 → swing 테스트 "점프는 버린다", "간격 0.25초 초과면 초기화".
2. 천천히 폭탄 위를 지나가면 안 터져야 한다 → game 테스트 "느린 선분은 폭탄을 안 터뜨린다".
3. 빠른 스윙 중 1~2 프레임 가리키기 흔들림에도 계속 벤다, 주먹이 확정되면 바로 끊긴다 → pose 테스트.
4. 피버 중 놓침은 목숨을 깎지 않고, 피버가 끝나면 연속 수가 0 → game 테스트.
5. 일섬은 게이지가 찼을 때 한 번만, 폭탄은 벌점 없이 튕겨 나간다 → game 테스트.

---

### Task 1: 촬영 시각 · 랭킹 blade 방식

**Files:** Modify `src/lib/frame.ts`, `src/lib/pipeline.ts`, `src/lib/rank/types.ts`, `src/lib/rank/score.ts`, `src/lib/rank/store.ts`. Test `src/lib/rank/score.test.ts`, `src/lib/rank/store.test.ts`.

**Produces:** `frame.frameTimeS: number`(초기 0). `type BladeMode = "blade"`, `RankMode` 에 포함, `MODE_LABEL.blade = "핑거 블레이드"`, `LIMITS.blade = { minScore: 1, maxScore: 9999 }`, `SubmitBody` 에 `{ nick; score }`. `validateSubmission("blade", {nick, score})` 는 정수 1~9999 만. `describeScore("blade", 1234) === "1,234점"`. `rankKey("blade", "production") === "blade:rank"`, 그 밖 `"blade:dev:rank"`. 저장은 높을수록 위(`zadd gt`, `zrevrank`).

- [ ] 테스트 추가: blade 검증(0·10000·1.5·문자열 거부, 1·9999 통과), describeScore, rankKey 두 경우, isRankMode("blade").
- [ ] `pnpm vitest run src/lib/rank` → 새 테스트 FAIL.
- [ ] 구현(덧붙이기). `validateSubmission`·`describeScore`·`rankKey` 는 앞에 blade 분기를 끼운다. `lowerIsBetter` 에 `&& mode !== "blade"`.
- [ ] `pnpm vitest run src/lib/rank src/experiments/bean-transfer` → PASS.

### Task 2: 판정 기초 — options · geometry · hands · pose · swing

**Files:** Create `src/lib/blade/{options,geometry,hands,pose,swing}.ts` + 각 `.test.ts`.

**Produces:**
- `BLADE` (options.ts): 스펙 5.3~5.7 의 모든 수치. `swing {enter 1.2, exit 0.6, maxGapS 0.25, jumpFrac 0.4}`, `pose {graceS 0.25, holdS 0.1, bladeOn 0.35, bladeOff 0.55, fistOn 0.6, fistOff 0.45}`, `hitScale 1.15`, `specialSpeedK 1.5`, `gaugeMax 15`, `lives 5`, `fever {streak 20, durationS 10, waveS 0.35, min 2, max 3, mul 2, restS 1}`, `physics {gravity 1.1, apexMin 0.25, apexMax 0.65, spin 2, split 0.15}`, `special {freezeS 0.25}`, `overDelayS 0.8`.
- `segmentHitsCircle(a: Vec2, b: Vec2, c: Vec2, r: number): boolean`, `segmentAngle(a, b): number`.
- `HandInput {handedness: Hand; score: number; tip: Vec2; curls: Curls}`, `readHandInputs(hands: HandSample[], video: Size, viewport: Size): HandInput[]`, `assignSlots(inputs, soloSlot) → {picked: Record<Hand, HandInput|null>, duplicate}` (two-pen 과 같은 규칙, 주석 표시).
- `PoseTracker.update(curls: Curls | null, tS) → PoseState {pose: "point"|"blade"|"fist"|"none"; cutting: boolean; bladeOn: boolean; fistOn: boolean; pointScore: number}`. 가리키기는 `PointDetector(config.point)`, 손날·주먹은 `HoldToggle`(켜짐 조건·꺼짐 조건이 holdS 이어질 때 전환).
- `SwingTracker.update(tip: Vec2 | null, tS, short) → SwingState {speed; swinging; started; strokeId; segment: {a,b}|null; jumped}`.

테스트(스펙 값 그대로): 수평 선분이 원을 지나면 true, 원 밖 평행선 false, 끝점이 원 안이면 true. 가리키기 중 1~2 프레임 흔들림에도 cutting 유지, 가리키기 끝 0.25초 뒤 cutting false, 유예 중 주먹 0.1초 확정 시 cutting false, 손날 0.1초 유지 시 bladeOn·cutting false. 속도 1.2 이상에서 swinging·started·strokeId+1, 0.6~1.2 사이에서 유지, 0.6 미만 해제, 짧은 변 40% 넘는 점프는 segment null, 간격 0.25초 초과 시 segment null. 자리 배정: 한 손만 보이면 직전 자리 유지, 같은 라벨 둘이면 duplicate.

### Task 3: 과일 · 던지기 · 게임 규칙

**Files:** Create `src/lib/blade/{kinds,spawn,game}.ts` + 테스트.

**Produces:**
- `FruitKind` 7종 + `"bomb"`, `KINDS: Record<Kind, {size; hitR; juice: string; flesh: string; label}>` (size 는 짧은 변 대비 반지름, 바나나 hitR 0.07).
- `waveInterval(t)`, `waveCount(t, rng)`, `bombChance(t)`, `planWave(t, fever, rng): {kind, delay}[]`, `launch(kind, view, rng): Body` (꼭대기 y ∈ [0.25H, 0.65H]).
- `BladeGame(view: Size, rng)` : `phase "ready"|"play"|"over"|"done"`, `step(dt, hands: HandCut[] | null): GameEvent[]`, `fruits`, `halves`, `score`, `strikes`, `streak`, `gauge`, `fever`, `result()`. `HandCut = {hand; cutting; bladeOn; swinging; started; speed; strokeId; segment}`.

테스트: 준비 수박을 빠른 선분으로 베면 play, 느린 선분은 아님. 과일 +1, 한 스윙 3개면 +3 보너스(스윙이 끝날 때). 놓침 1, 폭탄 베면 strikes+1·streak 0. 5번째에 over, 0.8초 뒤 done. 연속 20 → 피버, 피버 중 놓침 무시·점수 2배, 끝나면 streak 0. 게이지 15 + 손날 + 속도 1.8 → 0.25초 멈춤 뒤 모든 과일 베기, 폭탄 무벌점. 게이지 미달이면 gauge-empty 한 번.

### Task 4: 그림 · 효과 · 소리

**Files:** Create `src/experiments/finger-blade/{art,effects,renderer,audio}.ts`, `audio.test.ts`.

**Produces:** `drawWhole(ctx, kind, r)`, `drawCutFace(ctx, kind, r)`, `SpriteCache.get(kind, r, "whole"|"face")`. `Effects` 가 GameEvent 로 즙 알갱이·얼룩(4초 페이드)·연기·팝업·번쩍임·흔들림을 만든다. `renderScene(ctx, state)`. `BladeAudio.play(name, {pan, k})`, `safePan(x, w)`, 음소거 `gesture-lab:muted`.

### Task 5: 화면 · 결과 · 등록

**Files:** Create `FingerBlade.tsx`, `Result.tsx`, `rank.ts`(+test), `finger-blade.module.css`. Modify `ExperimentView.tsx`(한 줄), `experiments.ts`(012 항목).

- [ ] `pnpm test`, `pnpm typecheck` → 기준선 외 실패 없음. `pnpm dev` 로 화면 확인.
