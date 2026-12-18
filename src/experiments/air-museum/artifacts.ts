/**
 * 허공 박물관 유물 12점 — 정보 카드 글과 3D 모델 출처.
 *
 * 카드 규칙(spec 6.2): 작가를 모르면 "작자 미상", 시대는 "신라, 5세기" 꼴, 석고 복제본 스캔이면
 * 재질에 "(이 모델은 석고 복제본 스캔)", 소장처는 원작이 있는 곳. 설명은 두세 문장.
 * 사실은 국가유산청 모델 페이지·국립중앙박물관 소장품 페이지·SMK·Smithsonian 에서 확인했다 (2026-11-10).
 * 모델 파일은 scripts/build-museum.py 가 만든다.
 */

import { DEFAULT_LOCALE, type Locale, type Localized } from "@/lib/i18n";
import { ARTIFACTS_EN } from "./artifacts.en";

export type License = "CC0" | "PDM" | "CC BY 4.0" | "KOGL-1";

export interface Artifact {
  id: string;
  name: string;
  grade: "국보" | "보물" | null;
  korean: boolean;
  artist: string;
  era: string;
  material: string;
  holder: string;
  description: string;
  replica: boolean;
  /** 텍스처 없는 석고 스캔 → 대리석 재질로 그린다 */
  cast: boolean;
  source: { name: string; url: string };
  license: License;
  /** "/museum/<id>.glb" */
  model: string;
  /** "/museum/<id>-lo.glb" */
  modelLo: string;
  /** 앞면이 보이는 XYZ 오일러(도) */
  initialRotationDeg: [number, number, number];
}

export const LICENSE_LABEL: Localized<Record<License, string>> = {
  ko: {
    CC0: "CC0 1.0",
    PDM: "퍼블릭 도메인 마크 1.0",
    "CC BY 4.0": "CC BY 4.0",
    "KOGL-1": "공공누리 제1유형",
  },
  en: {
    CC0: "CC0 1.0",
    PDM: "Public Domain Mark 1.0",
    "CC BY 4.0": "CC BY 4.0",
    "KOGL-1": "KOGL Type 1",
  },
};

export const GRADE_LABEL: Localized<Record<NonNullable<Artifact["grade"]>, string>> = {
  ko: { 국보: "국보", 보물: "보물" },
  en: { 국보: "National Treasure", 보물: "Treasure" },
};

export const DESCRIPTION_NOTE: Localized<string> = {
  ko: "설명은 직접 정리한 것이라 틀린 내용이 있을 수 있어요.",
  en: "These descriptions were written by us and may contain mistakes.",
};

/** 출처 이름의 영어 표기 (데이터의 source.name 은 한국어 표기) */
const SOURCE_NAME_EN: Record<string, string> = {
  "국가유산청(Korea Heritage Service)": "Korea Heritage Service",
  국립중앙박물관: "National Museum of Korea",
};

export function creditLine(a: Artifact, locale: Locale = DEFAULT_LOCALE): string {
  if (locale === "en") return `3D model: ${SOURCE_NAME_EN[a.source.name] ?? a.source.name}, ${LICENSE_LABEL.en[a.license]}`;
  return `3D 모델: ${a.source.name}, ${LICENSE_LABEL.ko[a.license]}`;
}

/** 카드에 보일 글을 그 언어로. 한국어는 원본 그대로 */
export function localizeArtifact(a: Artifact, locale: Locale): Artifact {
  if (locale === "ko") return a;
  const en = ARTIFACTS_EN[a.id];
  return en ? { ...a, ...en } : a;
}

const KHS = "국가유산청(Korea Heritage Service)";
const NMK = "국립중앙박물관";
const SMK = "SMK – Statens Museum for Kunst";
const SI = "Smithsonian Institution";
const CAST_NOTE = " (이 모델은 석고 복제본 스캔)";

const files = (id: string) => ({ model: `/museum/${id}.glb`, modelLo: `/museum/${id}-lo.glb` });

export const ARTIFACTS: readonly Artifact[] = [
  // ── 한국 5점 ──────────────────────────────────────────────
  {
    id: "pensive-bodhisattva",
    name: "금동 반가사유상",
    grade: "국보",
    korean: true,
    artist: "작자 미상",
    era: "삼국시대, 7세기 전반",
    material: "금동",
    holder: "국립중앙박물관",
    description:
      "한쪽 다리를 다른 쪽 무릎 위에 얹고 손가락을 뺨에 댄 채 깊은 생각에 잠긴 보살상이다. 옛 지정번호 국보 제83호로, 6~7세기 동아시아 불교 조각을 대표하는 작품으로 꼽힌다. 단순한 세 개의 산 모양 관과 부드럽게 흐르는 옷 주름이 특징이다.",
    replica: false,
    cast: false,
    source: { name: KHS, url: "https://sketchfab.com/3d-models/e989b930c7474232a5b52d43b1abd89e" },
    license: "CC BY 4.0",
    ...files("pensive-bodhisattva"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "cheonmachong-crown",
    name: "천마총 금관",
    grade: "국보",
    korean: true,
    artist: "작자 미상",
    era: "신라, 5세기",
    material: "금, 옥",
    holder: "국립경주박물관",
    description:
      "1973년 경주 천마총에서 출토된 신라 금관으로, 높이가 32.5cm 다. 앞쪽에는 '出(출)'자 모양 세움장식 세 개, 뒤쪽에는 사슴뿔 모양 장식 두 개를 머리띠에 세웠다. 수많은 금 달개와 곱은옥을 달아 움직일 때마다 반짝이도록 했다.",
    replica: false,
    cast: false,
    source: { name: KHS, url: "https://sketchfab.com/3d-models/d9b3c2ddf8464605a8dd9e9b0f2b5f3e" },
    license: "CC BY 4.0",
    ...files("cheonmachong-crown"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "seongdeok-bell",
    name: "성덕대왕신종",
    grade: "국보",
    korean: true,
    artist: "작자 미상",
    era: "통일신라, 771년",
    material: "청동",
    holder: "국립경주박물관",
    description:
      "경덕왕이 아버지 성덕대왕을 기리려 만들기 시작해 아들 혜공왕 때인 771년에 완성한 종이다. 높이 3.66m 로 한국에 남아 있는 가장 큰 통일신라 종이며, '에밀레종'이라는 이름으로도 알려져 있다. 몸통에 새긴 비천상과 맑고 긴 울림으로 유명하다.",
    replica: false,
    cast: false,
    source: { name: KHS, url: "https://sketchfab.com/3d-models/3dd09cf0a6f848b3acfb33926fd53791" },
    license: "CC BY 4.0",
    ...files("seongdeok-bell"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "horse-rider-vessel",
    name: "기마 인물형 토기",
    grade: "국보",
    korean: true,
    artist: "작자 미상",
    era: "신라, 6세기",
    material: "토기 (경질)",
    holder: "국립중앙박물관",
    description:
      "경주 금령총에서 함께 출토된 주인상과 종자상 두 점 가운데 주인상이다. 말 엉덩이 위의 잔 모양 입구로 물을 부으면 가슴의 긴 대롱으로 나오도록 만든 그릇이다. 말갖춤과 차림새가 자세히 표현되어 당시 복식과 마구 연구에 중요한 자료가 된다.",
    replica: false,
    cast: false,
    source: {
      name: NMK,
      url: "https://www.museum.go.kr/MUSEUM/contents/M0505000000.do?schM=view&searchId=search&relicId=3802",
    },
    license: "KOGL-1",
    ...files("horse-rider-vessel"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "celadon-incense-burner",
    name: "청자 투각 칠보무늬 향로",
    grade: "국보",
    korean: true,
    artist: "작자 미상",
    era: "고려, 12세기",
    material: "청자",
    holder: "국립중앙박물관",
    description:
      "향이 빠져나가는 뚜껑, 향을 태우는 몸통, 이를 받치는 받침으로 이루어진 고려청자의 대표 명품이다. 뚜껑은 칠보무늬를 뚫어 새겼고, 몸통은 연꽃잎으로 감쌌으며, 받침은 작은 토끼 세 마리가 등으로 떠받친다. 음각·양각·투각·상감 등 여러 기법을 한 그릇에 조화롭게 썼다.",
    replica: false,
    cast: false,
    source: {
      name: NMK,
      url: "https://www.museum.go.kr/MUSEUM/contents/M0505000000.do?schM=view&searchId=search&relicId=1227",
    },
    license: "KOGL-1",
    ...files("celadon-incense-burner"),
    initialRotationDeg: [0, 0, 0],
  },

  // ── 세계 7점 ──────────────────────────────────────────────
  {
    id: "pieta",
    name: "피에타",
    grade: null,
    korean: false,
    artist: "미켈란젤로 부오나로티",
    era: "이탈리아 르네상스, 1498~1499년",
    material: "대리석" + CAST_NOTE,
    holder: "성 베드로 대성당 (바티칸)",
    description:
      "십자가에서 내려진 예수를 성모 마리아가 무릎에 안고 있는 모습을 새긴 조각이다. 미켈란젤로가 20대 초반에 완성했으며, 그가 직접 이름을 새긴 유일한 작품으로 알려져 있다. 삼각형 구도 안에 슬픔과 고요함을 함께 담았다.",
    replica: true,
    cast: true,
    source: { name: SMK, url: "https://open.smk.dk/artwork/image/KAS115" },
    license: "PDM",
    ...files("pieta"),
    initialRotationDeg: [90, 0, 0],
  },
  {
    id: "laocoon",
    name: "라오콘 군상",
    grade: null,
    korean: false,
    artist: "아게산드로스·아테노도로스·폴리도로스 (전해짐)",
    era: "고대 그리스·로마, 기원전 1세기 무렵",
    material: "대리석" + CAST_NOTE,
    holder: "바티칸 박물관",
    description:
      "트로이의 사제 라오콘과 두 아들이 바다뱀에게 휘감겨 몸부림치는 장면이다. 1506년 로마에서 발굴되어 미켈란젤로를 비롯한 르네상스 예술가들에게 큰 영향을 주었다. 고통에 찬 표정과 비틀린 몸이 헬레니즘 조각의 극적인 표현을 잘 보여 준다.",
    replica: true,
    cast: true,
    source: { name: SMK, url: "https://open.smk.dk/artwork/image/KAS385" },
    license: "PDM",
    ...files("laocoon"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "venus-de-milo",
    name: "밀로의 비너스",
    grade: null,
    korean: false,
    artist: "작자 미상 (안티오키아의 알렉산드로스로 추정)",
    era: "고대 그리스, 기원전 2세기 (헬레니즘)",
    material: "대리석" + CAST_NOTE,
    holder: "루브르 박물관",
    description:
      "1820년 에게해의 밀로스섬에서 발견된 여신상으로, 사랑의 여신 아프로디테로 여겨진다. 두 팔은 발견될 때부터 없었으며, 무엇을 들고 있었는지는 지금도 알 수 없다. 몸을 살짝 비튼 자세와 흘러내리는 옷자락이 대비를 이룬다.",
    replica: true,
    cast: true,
    source: { name: SMK, url: "https://open.smk.dk/artwork/image/KAS434" },
    license: "PDM",
    ...files("venus-de-milo"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "artemision-zeus",
    name: "아르테미시온의 제우스",
    grade: null,
    korean: false,
    artist: "작자 미상",
    era: "고대 그리스, 기원전 460년 무렵",
    material: "청동" + CAST_NOTE,
    holder: "아테네 국립고고학박물관",
    description:
      "1926년 그리스 아르테미시온곶 앞바다에서 건져 올린 청동상이다. 두 팔을 활짝 벌려 무언가를 던지려는 자세인데, 손에 든 것이 벼락이면 제우스, 삼지창이면 포세이돈이라 둘 중 누구인지 아직 의견이 갈린다. 남아 있는 드문 고전기 그리스 청동 원작이다.",
    replica: true,
    cast: true,
    source: { name: SMK, url: "https://open.smk.dk/artwork/image/KAS2100" },
    license: "PDM",
    ...files("artemision-zeus"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "apollo-belvedere",
    name: "벨베데레의 아폴론",
    grade: null,
    korean: false,
    artist: "작자 미상 (레오카레스의 청동상을 본뜬 것으로 추정)",
    era: "고대 로마, 2세기 무렵 (기원전 4세기 그리스 원작의 모작)",
    material: "대리석" + CAST_NOTE,
    holder: "바티칸 박물관",
    description:
      "활을 막 쏜 뒤의 아폴론을 나타낸 조각으로, 바티칸의 벨베데레 정원에 놓였던 데서 이름이 붙었다. 18세기에는 고대 조각 가운데 가장 완벽한 아름다움으로 칭송받았다. 지금 남은 것은 그리스 청동 원작을 로마 시대에 대리석으로 옮긴 것으로 여겨진다.",
    replica: true,
    cast: true,
    source: { name: SMK, url: "https://open.smk.dk/artwork/image/KAS353" },
    license: "PDM",
    ...files("apollo-belvedere"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "apollo11-columbia",
    name: "아폴로 11호 사령선 컬럼비아",
    grade: null,
    korean: false,
    artist: "노스아메리칸 록웰 (제작사)",
    era: "미국, 1969년",
    material: "알루미늄 합금, 스테인리스강, 내열 소재",
    holder: "스미스소니언 국립항공우주박물관",
    description:
      "1969년 7월 닐 암스트롱, 버즈 올드린, 마이클 콜린스를 태우고 달에 다녀온 아폴로 11호의 사령선이다. 세 우주비행사가 지구로 돌아온 유일한 부분으로, 대기권에 다시 들어올 때 탄 자국이 겉면에 남아 있다. 인류의 첫 달 착륙 임무를 상징하는 유물이다.",
    replica: false,
    cast: false,
    source: {
      name: SI,
      url: "https://airandspace.si.edu/collection-objects/command-module-apollo-11/nasm_A19700102000",
    },
    license: "CC0",
    ...files("apollo11-columbia"),
    initialRotationDeg: [0, 0, 0],
  },
  {
    id: "lincoln-life-mask",
    name: "링컨 라이프 마스크",
    grade: null,
    korean: false,
    artist: "클라크 밀스",
    era: "미국, 1865년",
    material: "석고",
    holder: "스미스소니언 국립초상화미술관",
    description:
      "조각가 클라크 밀스가 1865년 2월, 살아 있는 에이브러햄 링컨의 얼굴에 직접 석고를 발라 본뜬 마스크다. 암살되기 두 달쯤 전의 모습으로, 남북전쟁을 거치며 수척해진 얼굴이 그대로 담겨 있다. 1860년에 뜬 마스크와 비교되며 링컨의 변화를 보여 주는 자료로 쓰인다.",
    replica: false,
    cast: false,
    source: { name: SI, url: "https://npg.si.edu/object/npg_NPG.71.26" },
    license: "CC0",
    ...files("lincoln-life-mask"),
    initialRotationDeg: [-20, 180, 180],
  },
];
