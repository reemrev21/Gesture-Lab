# 허공 박물관 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 웹캠 앞에서 돔 홀이나 회랑에 들어가, 유물 12점을 검지로 골라 날아가고, 편 손으로 자유롭게 돌리고 핀치로 확대해 감상하는 실험 `air-museum`(017)을 만든다.

**Architecture:** 판정은 React·three 를 모르는 순수 TS 모듈(트랙볼, 양손 바깥 쓸기, 장면 흐름, 배치, 고르기, 조작 묶음)로 짜고 vitest 로 고정한다. 손 모양은 손짓 지구본의 `HandReader`(HEAD API)를 `config.museum` 값으로 만들어 쓴다. 화면은 R3F `Canvas` 하나에 입구·돔 홀·회랑을 두고, 매 프레임 값(카메라·회전·배율·커서)은 `useFrame` 과 ref 로만 바꾼다. 모델은 Blender 헤드리스 스크립트가 캐시의 원본을 Draco GLB 두 벌(감상용·전시실용)로 바꿔 `public/museum/` 에 둔다.

**Tech Stack:** Next.js(이 저장소 판), React, `@react-three/fiber`, `@react-three/drei`(`useGLTF`), `three` 0.187, vitest, Blender(헤드리스, 개발용), Python 3(스크립트).

**Spec:** `docs/superpowers/specs/2026-11-10-air-museum-design.md`

## Global Constraints

- 새 런타임 의존성 없음. 개발 도구는 Blender 만 설치한다 (사용자 허락).
- 실행 중 외부 호출 없음. Draco 디코더도 `public/museum/draco/` 에서 받는다. drei `<Environment preset>` 처럼 CDN 을 부르는 것은 쓰지 않는다.
- 공용 파일(`src/lib/config.ts`, `src/lib/archive/experiments.ts`, `src/components/lab/ExperimentView.tsx`, `src/lib/gesture/*`)에는 **덧붙이기만** 한다. 남의 줄을 옮기거나 지우지 않는다.
- 손짓 지구본 파일(`src/experiments/gesture-globe/*`)은 고치지 않는다. HEAD 에 커밋된 API(`HandReader`, `GlobeHand`, `HandShape`)만 import 한다.
- 매 프레임 바뀌는 값은 React state 에 넣지 않는다. state 는 장면, 고른 유물, 사용법 카드 숨김뿐이다.
- 화면 글은 한국어만. 출처 줄(CC BY·공공누리)은 빠지면 안 된다.
- 한 점당 GLB 약 5MB 이하, 12점 합 약 40MB 이하 (감상용 기준). 텍스처 2048px 이하, 면 약 10만 이하.
- 실험 번호는 `017` (001~009·011~016·022 사용 중). 구현 시점에 `experiments.ts` 를 다시 보고, 그사이 017 이 쓰였으면 다음 빈 번호를 쓴다.
- 코드를 쓰기 전에 `node_modules/next/dist/docs/` 의 관련 글을 읽는다 (`AGENTS.md`).
- 커밋 단계는 **사용자가 그때 명시적으로 허락할 때만** 실행한다. 허락이 없으면 파일 수정까지만 하고 커밋 메시지를 제안한다. 커밋 메시지에 `Co-Authored-By` 줄을 넣지 않는다. 다른 실험의 수정 파일이 섞여 있으므로 `git add` 는 이 작업의 파일만 경로로 지정한다.
- 테스트: `pnpm test` (vitest run), 타입: `pnpm typecheck`.

## Review Focus

1. **한 손으로 돌리는 중에 다른 손이 화면에 들어옴** → 회전과 관성이 그 자리에서 멈추고, 한 손 쓸기만으로는 물러나지 않는다. (Task 7 `two hands mid-rotation halts and never backs`)
2. **양손을 안쪽으로 모으는 쓸기(박수 치듯)** → 아무 일도 없다. 바깥 쓸기 뒤 손을 되돌리는 동작도 물러나기로 세지 않는다. (Task 4 `inward pair is ignored`, `return strokes after a fire do not fire again`)
3. **카메라가 날아가는 중이나 물러난 직후에 또 양손 쓸기** → 무시한다. 쓸기 한 번에 정확히 한 단계만 물러난다. 단, 키보드 Esc·M 은 전환 중에도 듣는다. (Task 5 `gesture back is ignored while busy`, `keys work while busy`; Task 7 `swipe started during transition does not fire after it`)
4. **감상용 모델을 아직 받는 중에 진열대를 고름** → 화면이 멈추지 않고, 전시실용 가벼운 판을 띄운 채 돌리기·확대가 된다. 다 받으면 같은 자세·배율로 바뀐다. (Task 8 수동 확인 단계, 네트워크 느림 설정)
5. **손이 화면 밖으로 나갔다가 핀치 모양으로 돌아옴** → 배율이 튀지 않는다. 기준 거리를 새로 잡는다. (Task 3 `re-entering pinch takes a fresh baseline`)

---

## 파일 구조

```
scripts/
  museum-sources.json      유물 id → 원본 받는 곳, 캐시 경로, 출처 문구, 면 수 목표
  build-museum.py          받기 + Blender 호출 + 용량 검사 + Draco 디코더 복사
  museum-blender.py        Blender 안에서 도는 변환 (가져오기·정규화·면 줄이기·텍스처 축소·내보내기)
public/museum/
  <id>.glb, <id>-lo.glb    감상용 / 전시실용
  draco/                   three 의 Draco 디코더 사본
src/experiments/air-museum/
  artifacts.ts (+ .test)   유물 12점 데이터, 출처 줄
  trackball.ts (+ .test)   화면 기준 자유 회전·관성·배율
  two-hand-swipe.ts (+ .test)  양손 바깥 쓸기 (OutwardSwipe) + 손 표본 만들기 (BackSampler)
  flow.ts (+ .test)        장면 흐름 (입구·전시실·감상), 전환 중 입력 무시
  layout.ts (+ .test)      진열대 배치, 회랑 구역, 카메라 자세, 보기 거리
  targets.ts (+ .test)     화면 고르기 대상 맞추기
  controls.ts (+ .test)    한 프레임 입력 → 흐름·트랙볼 조작 (장면별 문턱, 멈춘 손 원칙)
  MuseumScene.tsx          Canvas, useFrame 루프, 카메라 리그
  rooms.tsx                Entrance / DomeHall / Corridor / Pedestal
  ArtifactModel.tsx        useGLTF 로 두 벌 불러오기, 재질, 감상 그룹
  AirMuseum.tsx            화면 틀: 카드·사용법·커서·디버그·단축키
  air-museum.module.css
```

---

### Task 1: 모델 변환 파이프라인

**Files:**
- Create: `scripts/museum-sources.json`, `scripts/build-museum.py`, `scripts/museum-blender.py`
- Create (생성물): `public/museum/<id>.glb`, `public/museum/<id>-lo.glb` (12쌍), `public/museum/draco/{draco_decoder.js,draco_decoder.wasm,draco_wasm_wrapper.js}`

**Interfaces:**
- Produces: 아래 12개 id 와 파일. 모든 GLB 는 **경계 상자 중심이 원점, 가장 긴 변이 1.0**, Y 위. 텍스처는 WebP.
  `pensive-bodhisattva`, `cheonmachong-crown`, `seongdeok-bell`, `horse-rider-vessel`, `celadon-incense-burner`, `pieta`, `laocoon`, `venus-de-milo`, `artemision-zeus`, `apollo-belvedere`, `apollo11-columbia`, `lincoln-life-mask`

- [ ] **Step 1: Blender 설치와 판 확인**

Run: `brew install --cask blender && /Applications/Blender.app/Contents/MacOS/Blender --version`
Expected: `Blender 4.x` 이상. 이 판의 STL 가져오기 연산자가 `bpy.ops.wm.stl_import` 인지 확인한다 (4.1 미만이면 `import_mesh.stl`).

- [ ] **Step 2: `scripts/museum-sources.json` 작성**

유물마다 `{ id, kind: "smk" | "si" | "nmk" | "sketchfab", url?, cache, cast: boolean, faces, credit }`. `cache` 는 `~/.cache/air-museum/<kind>/<파일>`. `credit` 은 GLB `asset.copyright` 에 넣을 문구 (예: `"국가유산청(Korea Heritage Service), CC BY 4.0"`). 원본 주소:
- SMK (PDM, `https://api.smk.dk/api/v1/download-3d/` 뒤에 붙임): 피에타 `4m90f1143_KAS115_small.stl`, 라오콘 `d504rr247_KAS385_small.stl`, 비너스 `w0892g669_smk-venus-de-milo.stl`, 아폴론 `wm117v118_smk-apollo-belvedere.stl`, 제우스 `7m01br55g_smk-poseidon.stl`. 모두 `cast: true`.
- Smithsonian (CC0): 아폴로 11호 `https://3d-api.si.edu/content/document/3d_package:d8c6457e-4ebc-11ea-b77f-2e728ce88125/resources/apollo_exterior-150k-4096.glb`, 링컨 `https://3d-api.si.edu/content/document/3d_package:c02c239d-5ebf-4a7a-a368-e2288bbf4b31/abraham-lincoln-mills-life-mask-150k-2048-medium.glb`.
- Sketchfab (이미 받음): `~/.cache/air-museum/sketchfab/{cheonmachong-crown,pensive-bodhisattva,seongdeok-bell}.glb`.
- 국립중앙박물관 (공공누리 1): 기마 인물형 토기 relicId=3802, 향로 relicId=1227. `url` 은 `https://www.museum.go.kr/MUSEUM/contents/M0505000000.do?schM=view&searchId=search&relicId=<id>` 페이지.
- `faces`: 감상용 100000 (금관은 재질별 비율 유지), 전시실용은 스크립트 공통값 8000.

- [ ] **Step 3: `scripts/build-museum.py` 작성**

`python3 scripts/build-museum.py [--only <id>...] [--skip-fetch]`. 순서:
1. 캐시에 없는 원본을 `urllib` 로 받는다 (SMK·SI). `sketchfab`·`nmk` 이 없으면 받지 않고, 어디서 어떻게 받아 어느 경로에 둘지 안내를 출력한 뒤 그 항목만 건너뛴다. 국립중앙박물관은 페이지의 다운로드 버튼이 주는 zip 을 사람이 받아 `~/.cache/air-museum/nmk/<id>.zip` 에 둔다고 안내한다. zip 이면 `~/.cache/air-museum/nmk/<id>/` 에 풀고 그 안의 OBJ·STL·GLB·FBX 중 하나를 원본으로 쓴다.
2. 항목마다 `Blender --background --factory-startup --python scripts/museum-blender.py -- --src <원본> --out public/museum --id <id> --faces <n> --lo-faces 8000 --tex 2048 --lo-tex 512 [--cast] --credit "<문구>"` 를 부른다. Blender 경로는 `BLENDER` 환경변수, 없으면 `/Applications/Blender.app/Contents/MacOS/Blender`.
3. `node_modules/three/examples/jsm/libs/draco/` 의 `draco_decoder.js`, `draco_decoder.wasm`, `draco_wasm_wrapper.js` 를 `public/museum/draco/` 로 복사한다.
4. 표로 id·감상용 MB·전시실용 MB·합계를 출력한다. 감상용 하나라도 5MB 를 넘거나 합이 40MB 를 넘으면 종료 코드 1.

- [ ] **Step 4: `scripts/museum-blender.py` 작성**

`sys.argv` 의 `--` 뒤를 argparse 로 읽는다. 한 원본에서 두 벌을 낸다:
1. 빈 장면에서 확장자에 맞게 가져온다 (`import_scene.gltf`, STL·OBJ·FBX 연산자).
2. 모든 메시에 변형을 적용하고, 전체 경계 상자 중심을 원점으로, 가장 긴 변을 1.0 으로 맞춘다. 원본이 Z 위면 Y 위 GLB 로 나가도록 glTF 내보내기의 `export_yup=True` 에 맡긴다.
3. `--cast` 면 법선을 다시 계산하고 30° 기준으로 매끈하게 한다 (STL 은 법선이 없음).
4. 메시별 Decimate(collapse) 비율 = 목표 면 / 전체 면 (1 넘으면 생략). **노멀맵 굽기는 하지 않는다** (아래 판단 1).
5. 이미지가 `--tex` 보다 크면 `image.scale` 로 줄인다.
6. `export_scene.gltf(export_format="GLB", export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12, export_image_format="WEBP", export_copyright=<credit>)` 로 `<id>.glb`.
7. 같은 장면에서 `--lo-faces`·`--lo-tex` 로 한 번 더 줄여 `<id>-lo.glb`.

판단 1 (Claude): 석고상 STL 은 10만 면에 매끈한 음영이면 4배까지 볼 만하다고 보고 굽기를 뺀다. Step 6 에서 눈으로 봐서 피에타·라오콘의 주름이 뭉개지면, 그 둘만 Smart UV + 노멀 굽기를 더하고 사용자에게 알린다.

- [ ] **Step 5: 받기와 변환 실행**

Run: `python3 scripts/build-museum.py`
Expected: 10점 이상 변환, 감상용 각 ≤5MB, 합 ≤40MB, 종료 코드 0. 국립중앙박물관 2점이 안내와 함께 건너뛰어졌으면 **사용자에게 그 zip 두 개를 받아 달라고 요청하고**, 받은 뒤 `--only horse-rider-vessel celadon-incense-burner` 로 다시 돌린다. 받을 수 없거나 품질이 나쁜 유물이 있으면 예비 후보로 바꾸기 전에 사용자에게 묻는다 (spec 6.1).

- [ ] **Step 6: 눈으로 확인**

외부 웹 뷰어에 올리지 않고 Blender 로 각 `<id>.glb` 를 다시 열어 면 수·방향·텍스처를 본다: `Blender --background --python-expr "import bpy; bpy.ops.import_scene.gltf(filepath='public/museum/<id>.glb'); print(sum(len(o.data.polygons) for o in bpy.data.objects if o.type=='MESH'))"`. 향로의 투각이 깨지지 않았는지 특히 본다. 방향은 Task 8 화면에서 `initialRotationDeg` 로 맞춘다.

- [ ] **Step 7: 커밋 (사용자 허락 시에만)**

```bash
git add scripts/museum-sources.json scripts/build-museum.py scripts/museum-blender.py public/museum
git commit -m "허공 박물관(017) 모델: 원본 받기·Blender 변환 스크립트와 유물 12점 GLB(감상용·전시실용, Draco)"
```

---

### Task 2: 유물 데이터

**Files:**
- Create: `src/experiments/air-museum/artifacts.ts`
- Test: `src/experiments/air-museum/artifacts.test.ts`

**Interfaces:**
- Consumes: Task 1 의 id 와 `public/museum/<id>.glb`, `<id>-lo.glb`.
- Produces:
```ts
export type License = "CC0" | "PDM" | "CC BY 4.0" | "KOGL-1";
export interface Artifact {
  id: string; name: string; grade: "국보" | "보물" | null; korean: boolean;
  artist: string; era: string; material: string; holder: string; description: string;
  replica: boolean; cast: boolean;              // cast: 텍스처 없는 석고 스캔 → 대리석 재질
  source: { name: string; url: string }; license: License;
  model: string; modelLo: string;               // "/museum/<id>.glb", "/museum/<id>-lo.glb"
  initialRotationDeg: [number, number, number]; // 앞면이 보이는 XYZ 오일러
}
export const ARTIFACTS: readonly Artifact[];    // 한국 5점 먼저(spec 6.1 순서), 세계 7점
export const LICENSE_LABEL: Record<License, string>;
export function creditLine(a: Artifact): string;
export const DESCRIPTION_NOTE = "설명은 직접 정리한 것이라 틀린 내용이 있을 수 있어요.";
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ARTIFACTS, creditLine, LICENSE_LABEL } from "./artifacts";

test("12 artifacts, 5 korean, unique ids", () => {
  expect(ARTIFACTS).toHaveLength(12);
  expect(ARTIFACTS.filter((a) => a.korean)).toHaveLength(5);
  expect(new Set(ARTIFACTS.map((a) => a.id)).size).toBe(12);
});
test("no empty text field", () => {
  for (const a of ARTIFACTS)
    for (const k of ["name", "artist", "era", "material", "holder", "description"] as const)
      expect(a[k].trim(), `${a.id}.${k}`).not.toBe("");
});
test("grade only on korean artifacts", () => {
  for (const a of ARTIFACTS) expect(a.grade !== null).toBe(a.korean);
});
test("license in allow-list", () => {
  for (const a of ARTIFACTS) expect(Object.keys(LICENSE_LABEL)).toContain(a.license);
});
test("model files exist", () => {
  for (const a of ARTIFACTS) {
    expect(existsSync(join("public", a.model)), a.model).toBe(true);
    expect(existsSync(join("public", a.modelLo)), a.modelLo).toBe(true);
  }
});
test("credit lines", () => {
  const crown = ARTIFACTS.find((a) => a.id === "cheonmachong-crown")!;
  expect(creditLine(crown)).toBe("3D 모델: 국가유산청(Korea Heritage Service), CC BY 4.0");
  const pieta = ARTIFACTS.find((a) => a.id === "pieta")!;
  expect(creditLine(pieta)).toBe("3D 모델: SMK – Statens Museum for Kunst, 퍼블릭 도메인 마크 1.0");
});
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/experiments/air-museum/artifacts.test.ts`
Expected: FAIL (모듈 없음)

- [ ] **Step 3: `artifacts.ts` 작성**

`LICENSE_LABEL = { CC0: "CC0 1.0", PDM: "퍼블릭 도메인 마크 1.0", "CC BY 4.0": "CC BY 4.0", "KOGL-1": "공공누리 제1유형" }`. `creditLine(a) = "3D 모델: " + a.source.name + ", " + LICENSE_LABEL[a.license]`. 출처 이름은 spec 6.2 표기 그대로 (`국립중앙박물관`, `국가유산청(Korea Heritage Service)`, `SMK – Statens Museum for Kunst`, `Smithsonian Institution`). 카드 글은 spec 6.2 규칙대로 쓴다 (작가 모르면 "작자 미상", 시대는 "신라, 5세기" 꼴, 복제본은 재질에 "(이 모델은 석고 복제본 스캔)", 소장처는 원작 위치). 설명은 두세 문장, 사실은 각 출처 페이지(국가유산청 모델 페이지·국립중앙박물관 소장품 페이지·SMK·Smithsonian)에서 확인해 쓴다. 반가사유상은 모델 페이지에서 어느 상(국보 78호/83호 계열)인지 확인해 이름·시대를 맞춘다. 한 유물당 한 블록, 사람이 고치기 쉽게. `initialRotationDeg` 는 `[0, 0, 0]` 으로 두고 Task 8 에서 맞춘다.

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/experiments/air-museum/artifacts.test.ts`
Expected: PASS (국립중앙박물관 2점이 아직 없으면 `model files exist` 만 실패 — Task 1 Step 5 를 끝내고 다시 돌린다)

- [ ] **Step 5: 커밋 (사용자 허락 시에만)**

```bash
git add src/experiments/air-museum/artifacts.ts src/experiments/air-museum/artifacts.test.ts
git commit -m "허공 박물관(017) 유물 데이터: 12점 카드 글·출처 줄과 검증 테스트"
```

---

### Task 3: 트랙볼 (자유 회전·관성·배율)

**Files:**
- Modify: `src/lib/config.ts` (파일 끝 `config` 객체 안 마지막에 `museum` 블록 덧붙임)
- Create: `src/experiments/air-museum/trackball.ts`
- Test: `src/experiments/air-museum/trackball.test.ts`

**Interfaces:**
- Produces:
```ts
// config.museum (이 Task 에서 hand·view 를 만들고, 뒤 Task 가 같은 블록 안에 키를 덧붙인다)
museum: {
  hand: { shape: {...}, filter: {...} },   // HEAD 의 config.globe.shape·filter 값을 그대로 복사 (참조 아님)
  view: {
    fovDeg: 40, fill: 0.6, offsetX: -0.12,   // 유물을 화면 가운데에서 조금 왼쪽에
    radPerUnit: 4.0,        // 화면 높이 1 만큼 움직이면 4 rad (배율로 나눔)
    dragSlop: 0.01, deadzone: 0.004,        // 화면 높이 단위
    velocityWindowS: 0.1, minVelocitySpanS: 0.04,
    minFlingRadS: 1.2, maxFlingRadS: Math.PI, flingTauS: 0.2, stopRadS: 0.02,
    releaseUndoS: 0.15,
    minZoom: 1, maxZoom: 4, zoomGain: 1, minPinchRatio: 0.15, pinchDeadband: 0.04,
  },
}

// trackball.ts — 좌표는 "화면 높이 단위" (px / viewport.height), y 아래로 +
export interface Quat { x: number; y: number; z: number; w: number }
export type TrackballOptions = typeof config.museum.view;
export class Trackball {
  constructor(opts: TrackballOptions, initial: Quat);
  get orientation(): Quat;   // 카메라 공간 회전 (+Z 가 카메라 쪽)
  get zoom(): number;
  get spinning(): boolean;
  beginDrag(p: Vec2, tS: number): void;
  drag(p: Vec2, tS: number): void;
  endDrag(tS: number, undoFromS?: number): void;  // undoFromS: 이 시각 이후 회전은 되돌리고 관성 없음
  beginPinch(ratio: number, tS: number): void;
  pinch(ratio: number, tS: number): void;
  endPinch(tS: number): void;
  halt(): void;              // 관성만 멈춤
  step(dtS: number): void;   // 관성 진행
  reset(initial?: Quat): void;
}
export function quatFromEulerDeg(d: [number, number, number]): Quat;
export function quatInverse(q: Quat): Quat;
export function rotateVec(q: Quat, v: Vec3): Vec3;
```

- [ ] **Step 1: 실패하는 테스트 작성**

`const o = config.museum.view; const I = { x: 0, y: 0, z: 0, w: 1 };` 를 쓰고, `dragLine(b, dx, dy, n, dt, t0)` 도우미(시작점 `{0.5,0.5}` 에서 n 프레임 동안 같은 간격으로 움직임)와 `run(b, s)`(1/60 s 로 s 초 step)을 둔다.

```ts
test("hand right turns the front toward +x, hand down turns it toward -y", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.1, 0, 10, 1 / 30, 0);
  expect(rotateVec(b.orientation, { x: 0, y: 0, z: 1 }).x).toBeGreaterThan(0.2);
  const c = new Trackball(o, I);
  dragLine(c, 0, 0.1, 10, 1 / 30, 0);
  expect(rotateVec(c.orientation, { x: 0, y: 0, z: 1 }).y).toBeLessThan(-0.2);
});
test("screen-relative: after flipping 180° about x, hand right still moves the visible face right", () => {
  const q0 = quatFromEulerDeg([180, 0, 0]);
  const b = new Trackball(o, q0);
  dragLine(b, 0.05, 0, 10, 1 / 30, 0);
  // 처음에 카메라 쪽(+Z)을 보던 물체 위의 점이 화면 오른쪽(+x)으로 간다
  const pLocal = rotateVec(quatInverse(q0), { x: 0, y: 0, z: 1 });
  expect(rotateVec(b.orientation, pLocal).x).toBeGreaterThan(0);
});
test("still hand with ±0.003 jitter for 3 s leaves orientation exactly unchanged", () => {
  const b = new Trackball(o, I);
  b.beginDrag({ x: 0.5, y: 0.5 }, 0);
  for (let i = 1; i <= 90; i++) b.drag({ x: 0.5 + 0.003 * Math.sin(i * 1.7), y: 0.5 + 0.003 * Math.cos(i * 2.3) }, i / 30);
  b.endDrag(3);
  expect(b.orientation).toEqual(I);
  expect(b.spinning).toBe(false);
});
test("fast release flings, decays to stop within 1.1 s, and never exceeds maxFlingRadS", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.6, 0, 6, 1 / 30, 0);        // 0~0.2 s 빠르게 쓸고
  for (let i = 1; i <= 5; i++) b.drag({ x: 0.5 + 0.6, y: 0.5 }, 0.2 + i / 30);  // 0.2~0.35 s 제자리 (되돌림 구간)
  b.endDrag(0.35);                          // 되돌림 뒤 기준 시각 0.2 s 의 빠른 속도로 관성
  expect(b.spinning).toBe(true);
  run(b, 1.1);
  expect(b.spinning).toBe(false);
});
test("slow release does not fling", () => { /* 0.02 단위/프레임으로 천천히 끌고 놓음 → spinning false */ });
test("last releaseUndoS of motion is undone on release", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.1, 0, 10, 1 / 30, 0);       // 0~0.33 s
  const kept = b.orientation;
  dragLine(b, 0, 0.1, 3, 1 / 30, 1 / 3);    // 마지막 0.1 s 아래로 (손 거둠)
  b.endDrag(0.433);
  expect(b.orientation).toEqual(kept);
});
test("undoFromS reverts everything after that time and suppresses fling", () => { /* endDrag(t, t0) → 그 시각의 자세, spinning false */ });
test("new beginDrag stops inertia immediately", () => { /* 플링 중 beginDrag → spinning false, 자세 고정 */ });
test("zoom follows (ratio/ratio0)^zoomGain and clamps to 1..4", () => {
  const b = new Trackball(o, I);
  b.beginPinch(0.5, 0); b.pinch(1.0, 0.1); expect(b.zoom).toBeCloseTo(2);
  b.pinch(5, 0.2); expect(b.zoom).toBe(4);
  b.pinch(0.1, 0.3); expect(b.zoom).toBe(1);
});
test("pinch jitter under pinchDeadband leaves zoom exactly unchanged", () => { /* ratio 0.5 ± 0.01 3 s → zoom 1 */ });
test("finger motion in the last releaseUndoS of a pinch is not kept", () => { /* 2배에서 마지막 0.1 s 에 3배로 → endPinch 뒤 2배 */ });
test("re-entering pinch takes a fresh baseline", () => {
  const b = new Trackball(o, I);
  b.beginPinch(0.5, 0); b.pinch(1.0, 0.2); b.endPinch(0.5);   // 2배
  b.beginPinch(0.2, 1.0); b.pinch(0.2, 1.1);                  // 손이 나갔다 좁게 돌아옴
  expect(b.zoom).toBeCloseTo(2);
});
test("rotation per unit shrinks with zoom", () => { /* 2배에서 같은 dx → 회전각이 1배의 절반 */ });
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/experiments/air-museum/trackball.test.ts`
Expected: FAIL (모듈 없음)

- [ ] **Step 3: `config.museum` 덧붙이고 `trackball.ts` 구현**

회전은 화면 축 기준이라 새 회전을 **왼쪽에서 곱한다**: `q = qDelta * q`. dx 는 +Y 축으로 `+dx·k`, dy 는 +X 축으로 `+dy·k`, `k = radPerUnit / zoom`. 쿼터니언은 매번 정규화한다. three 를 import 하지 않는다.

작은 움직임 무시 (줄 당기기, 시그니처가 정하지 않는 부분):
```
드래그 시작 전: |p - p0| < dragSlop 이면 아무것도 안 함. 넘는 순간 anchor = p 로 시작.
드래그 중: d = p - anchor; |d| <= deadzone 이면 무시.
           아니면 move = d·(1 - deadzone/|d|) 만큼 돌리고 anchor = p - d/|d|·deadzone.
```
배율도 같은 방식으로 `log(ratio)` 에 `log(1 + pinchDeadband)` 를 데드존으로 건다. `ratio` 는 `minPinchRatio` 아래로 자른다.

되돌리기: `(t, orientation)`·`(t, zoom)` 기록을 `releaseUndoS + velocityWindowS + 0.1` 초만큼 둔다. `endDrag(t, undoFromS)` 는 `cut = min(t - releaseUndoS, undoFromS ?? ∞)` 와 드래그 시작 시각 중 늦은 쪽의 자세로 되돌린다. 관성 속도는 `[cut - velocityWindowS, cut]` 구간 기록에서 각속도 벡터(화면 x·y 축 성분)로 구한다. 구간이 `minVelocitySpanS` 보다 짧거나, `undoFromS` 가 주어졌거나, 크기 < `minFlingRadS` 면 관성 없음. 크기는 `maxFlingRadS` 로 자른다. `step` 은 `ω *= exp(-dt/flingTauS)`, `|ω| < stopRadS` 면 멈춘다.

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/experiments/air-museum/trackball.test.ts && pnpm typecheck`
Expected: PASS, 타입 오류 없음

- [ ] **Step 5: 커밋 (사용자 허락 시에만)**

```bash
git add src/lib/config.ts src/experiments/air-museum/trackball.ts src/experiments/air-museum/trackball.test.ts
git commit -m "허공 박물관(017) 트랙볼: 화면 기준 자유 회전, 작은 움직임 무시, 놓기 직전 150ms 되돌림, 1초 안에 서는 관성, 1~4배 핀치 배율"
```

---

### Task 4: 양손 바깥 쓸기

**Files:**
- Modify: `src/lib/config.ts` (`config.museum` 안에 `back` 덧붙임)
- Create: `src/experiments/air-museum/two-hand-swipe.ts`
- Test: `src/experiments/air-museum/two-hand-swipe.test.ts`

**Interfaces:**
- Consumes: `SwipeDetector`, `SwipeSample`, `SwipeOptions`, `Stroke` (`@/lib/gesture/swipe`), `HandVelocityEstimator` (`@/lib/gesture/punch`), `palmFacing` (`@/lib/gesture/palm-turn`), `OpenPalmDetector` (`@/lib/gesture/open-palm`), `analyzeFist` (`@/lib/gesture/fist`), `palmCenterPx` (`@/lib/gesture/punch`), `videoToScreen` (`@/lib/gesture/mapping`), `HandSample` (`@/lib/frame`).
- Produces:
```ts
// config.museum.back
back: {
  pairWindowS: 0.25, cooldownS: 0.5, facingSmoothing: 0.5,
  swipe: { /* DEFAULT_SWIPE_OPTIONS 값을 숫자로 복사 */ minFacing: 0.5, startSpeed: 0.8, endRatio: 0.4,
           minPeakSpeed: 1.2, minAccel: 8, horizontalRatio: 1.5, minDistance: 0.12, maxDurationS: 0.7,
           returnWindowS: 0.8, cooldownS: 0.3, maxSpeed: 8, smoothing: 0.6, maxGapS: 0.15 },
}

export interface HandSwipeSample { handedness: "Left" | "Right"; sample: SwipeSample }
export type BackState = "idle" | "one-hand" | "pending" | "cooldown";
export interface BackResult { fired: boolean; state: BackState; strokes: string }  // strokes: 디버그용 "L:swipe→ R:—"
export class OutwardSwipe {
  constructor(opts: typeof config.museum.back);
  update(hands: readonly HandSwipeSample[], tS: number): BackResult;
  reset(): void;
}
export class BackSampler {   // HandSample → HandSwipeSample (손마다 속도·편 손·facing 평활화)
  constructor(opts: typeof config.museum.back);
  update(hands: readonly HandSample[], video: Size, viewport: Size, tS: number): HandSwipeSample[];
  reset(): void;
}
```

- [ ] **Step 1: 실패하는 테스트 작성**

`sweep(handedness, x0, dir, t0)` 도우미: 30fps 로 0.3 s 동안 화면 x 를 `x0` 에서 `dir`(±1)·300px 만큼 움직이며 속도를 종 모양(정점 2 m/s)으로 주는 `HandSwipeSample` 배열을 만든다 (`open: true, facing: 0.9, blocked: false`). `still(handedness, x, t0, s)` 는 제자리 표본. `feed(o, frames)` 는 시각별로 묶어 `update` 하고 결과 목록을 돌려준다. 화면은 거울상이라 사용자의 왼손은 화면 왼쪽(작은 x)에 보인다.

```ts
test("left hand going left and right hand going right together fires once", () => {
  const r = feed(o, [...sweep("Left", 400, -1, 0), ...sweep("Right", 600, +1, 0.05)]);
  expect(r.filter((x) => x.fired)).toHaveLength(1);
});
test("one hand alone never fires, even while the other hand is visible and still", () => {
  expect(feed(o, [...sweep("Right", 600, +1, 0), ...still("Left", 400, 0, 1)]).some((x) => x.fired)).toBe(false);
});
test("both hands the same direction is ignored", () => { /* 둘 다 +1 → fired 없음 */ });
test("inward pair is ignored", () => {
  // 화면 왼쪽 손이 오른쪽으로, 오른쪽 손이 왼쪽으로 (반대 방향이지만 안쪽)
  expect(feed(o, [...sweep("Left", 300, +1, 0), ...sweep("Right", 700, -1, 0)]).some((x) => x.fired)).toBe(false);
});
test("pair farther apart than pairWindowS is ignored", () => { /* 두 번째 손을 0.4 s 늦게 → 없음 */ });
test("return strokes after a fire do not fire again", () => { /* 바깥 쓸기 뒤 0.2 s 에 두 손을 안쪽으로 되돌림 → fired 1회 */ });
test("second outward pair inside cooldownS is ignored, after it fires", () => { /* 0.3 s 뒤 두 번째 → 1회, 0.8 s 뒤 → 2회 */ });
test("crossed hands: decide outward by current screen x, not handedness", () => {
  // Left 라벨 손이 화면 오른쪽에서 오른쪽으로, Right 라벨 손이 왼쪽에서 왼쪽으로 → 바깥이므로 발동
});
test("still hands for 5 s never fire", () => { /* 두 손 still, ±2px 흔들림 → 없음, state idle */ });
```

- [ ] **Step 2: 실패 확인**

Run: `pnpm vitest run src/experiments/air-museum/two-hand-swipe.test.ts`
Expected: FAIL (모듈 없음)

- [ ] **Step 3: `config.museum.back` 덧붙이고 구현**

`OutwardSwipe`: 손 라벨마다 `SwipeDetector(opts.swipe)` 하나. 이번 프레임에 없는 손은 `lost(tS)`. 손마다 마지막 화면 x 를 기억한다. `verdict === "swipe"` 인 획만 `{ hand, dir, t }` 로 담아 두고 `pairWindowS` 가 지나면 버린다. 반대 라벨 손의 획과 짝이 되고, `dir` 이 서로 반대이며, **지금 화면 x 가 큰 손의 dir 이 "right"** 이면 발동. 발동하면 담아 둔 획을 비우고 `cooldownS` 동안 새 획을 받지 않는다 (감지기는 계속 먹여 되돌림 획이 정상 소화되게 한다).

`BackSampler`: 손 라벨마다 `HandVelocityEstimator`, `OpenPalmDetector`, facing 지수평활(`facingSmoothing`). 화면 위치는 `palmCenterPx` → 정규화 → `videoToScreen`. `cards.ts` 의 `updateHand` 와 같은 순서로 `SwipeSample` 을 만든다. 속도가 아직 없으면(첫 프레임) 그 손은 빼고 돌려준다.

- [ ] **Step 4: 통과 확인**

Run: `pnpm vitest run src/experiments/air-museum/two-hand-swipe.test.ts && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: 커밋 (사용자 허락 시에만)**

```bash
git add src/lib/config.ts src/experiments/air-museum/two-hand-swipe.ts src/experiments/air-museum/two-hand-swipe.test.ts
git commit -m "허공 박물관(017) 양손 바깥 쓸기: 손마다 한 손 쓸기 판정을 붙여 250ms 안에 바깥쪽 반대 방향 두 획이면 물러나기, 0.5초 쉬기"
```

---

### Task 5: 장면 흐름

**Files:**
- Modify: `src/lib/config.ts` (`config.museum.flow` 덧붙임: `{ transitionS: 1.0 }`)
- Create: `src/experiments/air-museum/flow.ts`
- Test: `src/experiments/air-museum/flow.test.ts`

**Interfaces:**
- Produces:
```ts
export type Space = "dome" | "corridor";
export type Scene =
  | { kind: "entrance" }
  | { kind: "hall"; space: Space; section: number; facing: number }   // facing: 바라볼 유물 index
  | { kind: "view"; space: Space; section: number; artifact: number };
export type InputSource = "gesture" | "key";
export class MuseumFlow {
  constructor(opts: { transitionS: number; backCooldownS: number }, onChange?: (s: Scene, prev: Scene) => void);
  get scene(): Scene;
  busy(tS: number): boolean;                       // 마지막 전환 뒤 transitionS 동안 true
  readySince(): number;                            // 마지막 전환이 끝난 시각
  enter(space: Space, tS: number): boolean;        // 입구 → hall section 0, facing 0
  select(artifact: number, tS: number): boolean;   // hall → view (같은 space·section)
  advance(tS: number, sections: number): boolean;  // 회랑 hall: section+1, 끝이면 0
  back(tS: number, src: InputSource): boolean;     // view → hall(facing=artifact), hall → entrance
  toEntrance(tS: number): boolean;                 // M 키
}
```
`backCooldownS` 는 `config.museum.back.cooldownS` 를 넣는다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test("starts at entrance; enter → hall section 0", () => { /* scene.kind entrance → enter("dome",0) true → hall dome 0 */ });
test("gesture input is ignored while busy", () => {
  const f = new MuseumFlow({ transitionS: 1, backCooldownS: 0.5 });
  f.enter("corridor", 0);
  expect(f.select(3, 0.5)).toBe(false);
  expect(f.back(0.9, "gesture")).toBe(false);
  expect(f.select(3, 1.01)).toBe(true);
});
test("back steps one level: view → hall facing the artifact, hall → entrance", () => { /* ... */ });
test("gesture back is ignored within backCooldownS after a back", () => {
  // view 에서 back(t) 후 t+0.3 에 back(gesture) → false (busy 가 끝났다고 쳐도: transitionS 0.1 로 만들어 확인)
});
test("keys work while busy", () => { /* 전환 중 back(t,"key") true, toEntrance true */ });
test("advance wraps from the last section to 0 and is hall-corridor only", () => { /* dome hall 에선 false */ });
test("select is only valid in hall, enter only at entrance", () => { /* 엉뚱한 장면 → false, scene 그대로 */ });
test("onChange is called once per change with prev scene", () => { /* ... */ });
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/experiments/air-museum/flow.test.ts` / Expected: FAIL

- [ ] **Step 3: `flow.ts` 구현**

입력 순수 상태기계. `src === "key"` 는 busy·cooldown 을 건너뛴다. 바뀔 때마다 `changedAt = tS` 를 기록하고 `onChange` 를 부른다.

- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/experiments/air-museum/flow.test.ts && pnpm typecheck` / Expected: PASS

- [ ] **Step 5: 커밋 (사용자 허락 시에만)**

```bash
git add src/lib/config.ts src/experiments/air-museum/flow.ts src/experiments/air-museum/flow.test.ts
git commit -m "허공 박물관(017) 장면 흐름: 입구·전시실·감상, 전환 1초 동안 손짓 무시, 한 단계씩 물러나기, 키는 언제나"
```

---

### Task 6: 배치와 고르기 대상

**Files:**
- Modify: `src/lib/config.ts` (`config.museum.layout`, `config.museum.pick` 덧붙임)
- Create: `src/experiments/air-museum/layout.ts`, `src/experiments/air-museum/targets.ts`
- Test: `src/experiments/air-museum/layout.test.ts`, `src/experiments/air-museum/targets.test.ts`

**Interfaces:**
- Consumes: `Artifact` (Task 2), `Space` (Task 5).
- Produces:
```ts
// config.museum
layout: { domeRadius: 9, eyeY: 1.6, pedestalY: 1.0, displaySize: 0.8, hallFovDeg: 65,
          corridorSections: 3, sectionLength: 8, corridorHalfWidth: 2.5 },
pick: { dwellS: 1.0, minPickPx: 24, edgeFrac: 0.08, edgeHoldS: 0.3, turnRadS: 0.6, bottomBand: 0.15, lowerSpeed: 1.5 },

// layout.ts
export type V3 = [number, number, number];
export interface Spot { artifact: number; slot: number; section: number; position: V3; yaw: number }
export interface CameraPose { position: V3; target: V3; fovDeg: number }
export function hallOrder(artifacts: readonly { korean: boolean }[]): number[];  // slot → artifact index
export function domeSpots(order: number[], L: Layout): Spot[];
export function corridorSpots(order: number[], L: Layout): Spot[];
export function selectable(space: Space, section: number, spots: Spot[]): number[]; // artifact index
export function entrancePose(L: Layout): CameraPose;
export function hallPose(space: Space, section: number, yaw: number, L: Layout): CameraPose;
export function viewPose(spot: Spot, view: typeof config.museum.view, L: Layout): CameraPose;
export function viewDistance(fovDeg: number, fill: number, size: number): number;
export function blendPose(a: CameraPose, b: CameraPose, t: number): CameraPose;   // easeInOutCubic
export function domeYawOf(spot: Spot): number;

// targets.ts
export type TargetId = "door:dome" | "door:corridor" | "advance" | `pedestal:${number}`;
export interface ScreenTarget { id: TargetId; key: number; x: number; y: number; r: number }  // px, key 는 DwellTracker 용 정수
export function targetKey(id: TargetId): number;   // door:dome 100, door:corridor 101, advance 200, pedestal:i → i
export function hitTarget(tip: Vec2, targets: readonly ScreenTarget[], minPickPx: number): ScreenTarget | null;
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// layout.test.ts
const K = [1,1,1,1,1,0,0,0,0,0,0,0].map((k) => ({ korean: !!k }));
test("hallOrder spreads korean artifacts, never two adjacent around the ring", () => {
  const o = hallOrder(K);
  expect([...o].sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
  for (let s = 0; s < 12; s++) expect(K[o[s]].korean && K[o[(s + 1) % 12]].korean).toBe(false);
});
test("dome: 12 spots on the circle, slot 0 straight ahead (-z), 30° apart", () => { /* position 길이 = domeRadius, slot0 x≈0 z<0 */ });
test("corridor: 3 sections × (2 left + 2 right), section s deeper by sectionLength", () => { /* ... */ });
test("selectable: dome = all 12, corridor = only the 4 of the current section", () => { /* ... */ });
test("viewDistance puts a size-1 object at fill of screen height", () => {
  const d = viewDistance(40, 0.6, 1);
  expect(1 / (2 * d * Math.tan((20 * Math.PI) / 180))).toBeCloseTo(0.6);
});
test("blendPose ends exactly on b and is monotone in t", () => { /* t=0 → a, t=1 → b */ });
test("domeYawOf(slot k) faces that spot from the center", () => { /* hallPose("dome",0,domeYawOf(s)).target 방향이 s.position 방향 */ });

// targets.test.ts
test("hit picks the nearest target whose radius (at least minPickPx) contains the tip", () => { /* 두 원 겹침 → 가까운 쪽 */ });
test("no hit outside every radius", () => { /* null */ });
test("targetKey is stable and unique", () => { /* 위 값 그대로 */ });
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/experiments/air-museum/layout.test.ts src/experiments/air-museum/targets.test.ts` / Expected: FAIL

- [ ] **Step 3: 구현**

`hallOrder`: 한국 유물을 `slot = floor(i·12/5)` (0,2,4,7,9)에 데이터 순서대로, 나머지 칸을 세계 유물로 데이터 순서대로 채운다. 돔: slot k 의 각 `θ = k·2π/12`, 위치 `(R sinθ, 0, -R cosθ)`, `yaw` 는 진열대 앞면이 가운데를 보는 각. 회랑: section s 의 기준 z 는 `-s·sectionLength`, 진열대는 x = ±halfWidth, z = 기준 −2, −5. 카메라는 `(0, eyeY, 기준 + 2)` 에서 −Z 를 본다. `viewPose`: 진열대 앞, 진열대→가운데 방향으로 `viewDistance(view.fovDeg, view.fill, layout.displaySize)` 만큼 떨어진 눈높이 자리에서 유물 중심을 보되, 유물이 화면 x 로 `view.offsetX` 만큼 왼쪽에 오도록 target 을 카메라 오른쪽으로 민다. `Layout = typeof config.museum.layout`.

- [ ] **Step 4: 통과 확인** — Run: 위 명령 + `pnpm typecheck` / Expected: PASS

- [ ] **Step 5: 커밋 (사용자 허락 시에만)**

```bash
git add src/lib/config.ts src/experiments/air-museum/layout.ts src/experiments/air-museum/layout.test.ts src/experiments/air-museum/targets.ts src/experiments/air-museum/targets.test.ts
git commit -m "허공 박물관(017) 배치: 돔 홀 12자리·회랑 3구역, 한국·세계 번갈아, 카메라 자세와 고르기 대상"
```

---

### Task 7: 조작 묶음 (멈춘 손 원칙)

**Files:**
- Create: `src/experiments/air-museum/controls.ts`
- Test: `src/experiments/air-museum/controls.test.ts`

**Interfaces:**
- Consumes: `GlobeHand`, `HandShape` (`@/experiments/gesture-globe/hand`, `./shape` — HEAD API), `DwellTracker` (`@/experiments/air-draw/dwell`), `PokeDetector` (`@/lib/gesture/poke`), Task 3 `Trackball`, Task 4 `OutwardSwipe`·`HandSwipeSample`, Task 2 `ARTIFACTS`, Task 3 `quatFromEulerDeg`, Task 5 `MuseumFlow`·`Scene`·`Space`, Task 6 `ScreenTarget`·`hitTarget`·`selectable`·`Spot`·`domeYawOf`.
- Produces:
```ts
export interface ControlInput {
  hand: GlobeHand | null;                  // HandReader 결과 (한 손)
  handCount: number;                       // frame.hands.length
  swipes: readonly HandSwipeSample[];      // BackSampler 결과
  viewport: Size;
  targets: readonly ScreenTarget[];        // 이번 프레임에 화면에 투영된, 지금 고를 수 있는 대상
  tS: number;
}
export type Blocked = null | "busy" | "two-hands" | "lowering" | "settling";
export interface ControlOutput {
  hover: ScreenTarget | null; dwell: number; poke: number;   // 0..1
  action: "rotate" | "zoom" | "point" | null;                // 사용법 카드 밝힐 줄
  blocked: Blocked; back: BackResult; debug: string;          // debug: 한 줄 (모양·근거 값·쓸기 상태)
}
export class MuseumControls {
  constructor(flow: MuseumFlow, ball: Trackball, spotsFor: (space: Space) => Spot[], opts?: typeof config.museum);
  yaw: number;                                  // 돔 둘러보기 각
  update(input: ControlInput): ControlOutput;   // 검출 프레임마다
  step(dtS: number, tS: number): void;          // 매 렌더 프레임: ball.step + 가장자리 돌기
  onSceneChange(s: Scene, prev: Scene): void;   // flow 의 onChange 에서 부름
}
```

- [ ] **Step 1: 실패하는 테스트 작성**

지구본 `controls.test.ts` 처럼 `hand(shape, o)` 로 `GlobeHand` 를 직접 만든다 (`viewport = 1000×800`, 30fps). `make(sceneSetup)` 는 flow·ball·controls 를 만들고 원하는 장면까지 키 입력으로 옮긴 뒤 `transitionS` 만큼 시간을 보낸다. 대상은 `door:dome` (300,400,r 80), `door:corridor` (700,400,r 80), 진열대는 `pedestal:i` 몇 개.

```ts
describe("still hand never acts", () => {
  test("entrance: rest/open/pinch hand held on a door for 5 s → still entrance", () => {});
  test("hall: open or pinch hand on a pedestal for 5 s → still hall, yaw unchanged", () => {});
  test("view: open hand with ±2px jitter for 5 s → orientation and zoom exactly unchanged", () => {});
  test("view: pinch hand with ratio jitter ±1% for 5 s → zoom exactly 1", () => {});
  test("view: two still hands for 5 s → no back", () => {});
  test("view: pointing hand on a pedestal target for 5 s → still view (no hopping)", () => {});
});
test("entrance: pointing at a door for dwellS enters that space; 0.9 s does not", () => {});
test("entrance: poke on a door enters immediately", () => { /* PokeDetector 가 찌르기로 보는 depth 변화 입력 */ });
test("hall dome: pointing at the left edge for 2 s turns yaw left; open hand at the edge does not", () => {});
test("corridor: pointing at 'advance' moves one section in, wrapping after the last", () => {});
test("settling shape (changed/settling) does not start drag or pinch", () => {});
test("view: rotate right, then drop the hand fast out of the bottom → orientation as before the drop, no spin", () => {
  // 편 손 오른쪽으로 끌기 → 자세 기록 → 0.25 s 동안 y 를 400→800px 로 내리고 hand=null
});
test("view: deliberate downward drag mid-screen, released by changing shape, is kept", () => {});
test("view: drag cannot start inside the bottom band", () => {});
test("two hands mid-rotation halts and never backs", () => {
  // 편 손으로 플링 직후 handCount=2, swipes 에는 오른손 한 손 쓸기만 → spinning false, scene 그대로
});
test("outward two-hand swipe in view goes back to hall facing that artifact", () => {});
test("swipe started during transition does not fire after it", () => {
  // 감상으로 들어간 직후(busy) 바깥 쓸기 표본을 넣기 시작해 busy 가 끝난 뒤 마무리 → back 없음
});
test("one outward swipe from view stops at hall, not entrance", () => {});
```

- [ ] **Step 2: 실패 확인** — Run: `pnpm vitest run src/experiments/air-museum/controls.test.ts` / Expected: FAIL

- [ ] **Step 3: `controls.ts` 구현**

프레임마다 순서:
1. `flow.busy(tS)` 면: `outward.reset()`, 드래그·핀치 종료(`endDrag(tS, tS)` 로 되돌림 없이 관성 없음 — 전환 전에 이미 끝났어야 정상), 머무르기 초기화, `blocked: "busy"` 로 끝.
2. `outward.update(swipes, tS)` — 발동이면 `flow.back(tS, "gesture")`.
3. `handCount >= 2`: 감상이면 `endDrag`/`endPinch` 후 `ball.halt()`, 머무르기 초기화, `blocked: "two-hands"`.
4. 손이 없으면: 감상 중 드래그였으면 `endDrag(tS, lowerFrom)` (아래 5), 핀치였으면 `endPinch(tS)`.
5. **내리는 손**: 손바닥 세로 속도(화면 높이/s)를 기록한다. `vy > pick.lowerSpeed` 가 되는 순간을 `lowerFrom` 으로 잡고 `vy > lowerSpeed/2` 인 동안 유지, 그 아래로 떨어지면 지운다. 놓는 순간(손 사라짐·모양 바뀜) `lowerFrom` 이 있고 손바닥이 아래 띠(`y > (1-bottomBand)·h`)에 있었거나 손이 사라졌으면 `endDrag(tS, lowerFrom)`. 손바닥이 아래 띠 안이면 새 드래그·핀치·머무르기를 시작하지 않는다 (`blocked: "lowering"`).
6. `hand.settling || hand.changed` 면 새 동작을 시작하지 않는다 (진행 중인 것은 모양이 바뀌었으면 끝냄).
7. 장면별:
   - 입구·전시실: `shape === "point"` 일 때만 `hitTarget(hand.tip, targets, pick.minPickPx)`. `DwellTracker.update(key, tS, pick.dwellS)` 와 `PokeDetector.update({ pointing: true, tip, depth, palmWidthPx }, tS)`. 발동하면 대상별로 `flow.enter` / `flow.select` / `flow.advance` 하고 `dwell.suppress(key)`. 돔 홀에서 맞은 대상이 없고 검지 끝이 좌우 `edgeFrac` 안이면 가장자리 방향을 기록 — `edgeHoldS` 이상 이어지면 `step` 이 `yaw += dir·turnRadS·dt`.
   - 감상: `open` → `ball.beginDrag/drag(palm / viewport.height)`, `pinch` → `ball.beginPinch/pinch(pinchRatio)`. `point`·`rest` 는 진행 중 동작을 끝낼 뿐 새로 하지 않는다. 다른 모양으로 바뀌면 `endDrag(tS)`/`endPinch(tS)`.
8. `onSceneChange`: hall 로 들어오면 `yaw = space === "dome" ? domeYawOf(spot of facing) : 0`; view 로 들어가면 `ball.reset(quatFromEulerDeg(artifact.initialRotationDeg))` — 고를 때마다 처음 자세로 시작.

`debug` 예: `"open · curls .1 .1 .2 .1 · pinch 1.42 · back: L:swipe→ R:— · blocked: —"`.

- [ ] **Step 4: 통과 확인** — Run: `pnpm vitest run src/experiments/air-museum && pnpm typecheck` / Expected: PASS

- [ ] **Step 5: 커밋 (사용자 허락 시에만)**

```bash
git add src/experiments/air-museum/controls.ts src/experiments/air-museum/controls.test.ts
git commit -m "허공 박물관(017) 조작: 장면마다 받는 손짓만 받고, 멈춘 손·내리는 손·두 손·전환 중 입력은 아무것도 하지 않음"
```

---

### Task 8: 3D 장면

**Files:**
- Create: `src/experiments/air-museum/MuseumScene.tsx`, `src/experiments/air-museum/rooms.tsx`, `src/experiments/air-museum/ArtifactModel.tsx`

**Interfaces:**
- Consumes: Task 2 `ARTIFACTS`, Task 3 `Trackball`, Task 5 `MuseumFlow`·`Scene`, Task 6 전부, Task 7 `MuseumControls`, `HandReader` (`config.museum.hand` 로: `new HandReader({ ...config.globe, ...config.museum.hand })`), `frame` (`@/lib/frame`).
- Produces:
```ts
export interface MuseumSim {               // AirMuseum 이 useState(() => ...) 로 한 번 만든다
  flow: MuseumFlow; ball: Trackball; controls: MuseumControls;
  reader: HandReader; sampler: BackSampler;
  targets: ScreenTarget[];                 // 매 프레임 다시 채우는 배열
  last: ControlOutput | null;
}
export interface MuseumUiRefs {            // DOM 을 직접 고치는 ref
  cursor: RefObject<HTMLDivElement>; ring: RefObject<SVGCircleElement>;
  label: RefObject<HTMLDivElement>; debug: RefObject<HTMLDivElement>; fade: RefObject<HTMLDivElement>;
  onAction(a: ControlOutput["action"]): void;   // 사용법 카드 밝히기 (바뀔 때만)
}
export function MuseumScene(props: { sim: MuseumSim; ui: MuseumUiRefs; scene: Scene }): JSX.Element;
```

- [ ] **Step 1: Next·R3F 사용 확인**

`node_modules/next/dist/docs/01-app/` 에서 client component 와 `next/dynamic` 관련 글을 읽고, `GlobeScene.tsx` 의 `<Canvas>` 설정·`useFrame` 루프(`frame.detectCount` 가 바뀔 때만 손 처리)를 본보기로 삼는다.

- [ ] **Step 2: `MuseumScene.tsx`**

`<Canvas dpr={[1, 2]} gl={{ antialias: true }} camera={{ fov: hallFovDeg }}>` 안에 `Rig` 컴포넌트:
- `useFrame((st, dt) => ...)`: `frame.detectCount` 가 바뀌었으면 `reader.update(frame.hands, frame.videoSize, viewport, frame.frameTimeS)`, `sampler.update(...)`, `targets` 를 다시 채운 뒤(아래) `controls.update(...)`. 그다음 매 프레임 `controls.step(dt, frame.frameTimeS)`.
- 카메라: 장면이 바뀐 시각부터 `blendPose(직전 자세, 목표 자세, 경과/transitionS)`. 목표는 `entrancePose` / `hallPose(space, section, controls.yaw)` / `viewPose(spot)`. 돔에서 yaw 가 바뀌면 전환 없이 바로 따라간다.
- 대상 투영: 지금 장면의 고를 수 있는 앵커(문 두 개 중심 / `selectable` 진열대의 유물 중심 / 회랑 끝 빛)를 `Vector3.project(camera)` 로 px 로 바꾸고, 반지름은 앵커 둘레 0.5 m 점을 투영한 거리. 카메라 뒤(`z > 1`)는 뺀다. `sim.targets` 를 길이 0 으로 비우고 다시 채운다 (새 배열을 만들지 않음).
- 물러나기 연출: 감상에서 물러날 때 감상 그룹을 0.4 s 동안 좌우로 벌어지듯(가로 스케일 1→1.3, 투명도 1→0) 걷어 내면서 카메라가 전시실 자세로 빠진다.
- DOM 갱신: 커서(`hand.tip` 또는 `hand.palm`), 머무르기 고리, 호버 이름표(유물 이름, 앵커 위), 디버그 한 줄, 회랑 되돌아오기 흰 막(`section` 이 끝에서 0 으로 바뀌면 0.5 s 하얗게 덮였다 걷힘, 그동안 카메라는 가운데에서 끊어 옮김). `onAction` 은 값이 바뀔 때만.

- [ ] **Step 3: `rooms.tsx`**

- `Entrance`: 어두운 로비, `Text`(drei)로 "허공 박물관", 아치 문 두 개(왼쪽 돔 "한눈에 둘러보기", 오른쪽 회랑 "안쪽으로 걸어 들어가기"), 문 안쪽에 따뜻한 빛 평면. 호버된 문은 테두리 발광.
- `DomeHall`: 반구 돔(안쪽 면), 가운데 천장 구멍 + 반투명 원뿔 빛 기둥(additive, depthWrite false), 원을 따라 기둥 12개, 기둥 사이 `Pedestal` 12개.
- `Corridor`: 3구역 길이의 아치 볼트(반원통 + 아치 리브 반복), 양쪽 `Pedestal`, 끝에 빛나는 원판. 지금 구역이 아닌 진열대는 어둡게.
- `Pedestal({ spot, artifact, active, hovered })`: 받침 + 위 스포트라이트(감상 중 아닌 것만 켬, 그림자 없음) + 전시실용 `ArtifactModel lo`. `Suspense` fallback 은 천천히 도는 작은 고리 (받는 중 표시).
- 금속 반사용 환경 맵: `RoomEnvironment` + `PMREMGenerator` 로 장면에서 한 번 만들어 `scene.environment` 에 둔다.

- [ ] **Step 4: `ArtifactModel.tsx`**

`useGLTF(url, "/museum/draco/")`. 받은 장면을 `clone` 해서 쓴다 (전시실·감상 동시 표시). `cast` 면 모든 메시 재질을 `MeshStandardMaterial({ color: "#efe9df", roughness: 0.55, metalness: 0 })` 로 바꾼다. `displaySize` 로 스케일.
감상용 `ViewArtifact({ artifact, ball })`: 진열대 위치의 그룹. `useFrame` 에서 `group.quaternion = camera.quaternion × ball.orientation`, `group.scale = displaySize × ball.zoom`. 안에 `<Suspense fallback={<lo 모델/>}><hi 모델/></Suspense>` — 자세·배율이 그룹에 있어 바뀌어도 이어진다. 감상 중에는 카메라에 묶은 키 라이트·채움 라이트를 켠다. 입구에 있는 동안 `useGLTF.preload` 로 전시실용 12개를, 진열대에 호버가 생기면 그 유물의 감상용을 미리 받는다. 감상용을 받는 동안 카드 아래에 "고해상도 불러오는 중…" 을 띄운다 (`onLoaded` 콜백으로 AirMuseum state 한 번).

- [ ] **Step 5: 유물별 처음 자세 맞추기**

`pnpm dev` 로 각 유물을 감상 화면에서 보고, 앞면이 보이도록 `artifacts.ts` 의 `initialRotationDeg` 를 채운다.

- [ ] **Step 6: 확인**

Run: `pnpm typecheck && pnpm test`
Expected: 오류 없음, 전부 PASS. 브라우저 확인은 Task 9 에서 한꺼번에.

- [ ] **Step 7: 커밋 (사용자 허락 시에만)**

```bash
git add src/experiments/air-museum/MuseumScene.tsx src/experiments/air-museum/rooms.tsx src/experiments/air-museum/ArtifactModel.tsx src/experiments/air-museum/artifacts.ts
git commit -m "허공 박물관(017) 장면: 입구·돔 홀·회랑, 카메라 비행, 유물 두 벌 불러오기와 카메라 기준 조명"
```

---

### Task 9: 화면 틀·등록·브라우저 확인

**Files:**
- Create: `src/experiments/air-museum/AirMuseum.tsx`, `src/experiments/air-museum/air-museum.module.css`
- Modify: `src/lib/archive/experiments.ts` (배열 끝에 항목 덧붙임), `src/components/lab/ExperimentView.tsx` (`VIEWS` 끝에 한 줄)

**Interfaces:**
- Consumes: Task 8 `MuseumScene`·`MuseumSim`·`MuseumUiRefs`, Task 2 `ARTIFACTS`·`creditLine`·`DESCRIPTION_NOTE`, `useStatus` (`@/lib/status-store`, `showDebug`), `shortcutKey`·`isTypingTarget` (`@/components/lab/keys`), `HandGlyph`.
- Produces: 기본 내보내기 `AirMuseum` (지구본 `GestureGlobe.tsx` 와 같은 꼴).

- [ ] **Step 1: `AirMuseum.tsx`·CSS**

`GestureGlobe.tsx` 구조를 따른다: sim·ui ref 는 `useState(() => ...)` 로 한 번, React state 는 `scene`(flow `onChange` 에서), `guideHidden`, `hiLoading`, `action` 뿐.
- 정보 카드: 감상 장면에서 오른쪽. 이름 + 등급 배지(한국만) / 작가 / 시대·문화 / 재질 / 소장처 / 설명 / 구분선 / `creditLine` / `DESCRIPTION_NOTE` (작게). spec 6.2 순서·문구 그대로. 카드 폭은 화면의 약 30% 이하, 유물은 `view.offsetX` 로 왼쪽에 있어 겹치지 않는다.
- 사용법 카드(왼쪽 아래, H 로 숨김): 감상 중 "✋ 편 손으로 쓸어 돌리기 / 🤏 엄지·검지 벌려 확대 / 👐 양손 바깥으로 쓸어 돌아가기", 입구·전시실에서는 "☝️ 가리키고 잠깐 멈추거나 찌르기로 고르기 / 👐 양손 바깥으로 쓸어 돌아가기". 지금 `action` 줄만 밝게.
- 단축키(`keydown`, `isTypingTarget` 이면 무시): `escape` → `flow.back(t, "key")`, `m` → `flow.toEntrance(t)`, `r` → 감상 중 `ball.reset(처음 자세)`, `h` → 사용법 숨김.
- `showDebug` 면 디버그 한 줄 칸을 보인다 (내용은 Task 8 이 ref 로 씀).

- [ ] **Step 2: 등록 (덧붙이기만)**

`experiments.ts` 배열 끝에:
```ts
{
  slug: "air-museum",
  no: "017",
  title: "허공 박물관",
  kind: "experience",
  status: "live",
  since: "2026-11",
  summary: "어두운 박물관에서 세계의 유물을 손으로 돌려 봅니다. 검지로 진열대를 가리키면 날아가고, 편 손으로 쓸면 어느 방향으로든 돌고, 엄지·검지를 벌리면 코앞까지 다가옵니다.",
  glyph: { pose: "open" },
  howTo: [
    "카메라에서 50cm~1m 떨어져 손을 보여 주세요.",
    "입구에서 문을, 전시실에서 진열대를 검지로 가리키고 잠깐 멈추거나 찌르면 들어갑니다.",
    "편 손으로 쓸면 유물이 돌고, 엄지·검지를 벌리면 확대됩니다.",
    "양손을 동시에 바깥쪽으로 쓸면 한 단계 물러납니다.",
    "Esc 물러나기, M 입구로, R 자세 초기화, H 사용법 숨기기.",
  ],
  defaults: { debug: false },
},
```
`ExperimentView.tsx` `VIEWS` 끝에 `"air-museum": dynamic(() => import("@/experiments/air-museum/AirMuseum"), { ssr: false }),`.

- [ ] **Step 3: 자동 확인**

Run: `pnpm typecheck && pnpm test && pnpm lint`
Expected: 오류 없음, 전부 PASS

- [ ] **Step 4: 브라우저 확인 (run 스킬)**

`pnpm dev` 로 `/lab/air-museum`(실제 경로는 다른 실험 링크로 확인)을 열고 웹캠으로 확인한다. 하나라도 어긋나면 고치고 다시 본다:
1. 입구 → 돔 홀 → 진열대 → 감상 → 양손 쓸기 → 돔(방금 본 진열대를 봄) → 양손 쓸기 → 입구. 회랑도 같은 길, 끝 빛으로 3구역을 돌고 처음으로 돌아옴.
2. 각 장면에서 손을 3초 가만히 두기·내리기 → 아무 일 없음 (Review Focus 1~3 도 손으로 해 봄).
3. 금관·반가사유상에 금속 반사가 보이고 석고상은 따뜻한 흰색. 정보 카드가 유물을 가리지 않음. 12점 모두 출처 줄이 보임.
4. DevTools 네트워크를 "Slow 4G" 로 두고 진열대를 고름 → 가벼운 판으로 바로 돌릴 수 있고 감상용이 오면 같은 자세로 바뀜 (Review Focus 4). 외부 도메인 요청이 없음.
5. 감상 화면 60fps 근처 (DevTools 성능 패널 또는 디버그 표시).

- [ ] **Step 5: spec 번호 재확인**

등록한 번호가 017 이 아니게 됐으면 spec 4절 "번호" 줄과 9절 2·13번을 그 번호로 고친다.

- [ ] **Step 6: 커밋 (사용자 허락 시에만)**

```bash
git add src/experiments/air-museum/AirMuseum.tsx src/experiments/air-museum/air-museum.module.css src/lib/archive/experiments.ts src/components/lab/ExperimentView.tsx docs/superpowers/specs/2026-11-10-air-museum-design.md docs/superpowers/plans/2026-11-10-air-museum.md
git commit -m "허공 박물관(017) 화면: 정보 카드·사용법·단축키(Esc·M·R·H), 아카이브 등록"
```
`experiments.ts`·`ExperimentView.tsx` 에 다른 실험의 커밋 안 된 줄이 섞여 있으면 `git add -p` 대신 사용자에게 어떻게 나눌지 묻는다.
