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
| 1 · 2 · R · M | 콩 옮기기: 방식 고르기 · 방식 바꾸기 · 소리 끄기 |

## 구조

```
/                 Archive (Game·Experience·Research 섹션으로 나눈 실험 목록)
/lab/[slug]       실험 화면 (공개된 실험만 열림, 준비 중이면 404)

camera → HandLandmarker → pipeline → frame(transient) ─┬─ 실험 화면 (R3F useFrame, rAF)
        (촬영 시각 포함)   ├ 커서 매핑 + One Euro 필터   ├─ DebugOverlay (rAF)
                          ├ pinch 비율 → 집게 잡기/놓기  └─ Hud (250ms 폴링)
                          └ 주먹·속도·펀치 → punch-events (펀치 확정 시 구독자에게 알림)
```

- `src/lib/gesture/` — React 와 무관한 순수 TS (필터, 좌표 매핑, 특징 추출, 펀치·집게 판정). 단위 테스트 있음.
- `src/lib/vision/` — getUserMedia, MediaPipe 래퍼, 비디오 프레임 단위 인식 루프, `useHandTracking` 훅
- `src/lib/frame.ts` — 매 프레임 데이터. **React state 에 넣지 않는다** (30fps 리렌더 방지)
- `src/lib/config.ts` — 활성 영역, 커서 기준점, 필터 파라미터 등 튜닝 값
- `src/lib/archive/` — Archive 목록(`experiments.ts`)과 썸네일용 손 포즈(`poses.ts`)
- `src/lib/rank/` — 콩 옮기기 랭킹: 점수 부호화·제출 검증(`score.ts`), Upstash Redis sorted set 저장소(`store.ts`)
- `src/lib/audio/` — WebAudio 로 합성한 효과음(`sfx.ts`), 공유 AudioContext
- `src/app/api/` — Route Handler. 서버로 가는 것은 닉네임과 점수뿐, 카메라 영상은 브라우저를 떠나지 않는다
- `src/components/archive/` — Archive 화면 (히어로 손 그림, 목록)
- `src/components/lab/` — 모든 실험이 공유하는 틀 (시작 화면, 카메라, 상단 막대, 디버그)
- `src/experiments/<slug>/` — 실험별 화면

### 실험 추가하기

1. `src/lib/archive/experiments.ts` 에 항목을 추가한다. `status: "planned"` 면 목록에만 보인다.
2. `src/experiments/<slug>/` 에 화면 컴포넌트를 만든다 (`frame` 을 읽거나 `onPunch` 를 구독).
3. `src/components/lab/ExperimentView.tsx` 에 slug 를 연결하고 `status: "live"` 로 바꾼다.

## 스크립트

`pnpm test` · `pnpm typecheck` · `pnpm lint` · `pnpm build`

## 모니터 부수기 랭킹 저장소

`/api/smash/records` 는 Upstash Redis(Vercel Marketplace)에 기록을 저장한다. 환경 변수는 `vercel env pull` 로 받는다.

- `KV_REST_API_URL` · `KV_REST_API_TOKEN` (없으면 `UPSTASH_REDIS_REST_URL` · `UPSTASH_REDIS_REST_TOKEN`)
- 둘 다 없으면 서버 메모리 저장소로 동작한다. 로컬 개발·테스트용이라 서버를 다시 켜면 랭킹이 사라진다.

콩 옮기기의 `/api/rank/[mode]` 도 같은 저장소·같은 환경 변수를 쓴다. 로컬은 `vercel env pull .env.local` 로 받는다.
환경 변수가 없으면 랭킹 API 가 503 을 돌려주고 게임은 그대로 된다. production 은 `bean:rank:*`, preview·로컬은
`bean:dev:rank:*` 키를 써서 기록이 섞이지 않는다.

## 손짓 지구본 데이터

손짓 지구본(014)은 위성사진 지구본을 편 손으로 돌리고, 엄지·검지로 다가가고, 검지로 나라를 찍어 수도·인구·국교·대표 랜드마크를 본다.

- 국경: [Natural Earth](https://www.naturalearthdata.com/) 1:50m (퍼블릭 도메인) → `public/globe/borders.json`
- 위성사진: NASA Blue Marble Next Generation (퍼블릭 도메인) → `public/globe/earth-8k.jpg` · `earth-4k.jpg`
- 다시 받기: `python3 scripts/fetch-globe.py`
- 나라 정보(수도·인구·국교·랜드마크)는 직접 정리한 데이터라 틀린 내용이 있을 수 있다. `src/experiments/gesture-globe/countries.ts` 한 파일만 고치면 된다.

## 다음 단계

- [x] 펀치 측정기 (002): 주먹 판정, 손 속도, 타격력·등급
- [x] 모니터 부수기 (004): 펀치 궤적으로 맞은 위치 판정, 타격력으로 파손 정도 결정, 온라인 랭킹
- [x] 콩 옮기기 (005): 집게손으로 콩을 그릇에, 10알 타임어택 · 30초 챌린지, 공유 랭킹

- [x] Day 4–5: pinch(집기·끌기) 상태 머신 — 콩 옮기기에 적용
- [x] 손바닥 펼침(정지 판정) 상태 머신 — 쓸기와 뒤집기 (006)
- [x] Day 6: 스와이프 + 제스처 충돌 해소 — 쓸기와 뒤집기 (006)
- [ ] Day 7: 두 손 줌
- [ ] Day 8: 랜드마크 녹화/재생 하네스로 임계값 튜닝
