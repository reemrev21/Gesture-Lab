<div align="center">

# 🖐️ Gesture Lab

**A browser lab for controlling the screen with hand gestures, using only a webcam. No mouse, no keyboard.**

It tracks 21 hand landmarks in real time and lets you play 17 games, experiences and research prototypes with your hands.<br>
There is nothing to install, and no video ever leaves your device.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![three.js](https://img.shields.io/badge/three.js-r187-000?logo=three.js)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand_Landmarker-0097A7?logo=google)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
[![CI](https://github.com/reemrev21/Gesture-Lab/actions/workflows/ci.yml/badge.svg)](https://github.com/reemrev21/Gesture-Lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

[한국어](./README.md) · **English**

### [**▶ Open the live demo**](https://gesture-lab-zeta.vercel.app/en)

</div>

---

## ✨ Highlights

- **🎥 Video never leaves the browser.** Hand tracking runs on your device with MediaPipe WASM. The server only receives a nickname and a score when you submit to a leaderboard.
- **🖐️ 17 experiments, many gestures.** Pinch, fist, open palm, knife-hand, index poke and two-hand spread, spread across 6 games, 6 experiences and 5 research prototypes.
- **🧪 A tested gesture engine.** The detectors (filters, state machines, feature extraction) are plain TypeScript with no React dependency, covered by 1,500 Vitest tests.
- **🌐 Korean and English.** Every screen, plus the country, painting and artifact facts, is available in both languages. English lives under `/en`, with its own link previews.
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

Open http://localhost:3000, pick an experiment and press **카메라 켜기** ("turn on camera").

- **Requirements**: Node.js 20.9+, pnpm, a webcam, and a modern browser with WebGL2.
- Browsers only allow the camera on **HTTPS or localhost**. To try it on a phone, use an HTTPS tunnel or a deployment such as `vercel` or `ngrok`.
- Tracking works best **50 cm to 1 m** from the camera with your whole hand in view. Avoid strong backlight.

### Shortcuts

| Key | Action |
|---|---|
| `D` | Debug overlay (hand skeleton, active area, cursor before and after filtering) |
| `V` | Show or hide the camera feed |
| `R` · `M` · `H` | (most experiments) Restart · Sound · Hide the how-to |

## 🧠 How it works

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
| `src/lib/i18n/` | Korean and English strings: group them with `defineText({ ko, en })` and read them with `useText`. The type checker requires the English set to match the Korean shape |
| `src/lib/rank/` · `src/lib/smash/` | Leaderboards: score encoding, submission validation, Upstash Redis sorted-set store |
| `src/lib/audio/` | Sound effects synthesized with WebAudio (no recorded files) |
| `src/app/api/` | Route Handlers. They only accept a nickname and a score |
| `src/app/ko/` · `src/app/en/` | A root layout and pages per language (`/ko`, `/en`) |
| `src/components/site/` | Page pieces both languages share: home, experiment page, OG images, language switch |
| `src/components/lab/` | Shared shell: start screen, camera, top bar, debug |
| `src/experiments/<slug>/` | Each experiment's scene and game logic |
| `docs/superpowers/` | Design docs (`specs/`) and implementation plans (`plans/`) for each experiment (Korean) |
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
- Production and preview/local use separate keys (`bean:rank:*` vs `bean:dev:rank:*`), so their scores never mix.

### Re-fetching assets

| Experiment | Command | Notes |
|---|---|---|
| Gesture Globe | `python3 scripts/fetch-globe.py` | NASA Blue Marble, Natural Earth borders |
| Air Gallery | `python3 scripts/fetch-gallery.py` | Met and Cleveland open access |
| Air Museum | `python3 scripts/build-museum.py` | Sources in `scripts/museum-sources.json`, needs Blender 4.x |
| Link preview (OG) fonts | `python3 scripts/build-og-fonts.py` | Writes Korean font subsets to `assets/og/`, needs fonttools. A test flags any title glyph that is missing |

## 🗺️ Roadmap

- [ ] Landmark record/replay harness for threshold tuning, regression tests, and a no-camera demo mode
- [ ] Polish Air Draw (008) and Air Museum (017)
- [x] English UI

## 📜 License & credits

- Source code: [MIT License](./LICENSE)
- Assets under `public/` (paintings, 3D artifacts, satellite imagery, textures and so on) keep their creators' and institutions' licenses. See **[CREDITS.md](./CREDITS.md)** for the full list.
- Country facts in Gesture Globe were compiled by hand and may contain mistakes. They live in `src/experiments/gesture-globe/countries.ts` (English in `countries.en.ts`).
