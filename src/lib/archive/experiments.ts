import type { CursorAnchor } from "../gesture/features";
import { DEFAULT_LOCALE, type Locale } from "../i18n";
import { EXPERIMENTS_EN } from "./experiments.en";
import type { PoseName } from "./poses";

/**
 * 연구소 아카이브 목록.
 * 새 실험을 추가하려면 여기에 항목을 넣고, 공개(live)할 때
 * src/components/lab/ExperimentView.tsx 에 화면 컴포넌트를 연결한다.
 */
export type ExperimentKind = "game" | "research" | "experience";
export type ExperimentStatus = "live" | "planned";

export interface ExperimentGlyph {
  pose: PoseName;
  /** 썸네일 회전(도) */
  rotate?: number;
  /** 두 손 실험이면 좌우 대칭으로 한 쌍을 그린다 */
  pair?: boolean;
}

export interface Experiment {
  slug: string;
  /** 보관 번호. 추가된 순서대로 매긴다 */
  no: string;
  title: string;
  kind: ExperimentKind;
  status: ExperimentStatus;
  /**
   * 열려 있지만 아직 다듬는 중인 실험의 상태 문구 (예: "다듬는 중이에요").
   * 있으면 목록 카드와 시작 화면에 이 문구를 보여 주고, 섹션 맨 뒤로 보낸다.
   */
  wip?: string;
  summary: string;
  glyph: ExperimentGlyph;
  /** 기록 시작 연월 (YYYY-MM) */
  since?: string;
  /** 실험 시작 화면에 보여 줄 순서 */
  howTo?: string[];
  /** 실험 화면 기본값. cursorAnchor 가 없으면 config.cursorAnchor */
  defaults?: { debug?: boolean; cursorAnchor?: CursorAnchor };
}

/** 언어마다 다른 문구. 한국어는 아래 목록에, 영어는 experiments.en.ts 에 둔다 */
export type ExperimentText = Pick<Experiment, "title" | "summary" | "wip" | "howTo">;

export const KIND_LABEL: Record<ExperimentKind, string> = {
  game: "Game",
  research: "Research",
  experience: "Experience",
};

export const experiments: Experiment[] = [
  {
    slug: "hand-tracking",
    no: "001",
    title: "손 추적 기초",
    kind: "research",
    status: "live",
    since: "2026-11",
    summary:
      "손가락 관절 21개를 실시간으로 따라가고, 집게손으로 3D 카드를 가리킵니다. 모든 실험의 바탕이 되는 좌표 변환과 떨림 보정을 확인합니다.",
    glyph: { pose: "pinch" },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손바닥을 보여 주세요.",
      "엄지와 검지를 모으면 커서가 작아집니다.",
      "커서를 카드 위에 올리면 카드가 떠오릅니다.",
      "1·2·3 키로 커서 기준점(손바닥·집게·검지 끝)을 바꿔 가며 비교해 보세요.",
    ],
    defaults: { debug: true, cursorAnchor: "pinchMid" },
  },
  {
    slug: "two-hand-punch",
    no: "002",
    title: "양손 측정기",
    kind: "research",
    status: "live",
    since: "2026-11",
    summary:
      "왼손과 오른손에 측정기를 하나씩 붙여 펀치를 따로 잽니다. 두 손이 모두 잡히는지, 왼손·오른손이 뒤바뀌지 않는지 확인합니다.",
    glyph: { pose: "fist", pair: true },
    howTo: [
      "두 손을 모두 화면에 보여 주세요.",
      "주먹 옆 이름표가 실제 손과 맞는지 확인하세요.",
      "양손으로 번갈아 휘두르면 손마다 따로 측정됩니다.",
      "R 키를 누르면 기록이 지워집니다.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "punch-meter",
    no: "003",
    title: "펀치 측정기",
    kind: "research",
    status: "live",
    since: "2026-11",
    summary:
      "주먹을 쥐고 휘두르면 손이 움직인 속도를 재서 타격력(N)으로 바꿉니다. 모니터 부수기 게임에 쓸 수치를 여기서 맞춥니다.",
    glyph: { pose: "fist" },
    howTo: [
      "주먹을 쥐면 측정 준비가 됩니다.",
      "카메라 쪽이나 옆으로 빠르게 휘두르세요.",
      "R 키를 누르면 기록이 지워집니다.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "monitor-smash",
    no: "004",
    title: "모니터 부수기",
    kind: "game",
    status: "live",
    since: "2026-11",
    summary: "화면 속 모니터를 주먹으로 쳐서 부숩니다. 펀치 측정기의 타격력이 그대로 파손 정도가 됩니다.",
    glyph: { pose: "fist", rotate: -24 },
    howTo: [
      "카메라에서 1m 쯤 떨어져 주먹이 화면에 보이게 서 주세요.",
      "주먹 커서를 모니터에 겨누고 휘두르면 그 자리가 깨집니다.",
      "첫 펀치부터 시간이 흐릅니다. 양손 모두 쓸 수 있어요.",
      "다 부수면 닉네임을 적어 랭킹에 올리세요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "bean-transfer",
    no: "005",
    title: "콩 옮기기",
    kind: "game",
    status: "live",
    since: "2026-11",
    summary:
      "집게손으로 콩을 집어 그릇에 옮깁니다. 10알을 가장 빨리 옮기거나, 30초 안에 가장 많이 옮겨 랭킹에 이름을 올립니다.",
    glyph: { pose: "pinch", rotate: 18 },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손바닥을 보여 주세요.",
      "엄지와 검지를 모으면 커서 아래 콩이 손에 붙습니다.",
      "그릇 위에서 손가락을 벌리면 콩이 들어갑니다. 밖에서 벌리면 떨어져요.",
      "첫 콩을 집는 순간부터 시간을 잽니다.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "swipe-flip",
    no: "006",
    title: "쓸기와 뒤집기",
    kind: "research",
    status: "live",
    since: "2026-11",
    summary:
      "편 손을 옆으로 쓸어 카드를 넘기고, 손바닥을 뒤집거나 집게를 놓아 카드를 뒤집습니다. 넘기려는 동작과 손을 옮긴 것, 돌린 것을 구분합니다.",
    glyph: { pose: "open", rotate: -32 },
    howTo: [
      "카메라에서 50cm~1m 떨어져 편 손을 보여 주세요.",
      "편 손을 옆으로 빠르게 쓸면 카드가 넘어갑니다. 왼쪽은 다음 카드, 오른쪽은 이전 카드입니다.",
      "손바닥을 보이다가 손등이 보이게 돌리면 카드가 따라 돌다가 뒤집힙니다.",
      "엄지와 검지를 모았다 놓아도 카드가 뒤집힙니다.",
      "넘기지 못한 움직임은 이유가 카드 위와 아래 자에 기록됩니다. R 키로 기록과 카드를 처음으로 돌립니다.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "two-hand-zoom",
    no: "007",
    title: "두 손 확대",
    kind: "research",
    status: "live",
    since: "2026-11",
    summary: "두 손 사이 거리로 카메라 속 내 모습을 키우고 줄입니다. 두 손이 가까워질 때 인식이 흔들리는 거리를 기록합니다.",
    glyph: { pose: "pinch", pair: true },
    howTo: [
      "두 손이 모두 화면에 보이게 서 주세요.",
      "양손 엄지와 검지를 모아 집게를 만들면 거울을 잡습니다.",
      "잡은 채로 벌리면 커지고 모으면 작아집니다. 손을 펴면 그 배율에서 멈춥니다.",
      "두 손을 가까이 붙여 보세요. 인식이 흔들린 거리가 아래 자에 기록됩니다.",
      "R 키를 누르면 기록과 배율이 초기화됩니다.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "air-draw",
    no: "008",
    title: "허공 그림판",
    kind: "experience",
    status: "live",
    wip: "다듬는 중이에요",
    since: "2026-11",
    summary:
      "검지를 펴고 허공에 선을 긋습니다. 위쪽 팔레트의 칸 위에 손끝을 잠깐 멈추면 색이 골라집니다. 두 손으로 그릴 수 있고, 되돌리기와 PNG 저장이 있습니다.",
    glyph: { pose: "point" },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손을 보여 주세요.",
      "검지만 펴면 손끝을 따라 선이 그려집니다. 주먹을 쥐면 멈춰요.",
      "위쪽 팔레트의 칸 위에 검지 끝을 잠깐 멈추면 고리가 차오르며 색이나 지우개가 골라집니다. 콕 찔러도 바로 골라져요.",
      "모두 지우기는 더 오래 멈춰야 지워져요 (찌르기는 두 번).",
      "되돌리기·저장은 팔레트 오른쪽 칸에 멈추거나 Z·S 키를 누르세요. 한 번 더 하려면 칸을 벗어났다 다시 오세요.",
      "휴대폰은 가로로 눕혀 두면 손이 더 잘 보여요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "masterpiece-puzzle",
    no: "009",
    title: "명화 퍼즐",
    kind: "game",
    status: "live",
    since: "2026-11",
    summary: "집게손으로 조각을 집어 명화 퍼즐을 맞춥니다. 그림은 매 판 랜덤이고, 조각 수를 골라 완성 시간으로 랭킹에 오릅니다.",
    glyph: { pose: "pinch", rotate: -12 },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손바닥을 보여 주세요.",
      "엄지와 검지를 모으면 커서 아래 조각이 손에 붙습니다.",
      "희미하게 보이는 제자리 근처에서 손가락을 벌리면 딱 끼워져요.",
      "첫 조각을 집는 순간부터 시간을 잽니다. 두 손으로 하나씩 들 수도 있어요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "air-sculptor",
    no: "011",
    title: "허공 조각실",
    kind: "experience",
    status: "live",
    since: "2026-11",
    summary:
      "두 손으로 공중의 점토를 빚는 3D 조각실입니다. 물레 위에서 돌아가는 점토를 양손으로 감싸면 오므릴 때 눌리고 펼칠 때 부풀어 오릅니다. 손목을 기울여 작품을 둘러보고, 완성작은 GLB 파일로 저장합니다.",
    glyph: { pose: "open", pair: true },
    howTo: [
      "카메라에서 50cm~1m 떨어져 두 손이 모두 보이게 서 주세요.",
      "두 손을 점토 양옆에 가져가면 그 높이에 띠가 생깁니다. 오므리면 잘록해지고 펼치면 부풀어요.",
      "진짜 점토처럼 부피를 지켜요. 허리를 조이면 키가 자라고 넓히면 낮아집니다.",
      "키를 키우려면 두 손으로 꼭대기를 감싸고 위로 올리세요. 손을 따라 점토가 늘어나고, 손을 떼면 화면이 키에 맞춰 물러납니다.",
      "한 손만 남기고 손목을 기울이면 위에서 내려다볼 수 있어요.",
      "S 키나 저장 버튼을 누르면 GLB 파일로 내려받습니다. R 키를 누르면 새 점토로 시작해요. 왼쪽 사용법은 H 키로 숨길 수 있어요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "finger-blade",
    no: "012",
    title: "핑거 블레이드",
    kind: "game",
    status: "live",
    since: "2026-11",
    summary:
      "검지로 허공의 과일을 베는 게임입니다. 손가락을 빠르게 휘두를 때만 칼날이 되어, 그냥 옮기는 손과 실제 베기를 구분합니다. 놓치지 않고 계속 베면 10초 피버, 피버 동안은 손을 쫙 펴고 휘둘러 넓은 칼날로 벨 수 있습니다.",
    glyph: { pose: "point" },
    howTo: [
      "카메라에서 50cm~1m 떨어져 검지를 편 손을 보여 주세요.",
      "검지를 빠르게 그어야 베어집니다. 천천히 옮기는 손은 칼날이 아니에요. 가운데 수박을 베면 시작합니다.",
      "과일을 5번 놓치면 끝나요. 폭탄을 베도 하나를 잃습니다. 주먹을 쥐면 아무것도 베지 않아요.",
      "놓치지 않고 계속 베어 아래 막대를 채우면 10초 동안 피버! 과일이 쏟아지고 폭탄이 없으며 놓쳐도 괜찮아요.",
      "피버 동안은 손을 쫙 펴고 휘두르면 넓은 칼날이 되어 지나간 자리의 과일을 한꺼번에 벱니다. 검지로 베도 돼요. 피버가 아닐 때 편 손은 아무것도 베지 않아요.",
      "R 키로 다시 하고, M 키로 소리를 끄고 켭니다. D 키를 누르면 자세·속도 판정이 보여요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "air-gallery",
    no: "013",
    title: "허공 미술관",
    kind: "experience",
    status: "live",
    since: "2026-11",
    summary:
      "손으로 명화 20점이 걸린 벽을 둘러봅니다. 집게로 끌어 넘기고, 두 손으로 벌려 확대하고, 짧게 집었다 놓아 그림을 엽니다.",
    glyph: { pose: "pinch", pair: true },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손을 보여 주세요.",
      "엄지와 검지를 모으면 화면을 잡습니다. 잡은 채로 움직이면 벽이 따라오고, 놓으면 미끄러집니다.",
      "두 손으로 잡고 벌리면 확대, 오므리면 축소됩니다.",
      "그림 위에서 짧게 집었다 놓으면 그 그림이 열립니다. 한 손으로 아래로 끌어 내리거나 작게 오므리면 벽으로 돌아가요.",
      "그림을 연 뒤 편 손을 오른쪽 설명 위에 잠시 두면 글이 밝아집니다.",
      "T 키를 누르면 감도 조절판이 열립니다.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "table-tennis",
    no: "015",
    title: "제스처 탁구",
    kind: "game",
    status: "live",
    since: "2026-11",
    summary:
      "손을 라켓처럼 휘둘러 컴퓨터와 11점 탁구 경기를 합니다. 아래로 깎으면 백스핀, 위로 쓸면 톱스핀 — 휘두른 방향대로 공이 진짜처럼 휘고 튑니다.",
    glyph: { pose: "fist", rotate: -20 },
    howTo: [
      "카메라에서 50cm~1m 떨어져 앉으세요.",
      "한 손을 화면에 보여 주면 그 손이 라켓이 되어 따라 움직입니다. 손 모양은 상관없어요.",
      "팔이 지치면 그 손을 내리고 다른 손을 드세요. 랠리 중에도 라켓이 넘어옵니다.",
      "서브: 공이 저절로 떠오르면 떨어질 때 휘두르세요. 내 쪽에 한 번, 상대 쪽에 한 번 튀어야 합니다.",
      "공이 내 쪽에 튄 뒤 라켓 근처로 오면 휘두르세요. 위로 쓸면 톱스핀, 아래로 깎으면 백스핀, 가만히 대면 블록이에요.",
      "11점을 먼저 내면 이깁니다. R 다시, M 소리, P 일시정지, D 판정 보기.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "gesture-globe",
    no: "014",
    title: "손짓 지구본",
    kind: "experience",
    status: "live",
    since: "2026-11",
    summary:
      "위성사진 지구본을 편 손으로 쓸어 돌리고, 엄지·검지를 벌려 다가가고, 검지로 나라를 찍어 수도·인구·국교·대표 랜드마크를 봅니다.",
    glyph: { pose: "open" },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손을 보여 주세요.",
      "손가락을 모두 펴고 쓸면 지구본이 돌아요. 세게 쓸면 조금 더 돌다가 멈춥니다.",
      "중지·약지·새끼를 접고 엄지와 검지를 벌리면 다가가고, 오므리면 멀어져요.",
      "검지만 펴서 나라를 가리킨 채 잠깐 멈추거나 콕 찌르면 그 나라 정보가 떠요. 바다를 콕 찌르면 닫힙니다.",
      "R 키는 처음 시점, Esc 는 카드 닫기, H 는 왼쪽 사용법 숨기기예요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "hand-runner",
    no: "022",
    title: "핸드 러너",
    kind: "game",
    status: "live",
    since: "2026-11",
    summary:
      "세 갈래 길을 저절로 달리며 손날로 옆을 쳐내 장애물을 피하고, 손날을 내려쳐 장벽을 엽니다. 30초 챌린지와 무한 러닝 두 방식으로 기록에 도전하세요.",
    glyph: { pose: "open", rotate: 20 },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손날을 세워(손끝이 위) 보여 주세요.",
      "손목을 꺾어 \"저리 가\" 하듯 옆으로 탁 쳐내면 그쪽으로 한 칸 옮겨 갑니다. 손이 다시 서는 움직임은 세지 않아요.",
      "손날을 아래로 빠르게 내려치면 앞의 장벽이 열립니다.",
      "30초 챌린지는 30초 동안 최고 점수, 무한 러닝은 부딪힐 때까지 가장 먼 거리를 겨룹니다.",
      "연달아 피하면 콤보가 쌓여 점수가 최대 4배까지 붙습니다.",
      "R 다시, M 소리.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "particle-universe",
    no: "016",
    title: "입자 우주",
    kind: "experience",
    status: "live",
    since: "2026-11",
    summary:
      "천천히 도는 나선 은하에 손을 넣습니다. 편 손은 입자를 물처럼 비켜 흐르게 하고, 집게손은 중력을 만들고, 주먹은 은하를 삼켰다가 초신성으로 터뜨립니다.",
    glyph: { pose: "open", pair: true },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손을 보여 주세요.",
      "손을 펴고 은하 속으로 천천히 넣거나 빠르게 쓸어 보세요.",
      "엄지와 검지를 모으면 입자가 손끝으로 모여듭니다.",
      "주먹을 쥐고 기다렸다가 확 펼쳐 보세요.",
      "두 손을 펴고 함께 벌리면 은하가 커집니다. R 키는 처음 상태, H 는 사용법 숨기기예요.",
    ],
    defaults: { debug: false },
  },
  {
    slug: "air-museum",
    no: "017",
    title: "허공 박물관",
    kind: "experience",
    status: "live",
    wip: "다듬는 중이에요",
    since: "2026-11",
    summary:
      "어두운 박물관에서 세계의 유물을 손으로 돌려 봅니다. 허공 미술관처럼 엄지·검지로 진열대를 짧게 집으면 날아가고, 집어서 끌면 어느 방향으로든 돌고, 두 손으로 집어 벌리면 코앞까지 다가옵니다.",
    glyph: { pose: "pinch", pair: true },
    howTo: [
      "카메라에서 50cm~1m 떨어져 손을 보여 주세요. 엄지·검지 사이의 고리가 커서예요.",
      "입구에서 문을, 전시실에서 진열대를 짧게 집었다 놓으면 들어갑니다. 돔 홀은 집어서 좌우로 끌면 둘러봅니다.",
      "유물은 집어서 끌면 돌고, 두 손으로 집어 벌리면 확대됩니다.",
      "두 손으로 집어 작게 오므렸다 놓으면 한 단계 물러납니다.",
      "Esc 물러나기, M 입구로, R 자세 초기화, H 사용법 숨기기.",
    ],
    defaults: { debug: false },
  },
];

/** 그 언어의 문구로 바꾼 실험. 한국어는 목록 그대로 */
export function localizeExperiment(experiment: Experiment, locale: Locale): Experiment {
  if (locale === "ko") return experiment;
  const text = EXPERIMENTS_EN[experiment.slug];
  return text ? { ...experiment, ...text } : experiment;
}

export function listExperiments(locale: Locale): Experiment[] {
  return experiments.map((e) => localizeExperiment(e, locale));
}

export function getExperiment(slug: string, locale: Locale = DEFAULT_LOCALE): Experiment | undefined {
  const experiment = experiments.find((e) => e.slug === slug);
  return experiment && localizeExperiment(experiment, locale);
}

export const liveExperiments = experiments.filter((e) => e.status === "live");
