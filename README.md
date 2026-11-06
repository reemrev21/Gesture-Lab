# Gesture Lab

웹캠으로 손을 추적해 마우스 없이 3D 오브젝트를 조작하는 실험 프로젝트.

## 실행

```bash
pnpm install
pnpm dev        # MediaPipe WASM/모델을 public/mediapipe 에 준비한 뒤 개발 서버 실행
```

http://localhost:3000 → "카메라 켜기". 카메라는 HTTPS 또는 localhost 에서만 동작한다.

| 키 | 동작 |
|---|---|
| D | 디버그 오버레이 (손 뼈대, 활성 영역, 필터 전/후 커서) |
| V | 카메라 영상 표시 |

## 구조

```
/                 Archive (게임·연구 목록, 종류별 거르기)
/lab/[slug]       실험 화면 (공개된 실험만 열림, 준비 중이면 404)

camera → HandLandmarker → pipeline → frame(transient) ─┬─ 실험 화면 (R3F useFrame, rAF)
        (촬영 시각 포함)   ├ 커서 매핑 + One Euro 필터   ├─ DebugOverlay (rAF)
                          ├ pinch 비율                  └─ Hud (250ms 폴링)
                          └ 주먹·속도·펀치 → punch-events (펀치 확정 시 구독자에게 알림)
```

- `src/lib/gesture/` — React 와 무관한 순수 TS (필터, 좌표 매핑, 특징 추출, 펀치 판정). 단위 테스트 있음.
- `src/lib/vision/` — getUserMedia, MediaPipe 래퍼, 비디오 프레임 단위 인식 루프, `useHandTracking` 훅
- `src/lib/frame.ts` — 매 프레임 데이터. **React state 에 넣지 않는다** (30fps 리렌더 방지)
- `src/lib/config.ts` — 활성 영역, 커서 기준점, 필터 파라미터 등 튜닝 값
- `src/lib/archive/` — Archive 목록(`experiments.ts`)과 썸네일용 손 포즈(`poses.ts`)
- `src/components/archive/` — Archive 화면 (히어로 손 그림, 목록)
- `src/components/lab/` — 모든 실험이 공유하는 틀 (시작 화면, 카메라, 상단 막대, 디버그)
- `src/experiments/<slug>/` — 실험별 화면

### 실험 추가하기

1. `src/lib/archive/experiments.ts` 에 항목을 추가한다. `status: "planned"` 면 목록에만 보인다.
2. `src/experiments/<slug>/` 에 화면 컴포넌트를 만든다 (`frame` 을 읽거나 `onPunch` 를 구독).
3. `src/components/lab/ExperimentView.tsx` 에 slug 를 연결하고 `status: "live"` 로 바꾼다.

## 스크립트

`pnpm test` · `pnpm typecheck` · `pnpm lint` · `pnpm build`

## 다음 단계

- [x] 펀치 측정기 (002): 주먹 판정, 손 속도, 타격력·등급
- [ ] 모니터 부수기 (003): 펀치 궤적으로 맞은 위치 판정, 타격력으로 파손 정도 결정

- [ ] Day 4–5: pinch(선택·드래그), 손바닥 펼침(정지 판정) 상태 머신
- [ ] Day 6: 스와이프 + 제스처 충돌 해소
- [ ] Day 7: 두 손 줌
- [ ] Day 8: 랜드마크 녹화/재생 하네스로 임계값 튜닝
