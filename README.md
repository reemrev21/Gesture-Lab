<div id="english"></div>

# Gesture Lab

**Pinch your fingers in front of a webcam to pick up a virtual bean. Then try the other 16 experiments.**

Gesture Lab tracks 21 hand landmarks in real time and turns them into games, experiences and research prototypes you control with your hands—no mouse, no keyboard, and nothing to install. The video is processed on your device and never leaves the browser.

[Try Gesture Lab](https://gesture-lab-zeta.vercel.app/en) · [한국어](#korean)

---

## ✨ Highlights

- **🎥 Video never leaves the browser.** Hand tracking runs on your device with MediaPipe WASM. The server only receives a nickname and a score when you submit to a leaderboard.
- **🖐️ 17 experiments, many gestures.** Pinch, fist, open palm, knife-hand, index poke and two-hand spread, spread across 6 games, 6 experiences and 5 research prototypes.
- **🧪 A tested gesture engine.** The detectors (filters, state machines, feature extraction) are plain TypeScript with no React dependency, and the project has 1,500+ Vitest tests.
- **🌐 Korean and English.** Every screen, plus the country, painting and artifact facts, is available in both languages.
- **🌏 Real data.** A NASA satellite-imagery globe, open-access masterpieces from art museums, and 3D-scanned artifacts from the Korea Heritage Service, SMK and the Smithsonian.
- **🏆 Online leaderboards.** Five games share leaderboards through Upstash Redis. Without a store the games still work.

## 🧭 Experiments

| No. | Experiment | Kind | Gesture | What it does |
|:---:|---|:---:|---|---|
| 001 | **Hand Tracking Basics** | 🔬 Research | Pinch | Tracks 21 landmarks and checks coordinate mapping and jitter filtering. The base for every other experiment |
| 002 | **Two-Hand Meter** | 🔬 Research | Fists, both hands | Measures left and right punches separately and checks that the hands never swap |
| 003 | **Punch Meter** | 🔬 Research | Swinging fist | Turns hand speed into a "force (N)" and a grade |
| 004 | **Monitor Smash** | 🎮 Game | Punch | The punch path picks the impact point and the force sets the damage · 🏆 |
| 005 | **Bean Transfer** | 🎮 Game | Pinch | Pick up beans and drop them in a bowl: 10-bean time attack or 30-second challenge · 🏆 |
| 006 | **Swipe & Flip** | 🔬 Research | Open-palm swipe, palm turn | Tells a deliberate swipe from a hand that is just moving, and shows why a swipe was rejected |
| 007 | **Two-Hand Zoom** | 🔬 Research | Pinch, both hands | Zooms with the distance between your hands and records where tracking gets unstable |
| 008 | **Air Draw** 🚧 | ✨ Experience | Index finger, poke | Draw in the air, pick colors by hovering, draw with both hands, export a PNG |
| 009 | **Masterpiece Puzzle** | 🎮 Game | Pinch (two hands) | Solve a random masterpiece jigsaw with the piece count of your choice · 🏆 |
| 011 | **Air Sculptor** | ✨ Experience | Cupping with both hands | Shape volume-preserving clay on a potter's wheel and export it as GLB |
| 012 | **Finger Blade** | 🎮 Game | Index slash, open palm | Your finger only becomes a blade when it moves fast. Keep a streak to trigger Fever · 🏆 |
| 013 | **Air Gallery** | ✨ Experience | Pinch, two-hand spread | Pan and zoom a wall of 20 masterpieces |
| 014 | **Gesture Globe** | ✨ Experience | Open palm, thumb–index, point | Spin a satellite-imagery globe and point at a country to see facts about it |
| 015 | **Gesture Table Tennis** | 🎮 Game | Hand = paddle | An 11-point match where your swing direction adds topspin or backspin |
| 016 | **Particle Universe** | ✨ Experience | Open palm, pinch, fist | Stir a spiral galaxy, pull particles in, then release a supernova |
| 017 | **Air Museum** 🚧 | ✨ Experience | Pinch, two-hand spread | Rotate 12 world artifacts (5 from Korea) in a dark museum |
| 022 | **Hand Runner** | 🎮 Game | Knife-hand flick and chop | Flick to change lanes and chop down to break barriers. 30-second or endless mode · 🏆 |

🚧 Work in progress · 🏆 Online leaderboard · Numbers follow the order the experiments were started; missing numbers are still planned.

## 🚀 Getting started

> To try it without installing anything, open the [live demo](https://gesture-lab-zeta.vercel.app/en).

```bash
git clone https://github.com/reemrev21/Gesture-Lab.git
cd Gesture-Lab
pnpm install
pnpm dev        # copies the MediaPipe WASM and hand model into public/mediapipe, then starts the dev server
```

Open http://localhost:3000, pick an experiment and press **Turn on camera**.

- **Requirements**: Node.js 22+, pnpm, a webcam, and a modern browser with WebGL2.
- Browsers only allow the camera on **HTTPS or localhost**. To try it on a phone, use an HTTPS tunnel or a deployment such as `vercel` or `ngrok`.
- Tracking works best **50 cm to 1 m** from the camera with your whole hand in view. Avoid strong backlight.

### Shortcuts

| Key | Action |
|---|---|
| `D` | Debug overlay (hand skeleton, active area, cursor before and after filtering) |
| `V` | Show or hide the camera feed |
| `R` · `M` · `H` | (most experiments) Restart · Sound · Hide the how-to |

## 🧠 How it works

### From hand landmarks to a pinch

MediaPipe Hand Landmarker returns 21 landmarks for each hand. The pipeline picks the primary hand, mirrors the coordinates to match the camera view, corrects for `object-fit: cover`, and uses the midpoint between the thumb and index fingertips as the pinch point. A One Euro filter smooths that point without making fast movement feel delayed.

A pinch is not a fixed pixel distance. The code divides the thumb-to-index distance by the larger of the palm’s length and width, so moving your hand closer to or farther from the camera does not by itself change what counts as closed. By default, the state machine grabs when that ratio stays below `0.25` for two consecutive frames and releases only after it rises above `0.40`; the gap between the thresholds prevents flicker. If the hand briefly disappears while holding something, the grab survives for 300 ms before it is released as lost. Individual experiments can tune these values.

```mermaid
flowchart LR
    CAM["📷 getUserMedia<br/>(with capture time)"] --> HL["MediaPipe<br/>Hand Landmarker<br/>(WASM · GPU, CPU fallback)"]
    HL --> PIPE

    subgraph PIPE["pipeline · plain TypeScript"]
        direction TB
        MAP["Coordinate mapping<br/>(mirroring · object-fit)"] --> EURO["One Euro filter<br/>(jitter ↔ lag)"]
        EURO --> FEAT["Features<br/>(pinch ratio · hand shape · velocity)"]
        FEAT --> SM["State machines<br/>pinch · fist · punch · swipe · poke · two-hand"]
    end

    PIPE --> FRAME[("frame<br/>(per frame, outside React state)")]
    PIPE --> EV(["events<br/>onPunch · grab/release …"])
    FRAME --> R3F["Experiment<br/>R3F useFrame"]
    FRAME --> DBG["DebugOverlay"]
    FRAME --> HUD["Hud (250 ms poll)"]
    EV --> R3F
```

- **One Euro filter** ([Casiez et al., CHI 2012](https://gery.casiez.net/1euro/)): strong smoothing when the hand moves slowly and low lag when it moves fast. This is why the cursor feels "attached" to your hand.
- **Hysteresis state machines**: pinch uses separate thresholds for grab and release and needs several consecutive frames to change state. A short grace period keeps the grab when the hand briefly drops out of view.
- **Intent filtering**: swipes go through a series of rejections (*reversal → slow → gentle → diagonal → short*) so only deliberate flicks count, and the reason for each rejection is shown. Finger Blade uses finger speed to tell a moving hand from a slashing one.
- **Palm width as a ruler**: a single webcam has no depth, so distance and speed (m/s) are estimated from palm width. Punch "force" is a for-show estimate derived from that speed.
- **Frame data outside React**: 30 fps hand data lives in a mutable `frame` instead of React state, and scenes read it in `useFrame` or rAF, so there are no re-render storms.

## 🗂️ Project structure

| Path | Contents |
|---|---|
| `src/lib/gesture/` | React-free TypeScript: filters, mapping, features, and pinch, fist, punch, swipe, poke and two-hand detectors (unit-tested) |
| `src/lib/vision/` | getUserMedia, the MediaPipe wrapper, the per-video-frame loop, and the `useHandTracking` hook |
| `src/lib/pipeline.ts` · `frame.ts` | Pipeline from landmarks to `frame`, and the per-frame data (**never put in React state**) |
| `src/lib/config.ts` | Tuning values: active area, cursor anchor, filter parameters |
| `src/lib/archive/` | The experiment list (`experiments.ts`, English in `experiments.en.ts`) and thumbnail hand poses |
| `src/lib/i18n/` | Korean and English strings, grouped with `defineText({ ko, en })` |
| `src/lib/rank/` · `src/lib/smash/` | Leaderboards: score encoding, submission validation, Upstash Redis sorted-set store |
| `src/lib/audio/` | Sound effects synthesized with WebAudio (no recorded files) |
| `src/app/api/` | Route Handlers. They only accept a nickname and a score |
| `src/app/ko/` · `src/app/en/` | A root layout and pages per language (`/ko`, `/en`) |
| `src/components/site/` | Page pieces both languages share: home, experiment page, OG images, language switch |
| `src/components/lab/` | Shared shell: start screen, camera, top bar, debug |
| `src/experiments/<slug>/` | Each experiment's scene and game logic |
| `scripts/` | MediaPipe setup and asset fetch/build scripts for the globe, gallery and museum |

### Adding an experiment

1. Add an entry to `src/lib/archive/experiments.ts` and its English title and text to `experiments.en.ts`. With `status: "planned"` it only shows in the list.
2. Create a scene component in `src/experiments/<slug>/` that reads `frame` or subscribes to `onPunch`. Write its UI strings with `defineText({ ko, en })`.
3. Wire the slug in `src/components/lab/ExperimentView.tsx` and set `status: "live"`.

## 🛠️ Development

```bash
pnpm test        # Vitest
pnpm typecheck   # next typegen && tsc --noEmit
pnpm lint        # ESLint
pnpm build       # production build
```

GitHub Actions runs all four on every push and pull request ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

### Leaderboard store (optional)

Monitor Smash (`/api/smash/records`) and Bean Transfer, Masterpiece Puzzle, Finger Blade and Hand Runner (`/api/rank/[mode]`) store scores in Upstash Redis.

| Variable | Notes |
|---|---|
| `KV_REST_API_URL` · `KV_REST_API_TOKEN` | Set by the Upstash integration on the Vercel Marketplace |
| `UPSTASH_REDIS_REST_URL` · `UPSTASH_REDIS_REST_TOKEN` | Used when the variables above are missing |

- If the project is linked to Vercel, pull them with `vercel env pull .env.local`.
- Without these variables, Monitor Smash keeps scores in server memory (lost on restart) and the other leaderboard APIs return 503. The games still work either way.
- Production and preview/local scores are kept apart.

### Re-fetching assets

| Experiment | Command | Notes |
|---|---|---|
| Gesture Globe | `python3 scripts/fetch-globe.py` | NASA Blue Marble, Natural Earth borders |
| Air Gallery | `python3 scripts/fetch-gallery.py` | Met and Cleveland open access |
| Air Museum | `python3 scripts/build-museum.py` | Sources in `scripts/museum-sources.json`, needs Blender 4.x |
| Link preview (OG) fonts | `python3 scripts/build-og-fonts.py` | Writes Korean font subsets to `assets/og/`, needs fonttools |

## 🗺️ Roadmap

- [ ] Landmark record/replay harness for threshold tuning, regression tests, and a no-camera demo mode
- [ ] Polish Air Draw (008) and Air Museum (017)

## 📜 License & credits

Copyright © 2026 reemrev21. All rights reserved.

This repository is public so that it can be read and referenced. It is not released under an open-source license. You may view the code, scripts and documentation made for this project and run them on your own computer, but you may not copy, modify or redistribute them, or use them in another product or service, without permission. If you would like to use something, open an issue. The full text is in [LICENSE](./LICENSE).

- Third-party material is not covered by these terms. Assets under `public/` (paintings, 3D artifacts, satellite imagery, textures and so on), fonts and libraries keep their creators' and institutions' licenses. See **[CREDITS.md](./CREDITS.md)** for the full list.
- Country facts in Gesture Globe were compiled by hand and may contain mistakes. They live in `src/experiments/gesture-globe/countries.ts` (English in `countries.en.ts`).

## 📮 Contact

For collaborations, installations, brand experiences or other inquiries, email **[reemrev21@gmail.com](mailto:reemrev21@gmail.com)**. Ideas for new experiments are welcome too.

---

<div id="korean"></div>

# Gesture Lab · 한국어

**웹캠 앞에서 손가락을 오므려 가상의 콩을 집어 보세요. 나머지 실험 16가지도 손으로만 조작합니다.**

Gesture Lab은 손가락 관절 21개를 실시간으로 따라가 게임·체험·연구 프로토타입의 입력으로 바꿉니다. 마우스도 키보드도, 설치할 것도 없습니다. 영상은 기기 안에서 처리되며 브라우저를 떠나지 않습니다.

[Gesture Lab 해보기](https://gesture-lab-zeta.vercel.app/ko) · [English](#english)

---

## ✨ 특징

- **🎥 영상은 브라우저를 떠나지 않습니다.** 손 인식은 MediaPipe WASM으로 내 기기 안에서 돌아갑니다. 서버로 가는 것은 랭킹에 올릴 닉네임과 점수뿐입니다.
- **🖐️ 손짓 17가지 실험.** 집게, 주먹, 편 손, 손날, 검지 찌르기, 두 손 벌리기 등을 게임 6개, 체험 6개, 연구 5개에 나눠 썼습니다.
- **🧪 테스트로 다진 제스처 엔진.** React와 상관없는 순수 TypeScript 판정기(필터, 상태 머신, 특징 추출)로 되어 있고, 프로젝트 전체에 Vitest 테스트가 1,500개 넘게 있습니다.
- **🌐 한국어·영어.** 화면 문구와 나라·명화·유물 정보까지 두 언어로 옮겼습니다.
- **🌏 진짜 데이터.** NASA 위성사진 지구본, 미술관 오픈 액세스 명화, 국가유산청·스미스소니언의 3D 스캔 유물을 손으로 다룹니다.
- **🏆 온라인 랭킹.** 게임 5개는 Upstash Redis로 공유 랭킹을 겨룹니다. 저장소가 없어도 게임은 그대로 됩니다.

## 🧭 실험 목록

| No. | 실험 | 분류 | 손짓 | 내용 |
|:---:|---|:---:|---|---|
| 001 | **손 추적 기초** | 🔬 Research | 집게 | 관절 21개 추적, 좌표 변환·떨림 보정 확인. 모든 실험의 바탕 |
| 002 | **양손 측정기** | 🔬 Research | 양손 주먹 | 왼손·오른손 펀치를 따로 재고, 두 손이 뒤바뀌지 않는지 확인 |
| 003 | **펀치 측정기** | 🔬 Research | 주먹 휘두르기 | 손 속도를 재서 "타격력(N)"과 등급으로 바꿈 |
| 004 | **모니터 부수기** | 🎮 Game | 펀치 | 펀치 궤적으로 맞은 자리를, 타격력으로 파손 정도를 정함 · 🏆 |
| 005 | **콩 옮기기** | 🎮 Game | 집게 | 콩을 집어 그릇에. 10알 타임어택 · 30초 챌린지 · 🏆 |
| 006 | **쓸기와 뒤집기** | 🔬 Research | 편 손 쓸기, 손바닥 뒤집기 | 넘기려는 동작과 그냥 손을 옮긴 것을 이유와 함께 구분 |
| 007 | **두 손 확대** | 🔬 Research | 양손 집게 | 두 손 사이 거리로 확대·축소, 인식이 흔들리는 거리 기록 |
| 008 | **허공 그림판** 🚧 | ✨ Experience | 검지, 찌르기 | 허공에 선 긋기, 손끝을 멈춰 색 고르기, 두 손 그리기, PNG 저장 |
| 009 | **명화 퍼즐** | 🎮 Game | 집게 (두 손) | 매 판 다른 명화를 조각 수를 골라 맞춤 · 🏆 |
| 011 | **허공 조각실** | ✨ Experience | 두 손 감싸기 | 물레 위 점토를 부피를 지키며 빚고 GLB로 저장 |
| 012 | **핑거 블레이드** | 🎮 Game | 검지 휘두르기, 편 손 | 빠르게 그을 때만 칼날이 됨. 연속으로 베면 피버 · 🏆 |
| 013 | **허공 미술관** | ✨ Experience | 집게, 두 손 벌리기 | 명화 20점이 걸린 벽을 끌어 넘기고 확대해 감상 |
| 014 | **손짓 지구본** | ✨ Experience | 편 손, 엄지·검지, 검지 | 위성사진 지구본을 돌리고 나라를 찍어 정보 보기 |
| 015 | **제스처 탁구** | 🎮 Game | 손 = 라켓 | 휘두른 방향대로 톱스핀·백스핀이 걸리는 11점 경기 |
| 016 | **입자 우주** | ✨ Experience | 편 손, 집게, 주먹 | 나선 은하를 휘젓고, 끌어모으고, 초신성으로 터뜨림 |
| 017 | **허공 박물관** 🚧 | ✨ Experience | 집게, 두 손 벌리기 | 세계의 유물 12점(한국 5점)을 손으로 돌려 봄 |
| 022 | **핸드 러너** | 🎮 Game | 손날 쳐내기·내려치기 | 손날로 레인을 옮기고 장벽을 엶. 30초 · 무한 러닝 · 🏆 |

🚧 다듬는 중 · 🏆 온라인 랭킹 · 번호는 기록을 시작한 순서이고, 비어 있는 번호는 아직 준비 중인 실험입니다.

## 🚀 시작하기

> 설치 없이 해 보려면 [라이브 데모](https://gesture-lab-zeta.vercel.app/ko)를 여세요.

```bash
git clone https://github.com/reemrev21/Gesture-Lab.git
cd Gesture-Lab
pnpm install
pnpm dev        # MediaPipe WASM과 손 모델을 public/mediapipe 에 준비한 뒤 개발 서버를 켭니다
```

http://localhost:3000/ko 에서 실험을 고르고 **카메라 켜기**를 누르세요.

- **필요한 것**: Node.js 22 이상, pnpm, 웹캠, WebGL2를 지원하는 최신 브라우저
- 카메라는 **HTTPS나 localhost**에서만 켜집니다. 같은 와이파이의 휴대폰으로 열려면 HTTPS 터널(예: `vercel` 배포, `ngrok`)을 쓰세요.
- 카메라에서 **50cm~1m** 떨어져 손 전체가 보이게 하면 가장 잘 잡힙니다. 역광은 피해 주세요.

### 공통 단축키

| 키 | 동작 |
|---|---|
| `D` | 디버그 오버레이 (손 뼈대, 활성 영역, 필터 전후 커서) |
| `V` | 카메라 영상 보이기·숨기기 |
| `R` · `M` · `H` | (대부분의 실험) 다시 시작 · 소리 · 사용법 숨기기 |

실험마다 단축키가 더 있습니다. 시작 화면의 사용법을 확인하세요.

## 🧠 동작 원리

### 손 랜드마크에서 집게 입력으로

MediaPipe Hand Landmarker가 손마다 관절 21개의 좌표를 돌려줍니다. 파이프라인은 주 사용 손을 고르고, 카메라 화면에 맞게 좌표를 좌우 반전한 뒤 `object-fit: cover`로 잘리는 영역을 보정합니다. 집는 지점은 엄지 끝과 검지 끝의 중점이며, One Euro 필터로 떨림을 줄이되 빠른 움직임이 늦게 따라오지 않게 합니다.

집게 판정은 고정된 픽셀 거리가 아닙니다. 엄지 끝과 검지 끝 사이의 거리를 손바닥 길이와 폭 중 더 큰 값으로 나눈 비율을 쓰므로, 손을 카메라에 가까이 대거나 멀리 두는 것만으로 닫힘 기준이 바뀌지 않습니다. 기본값에서는 이 비율이 `0.25` 아래로 두 프레임 연속 유지되면 잡고, `0.40` 위로 올라가야 놓습니다. 두 문턱 사이의 간격이 깜빡임을 막습니다. 무언가를 들고 있는 동안 손이 잠깐 사라지면 300ms까지 잡은 상태를 유지한 뒤 놓친 것으로 처리합니다. 실험마다 이 값은 조정할 수 있습니다.

```mermaid
flowchart LR
    CAM["📷 getUserMedia<br/>(촬영 시각 포함)"] --> HL["MediaPipe<br/>Hand Landmarker<br/>(WASM · GPU, 안 되면 CPU)"]
    HL --> PIPE

    subgraph PIPE["pipeline · 순수 TypeScript"]
        direction TB
        MAP["좌표 매핑<br/>(거울 반전 · object-fit 보정)"] --> EURO["One Euro 필터<br/>(떨림 ↔ 지연)"]
        EURO --> FEAT["특징 추출<br/>(pinch 비율 · 손 모양 · 속도)"]
        FEAT --> SM["상태 머신<br/>집게 · 주먹 · 펀치 · 쓸기 · 찌르기 · 두 손"]
    end

    PIPE --> FRAME[("frame<br/>(매 프레임, React state 밖)")]
    PIPE --> EV(["이벤트<br/>onPunch · 잡기/놓기 …"])
    FRAME --> R3F["실험 화면<br/>R3F useFrame"]
    FRAME --> DBG["DebugOverlay"]
    FRAME --> HUD["Hud (250ms 폴링)"]
    EV --> R3F
```

**제스처 판정의 핵심 아이디어**

- **One Euro 필터** ([Casiez et al., CHI 2012](https://gery.casiez.net/1euro/)): 손이 느리면 떨림을 강하게 깎고, 빠르면 지연을 줄입니다. 커서가 "붙어 있는" 느낌의 바탕입니다.
- **히스테리시스 상태 머신**: 집게는 잡을 때와 놓을 때의 문턱을 다르게 두고, 몇 프레임 연속으로 넘어야 상태를 바꿉니다. 손이 잠깐 사라져도 짧은 유예 시간 동안 잡은 상태를 유지합니다.
- **의도 구분**: 쓸기는 *되돌림 → 느림 → 완만 → 비스듬 → 짧음* 순서로 걸러 "넘기려는 동작"만 남기고, 걸러진 동작은 이유를 화면에 남깁니다. 핑거 블레이드는 손가락 속도로 "옮기는 손"과 "베는 손"을 나눕니다.
- **손바닥 폭을 자로 쓰기**: 웹캠 한 대로는 깊이를 알 수 없어서, 손바닥 폭으로 거리와 속도(m/s)를 어림합니다. 펀치의 "타격력"은 이 속도로 만든 연출용 추정치입니다.
- **프레임 데이터는 React 밖에**: 30fps로 바뀌는 손 데이터를 React state에 넣지 않고 `frame`에 두어, 화면은 `useFrame`·rAF로 직접 읽습니다. 다시 그리기 폭주가 없습니다.

## 🗂️ 프로젝트 구조

```
/                    /en 으로 보냄 (예전 /lab/[slug] 주소는 /ko/lab/[slug] 로)
/ko · /en            Archive: Game·Experience·Research 섹션으로 나눈 실험 목록
/ko/lab/[slug]       실험 화면 (공개된 실험만 열림, 준비 중이면 404)
/en/lab/[slug]
```

| 경로 | 내용 |
|---|---|
| `src/lib/gesture/` | React와 상관없는 순수 TS: 필터, 좌표 매핑, 특징 추출, 집게·주먹·펀치·쓸기·찌르기·두 손 판정 (단위 테스트 있음) |
| `src/lib/vision/` | getUserMedia, MediaPipe 래퍼, 비디오 프레임 단위 인식 루프, `useHandTracking` 훅 |
| `src/lib/pipeline.ts` · `frame.ts` | 인식 결과를 `frame`으로 바꾸는 파이프라인과, 매 프레임 데이터 (**React state에 넣지 않음**) |
| `src/lib/config.ts` | 활성 영역, 커서 기준점, 필터 값 등 튜닝 값 |
| `src/lib/archive/` | 실험 목록(`experiments.ts`, 영어는 `experiments.en.ts`)과 썸네일 손 포즈(`poses.ts`) |
| `src/lib/i18n/` | 한국어·영어 문구, `defineText({ ko, en })`로 묶음 |
| `src/lib/rank/` · `src/lib/smash/` | 랭킹: 점수 부호화·제출 검증, Upstash Redis sorted set 저장소 |
| `src/lib/audio/` | WebAudio로 합성한 효과음 (녹음 파일 없음) |
| `src/app/api/` | Route Handler: 닉네임과 점수만 받습니다 |
| `src/app/ko/` · `src/app/en/` | 언어마다 따로 있는 루트 레이아웃과 페이지 (`/ko`, `/en`) |
| `src/components/site/` | 두 언어가 함께 쓰는 페이지 조각: 첫 화면, 실험 페이지, OG 이미지, 언어 바꾸기 |
| `src/components/lab/` | 모든 실험이 함께 쓰는 틀: 시작 화면, 카메라, 상단 막대, 디버그 |
| `src/experiments/<slug>/` | 실험별 화면과 게임 로직 |
| `scripts/` | MediaPipe 준비, 지구본·미술관·박물관 에셋을 받고 가공하는 스크립트 |

### 실험 추가하기

1. `src/lib/archive/experiments.ts`에 항목을, `experiments.en.ts`에 영어 제목·설명을 추가합니다. `status: "planned"`면 목록에만 보입니다.
2. `src/experiments/<slug>/`에 화면 컴포넌트를 만듭니다. `frame`을 읽거나 `onPunch`를 구독하면 됩니다. 화면 문구는 `defineText({ ko, en })`로 씁니다.
3. `src/components/lab/ExperimentView.tsx`에 slug를 연결하고 `status: "live"`로 바꿉니다.

## 🛠️ 개발

```bash
pnpm test        # Vitest 단위 테스트
pnpm typecheck   # next typegen && tsc --noEmit
pnpm lint        # ESLint
pnpm build       # 프로덕션 빌드
```

push·PR마다 GitHub Actions가 이 네 가지를 차례로 돌립니다 ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

### 랭킹 저장소 (선택)

모니터 부수기(`/api/smash/records`)와 콩 옮기기·명화 퍼즐·핑거 블레이드·핸드 러너(`/api/rank/[mode]`)의 랭킹은 Upstash Redis에 저장합니다.

| 환경 변수 | 설명 |
|---|---|
| `KV_REST_API_URL` · `KV_REST_API_TOKEN` | Vercel Marketplace의 Upstash 연동이 넣어 주는 값 |
| `UPSTASH_REDIS_REST_URL` · `UPSTASH_REDIS_REST_TOKEN` | 위 값이 없을 때 대신 읽음 |

- Vercel 프로젝트에 연결했다면 `vercel env pull .env.local`로 받습니다.
- 환경 변수가 없으면 모니터 부수기는 서버 메모리에 저장하고(다시 켜면 사라짐), 나머지 랭킹 API는 503을 돌려줍니다. 어느 쪽이든 게임은 그대로 됩니다.
- production과 preview·로컬의 기록은 섞이지 않습니다.

### 에셋 다시 받기

| 실험 | 명령 | 비고 |
|---|---|---|
| 손짓 지구본 | `python3 scripts/fetch-globe.py` | NASA Blue Marble, Natural Earth 국경 |
| 허공 미술관 | `python3 scripts/fetch-gallery.py` | Met·Cleveland 오픈 액세스 |
| 허공 박물관 | `python3 scripts/build-museum.py` | 원본 목록 `scripts/museum-sources.json`, Blender 4.x 필요 |
| 링크 미리보기(OG) 글꼴 | `python3 scripts/build-og-fonts.py` | 한글 부분 폰트를 `assets/og/`에 만듦, fonttools 필요 |

## 🗺️ 앞으로

- [ ] 손 랜드마크 녹화·재생 하네스: 임계값 튜닝, 회귀 테스트, 카메라 없이 보는 데모 모드
- [ ] 허공 그림판(008), 허공 박물관(017) 다듬기

## 📜 라이선스와 출처

Copyright © 2026 reemrev21. All rights reserved.

이 저장소는 읽고 참고할 수 있도록 공개한 것이며, 오픈소스 라이선스로 배포하는 것이 아닙니다. 직접 만든 코드·스크립트·문서는 보거나 자신의 컴퓨터에서 실행해 볼 수 있지만, 허락 없이 복사·수정·재배포하거나 다른 제품·서비스에 쓸 수 없습니다. 쓰고 싶다면 이슈로 알려 주세요. 전문은 [LICENSE](./LICENSE)에 있습니다.

- 제3자 자료는 이 조건의 대상이 아닙니다. 명화, 3D 유물, 위성사진, 텍스처 등 `public/` 아래 에셋과 글꼴, 라이브러리는 원작자·기관의 라이선스를 따릅니다. 전체 목록은 [**CREDITS.md**](./CREDITS.md)에 있습니다.
- 손짓 지구본의 나라 정보는 직접 정리한 데이터라 틀린 내용이 있을 수 있습니다. `src/experiments/gesture-globe/countries.ts`(영어는 `countries.en.ts`)를 고치면 됩니다.

## 📮 협업 및 문의

협업, 전시, 브랜드 체험 등 문의는 [**reemrev21@gmail.com**](mailto:reemrev21@gmail.com)으로 보내 주세요. 새로운 실험 아이디어도 반갑습니다.
