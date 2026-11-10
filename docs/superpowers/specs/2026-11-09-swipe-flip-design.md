# 쓸기와 뒤집기 (006) 설계

작성일: 2026-11-09
이름 변경: 2026-11-10 "카드 넘기기"(card-swipe) → "쓸기와 뒤집기"(swipe-flip). 연구 대상이 카드가 아니라 쓸기·손바닥 뒤집기 손짓이라서. 본문의 카드 화면은 그대로다.
상태: 사용자가 제스처 구성을 승인하고("일단 추진해보자") 나머지 결정을 Claude 에게 맡김 (2026-11-09). 007·008 과 같은 트리에서 진행

## 1. 의도

Gesture Lab 의 여섯 번째 **연구** 항목이다. 화면 가운데 낱말 카드 한 장이 떠 있고 뒤에 몇 장이 겹쳐 있다. 편 손을 옆으로 쓸면 카드가 그쪽으로 날아가고 다음 카드가 올라온다. 손바닥을 보이다가 손등이 보이게 돌리면 카드가 손을 따라 돌다가 뒤집힌다. 엄지와 검지를 모았다 놓아도 뒤집힌다.

놀이는 겉모습이고 연구의 본론은 **편 손의 움직임 셋을 가르는 것**이다.
- 옆으로 **옮겨 간** 손 → 쓸기(넘기기)
- 제자리에서 **돌아간** 손 → 뒤집기
- 그냥 손을 옮기거나 흔든 것 → 아무 일도 없어야 한다

아카이브 요약 그대로 "넘기려는 동작과 그냥 손을 옮긴 것을 구분"하는 것이 핵심이고, 거기에 "돌린 것"이 한 축 더 붙는다. 어떤 움직임이 왜 넘김으로 인정됐고 왜 무시됐는지를 숫자(최고 속도·가속·거리·각도)와 함께 자에 기록해서, 임계값이 어디에 있고 어디가 애매한지 눈으로 본다. 이 숫자는 README "다음 단계"의 "손바닥 펼침 상태 머신"과 "스와이프 + 제스처 충돌 해소"의 답이 된다.

## 2. 목표 / 비목표 / 안티골

**목표**
- 편 손을 옆으로 빠르게 쓸면 카드가 그 방향으로 넘어간다. 왼쪽으로 쓸면 다음 카드, 오른쪽으로 쓸면 이전 카드.
- 손바닥을 보인 채 손을 돌리면 카드가 손 각도를 **따라 돌고**, 90° 를 넘기면 뒤집힌 채 멈춘다. 넘기지 않고 되돌리면 카드도 제자리로 돌아온다.
- 집게(엄지·검지를 모았다 놓음)로도 한 번에 뒤집힌다. 손바닥 뒤집기가 안 될 때의 확실한 대안이다.
- 넘김·뒤집기로 인정된 동작과 무시된 동작을 이유·수치와 함께 기록하고, 아래 자와 개수로 보여 준다.
- 손마다 속도·손바닥 각도 게이지를 두어 임계값을 눈으로 맞출 수 있게 한다.
- 판정이 날 때마다 카드 위에 "← 넘김", "뒤집기 · 손바닥", "무시 · 느림 0.9 m/s" 같은 한 줄을 띄워 **왜 그렇게 판정됐는지** 바로 안다.

**비목표**
- 카드 내용을 사용자가 편집하는 것. 덱은 코드에 고정한다.
- 카드를 끌어다 놓는(드래그) 조작. 넘기기는 쓸기 한 번으로 끝나는 동작이다.
- 위아래 쓸기, 두 손 동시 조작, 카드 확대·회전 등 다른 조작.
- 모바일·터치 대응. 웹캠이 달린 데스크톱·노트북 기준이다.
- 기록을 새로고침 뒤에도 남기는 것. 세션 안에서만 쌓인다.
- 임계값을 화면에서 조절하는 UI. 값은 `config.ts` 에서 바꾼다.

**안티골** (기술적으로 동작해도 실패로 보는 것)
- 손을 옮기거나 들었다 놓았을 뿐인데 카드가 넘어가는 것.
- 쓸고 나서 손을 제자리로 **되돌리는** 동작이 반대 방향 넘김으로 잡히는 것.
- 쓸기 도중 손이 조금 기울었다고 카드가 흔들리거나 뒤집히는 것.
- 손바닥을 돌리는 도중 엄지·검지가 겹쳐 보여 집게로 오인돼 두 번 뒤집히는 것.
- 손을 잠깐 놓쳤다고 카드가 튀거나 덱이 처음으로 돌아가는 것.
- 매 프레임 React 리렌더. 카드 각도·게이지·칩은 rAF 에서 DOM 에 직접 쓴다.
- 추적 정확도를 위해 공용 틀(영상·디버그·단축키)을 바꾸는 것.

## 3. 제약

- 기존 Gesture Lab 구조를 따른다. README 의 "실험 추가하기" 절차대로 한다.
  - `src/lib/archive/experiments.ts` 의 `swipe-flip` (no `006`, `kind: "research"`) 항목을 `status: "live"` 로 바꾸고 `howTo` 를 채운다 (7절).
  - 화면은 `src/experiments/swipe-flip/` 에 만들고 `src/components/lab/ExperimentView.tsx` 에 연결한다.
  - 카메라 켜기, 시작 화면, 상단 막대, 디버그 오버레이(D·V 키)는 공용 틀 `ExperimentShell` 을 그대로 쓴다. 이 실험은 자기 `<video>` 를 두지 않는다 (공용 0.4 투명도 영상 그대로).
- 판정 로직은 `src/lib/gesture/` 아래 순수 TS 로 두고 vitest 단위 테스트를 단다. 합성 손은 `test-hands.ts` 를 쓴다.
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다. 파이프라인이 `frame` 에 쓰고 화면은 rAF 로 읽는다. React state 는 현재 카드 번호·앞뒤, 기록 개수처럼 드물게 바뀌는 것만 쓴다.
- 이 저장소의 Next.js(16.4.5)는 학습 데이터와 다를 수 있다. 코드를 쓰기 전에 `node_modules/next/dist/docs/` 를 읽는다. (`AGENTS.md`)
- **같은 작업 트리에 004·005·007·008 의 구현이 미커밋 상태로 있다.** 이 때문에:
  - 공용 파일(`config.ts`, `frame.ts`, `pipeline.ts`, `ExperimentView.tsx`, `experiments.ts`)의 수정은 **덧붙이기만** 한다. 항목을 추가하고 블록을 끝에 붙이며, 남의 줄을 옮기거나 지우거나 파일을 통째로 다시 쓰지 않는다. `Write` 로 덮어쓰지 말고 `Edit` 로 끼워 넣는다.
  - 다른 실험의 모듈은 **가져다 쓰기만** 하고 고치지 않는다: `fist.ts` 의 `analyzeFist`·`palmFrame`, `punch.ts` 의 `HandVelocityEstimator`·`palmWidthPx`, `pinch.ts` 의 `PinchTracker`, `features.ts` 의 `pinchRatio2D`·`cursorAnchor`, `mapping.ts` 의 `videoToScreen`, `one-euro.ts`, `two-hand.ts` 의 `Hand`·`HANDS`, `keys.ts` 의 `isTypingTarget`·`shortcutKey`.
  - 008 의 `two-pen.ts` 는 미커밋·미추적 파일이라 건드리지 않는다. 그 안의 비공개 `assignSlots`(손 자리 배정)는 같은 규칙으로 `cards.ts` 에 다시 쓴다. 나중에 합칠 수 있게 주석으로 표시한다.
  - 초기화 요청은 007 의 `zoom-reset.ts` 와 같은 "대기 카운터" 패턴으로 새 모듈 `card-reset.ts` 를 만든다. `zoom-reset.ts` 는 안 고친다.
- 테스트·타입 검사 기준선: 40 파일 / 461 테스트 통과, `tsc` 통과 (2026-11-09 14:33). 이 상태를 깨지 않는다.

## 4. 결정 사항

표기: **[사용자]** 는 사용자가 정한 것, **[Claude]** 는 대화 중 Claude 가 제안하고 사용자가 승인한 것, **[Claude 판단]** 은 문서를 쓰며 Claude 가 정한 것이다 (10절에 모아 둠).

| 항목 | 결정 | 출처 |
|---|---|---|
| 장면 | 카드가 뒤집히는 장면. 한 장 뒤집기와 여러 장 넘기기를 **둘 다** 한다 | [사용자] |
| 뒤집기 방법 | 손바닥 뒤집기와 집게, **둘 다** 쓴다 | [사용자] |
| 넘기기 | 편 손(손바닥)을 옆으로 쓸어 넘긴다. 쓴 방향으로 카드가 날아가고 다음 카드가 올라온다. 반대로 쓸면 이전 카드가 돌아온다 | [Claude] |
| 손바닥 뒤집기 | 편 손을 손바닥→손등으로 돌리면 카드가 손 각도를 따라 돌고 90° 를 넘기면 뒤집힌다. 되돌리면 카드도 돌아온다 | [Claude] |
| 집게 뒤집기 | 엄지·검지를 모았다 **놓는** 순간 한 번 뒤집힌다. 확실한 대안 수단 | [Claude] |
| 연구 핵심 | 편 손의 이동(쓸기) · 회전(뒤집기) · 흔들림(무시)을 가르고, 손바닥 방향은 손목·검지 MCP·새끼 MCP 로 잰다 | [Claude] |
| 덱 모양 | 가운데 한 장, 뒤에 두 장이 조금 작게 겹친다. 순환(마지막 다음은 첫 장) | [Claude 판단] |
| 덱 내용 | 이 실험실의 **손 모양 사전** 6~8장. 앞면: 아카이브 썸네일과 같은 손 그림 + 이름. 뒷면: 그 손 모양이 어느 실험에서 무엇을 하는지 한두 줄 | [Claude 판단] |
| 카드 그리기 | CSS 3D(`perspective` + `rotateY`, `backface-visibility`). R3F 는 쓰지 않는다. 글과 SVG 손 그림을 카드 면에 그대로 둘 수 있다 | [Claude 판단] |
| 방향 | 왼쪽으로 쓸면 **다음**, 오른쪽으로 쓸면 **이전** (사진 넘기기와 같음). 방향은 거울 화면 기준 | [Claude 판단] |
| 손 | 왼손·오른손을 따로 추적한다(008 의 자리 배정 규칙). 어느 손이든 넘기고 뒤집을 수 있다. 돌리는 중인 손이 있으면 다른 손의 돌리기는 무시 | [Claude 판단] |
| 쓸기 인정 | 편 손 + 최고 속도 ≥ 1.2 m/s + 가속 ≥ 8 m/s² + 가로 성분이 세로의 1.5배 이상 + 이동 거리 ≥ 0.12 m. 인정 뒤 0.8초 안의 반대 방향 스트로크는 "되돌림"으로 무시 | [Claude 판단] |
| 뒤집기 인정 | 손바닥(또는 손등)을 0.1초 이상 정면으로 보인 뒤(장전) 45° 넘게 기울면 따라 돌기 시작, 100° 를 넘기면 확정. 되돌리면 "돌다 맒", 2초 안에 못 넘기면 "머뭇거림" | [Claude 판단] |
| 집게 무시 조건 | 돌리는 중이거나 손바닥이 60° 넘게 기울어 있으면(엄지·검지가 겹쳐 보임) 집게를 무시하고 기록만 남긴다 | [Claude 판단] |
| 집게 범위 | 카드 위가 아니어도 집게를 놓으면 뒤집힌다. 화면에 카드 하나뿐이라 위치 조건은 두지 않는다 | [Claude 판단] |
| 충돌 규칙 | 한 손은 한 번에 한 상태(쓸기 / 돌리기). 먼저 시작한 쪽이 끝날 때까지 다른 쪽은 시작하지 않는다 | [Claude 판단] |
| 기록 | 스트로크(인정·느림·완만·비스듬·짧음·되돌림) · 돌리기(확정·돌다 맒·머뭇거림) · 집게(확정·무시) 를 수치와 함께 최대 200개 | [Claude 판단] |
| 초기화 | R 키 또는 아래 판의 버튼. 기록을 지우고 덱을 첫 장 앞면으로. 카메라는 그대로 | [Claude 판단] |
| 영상 | 공용 틀의 0.4 투명도 영상을 그대로 쓴다. 자기 영상 없음 | [Claude 판단] |
| README | "다음 단계"의 "손바닥 펼침 상태 머신"과 "Day 6: 스와이프 + 제스처 충돌 해소"를 이 실험으로 체크한다 | [Claude 판단] |

## 5. 동작 상세

### 5.1 손 자리와 입력 — `src/lib/gesture/cards.ts`

순수 TS, 테스트 필수. 파이프라인이 매 인식 프레임 `CardsTracker.update(hands, frame.cards, tS, timestampMs)` 를 불러 `frame.cards` 를 제자리에서 갱신한다 (008 `TwoPenTracker` 와 같은 방식).

**손별 입력** `CardHandInput` (파이프라인이 만든다):
- `handedness`, `score` — 자리 배정용
- `landmarks`(정규화, 반전 전), `world`(미터) — 속도·손바닥 방향·접힘
- `screen: Vec2` — 손바닥 중심의 뷰포트 px (`videoToScreen(cursorAnchor(lms, "palmCenter"))`). 칩 위치와 쓸기 방향에 쓴다
- `pinchRatio: number` — `pinchRatio2D(lms, video)`

**자리 배정**: 008 과 같다. 혼자 보이던 손의 자리(`soloSlot`)가 있고 이번에도 손이 하나뿐이면 라벨이 뒤집혀도 그 자리에 둔다. 그 밖에는 라벨대로 점수가 높은 손을 고르고, 같은 손이 둘이면 `duplicate`.

**손마다 하나씩** 가지는 것: `OpenPalmDetector`(5.2), `HandVelocityEstimator`(punch.ts, 그대로), `PalmTurnDetector`(5.3), `SwipeDetector`(5.4), `PinchTracker`(pinch.ts, `config.pinch` 그대로), 손바닥 방향 EMA.

손이 자리에서 사라지면 그 손의 판정기를 모두 초기화하고(쓸기 중이면 5.4 의 `lost` 로 마무리, 돌리는 중이면 "돌다 맒"으로 기록 없이 종료) 마지막 `screen` 은 남긴다.

### 5.2 편 손 판정 — `src/lib/gesture/open-palm.ts`

`analyzeFist(world).curls` 를 받아 **네 손가락이 모두 펴진 자세**를 ON/OFF 로 정한다. 엄지는 보지 않는다 (엄지는 손바닥 방향에 따라 보였다 안 보였다 한다).

- 점수 `openScore(curls) = 1 − max(index, middle, ring, pinky)`. 가장 많이 접힌 손가락이 점수를 정한다.
- 008 `PointDetector` 와 같은 구조: 평활화 없이 히스테리시스 + 유지 시간. `OpenPalmOptions = { enter, exit, enterHoldS, exitHoldS, maxGapS }`, 초기값 `{ 0.6, 0.4, 0.05, 0.08, 0.25 }` (`config.cards.open`).
- `update(curls | null, tS) → { open, started, ended, score }`. 손이 없으면 즉시 OFF.
- `PointDetector` 와 점수 함수만 다르다. 두 클래스를 하나로 합칠지는 builder 가 정하되, `point.ts` 는 고치지 않는다 (3절).

### 5.3 손바닥 방향과 뒤집기 — `src/lib/gesture/palm-turn.ts`

**손바닥 방향 `facing`** (−1 ~ 1): `palmFrame(world).normal` 의 z 성분에 손 부호를 곱한다.
- `facing = (handedness === "Right" ? −1 : +1) × normal.z`
- +1 = 손바닥이 카메라를 정면으로 본다, 0 = 모로 섰다, −1 = 손등이 카메라를 본다.
- 근거: `normal = unit(cross(INDEX_MCP − WRIST, PINKY_MCP − WRIST))`. 이 외적의 z 성분은 x·y 좌표만으로 정해지므로 MediaPipe 의 깊이 추정에 기대지 않는다. MediaPipe 는 카메라 쪽이 −z 이고, 오른손이 손바닥을 보이면 검지 MCP 가 영상의 +x 쪽에 있어 z 성분이 음수가 된다. 왼손은 반대. 부호는 카메라 앞에서 확인한다.
- 손 라벨이 틀려도(MediaPipe 가 자주 틀린다) 아래 상태 머신은 손바닥/손등에 대칭이라 뒤집기 자체는 동작한다. 틀리는 것은 게이지의 "손바닥/손등" 글자뿐이다.
- `gradeDeg = acos(|facing|)` 를 기울기 각도(0 = 정면, 90 = 모로 섬)로 쓴다. 180° 까지 펴면 `angleDeg = acos(clamp(facing·side))`, `side` 는 장전한 면(+1 손바닥, −1 손등).
- 방향 부호 `lateral`: 손바닥 바깥 방향 `P = (Right ? +1 : −1) × normal` 을 거울 화면 가로축으로 투영한 성분(−P.x, 화면 오른쪽이 +). `facing = −P.z` 와 같은 벡터에서 나온다. 돌기 시작할 때(45°) `dir = sign(side × lateral)` 를 한 번 읽어 그 돌리기 동안 고정한다. CSS `rotateY(+)` 는 카드 앞면을 화면 오른쪽으로 돌리므로 보이는 면이 오른쪽으로 돌면 `dir = +1` 이다.
- `facing` 은 EMA(`facingSmoothing` 0.5)로 평활화한 값을 쓴다.

**상태 머신 `PalmTurnDetector`** — 입력: `facing`(평활화), `lateral`, `open`(5.2), `blocked`(이 손이 쓸기 중), `tS`.

```
idle ──(open && !blocked && |facing| ≥ armFacing 가 armHoldS 동안)──▶ armed(side = sign(facing))
armed ──(!open || blocked)──▶ idle              (손을 쥐었거나 쓸기가 시작됨 → 다시 장전부터)
armed ──(facing·side < startFacing)──▶ turning   (45° 넘게 기울음. 방향 dir 고정, 시작 시각 기록)
turning ──(facing·side ≤ −commitFacing)──▶ flip  (100° 넘김 → FlipEvent{dir}, TurnRecord "flip"). idle 로
turning ──(facing·side ≥ startFacing)──▶ abort   (되돌림 → TurnRecord "abort", maxAngle). armed 로
turning ──(tS − startT > timeoutS)──▶ timeout    (TurnRecord "timeout"). idle 로
turning ──(손 없음이 lostGraceS 넘게)──▶ idle     (기록 없음. 그보다 짧게 놓치면 마지막 각도로 버틴다)
```

- `turning` 동안에는 `open` 을 묻지 않는다. 손이 모로 서면 접힘 점수가 흔들려서 편 손이 잠깐 풀린다.
- `blocked`(쓸기 중)이면 `idle`·`armed` 에서 `turning` 으로 가지 않는다. 쓸기가 끝나면 **다시 장전부터** 한다. 쓸고 난 손이 기울어 있어도 카드가 따라 돌지 않는 것이 이 규칙 때문이다.
- **[Claude 판단, 검토 반영]** 장전은 끈적하게 유지한다. 처음 문서의 `armed → idle (|facing| < armFacing)` 는 0.7 < 0.85 라서 `turning` 에 닿을 수 없게 만들었으므로 뺐다. 장전 해제는 편 손이 풀리거나 쓸기가 시작될 때뿐이다.
- **[Claude 판단, 검토 반영]** 확정 뒤에는 `idle` 로 간다. 손은 100° 쯤에 있으므로 바로 `armed` 로 두면 새 면 기준으로 곧장 `turning` 이 되어 거짓 "돌다 맒"이 남는다. 카드는 `baseAngle` 쪽으로 지수 보간되어 180° 까지 마저 돈다. 손등을 정면으로 보인 채 0.1초 머물면 반대 면으로 재장전되어 다시 뒤집을 수 있다.
- 손을 잠깐(`lostGraceS` 0.2초 안) 놓치면 돌리기를 이어 간다. 카드가 튀지 않게 하기 위한 [Claude 판단] 이다.
- **출력** 매 프레임: `phase`, `angle`(돌리는 중 카드가 따라갈 각도, 부호 포함 °), `facing`, `side`. 이벤트: `flip: { dir: 1 | −1 }`, `record: TurnRecord | null`.
- 카드가 따라갈 각도는 dead zone 을 당겨 쓴다: 기울기 θ 가 `start`(45°) 에서 0°, 90° 에서 90° 가 되게 선형 보간하고, 그 뒤는 θ 그대로. 45° 안에서는 카드가 가만히 있고 넘어서면 끊김 없이 따라온다. 식은 builder 가 정하되 45°→0°, 90°→90°, 확정 직전 100°→100° 를 지킨다.

**설정** `config.cards.turn = { armFacing: 0.85, armHoldS: 0.1, startFacing: 0.7, commitFacing: 0.17, timeoutS: 2.0, facingSmoothing: 0.5, lostGraceS: 0.2 }`. (`cos 45° ≈ 0.7`, `cos 100° ≈ −0.17`, `cos 32° ≈ 0.85`.)

### 5.4 쓸기 — `src/lib/gesture/swipe.ts`

002 `PunchDetector` 를 본뜬 상태 머신. 입력 샘플 `{ t, velocity: Vec3(m/s), screen: Vec2, open, facing, blocked }`. 속도는 `HandVelocityEstimator` 가 준 값에서 **x·y 만** 쓴다 (카메라 쪽 움직임은 쓸기가 아니다). `blocked` 는 이 손이 돌리는 중.

```
idle ──(open && !blocked && |facing| ≥ minFacing && 쿨다운 아님 && 속도 ≥ startSpeed)──▶ swing
swing ──(속도 < 최고 × endRatio | 방향이 최고 속도 때와 반대 | 최대 시간 초과 | 손 없음)──▶ idle + 판정
```

**판정** (끝날 때 한 번, 순서대로 첫 번째로 걸리는 이유 하나):
1. `return` 되돌림: 직전 **인정된** 넘김이 `returnWindowS`(0.8) 안에 있고 이번 스트로크의 가로 방향이 그와 반대.
2. `slow` 느림: 최고 속도 < `minPeakSpeed`(1.2 m/s).
3. `gradual` 완만함: 스윙 직전 속도에서 최고 속도까지 평균 가속 < `minAccel`(8 m/s²). 손을 옮기는 동작은 완만하고 쓸기는 급하다.
4. `diagonal` 비스듬함: 시작→끝 이동에서 `|dx| < horizontalRatio(1.5) × |dy|`. 위아래로 들어 올리거나 내리는 동작.
5. `short` 짧음: 가로 이동 거리 < `minDistance`(0.12 m). 거리는 속도를 시간으로 적분한 값(m).
6. 모두 통과 → `SwipeEvent { dir, peakSpeed, accel, distance, durationS, facingAtPeak, t }`. 쿨다운 `cooldownS`(0.3) 시작.

- `dir`: 거울 화면 기준. `screen` 경로의 시작→끝 가로 변위가 음수면 `"left"`, 양수면 `"right"`. 속도 벡터는 반전 전 영상 기준이라 부호가 반대이므로 방향은 반드시 `screen` 으로 정한다.
- `facingAtPeak`: 최고 속도 순간의 `facing`. 되돌림 스트로크는 손바닥을 모로 세우고 하는 경향이 있는지 보기 위한 연구용 값이다. 판정에는 안 쓴다.
- 손 없음(`lost`)으로 끝나면 그때까지의 최고 속도로 판정한다. 002 의 블러 보정(`lostBonus`)은 두지 않는다.
- 쿨다운은 인정된 넘김 뒤에만 건다 (002 의 교훈).
- 편 손이 아닌 상태(주먹·집게·가리키기)에서 빠르게 움직인 것은 스윙을 시작하지 않고 기록도 남기지 않는다.
- **[Claude 판단, 검토 반영]** 스윙이 시작된 뒤에는 `open` 을 묻지 않는다. 빠른 쓸기는 손가락이 번져 편 손 점수가 잠깐 떨어지기 쉬워서, 그때 끊으면 정상 쓸기가 "짧음"으로 쌓인다. 5.6 표의 "쥐는 순간 스윙이 끝남"은 지웠다.
- **[Claude 판단, 검토 반영]** 스윙 시작에 `|facing| ≥ minFacing`(0.7, 45°) 를 요구한다. 손을 돌리면 손바닥 폭이 cosθ 로 줄어 속도가 부풀어 보이므로, 돌리기 시작한 손이 쓸기로 먼저 잡혀 뒤집기를 막는 것을 피한다. 손날로 쓰는 동작은 넘기지 않는다. 0 으로 두면 끈다.
- 거리와 비스듬함은 평활화한 속도를 샘플 간격으로 적분한 가로·세로 변위(m)로 잰다.

**설정** `config.cards.swipe = { minFacing: 0.7, startSpeed: 0.8, endRatio: 0.4, minPeakSpeed: 1.2, minAccel: 8, horizontalRatio: 1.5, minDistance: 0.12, maxDurationS: 0.7, returnWindowS: 0.8, cooldownS: 0.3, maxSpeed: 8, smoothing: 0.6, maxGapS: 0.15 }`.

### 5.5 집게 뒤집기

- 손마다 `PinchTracker(config.pinch)`. `update(pinchRatio | null, timestampMs) → { held, grabbed, released }`.
- `released === "released"` 인 프레임에 뒤집기 후보. (`"lost"` 는 손이 사라진 것이라 뒤집지 않는다.)
- 무시 조건(기록은 남긴다):
  - 이 손이 `turning` 이면 `PinchRecord "turning"`.
  - 놓는 순간 `|facing| < pinchMinFacing`(0.5, 60° 넘게 기울음)이면 `PinchRecord "tilted"`. 모로 선 손은 엄지·검지가 겹쳐 보여 2D 집게 비율이 거짓으로 떨어진다.
- 통과하면 `FlipEvent { method: "pinch", dir: +1 }`, `PinchRecord "flip"`.
- 집게를 쥔 손은 편 손이 아니므로(검지가 접힘) 쓸기·돌리기 장전이 자연히 막힌다.
- **[Claude 판단]** 쥐는 순간이나 쥐고 있는 동안 한 번이라도 `turning` 이거나 기울어 있었으면 그 집게는 놓아도 무시한다(처음 걸린 이유로 기록). 손을 돌리다 엄지·검지가 겹쳐 보여 쥔 것으로 잡히고, 확정 뒤에 풀려서 두 번 뒤집히는 것을 막는다.

**설정** `config.cards.pinchFlip = { minFacing: 0.5 }`.

### 5.6 충돌 규칙 (요약)

| 지금 상태 | 쓸기 시작 | 돌리기 시작 | 집게 뒤집기 |
|---|---|---|---|
| 편 손 정지 | 가능 | 장전 뒤 가능 | 가능 (집게를 쥐는 순간 편 손이 풀림) |
| 쓸기 중 | — | **막힘**, 끝나면 재장전 | 가능 (스윙은 속도 조건으로만 끝남) |
| 돌리는 중 | **막힘** | — | **무시** + 기록 |
| 다른 손이 돌리는 중 | 가능 | **무시** (덱은 한 손만 돌린다) | 가능 |
| 넘김 직후 0.8초 | 반대 방향은 되돌림으로 무시 | 재장전 뒤 가능 | 가능 |

두 손이 같은 프레임에 넘김을 내면 둘 다 센다 (덱은 두 번 넘어간다). 드문 경우라 따로 막지 않는다.

### 5.7 덱과 이벤트

판정(추적기)과 덱 상태(화면)를 나눈다.
- **추적기**는 "넘김 ←/→", "뒤집기(방향, 수단)", "지금 따라 도는 각도"만 낸다. 몇 번째 카드인지, 앞면인지는 모른다.
- **화면**이 덱 상태를 가진다: `index`(0 ~ N−1, 순환), `baseAngle`(180° 의 배수, 누적), 날아가는 카드.
  - 넘김 ← : 현재 카드가 왼쪽으로 날아가고(`translateX(−120vw) rotateZ(−12deg)` 쯤, 0.4초), `index+1` 이 뒤에서 올라온다. 넘김 → : 반대로 `index−1` 이 오른쪽에서 돌아온다.
  - 뒤집기: `baseAngle += 180 × dir`. 누적이라 되감기지 않고 돌던 방향으로 마저 돈다.
  - 표시 각도 = `baseAngle + frame.cards.turn.angle`. rAF 마다 카드 요소의 `transform: rotateY()` 에 직접 쓴다. 지수 보간(`k = 1 − exp(−dt × 14)`)으로 튐을 눌러 준다.
  - 넘기면 새 카드는 **앞면**(`baseAngle` 을 가장 가까운 360° 배수로 정리). 뒤집힌 채 넘기면 다음 카드가 앞면으로 온다.
- 이벤트 전달은 `frame.pinch.grabs` 와 같은 **누적 카운터**로 한다: `frame.cards.swipes`, `frame.cards.flips` 와 `lastSwipe`, `lastFlip`. 화면은 rAF 에서 지난 값과 비교해 "방금 일어났다"를 안다. 리스너 모듈(`punch-events.ts`식)은 두지 않는다.

### 5.8 기록 — `frame.cards`

```ts
type StrokeVerdict = "swipe" | "return" | "slow" | "gradual" | "diagonal" | "short";
interface StrokeRecord { kind: "stroke"; hand: Hand; verdict: StrokeVerdict; dir: "left" | "right";
  peakSpeed: number; accel: number; distance: number; facingAtPeak: number; t: number }
interface TurnRecord   { kind: "turn";   hand: Hand; verdict: "flip" | "abort" | "timeout"; maxAngle: number; durationS: number; t: number }
interface PinchRecord  { kind: "pinch";  hand: Hand; verdict: "flip" | "turning" | "tilted"; facing: number; t: number }
type CardRecord = StrokeRecord | TurnRecord | PinchRecord;

interface CardHandState {
  visible: boolean; screen: Vec2;            // 손바닥 중심 px, 사라져도 마지막 값
  open: boolean; openScore: number;
  facing: number; angleDeg: number;          // 평활화한 방향, 기울기 각도(0 정면 ~ 180)
  speed: number;                             // 평활화한 가로·세로 속도 m/s
  phase: "idle" | "armed" | "swing" | "turning";
  pinched: boolean;
}
interface CardsFrame {
  Left: CardHandState; Right: CardHandState; duplicate: boolean;
  turn: { hand: Hand | null; angle: number }; // 지금 카드를 돌리는 손과 따라갈 각도(부호 포함 °)
  swipes: number; lastSwipe: SwipeEvent & { hand: Hand } | null;
  flips: number;  lastFlip: { method: "palm" | "pinch"; dir: 1 | -1; hand: Hand; t: number } | null;
  records: readonly CardRecord[];            // 최대 maxRecords(200), 오래된 것부터 버림
  seq: number;                               // 누적 기록 수. 200 상한 뒤에도 늘어나 화면이 "새 기록"을 안다
  counts: Record<"swipeLeft" | "swipeRight" | "flipPalm" | "flipPinch"
               | "return" | "slow" | "gradual" | "diagonal" | "short"
               | "turnAbort" | "turnTimeout" | "pinchIgnored", number>;
}
```

`emptyCardsFrame()` 을 `cards.ts` 가 내보내고 `frame.ts` 의 `createInitialFrame()` 에 `cards` 로 덧붙인다.

**[Claude 판단, 계획 단계]** `CardsTracker` 는 자기 `CardsFrame` 을 하나 가지고 `update(hands, video, tS, tMs): CardsFrame` 이 그것을 제자리에서 고쳐 돌려준다. 파이프라인은 `frame.cards = this.cards.update(...)` 로 받는다. `reset()` 이 같은 객체를 비울 수 있어서 007 `ZoomTracker` 와 모양이 같아진다. 화면은 카운터가 **줄어들면** 초기화로 보고 지난 값만 맞춘다(이벤트로 치지 않는다).

### 5.9 파이프라인 연결 · 설정 · 초기화

- `pipeline.ts`: `HandPipeline` 에 `private cards = new CardsTracker({ ...config.cards, pinch: config.pinch })` 를 덧붙이고, `update()` 끝(zoom 뒤)에 `CardHandInput[]` 을 만들어 `this.cards.update(inputs, frame.cards, info.frameTimeS, info.timestampMs)` 를 부른다. 속도·판정은 촬영 시각(`frameTimeS`), 필터는 `timestampMs` (008 과 같다). 초기화 요청은 `takeCardReset()` 으로 꺼내 `this.cards.reset()`.
- `config.ts` 끝에 `cards: { open, swipe, turn, pinchFlip, maxRecords: 200 } satisfies Omit<CardsOptions, "pinch">` 를 덧붙인다. 집게 옵션은 007 처럼 파이프라인에서 `new CardsTracker({ ...config.cards, pinch: config.pinch })` 로 합친다.
- `card-reset.ts`: `requestCardReset()` / `takeCardReset()` 대기 카운터 (007 `zoom-reset.ts` 와 같은 모양). 화면의 R 키·버튼이 `requestCardReset()` 을 부르고 덱 상태(`index 0`, `baseAngle 0`)도 함께 되돌린다.
- `reset()`: 기록·개수·카운터·손별 판정기를 모두 지운다. `lastSwipe`·`lastFlip` 은 `null`.

## 6. 화면 구성

007 `TwoHandZoom` 과 같은 뼈대(가운데 무대, 손 칩, 좌우 기둥, 아래 판). 색·글꼴은 `globals.css` 토큰(`--ink --panel --line --muted --rule --level-0..3 --level-ramp --signal --display --body --gutter`). `two-hand-zoom.module.css` 를 출발점으로 삼는다.

```
┌──────────────────────────────────────────────────────────────┐
│ (공용 상단 막대: 제목 · D · V)                                  │
│                                                              │
│  왼손          ┌──── 판정 표시줄 "← 넘김 1.8 m/s" ────┐  오른손 │
│  편 손         │          ┌───────────┐              │  돌리는 중│
│  ▌속도         │          │  (뒤 두 장) │              │  ▌속도    │
│  ▌1.2 기준선   │          │ ┌─────────┐│              │  ▌        │
│  ▌각도         │          │ │  카드   ││              │  ▌각도    │
│  ▌45°·100° 선  │          │ │ 손 그림  ││              │  ▌        │
│                │          │ │  이름   ││              │           │
│                │          │ └─────────┘│              │           │
│                │          └───────────┘              │           │
│                │            3 / 8 · 앞면               │           │
│                └─────────────────────────────────────┘           │
├──────────────────────────────────────────────────────────────┤
│ 안내 문구 · 편 손을 옆으로 쓸거나 손바닥을 뒤집어 보세요   [R 처음으로] │
│ 손 속도 자  0 ─┬────────┬╂──────┬──────── 4 m/s   넘김 ←3 →2        │
│  인정 ▲  ▲ ▲   │  0.8   │1.2                    뒤집기 손바닥 4 집게 1│
│  무시 ▽▽  ▽    │        │                       무시 느림 2 완만 1 … │
└──────────────────────────────────────────────────────────────┘
```

**가운데 무대**
- `perspective: 1200px` 컨테이너 안에 카드 한 장(약 5:7, 짧은 변 기준 `min(34vw, 46vh)`)과 뒤 두 장. 뒤 장은 `scale(.96)`·`scale(.92)` 에 아래로 조금 밀고 `--level-1`·`--level-0` 로 어둡게.
- 앞면: `--panel` 바탕, 아카이브 썸네일과 같은 손 그림(`src/lib/archive/poses.ts` 의 포즈, 아카이브 손 그림 컴포넌트 재사용), 아래 이름(`--display`). 뒷면: 설명 두 줄(`--body`), 작은 글씨로 쓰이는 실험 번호. `backface-visibility: hidden`, 뒷면은 `rotateY(180deg)` 로 미리 돌려 둔다.
- 카드 아래 작은 글씨 `3 / 8 · 앞면`.
- 카드 위 **판정 표시줄**: 가장 최근 기록 한 줄. `← 넘김 1.8 m/s` / `뒤집기 · 손바닥 112°` / `뒤집기 · 집게` / `무시 · 느림 0.9 m/s` / `무시 · 되돌림` / `무시 · 돌다 맒 71°` / `무시 · 집게 기울어짐`. 1.5초 뒤 사라진다 (`--display`, 인정은 `--signal`, 무시는 `--muted`).

**손 이름 칩** (007 과 같은 방식)
- `frame.cards[hand].screen` 을 `translate3d` 로 따라다닌다. 글자: 손 이름 + 상태 `편 손` / `집게` / `쓸기` / `돌리는 중` / `주먹 등`(편 손 아님) / `놓침`.

**좌우 기둥 — 손별 측정기**
- 손 이름, 상태 글자(칩과 같음), `손바닥` / `손등` (`facing` 부호).
- 속도 게이지(세로, 0 ~ 3 m/s): `startSpeed`(0.8) 가는 선, `minPeakSpeed`(1.2) 굵은 "인정 경계" 눈금. 숫자 소수 한 자리.
- 각도 게이지(세로, 0 ~ 180°): `45°` 시작선, `100°` 확정선, 현재 기울기 `angleDeg`. 숫자 정수 °.
- 돌리는 손의 기둥은 테두리를 `--signal` 로 밝힌다.

**아래 판**
- 첫 줄: 안내 + `R 처음으로` 버튼. 안내 문구: 손 없음 "손이 보이지 않아요" / 편 손 아님 "손가락을 모두 펴 보세요" / 편 손 "옆으로 쓸거나 손바닥을 뒤집어 보세요" / 장전 "그대로 손을 돌리면 카드가 따라 돕니다" / 돌리는 중 "90° 를 넘기면 뒤집혀요" / 같은 손 "두 손이 같은 손으로 잡혔어요".
- 둘째 줄: **손 속도 자** (0 ~ 4 m/s). 스트로크 기록마다 눈금 하나: 인정은 자 위에 채운 삼각형, 무시는 자 아래 빈 삼각형. `0.8`·`1.2` 기준선. 가장 최근 눈금은 `--signal`. 최고 속도만으로 안 갈린 무시(완만·비스듬·짧음·되돌림)는 1.2 오른쪽에 찍히므로 "속도는 됐는데 다른 이유로 떨어진" 것이 눈에 보인다. 자 위에 마우스를 올릴 필요 없이 이유 글자는 판정 표시줄이 맡는다.
- 오른쪽: 개수. `넘김 ← n → n` · `뒤집기 손바닥 n 집게 n` · `무시 느림 n 완만 n 비스듬 n 짧음 n 되돌림 n 돌다 맒 n 집게 n`. 0 인 항목은 `--muted`.

**키**
- `R`: 초기화. `isTypingTarget` 가드, `shortcutKey(e) === "r"` (`shortcutKey` 는 소문자 글자를 돌려준다).
- `D`, `V` 는 공용 틀 그대로.

**갱신 방식**
- rAF: 카드 `rotateY`, 칩 위치·글자, 게이지 높이·숫자, 속도 자의 현재 위치 표시, 판정 표시줄 사라짐 타이머.
- React state: `index`, `baseAngle` 은 ref + rAF, 날아가는 카드(짧게 남겼다 지움), `records.length` 가 바뀌었을 때만 개수·눈금 갱신, 안내 문구(상태가 바뀔 때만).

## 7. 아카이브 항목

`src/lib/archive/experiments.ts` 의 006 만 고친다.

```
slug: "swipe-flip", no: "006", title: "쓸기와 뒤집기", kind: "research", status: "live", since: "2026-11",
summary: "편 손을 옆으로 쓸어 카드를 넘기고, 손바닥을 뒤집거나 집게를 놓아 카드를 뒤집습니다. 넘기려는 동작과 손을 옮긴 것, 돌린 것을 구분합니다.",
glyph: { pose: "open", rotate: -32 },
howTo: [
  "카메라에서 50cm~1m 떨어져 편 손을 보여 주세요.",
  "편 손을 옆으로 빠르게 쓸면 카드가 넘어갑니다. 왼쪽은 다음 카드, 오른쪽은 이전 카드입니다.",
  "손바닥을 보이다가 손등이 보이게 돌리면 카드가 따라 돌다가 뒤집힙니다.",
  "엄지와 검지를 모았다 놓아도 카드가 뒤집힙니다.",
  "넘기지 못한 움직임은 이유가 카드 위와 아래 자에 기록됩니다. R 키로 기록과 카드를 처음으로 돌립니다.",
],
defaults: { debug: false },
```

`ExperimentView.tsx` 의 `VIEWS` 에 `"swipe-flip"` 줄을 덧붙인다. `experiments.test.ts` 가 live 항목의 `howTo` 와 slug·no 중복을 검사하므로 그대로 통과해야 한다.

**덱 초안** (손 모양 사전, builder 가 `poses.ts` 에 있는 포즈에 맞춰 6~8장으로 고른다. 문구는 다듬어도 된다):

| 앞면 | 뒷면 |
|---|---|
| 편 손 | 손가락을 모두 폅니다. 이 카드를 쓸어 넘기고 돌려서 뒤집는 손입니다. (006) |
| 집게 | 엄지와 검지 끝을 모읍니다. 콩을 집고(005), 거울을 잡고(007), 카드를 뒤집습니다(006). |
| 주먹 | 손가락을 모두 접습니다. 펀치의 시작 자세입니다. (002 · 004) |
| 가리키기 | 검지만 폅니다. 허공에 선을 긋는 펜입니다. (008) |
| 두 손 집게 | 양손으로 집게를 만들어 벌리고 모읍니다. 거울이 커지고 작아집니다. (007) |
| 쓸기 | 편 손을 옆으로 빠르게 옮깁니다. 느리거나 비스듬하면 넘기지 않습니다. (006) |
| 뒤집기 | 손바닥을 보이다가 손등을 보입니다. 90° 를 넘기면 카드가 뒤집힙니다. (006) |
| 찌르기 | 가리키는 손을 카메라 쪽으로 콕 찌릅니다. 색을 고릅니다. (008) |

## 8. 코드 배치와 검증

**새 파일**
- `src/lib/gesture/open-palm.ts`, `open-palm.test.ts` — 5.2
- `src/lib/gesture/palm-turn.ts`, `palm-turn.test.ts` — 5.3
- `src/lib/gesture/swipe.ts`, `swipe.test.ts` — 5.4
- `src/lib/gesture/cards.ts`, `cards.test.ts` — 5.1 · 5.5 ~ 5.8
- `src/lib/card-reset.ts` — 5.9
- `src/experiments/swipe-flip/SwipeFlip.tsx`, `swipe-flip.module.css`, `deck.ts`(카드 내용) — 6 · 7

**고치는 파일** (모두 덧붙이기)
- `src/lib/config.ts` (`cards`), `src/lib/frame.ts` (`cards`), `src/lib/pipeline.ts` (5.9), `src/components/lab/ExperimentView.tsx`, `src/lib/archive/experiments.ts` (006), `README.md` ("다음 단계" 두 항목 체크, 키 표에 R 추가는 선택).

**단위 테스트 (vitest)**
- open-palm: `openHand()` → 유지 시간 뒤 ON, `fistHand()`·`pointHand()` → OFF, 히스테리시스(0.4~0.6 사이 유지), `null` 즉시 OFF, `maxGapS` 초과 시 초기화.
- palm-turn: `openHand()`(−z 를 보는 오른손) 의 `facing` 이 Right 면 +1, Left 면 −1 에 가깝다 · 손을 y 축으로 θ 돌린 합성 손의 `facing ≈ cos θ` · 장전 없이 기울이면 돌지 않음 · 장전 → 45° 넘어 `turning` → 100° 넘어 `flip`(dir 는 lateral 부호) → `side` 반전 · 80° 까지 갔다 돌아오면 `abort`(maxAngle ≈ 80) · 2초 넘기면 `timeout` · `blocked` 면 시작 안 함 · 돌리는 중 `open` 이 꺼져도 계속 · 각도 보간 45°→0, 90°→90.
- swipe: 빠른 가로 스트로크 → `swipe` 와 `dir`(screen 기준) · 느림 `slow` · 완만한 가속 `gradual` · 세로 성분 큼 `diagonal` · 빠르지만 짧음 `short` · 인정 뒤 0.8초 안 반대 방향 `return`, 0.8초 뒤면 인정 · `open` 아니면 시작 안 함 · `blocked` 면 시작 안 함 · 손 없음으로 끝나도 판정 · 쿨다운은 인정 뒤에만 · 속도 상한.
- cards: 자리 배정·`duplicate`·`soloSlot` · 어느 손의 넘김이든 `swipes` 증가 · 한 손이 돌리는 중이면 다른 손의 돌리기는 무시되고 `turn.hand` 유지 · 집게 놓기 → `flips`·`flipPinch` · 돌리는 중·기울어진 집게 → `pinchIgnored` 기록 · 손이 사라지면 판정기 초기화되고 `screen` 유지 · 기록 200 상한 · `counts` 가 기록과 맞음 · `reset`.
- experiments.test 통과 (006 live + howTo).

**손으로 확인할 것** (카메라 앞에서, builder 가 아니라 사용자가 한다 — 아래 "MVP 완료" 참고)
- 편 손을 옆으로 쓸면 카드가 그쪽으로 넘어가고, 되돌리는 손은 넘기지 않는다. 판정 표시줄에 이유가 뜬다.
- 손을 천천히 옮기거나 들었다 내리면 아무 일도 없고 자 아래에 무시 눈금이 쌓인다.
- 손바닥을 돌리면 카드가 따라 돌고 90° 를 넘기면 뒤집힌다. 되돌리면 돌아온다. 쓸기 직후 기울어 있어도 카드가 안 돈다.
- 집게를 놓으면 뒤집힌다. 손을 모로 세운 채 집게는 무시된다.
- 왼손·오른손 둘 다 된다. 한 손을 빼도 덱이 그대로다.
- R 로 처음으로 돌아간다. D·V 는 그대로 동작한다.
- `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` 통과. 다른 실험의 테스트가 깨지지 않는다.

**MVP 완료 기준** (008 설계의 관례): 조절값(`config.cards`)과 측정기(게이지·자·판정 표시줄)를 **먼저** 만들고, 초기값으로 위 흐름이 동작하면 완료로 보고 사용자의 웹캠 확인을 기다린다. 임계값을 맞추는 것은 사용자가 카메라 앞에서 보고 한다. builder 는 설계와 다른 방법이 필요하면 바꾸지 말고 보고한다.

## 9. builder 에게 맡기는 것

- `OpenPalmDetector` 를 `PointDetector` 와 공통 클래스로 묶을지(`point.ts` 는 안 고침), 아니면 같은 구조를 한 번 더 쓸지.
- `facing`·`lateral` 의 부호 확인(카메라 앞에서), 카드 따라 돌기 보간식, 지수 보간 계수.
- 게이지·눈금·칩·판정 표시줄의 세부 치수와 모양, 날아가는 카드의 애니메이션 값.
- 덱 카드 수(6~8)와 문구, 포즈 매칭. 손 그림 컴포넌트 재사용 방법.
- 속도 자의 범위(0~4 m/s 제안)와 눈금이 겹칠 때 처리.
- `CardRecord` 를 `frame.cards.records` 에 둘지 추적기 안에만 두고 개수만 노출할지 (007 은 frame 에 두었다).
- 두 손이 같은 프레임에 넘김을 낼 때 두 번 넘길지 한 번만 넘길지 (설계는 두 번. 바꾸려면 보고).

## 10. 내가 정한 것 요약 (사용자가 확인할 목록)

**builder 검토 뒤 고친 것** (2026-11-09)
- 장전 해제 조건을 "편 손이 풀림 / 쓸기 시작"으로 바꿨다. 처음 문서대로면 카드가 따라 도는 단계에 닿을 수 없었다.
- 뒤집기 확정 뒤에는 대기 상태로 간다. 다시 뒤집으려면 손등을 정면으로 보여 재장전한다.
- 쓸기는 시작한 뒤 편 손이 풀려도 끊지 않는다.
- 손바닥이 45° 넘게 기운 손은 쓸기를 시작하지 않는다. 돌리기가 쓸기로 먼저 잡히는 것을 막는다.
- 돌리던 손을 0.2초 안으로 놓치면 돌리기를 이어 간다.
- 돌리는 중이나 기울어진 채 쥔 집게는 나중에 놓아도 무시한다.


1. 덱은 가운데 한 장 + 뒤 두 장, 순환. 내용은 이 실험실의 **손 모양 사전** 6~8장 (앞면 손 그림 + 이름, 뒷면 설명).
2. 카드는 **CSS 3D** 로 그린다. R3F 는 쓰지 않는다.
3. 왼쪽 쓸기 = 다음, 오른쪽 쓸기 = 이전. 거울 화면 기준.
4. 왼손·오른손을 따로 추적하고 어느 손이든 조작할 수 있다. 돌리기는 한 번에 한 손만.
5. 쓸기 인정: 편 손 + 최고 속도 1.2 m/s + 가속 8 m/s² + 가로가 세로의 1.5배 + 거리 0.12 m. 인정 뒤 0.8초 안 반대 방향은 **되돌림**으로 무시. 무시 이유를 전부 기록.
6. 뒤집기: 정면을 0.1초 보여 **장전**한 뒤 45° 넘게 기울면 따라 돌고 100° 를 넘기면 확정. 되돌리면 "돌다 맒", 2초 넘기면 "머뭇거림". 쓸기 중에는 돌리기를 시작하지 않고, 끝나면 재장전.
7. 집게는 **놓는 순간** 뒤집기. 돌리는 중이거나 60° 넘게 기울어 있으면 무시하고 기록만. 카드 위 조건은 두지 않는다.
8. 카드 각도 = 뒤집기 누적 각도(180° 단위) + 지금 따라 도는 각도. 넘기면 새 카드는 앞면.
9. 판정 표시줄(카드 위 한 줄, 1.5초)과 손 속도 자(인정 위 / 무시 아래), 손별 속도·각도 게이지로 임계값을 보인다.
10. 이벤트는 `frame` 의 누적 카운터로 전달한다. 초기화는 `card-reset.ts` 대기 카운터. R 키.
11. 공용 파일은 덧붙이기만 한다. 다른 실험의 모듈은 가져다 쓰기만 하고 고치지 않는다. `assignSlots` 는 `cards.ts` 에 다시 쓴다.
12. 자기 `<video>` 를 두지 않고 공용 영상을 쓴다.
13. README "다음 단계"의 두 항목을 이 실험으로 체크한다.
14. 아카이브 요약 문구에 뒤집기를 덧붙인다 (7절).
