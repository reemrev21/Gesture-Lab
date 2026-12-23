# Credits · 출처

Gesture Lab의 **소스 코드**는 오픈소스가 아니며, 모든 권리를 보유합니다(All rights reserved). 조건은 [LICENSE](./LICENSE)에 있습니다.
`public/` 아래의 이미지·3D 모델·텍스처·데이터는 아래 원작자와 기관의 저작물이며, **각자의 라이선스**를 따릅니다.
다시 배포하거나 고쳐 쓸 때는 해당 라이선스를 확인해 주세요.

> The source code is not open source; all rights are reserved (see [LICENSE](./LICENSE)). Assets under `public/` belong to the creators and institutions listed below and keep their own licenses.

---

## 손 인식 · Hand tracking

| 대상 | 출처 | 라이선스 |
|---|---|---|
| MediaPipe Tasks Vision (WASM 런타임) | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe), npm `@mediapipe/tasks-vision` | Apache 2.0 |
| Hand Landmarker 모델 (`hand_landmarker.task`) | [Google MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) | Apache 2.0 |

둘 다 저장소에 넣지 않았습니다. `pnpm dev`·`pnpm build`를 하면 `scripts/setup-mediapipe.mjs`가 `public/mediapipe/`에 준비합니다.

## 허공 박물관 (017) · 3D 유물

`public/museum/*.glb`: 원본을 `scripts/build-museum.py`로 줄이고 다듬었습니다. 원본 목록은 `scripts/museum-sources.json`에 있습니다.

| 유물 | 원본 | 출처 · 라이선스 |
|---|---|---|
| 금동 반가사유상 | [Sketchfab](https://sketchfab.com/3d-models/e989b930c7474232a5b52d43b1abd89e) | 국가유산청(Korea Heritage Service), **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)** |
| 천마총 금관 | [Sketchfab](https://sketchfab.com/3d-models/d9b3c2ddf8464605a8dd9e9b0f2b5f3e) | 국가유산청(Korea Heritage Service), **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)** |
| 성덕대왕신종 | [Sketchfab](https://sketchfab.com/3d-models/3dd09cf0a6f848b3acfb33926fd53791) | 국가유산청(Korea Heritage Service), **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)** |
| 기마 인물형 토기 | [국립중앙박물관](https://www.museum.go.kr/MUSEUM/contents/M0505000000.do?schM=view&searchId=search&relicId=3802) | 국립중앙박물관, **공공누리 제1유형** (출처표시) |
| 청자 투각 칠보무늬 향로 | [국립중앙박물관](https://www.museum.go.kr/MUSEUM/contents/M0505000000.do?schM=view&searchId=search&relicId=1227) | 국립중앙박물관, **공공누리 제1유형** (출처표시) |
| 피에타 | [SMK](https://open.smk.dk/) (석고 캐스트 스캔) | SMK – Statens Museum for Kunst, Public Domain Mark 1.0 |
| 라오콘 군상 | [SMK](https://open.smk.dk/) (석고 캐스트 스캔) | SMK – Statens Museum for Kunst, Public Domain Mark 1.0 |
| 밀로의 비너스 | [SMK](https://open.smk.dk/) (석고 캐스트 스캔) | SMK – Statens Museum for Kunst, Public Domain Mark 1.0 |
| 아르테미시온의 제우스 | [SMK](https://open.smk.dk/) (석고 캐스트 스캔) | SMK – Statens Museum for Kunst, Public Domain Mark 1.0 |
| 벨베데레의 아폴론 | [SMK](https://open.smk.dk/) (석고 캐스트 스캔) | SMK – Statens Museum for Kunst, Public Domain Mark 1.0 |
| 아폴로 11호 사령선 컬럼비아 | [Smithsonian 3D](https://3d.si.edu/) | Smithsonian Institution, CC0 1.0 |
| 링컨 라이프 마스크 | [Smithsonian 3D](https://3d.si.edu/) | Smithsonian Institution, CC0 1.0 |

`public/museum/draco/`: [Draco](https://github.com/google/draco) 디코더 (Google), Apache 2.0. 라이선스 전문은 [`public/museum/draco/LICENSE`](./public/museum/draco/LICENSE)에 있습니다.

## 허공 미술관 (013) · 명화 20점

`public/gallery/*.jpg`: 박물관 오픈 액세스 이미지이며 모두 **CC0**입니다. 작품마다 원본 페이지 링크는 `src/experiments/air-gallery/artworks.data.json`의 `pageUrl`에 있습니다.

- [The Metropolitan Museum of Art — Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access): 반 고흐, 마네, 세잔, 드가, 르누아르 작품 16점
- [The Cleveland Museum of Art — Open Access](https://www.clevelandart.org/open-access): 모네 작품 4점

## 명화 퍼즐 (009) · 명화 12점

`public/puzzle/paintings/*.jpg`: [Wikimedia Commons](https://commons.wikimedia.org/)의 **퍼블릭 도메인** 이미지를 4:3(1600×1200)으로 잘랐습니다.
작품마다 Commons 파일 페이지는 `src/experiments/masterpiece-puzzle/paintings.ts`에 있습니다.

별이 빛나는 밤 · 아를의 침실 (반 고흐) / 가나가와 해변의 높은 파도 · 붉은 후지 (호쿠사이) / 인상, 해돋이 · 아르장퇴유의 양귀비 들판 (모네) /
그랑드 자트 섬의 일요일 오후 (쇠라) / 물랭 드 라 갈레트의 무도회 (르누아르) / 눈 속의 사냥꾼 (브뤼헐) / 전함 테메레르 (터너) /
델프트 풍경 (페르메이르) / 아테네 학당 (라파엘로)

## 손짓 지구본 (014)

| 파일 | 출처 | 라이선스 |
|---|---|---|
| `public/globe/earth-8k.jpg`, `earth-4k.jpg` | [NASA Visible Earth — Blue Marble Next Generation](https://visibleearth.nasa.gov/collection/1484/blue-marble) | 퍼블릭 도메인 (NASA) |
| `public/globe/borders.json` | [Natural Earth](https://www.naturalearthdata.com/) 1:50m Admin 0 Countries | 퍼블릭 도메인 |

나라 정보(수도·인구·국교·랜드마크, `src/experiments/gesture-globe/countries.ts`)는 직접 정리했습니다. 틀린 내용이 있을 수 있습니다.

## 핸드 러너 (022)

`public/runner/`: 모두 **CC0**입니다.

| 파일 | 출처 |
|---|---|
| `robot.glb` | [Quaternius](https://quaternius.com/) "RobotExpressive" ([three.js 예제](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive)) |
| `barrier/` | [Poly Haven — Concrete Road Barrier](https://polyhaven.com/a/concrete_road_barrier) |
| `lamp/` | [Poly Haven — Street Lamp 01](https://polyhaven.com/a/street_lamp_01) |
| `asphalt/` | [Poly Haven — Asphalt 02](https://polyhaven.com/a/asphalt_02) |
| `night.hdr` | [Poly Haven — Modern Buildings Night](https://polyhaven.com/a/modern_buildings_night) |

## 글꼴 · Fonts

사이트에서는 [`next/font/google`](https://nextjs.org/docs/app/api-reference/components/font)으로 불러오며, 저장소에는 넣지 않았습니다.
링크 미리보기(OG) 이미지용으로만 두 글꼴의 부분 폰트(subset)를 `assets/og/`에 두었고, 라이선스 전문도 함께 넣었습니다(`OFL-*.txt`). Hahmlet은 굵기 600으로 고정했습니다. IBM Plex Sans KR은 OFL의 예약 글꼴 이름("Plex")을 수정본에 쓸 수 없어서, 부분 폰트의 이름을 "Gesture Lab OG Sans"로 바꿨습니다.

- [Hahmlet](https://fonts.google.com/specimen/Hahmlet): SIL Open Font License 1.1
- [IBM Plex Sans KR](https://fonts.google.com/specimen/IBM+Plex+Sans+KR): SIL Open Font License 1.1

## 그 밖에

효과음은 모두 WebAudio로 코드에서 만들었고(`src/lib/audio/`), 녹음 파일은 쓰지 않았습니다.
허공 박물관과 핸드 러너를 뺀 3D 장면은 외부 모델 없이 코드로 그렸습니다.
