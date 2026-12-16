// 나라 정보표: 197곳(유엔 회원국 193 + 바티칸·팔레스타인·대만·코소보)과, 국경 데이터에는 있지만 고를 수 없는 영토.
// 직접 정리한 데이터라 틀린 내용이 있을 수 있다. 고칠 때는 이 파일만 고치면 된다.
//
// - 코드: Natural Earth ADM0_A3 (borders.json 의 열쇠). 대부분 ISO alpha-3 와 같고, 남수단 SDS·코소보 KOS·팔레스타인 PSX 가 다르다.
// - 이름: 외교부 표기. 수도·랜드마크도 한국어.
// - 인구: 유엔 세계인구전망(WPP 2024)의 2024년 추정치. 천 명 단위로 반올림 (10만 명 아래 나라는 백 명 단위, 1,000명 아래는 WPP 값 그대로).
// - 국교: 헌법이나 기본법이 국교·공식 종교로 정한 경우만 적는다. 판단이 갈리는 곳은 `// 국교:` 주석에 근거를 남긴다.
// - 좌표는 도. 수도·랜드마크·대표점은 Natural Earth 1:50m 다각형 안에 있어야 한다 (countries.test.ts 가 확인).
//   해안이나 작은 섬이라 바다로 빠지는 점은 가장 가까운 육지 쪽으로 옮겼다 (`// 옮김` 표시).
// - focus(대표점): 선택했을 때 정면에 오는 점. 없으면 수도. 수도가 한쪽 끝에 있는 큰 나라만 따로 준다.
// - 영어 글자는 countries.en.ts (코드가 열쇠). 보여 줄 때 localizeCountry·localizeTerritory 로 바꾼다.

import type { Locale } from "@/lib/i18n";
import { COUNTRIES_EN, TERRITORIES_EN } from "./countries.en";

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Country {
  code: string;
  name: string;
  capital: string;
  population: number;
  religion: string | null; // null = 국교 없음
  landmark: { name: string } & LatLon;
  capitalAt: LatLon;
  focus?: LatLon; // 없으면 capitalAt
}

export interface Territory {
  code: string;
  name: string;
  sovereign: string | null; // "덴마크" 등. 이름만 보여 줄 곳은 null (귀속 분쟁·남극, "~령"이 어색한 홍콩·마카오, 귀속이 바뀌는 중인 차고스)
}

export const POPULATION_YEAR = 2024;

export const COUNTRIES: readonly Country[] = [
  {
    code: "AFG", name: "아프가니스탄", capital: "카불", population: 42_648_000,
    religion: "이슬람교", // 국교: 2004 헌법 2조 "국교는 이슬람교". 2021년 이후 탈레반 정부도 이슬람 국가를 표방
    capitalAt: { lat: 34.53, lon: 69.17 },
    landmark: { name: "반디아미르 국립공원", lat: 34.84, lon: 67.23 },
  },
  {
    code: "AGO", name: "앙골라", capital: "루안다", population: 37_886_000, religion: null,
    capitalAt: { lat: -8.84, lon: 13.23 },
    landmark: { name: "칼란둘라 폭포", lat: -9.07, lon: 16.0 },
  },
  {
    code: "ALB", name: "알바니아", capital: "티라나", population: 2_792_000, religion: null,
    capitalAt: { lat: 41.33, lon: 19.82 },
    landmark: { name: "베라트 구시가지", lat: 40.7, lon: 19.95 },
  },
  {
    code: "AND", name: "안도라", capital: "안도라라베야", population: 81_900,
    religion: null, // 국교: 헌법 11조는 가톨릭교회와의 "특별한 협력"만 보장하고 국교로 정하지 않음
    capitalAt: { lat: 42.51, lon: 1.52 },
    landmark: { name: "메리체이 성모 성당", lat: 42.55, lon: 1.59 },
  },
  {
    code: "ARE", name: "아랍에미리트", capital: "아부다비", population: 11_027_000,
    religion: "이슬람교", // 국교: 헌법 7조 "연방의 공식 종교는 이슬람교"
    capitalAt: { lat: 24.45, lon: 54.38 },
    landmark: { name: "부르즈 할리파", lat: 25.197, lon: 55.274 },
  },
  {
    code: "ARG", name: "아르헨티나", capital: "부에노스아이레스", population: 45_696_000,
    religion: null, // 국교: 헌법 2조는 연방정부가 가톨릭을 "지원"한다고만 규정, 국교 조항 없음
    capitalAt: { lat: -34.6, lon: -58.38 },
    landmark: { name: "이과수 폭포", lat: -25.69, lon: -54.44 },
    focus: { lat: -35, lon: -65 },
  },
  {
    code: "ARM", name: "아르메니아", capital: "예레반", population: 2_974_000,
    religion: null, // 국교: 헌법은 아르메니아 사도교회를 "민족 교회"로 인정하나 종교 단체와 국가의 분리를 명시
    capitalAt: { lat: 40.18, lon: 44.51 },
    landmark: { name: "게하르트 수도원", lat: 40.14, lon: 44.82 },
  },
  {
    code: "ATG", name: "앤티가 바부다", capital: "세인트존스", population: 93_800, religion: null,
    capitalAt: { lat: 17.12, lon: -61.85 },
    landmark: { name: "넬슨 조선소", lat: 17.002, lon: -61.76 }, // 옮김
  },
  {
    code: "AUS", name: "호주", capital: "캔버라", population: 26_713_000, religion: null,
    capitalAt: { lat: -35.28, lon: 149.13 },
    landmark: { name: "시드니 오페라 하우스", lat: -33.857, lon: 151.215 },
    focus: { lat: -25, lon: 134 },
  },
  {
    code: "AUT", name: "오스트리아", capital: "빈", population: 9_121_000, religion: null,
    capitalAt: { lat: 48.21, lon: 16.37 },
    landmark: { name: "쇤브룬 궁전", lat: 48.185, lon: 16.312 },
  },
  {
    code: "AZE", name: "아제르바이잔", capital: "바쿠", population: 10_337_000, religion: null,
    capitalAt: { lat: 40.41, lon: 49.87 },
    landmark: { name: "플레임 타워", lat: 40.36, lon: 49.83 },
  },
  {
    code: "BDI", name: "부룬디", capital: "기테가", population: 14_048_000, religion: null,
    capitalAt: { lat: -3.43, lon: 29.92 },
    landmark: { name: "기쇼라 북 성소", lat: -3.4, lon: 29.95 },
  },
  {
    code: "BEL", name: "벨기에", capital: "브뤼셀", population: 11_739_000, religion: null,
    capitalAt: { lat: 50.85, lon: 4.35 },
    landmark: { name: "그랑플라스", lat: 50.847, lon: 4.352 },
  },
  {
    code: "BEN", name: "베냉", capital: "포르토노보", population: 14_463_000, religion: null,
    capitalAt: { lat: 6.5, lon: 2.63 },
    landmark: { name: "간비에 수상 마을", lat: 6.45, lon: 2.42 },
  },
  {
    code: "BFA", name: "부르키나파소", capital: "와가두구", population: 23_549_000, religion: null,
    capitalAt: { lat: 12.37, lon: -1.53 },
    landmark: { name: "로로펜 유적", lat: 10.34, lon: -3.57 },
  },
  {
    code: "BGD", name: "방글라데시", capital: "다카", population: 173_562_000,
    religion: "이슬람교", // 국교: 헌법 2A조 "국교는 이슬람교" (다른 종교의 평등과 세속주의도 함께 명시)
    capitalAt: { lat: 23.81, lon: 90.41 },
    landmark: { name: "순다르반스", lat: 21.95, lon: 89.18 },
  },
  {
    code: "BGR", name: "불가리아", capital: "소피아", population: 6_758_000,
    religion: null, // 국교: 헌법 13조는 동방정교회를 "전통 종교"로만 규정하고 국가와 분리
    capitalAt: { lat: 42.7, lon: 23.32 },
    landmark: { name: "릴라 수도원", lat: 42.13, lon: 23.34 },
  },
  {
    code: "BHR", name: "바레인", capital: "마나마", population: 1_607_000,
    religion: "이슬람교", // 국교: 헌법 2조 "국가의 종교는 이슬람교"
    capitalAt: { lat: 26.234, lon: 50.584 }, // 옮김
    landmark: { name: "바레인 요새", lat: 26.23, lon: 50.52 },
  },
  {
    code: "BHS", name: "바하마", capital: "나소", population: 401_000, religion: null,
    capitalAt: { lat: 25.05, lon: -77.35 },
    landmark: { name: "퀸스 스테어케이스", lat: 25.074, lon: -77.34 },
  },
  {
    code: "BIH", name: "보스니아 헤르체고비나", capital: "사라예보", population: 3_164_000, religion: null,
    capitalAt: { lat: 43.86, lon: 18.41 },
    landmark: { name: "모스타르 옛 다리", lat: 43.337, lon: 17.815 },
  },
  {
    code: "BLR", name: "벨라루스", capital: "민스크", population: 9_057_000, religion: null,
    capitalAt: { lat: 53.9, lon: 27.56 },
    landmark: { name: "미르 성", lat: 53.45, lon: 26.47 },
  },
  {
    code: "BLZ", name: "벨리즈", capital: "벨모판", population: 417_000, religion: null,
    capitalAt: { lat: 17.25, lon: -88.77 },
    landmark: { name: "카라콜 마야 유적", lat: 16.76, lon: -89.12 },
  },
  {
    code: "BOL", name: "볼리비아", capital: "수크레 (정부 소재지 라파스)", population: 12_413_000,
    religion: null, // 국교: 2009 헌법 4조 "국가는 종교로부터 독립" (이전 헌법의 가톨릭 국교 조항 폐지)
    capitalAt: { lat: -19.04, lon: -65.26 },
    landmark: { name: "우유니 소금사막", lat: -20.13, lon: -67.49 },
  },
  {
    code: "BRA", name: "브라질", capital: "브라질리아", population: 211_999_000, religion: null,
    capitalAt: { lat: -15.79, lon: -47.88 },
    landmark: { name: "리우데자네이루 예수상", lat: -22.952, lon: -43.211 },
  },
  {
    code: "BRB", name: "바베이도스", capital: "브리지타운", population: 282_000, religion: null,
    capitalAt: { lat: 13.104, lon: -59.612 }, // 옮김
    landmark: { name: "해리슨 동굴", lat: 13.18, lon: -59.58 },
  },
  {
    code: "BRN", name: "브루나이", capital: "반다르스리브가완", population: 463_000,
    religion: "이슬람교", // 국교: 헌법 3조 "국교는 샤피이파 이슬람교"
    capitalAt: { lat: 4.89, lon: 114.94 },
    landmark: { name: "오마르 알리 사이푸딘 모스크", lat: 4.888, lon: 114.939 },
  },
  {
    code: "BTN", name: "부탄", capital: "팀푸", population: 792_000,
    religion: null, // 국교: 헌법 3조는 불교를 "정신적 유산"으로 규정할 뿐 국교 조항 없음
    capitalAt: { lat: 27.47, lon: 89.64 },
    landmark: { name: "탁상 사원", lat: 27.49, lon: 89.36 },
  },
  {
    code: "BWA", name: "보츠와나", capital: "가보로네", population: 2_521_000, religion: null,
    capitalAt: { lat: -24.65, lon: 25.91 },
    landmark: { name: "오카방고 삼각주", lat: -19.3, lon: 22.9 },
  },
  {
    code: "CAF", name: "중앙아프리카공화국", capital: "방기", population: 5_331_000, religion: null,
    capitalAt: { lat: 4.39, lon: 18.56 },
    landmark: { name: "장가상가 보호구역", lat: 2.95, lon: 16.25 },
  },
  {
    code: "CAN", name: "캐나다", capital: "오타와", population: 39_742_000, religion: null,
    capitalAt: { lat: 45.42, lon: -75.7 },
    landmark: { name: "나이아가라 폭포", lat: 43.08, lon: -79.08 },
    focus: { lat: 56, lon: -100 },
  },
  {
    code: "CHE", name: "스위스", capital: "베른", population: 8_922_000, religion: null,
    capitalAt: { lat: 46.95, lon: 7.45 },
    landmark: { name: "마터호른", lat: 45.985, lon: 7.655 },
  },
  {
    code: "CHL", name: "칠레", capital: "산티아고", population: 19_765_000, religion: null,
    capitalAt: { lat: -33.45, lon: -70.67 },
    landmark: { name: "이스터섬 모아이", lat: -27.12, lon: -109.35 },
    focus: { lat: -36, lon: -71.5 },
  },
  {
    code: "CHN", name: "중국", capital: "베이징", population: 1_419_321_000, religion: null,
    capitalAt: { lat: 39.9, lon: 116.4 },
    landmark: { name: "만리장성 (바다링)", lat: 40.36, lon: 116.02 },
    focus: { lat: 35, lon: 104 },
  },
  {
    code: "CIV", name: "코트디부아르", capital: "야무수크로", population: 31_934_000, religion: null,
    capitalAt: { lat: 6.82, lon: -5.28 },
    landmark: { name: "평화의 성모 대성당", lat: 6.81, lon: -5.3 },
  },
  {
    code: "CMR", name: "카메룬", capital: "야운데", population: 29_124_000, religion: null,
    capitalAt: { lat: 3.85, lon: 11.5 },
    landmark: { name: "카메룬산", lat: 4.2, lon: 9.17 },
  },
  {
    code: "COD", name: "콩고민주공화국", capital: "킨샤사", population: 109_276_000, religion: null,
    capitalAt: { lat: -4.32, lon: 15.31 },
    landmark: { name: "비룽가 국립공원", lat: -1.52, lon: 29.25 },
  },
  {
    code: "COG", name: "콩고공화국", capital: "브라자빌", population: 6_333_000, religion: null,
    capitalAt: { lat: -4.27, lon: 15.24 },
    landmark: { name: "오잘라코쿠아 국립공원", lat: 0.75, lon: 14.9 },
  },
  {
    code: "COL", name: "콜롬비아", capital: "보고타", population: 52_886_000, religion: null,
    capitalAt: { lat: 4.71, lon: -74.07 },
    landmark: { name: "카르타헤나 구시가지", lat: 10.41, lon: -75.526 }, // 옮김
  },
  {
    code: "COM", name: "코모로", capital: "모로니", population: 867_000,
    religion: "이슬람교", // 국교: 2018 개정 헌법 "이슬람교는 국가의 종교"
    capitalAt: { lat: -11.7, lon: 43.26 },
    landmark: { name: "카르탈라 화산", lat: -11.75, lon: 43.38 },
  },
  {
    code: "CPV", name: "카보베르데", capital: "프라이아", population: 525_000, religion: null,
    capitalAt: { lat: 14.93, lon: -23.51 },
    landmark: { name: "포구 화산", lat: 14.95, lon: -24.35 },
  },
  {
    code: "CRI", name: "코스타리카", capital: "산호세", population: 5_129_000,
    religion: "가톨릭", // 국교: 헌법 75조 "로마 가톨릭은 국가의 종교"
    capitalAt: { lat: 9.93, lon: -84.08 },
    landmark: { name: "아레날 화산", lat: 10.46, lon: -84.7 },
  },
  {
    code: "CUB", name: "쿠바", capital: "아바나", population: 10_980_000, religion: null,
    capitalAt: { lat: 23.11, lon: -82.37 },
    landmark: { name: "아바나 구시가지", lat: 23.136, lon: -82.35 },
  },
  {
    code: "CYP", name: "키프로스", capital: "니코시아", population: 1_358_000,
    religion: null, // 국교: 헌법은 그리스 정교회의 자치권을 인정할 뿐 국교 조항 없음
    capitalAt: { lat: 35.17, lon: 33.36 },
    landmark: { name: "아프로디테의 바위", lat: 34.668, lon: 32.636 }, // 옮김
  },
  {
    code: "CZE", name: "체코", capital: "프라하", population: 10_736_000, religion: null,
    capitalAt: { lat: 50.08, lon: 14.44 },
    landmark: { name: "프라하 성", lat: 50.09, lon: 14.4 },
  },
  {
    code: "DEU", name: "독일", capital: "베를린", population: 84_552_000, religion: null,
    capitalAt: { lat: 52.52, lon: 13.4 },
    landmark: { name: "브란덴부르크 문", lat: 52.516, lon: 13.378 },
  },
  {
    code: "DJI", name: "지부티", capital: "지부티", population: 1_169_000,
    religion: "이슬람교", // 국교: 2010 개정 헌법 1조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 11.57, lon: 43.146 }, // 옮김
    landmark: { name: "아살 호", lat: 11.65, lon: 42.42 },
  },
  {
    code: "DMA", name: "도미니카연방", capital: "로조", population: 66_200, religion: null,
    capitalAt: { lat: 15.3, lon: -61.39 },
    landmark: { name: "보일링 호수", lat: 15.32, lon: -61.29 },
  },
  {
    code: "DNK", name: "덴마크", capital: "코펜하겐", population: 5_977_000,
    religion: "루터교", // 국교: 헌법 4조 "복음주의 루터교회는 덴마크의 국교회이며 국가가 지원한다"
    capitalAt: { lat: 55.68, lon: 12.568 }, // 옮김
    landmark: { name: "인어공주 동상", lat: 55.677, lon: 12.601 }, // 옮김
  },
  {
    code: "DOM", name: "도미니카공화국", capital: "산토도밍고", population: 11_428_000,
    religion: null, // 국교: 헌법에 국교 조항 없음 (교황청과 정교협약만 맺음)
    capitalAt: { lat: 18.49, lon: -69.93 },
    landmark: { name: "산토도밍고 식민 도시", lat: 18.47, lon: -69.88 },
  },
  {
    code: "DZA", name: "알제리", capital: "알제", population: 46_814_000,
    religion: "이슬람교", // 국교: 헌법 2조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 36.75, lon: 3.06 },
    landmark: { name: "알제 카스바", lat: 36.783, lon: 3.06 }, // 옮김
    focus: { lat: 28, lon: 3 },
  },
  {
    code: "ECU", name: "에콰도르", capital: "키토", population: 18_135_000, religion: null,
    capitalAt: { lat: -0.18, lon: -78.47 },
    landmark: { name: "갈라파고스 제도", lat: -0.65, lon: -90.35 },
  },
  {
    code: "EGY", name: "이집트", capital: "카이로", population: 116_538_000,
    religion: "이슬람교", // 국교: 헌법 2조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 30.04, lon: 31.24 },
    landmark: { name: "기자 피라미드", lat: 29.979, lon: 31.134 },
  },
  {
    code: "ERI", name: "에리트레아", capital: "아스마라", population: 3_536_000, religion: null,
    capitalAt: { lat: 15.33, lon: 38.93 },
    landmark: { name: "피아트 타글리에로 건물", lat: 15.335, lon: 38.932 },
  },
  {
    code: "ESP", name: "스페인", capital: "마드리드", population: 47_911_000, religion: null,
    capitalAt: { lat: 40.42, lon: -3.7 },
    landmark: { name: "사그라다 파밀리아", lat: 41.404, lon: 2.174 },
  },
  {
    code: "EST", name: "에스토니아", capital: "탈린", population: 1_361_000, religion: null,
    capitalAt: { lat: 59.44, lon: 24.75 },
    landmark: { name: "탈린 구시가지", lat: 59.437, lon: 24.745 },
  },
  {
    code: "ETH", name: "에티오피아", capital: "아디스아바바", population: 132_060_000, religion: null,
    capitalAt: { lat: 9.03, lon: 38.74 },
    landmark: { name: "랄리벨라 암굴 교회", lat: 12.03, lon: 39.04 },
  },
  {
    code: "FIN", name: "핀란드", capital: "헬싱키", population: 5_617_000,
    religion: null, // 국교: 루터교회·정교회가 법적 지위를 갖지만 헌법에 국교 조항 없음
    capitalAt: { lat: 60.17, lon: 24.94 },
    landmark: { name: "산타클로스 마을", lat: 66.54, lon: 25.85 },
  },
  {
    code: "FJI", name: "피지", capital: "수바", population: 929_000, religion: null,
    capitalAt: { lat: -18.132, lon: 178.444 }, // 옮김
    landmark: { name: "시가토카 모래언덕", lat: -18.154, lon: 177.486 }, // 옮김
  },
  {
    code: "FRA", name: "프랑스", capital: "파리", population: 66_549_000, religion: null,
    capitalAt: { lat: 48.86, lon: 2.35 },
    landmark: { name: "에펠탑", lat: 48.858, lon: 2.294 },
  },
  {
    code: "FSM", name: "미크로네시아", capital: "팔리키르", population: 113_000, religion: null,
    capitalAt: { lat: 6.92, lon: 158.16 },
    landmark: { name: "난마돌 유적", lat: 6.84, lon: 158.308 }, // 옮김
  },
  {
    code: "GAB", name: "가봉", capital: "리브르빌", population: 2_539_000, religion: null,
    capitalAt: { lat: 0.42, lon: 9.47 },
    landmark: { name: "로페 국립공원", lat: -0.5, lon: 11.5 },
  },
  {
    code: "GBR", name: "영국", capital: "런던", population: 69_138_000,
    religion: null, // 국교: 성공회는 잉글랜드에서만 국교회이고 연합왕국 전체의 국교는 없음
    capitalAt: { lat: 51.51, lon: -0.13 },
    landmark: { name: "빅벤", lat: 51.5007, lon: -0.1246 },
  },
  {
    code: "GEO", name: "조지아", capital: "트빌리시", population: 3_808_000,
    religion: null, // 국교: 헌법 8조는 조지아 정교회의 특별한 역할을 인정하나 국가와 분리를 명시
    capitalAt: { lat: 41.72, lon: 44.79 },
    landmark: { name: "게르게티 삼위일체 교회", lat: 42.66, lon: 44.62 },
  },
  {
    code: "GHA", name: "가나", capital: "아크라", population: 34_427_000, religion: null,
    capitalAt: { lat: 5.6, lon: -0.19 },
    landmark: { name: "케이프코스트 성", lat: 5.12, lon: -1.25 }, // 옮김
  },
  {
    code: "GIN", name: "기니", capital: "코나크리", population: 14_755_000, religion: null,
    capitalAt: { lat: 9.64, lon: -13.58 },
    landmark: { name: "푸타잘롱 고원", lat: 11.0, lon: -12.0 },
  },
  {
    code: "GMB", name: "감비아", capital: "반줄", population: 2_760_000, religion: null,
    capitalAt: { lat: 13.438, lon: -16.61 }, // 옮김
    landmark: { name: "쿤타킨테 섬", lat: 13.342, lon: -16.36 }, // 옮김
  },
  {
    code: "GNB", name: "기니비사우", capital: "비사우", population: 2_202_000, religion: null,
    capitalAt: { lat: 11.86, lon: -15.6 },
    landmark: { name: "비자고스 제도", lat: 11.1, lon: -16.1 },
  },
  {
    code: "GNQ", name: "적도기니", capital: "시우다드데라파스", population: 1_893_000, religion: null,
    capitalAt: { lat: 1.58, lon: 10.82 }, // 수도: 2026-01 법령 1/2026 으로 말라보에서 이전
    landmark: { name: "몬테알렌 국립공원", lat: 1.65, lon: 10.3 },
  },
  {
    code: "GRC", name: "그리스", capital: "아테네", population: 10_048_000,
    religion: "정교회", // 국교: 헌법 3조 "그리스의 지배적 종교는 동방정교회" — 국교로 보는 해석이 일반적이라 적음
    capitalAt: { lat: 37.98, lon: 23.73 },
    landmark: { name: "파르테논 신전", lat: 37.9715, lon: 23.7267 },
  },
  {
    code: "GRD", name: "그레나다", capital: "세인트조지스", population: 117_000, religion: null,
    capitalAt: { lat: 12.06, lon: -61.75 },
    landmark: { name: "그랜드앙스 해변", lat: 12.03, lon: -61.76 },
  },
  {
    code: "GTM", name: "과테말라", capital: "과테말라시티", population: 18_406_000, religion: null,
    capitalAt: { lat: 14.63, lon: -90.51 },
    landmark: { name: "티칼 유적", lat: 17.22, lon: -89.62 },
  },
  {
    code: "GUY", name: "가이아나", capital: "조지타운", population: 831_000, religion: null,
    capitalAt: { lat: 6.8, lon: -58.16 },
    landmark: { name: "카이에투르 폭포", lat: 5.17, lon: -59.48 },
  },
  {
    code: "HND", name: "온두라스", capital: "테구시갈파", population: 10_826_000, religion: null,
    capitalAt: { lat: 14.07, lon: -87.19 },
    landmark: { name: "코판 유적", lat: 14.84, lon: -89.14 },
  },
  {
    code: "HRV", name: "크로아티아", capital: "자그레브", population: 3_875_000, religion: null,
    capitalAt: { lat: 45.81, lon: 15.98 },
    landmark: { name: "플리트비체 호수 국립공원", lat: 44.88, lon: 15.62 },
  },
  {
    code: "HTI", name: "아이티", capital: "포르토프랭스", population: 11_773_000, religion: null,
    capitalAt: { lat: 18.54, lon: -72.34 },
    landmark: { name: "라페리에르 요새", lat: 19.57, lon: -72.24 },
  },
  {
    code: "HUN", name: "헝가리", capital: "부다페스트", population: 9_676_000, religion: null,
    capitalAt: { lat: 47.5, lon: 19.04 },
    landmark: { name: "헝가리 국회의사당", lat: 47.507, lon: 19.046 },
  },
  {
    code: "IDN", name: "인도네시아", capital: "자카르타", population: 283_488_000, religion: null,
    capitalAt: { lat: -6.21, lon: 106.85 },
    landmark: { name: "보로부두르 사원", lat: -7.608, lon: 110.204 },
    focus: { lat: -1, lon: 114 },
  },
  {
    code: "IND", name: "인도", capital: "뉴델리", population: 1_450_936_000, religion: null,
    capitalAt: { lat: 28.61, lon: 77.21 },
    landmark: { name: "타지마할", lat: 27.175, lon: 78.042 },
    focus: { lat: 22, lon: 79 },
  },
  {
    code: "IRL", name: "아일랜드", capital: "더블린", population: 5_255_000, religion: null,
    capitalAt: { lat: 53.35, lon: -6.26 },
    landmark: { name: "모허 절벽", lat: 52.97, lon: -9.43 },
  },
  {
    code: "IRN", name: "이란", capital: "테헤란", population: 91_568_000,
    religion: "이슬람교(시아파)", // 국교: 헌법 12조 "공식 종교는 이슬람교, 학파는 자파리 12이맘파"
    capitalAt: { lat: 35.69, lon: 51.39 },
    landmark: { name: "페르세폴리스", lat: 29.935, lon: 52.891 },
  },
  {
    code: "IRQ", name: "이라크", capital: "바그다드", population: 46_042_000,
    religion: "이슬람교", // 국교: 2005 헌법 2조 "이슬람교는 국가의 공식 종교"
    capitalAt: { lat: 33.31, lon: 44.36 },
    landmark: { name: "바빌론 유적", lat: 32.54, lon: 44.42 },
  },
  {
    code: "ISL", name: "아이슬란드", capital: "레이캬비크", population: 393_000,
    religion: "루터교", // 국교: 헌법 62조 "복음주의 루터교회는 아이슬란드의 국교회"
    capitalAt: { lat: 64.15, lon: -21.94 },
    landmark: { name: "굴포스 폭포", lat: 64.326, lon: -20.121 },
  },
  {
    code: "ISR", name: "이스라엘", capital: "예루살렘 (국제적 지위 미확정)", population: 9_387_000,
    // 수도: 이스라엘은 예루살렘을 수도로 정했지만 한국 등 다수 나라는 인정하지 않는다 (대사관은 텔아비브). 그래서 단서를 붙임
    religion: null, // 국교: "유대 민족 국가"를 표방하나 기본법에 국교 조항 없음
    capitalAt: { lat: 31.78, lon: 35.198 }, // 옮김
    landmark: { name: "마사다", lat: 31.316, lon: 35.354 },
  },
  {
    code: "ITA", name: "이탈리아", capital: "로마", population: 59_343_000, religion: null,
    capitalAt: { lat: 41.9, lon: 12.5 },
    landmark: { name: "콜로세움", lat: 41.89, lon: 12.492 },
  },
  {
    code: "JAM", name: "자메이카", capital: "킹스턴", population: 2_839_000, religion: null,
    capitalAt: { lat: 17.978, lon: -76.786 }, // 옮김
    landmark: { name: "던스리버 폭포", lat: 18.41, lon: -77.14 },
  },
  {
    code: "JOR", name: "요르단", capital: "암만", population: 11_553_000,
    religion: "이슬람교", // 국교: 헌법 2조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 31.95, lon: 35.93 },
    landmark: { name: "페트라", lat: 30.328, lon: 35.444 },
  },
  {
    code: "JPN", name: "일본", capital: "도쿄", population: 123_753_000, religion: null,
    capitalAt: { lat: 35.68, lon: 139.69 },
    landmark: { name: "후지산", lat: 35.36, lon: 138.73 },
  },
  {
    code: "KAZ", name: "카자흐스탄", capital: "아스타나", population: 20_593_000, religion: null,
    capitalAt: { lat: 51.17, lon: 71.45 },
    landmark: { name: "바이테렉 타워", lat: 51.128, lon: 71.43 },
    focus: { lat: 48, lon: 67 },
  },
  {
    code: "KEN", name: "케냐", capital: "나이로비", population: 56_433_000, religion: null,
    capitalAt: { lat: -1.29, lon: 36.82 },
    landmark: { name: "마사이마라 국립보호구역", lat: -1.49, lon: 35.14 },
  },
  {
    code: "KGZ", name: "키르기스스탄", capital: "비슈케크", population: 7_186_000, religion: null,
    // 이름: 외교부 국가정보 표기는 "키르기즈공화국". 카드에는 널리 쓰는 이름을 보여 준다
    capitalAt: { lat: 42.87, lon: 74.59 },
    landmark: { name: "이식쿨 호", lat: 42.65, lon: 77.08 },
  },
  {
    code: "KHM", name: "캄보디아", capital: "프놈펜", population: 17_639_000,
    religion: "불교", // 국교: 헌법 43조 "불교는 국가의 종교"
    capitalAt: { lat: 11.56, lon: 104.92 },
    landmark: { name: "앙코르와트", lat: 13.412, lon: 103.867 },
  },
  {
    code: "KIR", name: "키리바시", capital: "타라와", population: 135_000, religion: null,
    capitalAt: { lat: 1.34, lon: 173.01 }, // 옮김
    landmark: { name: "키리티마티 섬", lat: 1.87, lon: -157.4 },
  },
  {
    code: "KNA", name: "세인트키츠 네비스", capital: "바스테르", population: 46_800, religion: null,
    capitalAt: { lat: 17.3, lon: -62.72 },
    landmark: { name: "브림스톤힐 요새", lat: 17.347, lon: -62.837 },
  },
  {
    code: "KOR", name: "대한민국", capital: "서울", population: 51_718_000, religion: null,
    capitalAt: { lat: 37.57, lon: 126.98 },
    landmark: { name: "경복궁", lat: 37.5796, lon: 126.977 },
  },
  {
    code: "KOS", name: "코소보", capital: "프리슈티나", population: 1_675_000, religion: null,
    capitalAt: { lat: 42.66, lon: 21.17 },
    landmark: { name: "프리즈렌 구시가지", lat: 42.21, lon: 20.74 },
  },
  {
    code: "KWT", name: "쿠웨이트", capital: "쿠웨이트시티", population: 4_935_000,
    religion: "이슬람교", // 국교: 헌법 2조 "국가의 종교는 이슬람교"
    capitalAt: { lat: 29.38, lon: 47.99 },
    landmark: { name: "쿠웨이트 타워", lat: 29.389, lon: 48.001 }, // 옮김
  },
  {
    code: "LAO", name: "라오스", capital: "비엔티안", population: 7_770_000, religion: null,
    capitalAt: { lat: 17.97, lon: 102.63 },
    landmark: { name: "루앙프라방", lat: 19.89, lon: 102.13 },
  },
  {
    code: "LBN", name: "레바논", capital: "베이루트", population: 5_806_000, religion: null,
    capitalAt: { lat: 33.886, lon: 35.514 }, // 옮김
    landmark: { name: "바알베크 유적", lat: 34.007, lon: 36.204 },
  },
  {
    code: "LBR", name: "라이베리아", capital: "몬로비아", population: 5_613_000, religion: null,
    capitalAt: { lat: 6.31, lon: -10.788 }, // 옮김
    landmark: { name: "사포 국립공원", lat: 5.4, lon: -8.6 },
  },
  {
    code: "LBY", name: "리비아", capital: "트리폴리", population: 7_381_000,
    religion: "이슬람교", // 국교: 2011 과도 헌법 선언 1조 "이슬람교는 국가의 종교" (정식 헌법은 아직 없음)
    capitalAt: { lat: 32.89, lon: 13.19 },
    landmark: { name: "렙티스 마그나", lat: 32.637, lon: 14.29 },
  },
  {
    code: "LCA", name: "세인트루시아", capital: "캐스트리스", population: 180_000, religion: null,
    capitalAt: { lat: 14.01, lon: -60.99 },
    landmark: { name: "피통 산", lat: 13.81, lon: -61.06 },
  },
  {
    code: "LIE", name: "리히텐슈타인", capital: "파두츠", population: 39_900,
    religion: "가톨릭", // 국교: 헌법 37조 가톨릭교회를 "국가 교회"로 규정
    capitalAt: { lat: 47.14, lon: 9.52 },
    landmark: { name: "파두츠 성", lat: 47.14, lon: 9.524 },
  },
  {
    code: "LKA", name: "스리랑카", capital: "스리자야와르데네푸라코테", population: 23_104_000,
    religion: null, // 국교: 헌법 9조는 불교에 "으뜸가는 지위"를 주고 보호 의무를 둘 뿐 국교로 정하지 않음
    capitalAt: { lat: 6.89, lon: 79.92 },
    landmark: { name: "시기리야 바위 요새", lat: 7.957, lon: 80.76 },
  },
  {
    code: "LSO", name: "레소토", capital: "마세루", population: 2_337_000, religion: null,
    capitalAt: { lat: -29.31, lon: 27.48 },
    landmark: { name: "말레추냐네 폭포", lat: -29.84, lon: 28.04 },
  },
  {
    code: "LTU", name: "리투아니아", capital: "빌뉴스", population: 2_872_000, religion: null,
    capitalAt: { lat: 54.69, lon: 25.28 },
    landmark: { name: "트라카이 성", lat: 54.652, lon: 24.934 },
  },
  {
    code: "LUX", name: "룩셈부르크", capital: "룩셈부르크", population: 673_000, religion: null,
    capitalAt: { lat: 49.61, lon: 6.13 },
    landmark: { name: "비앙덴 성", lat: 49.929, lon: 6.188 }, // 옮김
  },
  {
    code: "LVA", name: "라트비아", capital: "리가", population: 1_872_000, religion: null,
    capitalAt: { lat: 56.95, lon: 24.11 },
    landmark: { name: "리가 구시가지", lat: 56.949, lon: 24.106 },
  },
  {
    code: "MAR", name: "모로코", capital: "라바트", population: 38_081_000,
    religion: "이슬람교", // 국교: 헌법 3조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 34.02, lon: -6.84 },
    landmark: { name: "제마 엘프나 광장", lat: 31.626, lon: -7.989 },
  },
  {
    code: "MCO", name: "모나코", capital: "모나코", population: 38_600,
    religion: "가톨릭", // 국교: 헌법 9조 "로마 가톨릭은 국가의 종교"
    capitalAt: { lat: 43.742, lon: 7.414 }, // 옮김
    landmark: { name: "몬테카를로 카지노", lat: 43.745, lon: 7.424 }, // 옮김
  },
  {
    code: "MDA", name: "몰도바", capital: "키시너우", population: 3_034_000, religion: null,
    capitalAt: { lat: 47.01, lon: 28.86 },
    landmark: { name: "오르헤이울베키 수도원", lat: 47.3, lon: 28.97 },
  },
  {
    code: "MDG", name: "마다가스카르", capital: "안타나나리보", population: 31_965_000, religion: null,
    capitalAt: { lat: -18.88, lon: 47.51 },
    landmark: { name: "바오바브 거리", lat: -20.25, lon: 44.42 },
  },
  {
    code: "MDV", name: "몰디브", capital: "말레", population: 528_000,
    religion: "이슬람교", // 국교: 헌법 10조 "국가의 종교는 이슬람교"
    capitalAt: { lat: 4.18, lon: 73.51 },
    landmark: { name: "말레 금요 모스크", lat: 4.177, lon: 73.51 },
  },
  {
    code: "MEX", name: "멕시코", capital: "멕시코시티", population: 130_861_000, religion: null,
    capitalAt: { lat: 19.43, lon: -99.13 },
    landmark: { name: "치첸이트사", lat: 20.684, lon: -88.568 },
  },
  {
    code: "MHL", name: "마셜제도", capital: "마주로", population: 37_500, religion: null,
    capitalAt: { lat: 7.102, lon: 171.372 }, // 옮김
    landmark: { name: "마주로 로라 해변", lat: 7.15, lon: 171.052 }, // 옮김
  },
  {
    code: "MKD", name: "북마케도니아", capital: "스코페", population: 1_823_000, religion: null,
    capitalAt: { lat: 42.0, lon: 21.43 },
    landmark: { name: "오흐리드 성 요한 카네오 교회", lat: 41.11, lon: 20.79 },
  },
  {
    code: "MLI", name: "말리", capital: "바마코", population: 24_479_000, religion: null,
    capitalAt: { lat: 12.64, lon: -8.0 },
    landmark: { name: "젠네 대모스크", lat: 13.905, lon: -4.555 },
  },
  {
    code: "MLT", name: "몰타", capital: "발레타", population: 540_000,
    religion: "가톨릭", // 국교: 헌법 2조 "몰타의 종교는 로마 가톨릭"
    capitalAt: { lat: 35.9, lon: 14.51 },
    landmark: { name: "하자르임 신전", lat: 35.828, lon: 14.442 },
  },
  {
    code: "MMR", name: "미얀마", capital: "네피도", population: 54_500_000,
    religion: null, // 국교: 2008 헌법 361조는 불교의 "특별한 지위"만 인정
    capitalAt: { lat: 19.76, lon: 96.08 },
    landmark: { name: "쉐다곤 파고다", lat: 16.798, lon: 96.149 },
  },
  {
    code: "MNE", name: "몬테네그로", capital: "포드고리차", population: 638_000, religion: null,
    capitalAt: { lat: 42.44, lon: 19.26 },
    landmark: { name: "코토르 구시가지", lat: 42.424, lon: 18.771 },
  },
  {
    code: "MNG", name: "몽골", capital: "울란바토르", population: 3_476_000, religion: null,
    capitalAt: { lat: 47.92, lon: 106.91 },
    landmark: { name: "칭기즈칸 기마상", lat: 47.808, lon: 107.53 },
  },
  {
    code: "MOZ", name: "모잠비크", capital: "마푸투", population: 34_632_000, religion: null,
    capitalAt: { lat: -25.97, lon: 32.57 },
    landmark: { name: "모잠비크섬", lat: -15.03, lon: 40.688 }, // 옮김
  },
  {
    code: "MRT", name: "모리타니", capital: "누악쇼트", population: 5_169_000,
    religion: "이슬람교", // 국교: 헌법 5조 "이슬람교는 국민과 국가의 종교"
    capitalAt: { lat: 18.08, lon: -15.98 },
    landmark: { name: "리샤트 구조 (사하라의 눈)", lat: 21.12, lon: -11.4 },
  },
  {
    code: "MUS", name: "모리셔스", capital: "포트루이스", population: 1_271_000, religion: null,
    capitalAt: { lat: -20.16, lon: 57.5 },
    landmark: { name: "르몬 브라방", lat: -20.442, lon: 57.326 }, // 옮김
  },
  {
    code: "MWI", name: "말라위", capital: "릴롱궤", population: 21_655_000, religion: null,
    capitalAt: { lat: -13.97, lon: 33.79 },
    landmark: { name: "말라위 호 국립공원", lat: -14.03, lon: 34.84 },
  },
  {
    code: "MYS", name: "말레이시아", capital: "쿠알라룸푸르", population: 35_558_000,
    religion: "이슬람교", // 국교: 헌법 3조 "이슬람교는 연방의 종교"
    capitalAt: { lat: 3.14, lon: 101.69 },
    landmark: { name: "페트로나스 트윈 타워", lat: 3.158, lon: 101.712 },
  },
  {
    code: "NAM", name: "나미비아", capital: "빈트후크", population: 3_030_000, religion: null,
    capitalAt: { lat: -22.56, lon: 17.08 },
    landmark: { name: "소서스블레이", lat: -24.73, lon: 15.29 },
  },
  {
    code: "NER", name: "니제르", capital: "니아메", population: 27_032_000, religion: null,
    capitalAt: { lat: 13.51, lon: 2.11 },
    landmark: { name: "아가데즈 대모스크", lat: 16.97, lon: 7.99 },
  },
  {
    code: "NGA", name: "나이지리아", capital: "아부자", population: 232_679_000, religion: null,
    capitalAt: { lat: 9.06, lon: 7.5 },
    landmark: { name: "주마 바위", lat: 9.2, lon: 7.24 },
  },
  {
    code: "NIC", name: "니카라과", capital: "마나과", population: 6_916_000, religion: null,
    capitalAt: { lat: 12.11, lon: -86.24 },
    landmark: { name: "그라나다 식민 도시", lat: 11.93, lon: -85.96 },
  },
  {
    code: "NLD", name: "네덜란드", capital: "암스테르담", population: 18_229_000, religion: null,
    capitalAt: { lat: 52.37, lon: 4.9 },
    landmark: { name: "킨더다이크 풍차", lat: 51.884, lon: 4.639 },
  },
  {
    code: "NOR", name: "노르웨이", capital: "오슬로", population: 5_577_000,
    religion: null, // 국교: 2012 헌법 개정으로 국교회 조항이 빠지고 노르웨이 교회는 "국민 교회"가 됨
    capitalAt: { lat: 59.91, lon: 10.75 },
    landmark: { name: "프레이케스톨렌", lat: 58.986, lon: 6.188 },
  },
  {
    code: "NPL", name: "네팔", capital: "카트만두", population: 29_651_000, religion: null,
    capitalAt: { lat: 27.72, lon: 85.32 },
    landmark: { name: "에베레스트산", lat: 27.974, lon: 86.916 }, // 옮김
  },
  {
    code: "NRU", name: "나우루", capital: "야렌", population: 11_900, religion: null,
    capitalAt: { lat: -0.55, lon: 166.92 },
    landmark: { name: "부아다 석호", lat: -0.535, lon: 166.93 },
  },
  {
    code: "NZL", name: "뉴질랜드", capital: "웰링턴", population: 5_214_000, religion: null,
    capitalAt: { lat: -41.29, lon: 174.78 },
    landmark: { name: "밀퍼드 사운드", lat: -44.67, lon: 167.93 },
  },
  {
    code: "OMN", name: "오만", capital: "무스카트", population: 5_282_000,
    religion: "이슬람교", // 국교: 기본법 2조 "국가의 종교는 이슬람교"
    capitalAt: { lat: 23.59, lon: 58.41 },
    landmark: { name: "술탄 카부스 그랜드 모스크", lat: 23.584, lon: 58.388 },
  },
  {
    code: "PAK", name: "파키스탄", capital: "이슬라마바드", population: 251_269_000,
    religion: "이슬람교", // 국교: 헌법 2조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 33.69, lon: 73.05 },
    landmark: { name: "바드샤히 모스크", lat: 31.588, lon: 74.31 },
  },
  {
    code: "PAN", name: "파나마", capital: "파나마시티", population: 4_516_000, religion: null,
    capitalAt: { lat: 8.98, lon: -79.52 },
    landmark: { name: "파나마 운하 미라플로레스 갑문", lat: 8.997, lon: -79.592 },
  },
  {
    code: "PER", name: "페루", capital: "리마", population: 34_218_000,
    religion: null, // 국교: 헌법 50조는 가톨릭교회의 역할을 인정하고 협력한다고만 규정
    capitalAt: { lat: -12.05, lon: -77.04 },
    landmark: { name: "마추픽추", lat: -13.163, lon: -72.545 },
  },
  {
    code: "PHL", name: "필리핀", capital: "마닐라", population: 115_844_000, religion: null,
    capitalAt: { lat: 14.6, lon: 120.98 },
    landmark: { name: "바나우에 계단식 논", lat: 16.92, lon: 121.06 },
  },
  {
    code: "PLW", name: "팔라우", capital: "응게룰무드", population: 17_700, religion: null,
    capitalAt: { lat: 7.5, lon: 134.62 },
    landmark: { name: "바드룰차우 석주", lat: 7.672, lon: 134.636 }, // 옮김 (50m 에는 록아일랜드가 없어 바벨다오브섬 안 랜드마크로 바꿈)
  },
  {
    code: "PNG", name: "파푸아뉴기니", capital: "포트모르즈비", population: 10_577_000, religion: null,
    capitalAt: { lat: -9.44, lon: 147.18 },
    landmark: { name: "코코다 트랙", lat: -8.88, lon: 147.73 },
  },
  {
    code: "POL", name: "폴란드", capital: "바르샤바", population: 38_539_000, religion: null,
    capitalAt: { lat: 52.23, lon: 21.01 },
    landmark: { name: "크라쿠프 바벨 성", lat: 50.054, lon: 19.935 },
  },
  {
    code: "PRK", name: "북한", capital: "평양", population: 26_499_000, religion: null,
    capitalAt: { lat: 39.04, lon: 125.76 },
    landmark: { name: "백두산", lat: 41.99, lon: 128.08 },
  },
  {
    code: "PRT", name: "포르투갈", capital: "리스본", population: 10_425_000, religion: null,
    capitalAt: { lat: 38.738, lon: -9.148 }, // 옮김
    landmark: { name: "벨렝 탑", lat: 38.678, lon: -9.208 }, // 옮김
  },
  {
    code: "PRY", name: "파라과이", capital: "아순시온", population: 6_929_000, religion: null,
    capitalAt: { lat: -25.26, lon: -57.58 },
    landmark: { name: "트리니다드 예수회 선교 유적", lat: -27.13, lon: -55.7 },
  },
  {
    code: "PSX", name: "팔레스타인", capital: "라말라 (행정 중심지)", population: 5_495_000,
    religion: "이슬람교", // 국교: 2003 개정 기본법 4조 "이슬람교는 팔레스타인의 공식 종교"
    capitalAt: { lat: 31.9, lon: 35.2 },
    landmark: { name: "예수 탄생 교회", lat: 31.704, lon: 35.208 },
  },
  {
    code: "QAT", name: "카타르", capital: "도하", population: 3_048_000,
    religion: "이슬람교", // 국교: 헌법 1조 "국가의 종교는 이슬람교"
    capitalAt: { lat: 25.29, lon: 51.53 },
    landmark: { name: "카타르 국립박물관", lat: 25.288, lon: 51.548 },
  },
  {
    code: "ROU", name: "루마니아", capital: "부쿠레슈티", population: 19_015_000, religion: null,
    capitalAt: { lat: 44.43, lon: 26.1 },
    landmark: { name: "브란 성", lat: 45.515, lon: 25.367 },
  },
  {
    code: "RUS", name: "러시아", capital: "모스크바", population: 144_820_000, religion: null,
    capitalAt: { lat: 55.76, lon: 37.62 },
    landmark: { name: "붉은 광장", lat: 55.754, lon: 37.62 },
    focus: { lat: 61, lon: 96 },
  },
  {
    code: "RWA", name: "르완다", capital: "키갈리", population: 14_257_000, religion: null,
    capitalAt: { lat: -1.95, lon: 30.06 },
    landmark: { name: "화산 국립공원", lat: -1.45, lon: 29.55 },
  },
  {
    code: "SAU", name: "사우디아라비아", capital: "리야드", population: 33_963_000,
    religion: "이슬람교", // 국교: 통치기본법 1조 "종교는 이슬람교, 헌법은 쿠란과 순나"
    capitalAt: { lat: 24.71, lon: 46.68 },
    landmark: { name: "메카 마스지드 알하람", lat: 21.4225, lon: 39.8262 },
  },
  {
    code: "SDN", name: "수단", capital: "하르툼", population: 50_449_000,
    religion: null, // 국교: 2019 헌법 선언에 국교 조항이 없고 2020년 종교와 국가 분리에 합의
    capitalAt: { lat: 15.5, lon: 32.56 },
    landmark: { name: "메로에 피라미드", lat: 16.938, lon: 33.749 },
  },
  {
    code: "SDS", name: "남수단", capital: "주바", population: 11_943_000, religion: null,
    capitalAt: { lat: 4.85, lon: 31.58 },
    landmark: { name: "수드 습지", lat: 7.5, lon: 30.5 },
  },
  {
    code: "SEN", name: "세네갈", capital: "다카르", population: 18_502_000, religion: null,
    capitalAt: { lat: 14.72, lon: -17.47 },
    landmark: { name: "아프리카 르네상스 기념비", lat: 14.722, lon: -17.495 },
  },
  {
    code: "SGP", name: "싱가포르", capital: "싱가포르", population: 5_832_000, religion: null,
    capitalAt: { lat: 1.29, lon: 103.85 },
    landmark: { name: "마리나 베이 샌즈", lat: 1.287, lon: 103.86 }, // 옮김
  },
  {
    code: "SLB", name: "솔로몬제도", capital: "호니아라", population: 819_000, religion: null,
    capitalAt: { lat: -9.43, lon: 159.95 },
    landmark: { name: "과달카날 전쟁 기념관", lat: -9.44, lon: 159.97 },
  },
  {
    code: "SLE", name: "시에라리온", capital: "프리타운", population: 8_642_000, religion: null,
    capitalAt: { lat: 8.48, lon: -13.23 },
    landmark: { name: "티와이 섬 야생동물 보호구역", lat: 7.55, lon: -11.35 },
  },
  {
    code: "SLV", name: "엘살바도르", capital: "산살바도르", population: 6_338_000,
    religion: null, // 국교: 헌법 26조는 가톨릭교회의 법인격만 인정
    capitalAt: { lat: 13.69, lon: -89.22 },
    landmark: { name: "산타아나 화산", lat: 13.853, lon: -89.63 },
  },
  {
    code: "SMR", name: "산마리노", capital: "산마리노", population: 33_600, religion: null,
    capitalAt: { lat: 43.94, lon: 12.45 },
    landmark: { name: "과이타 탑", lat: 43.934, lon: 12.45 },
  },
  {
    code: "SOM", name: "소말리아", capital: "모가디슈", population: 19_009_000,
    religion: "이슬람교", // 국교: 2012 임시 헌법 2조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 2.05, lon: 45.32 },
    landmark: { name: "라스겔 동굴 벽화", lat: 9.78, lon: 44.47 },
  },
  {
    code: "SRB", name: "세르비아", capital: "베오그라드", population: 6_736_000, religion: null,
    capitalAt: { lat: 44.79, lon: 20.45 },
    landmark: { name: "스투데니차 수도원", lat: 43.49, lon: 20.53 },
  },
  {
    code: "STP", name: "상투메 프린시페", capital: "상투메", population: 236_000, religion: null,
    capitalAt: { lat: 0.34, lon: 6.73 },
    landmark: { name: "카오그란데 봉우리", lat: 0.11, lon: 6.57 },
  },
  {
    code: "SUR", name: "수리남", capital: "파라마리보", population: 634_000, religion: null,
    capitalAt: { lat: 5.85, lon: -55.2 },
    landmark: { name: "중앙 수리남 자연보호구역", lat: 4.0, lon: -56.5 },
  },
  {
    code: "SVK", name: "슬로바키아", capital: "브라티슬라바", population: 5_507_000, religion: null,
    capitalAt: { lat: 48.15, lon: 17.11 },
    landmark: { name: "스피시 성", lat: 49.0, lon: 20.77 },
  },
  {
    code: "SVN", name: "슬로베니아", capital: "류블랴나", population: 2_119_000, religion: null,
    capitalAt: { lat: 46.06, lon: 14.51 },
    landmark: { name: "블레드 호", lat: 46.36, lon: 14.09 },
  },
  {
    code: "SWE", name: "스웨덴", capital: "스톡홀름", population: 10_607_000,
    religion: null, // 국교: 2000년 스웨덴 교회의 국교회 지위 폐지
    capitalAt: { lat: 59.324, lon: 18.07 }, // 옮김
    landmark: { name: "감라스탄", lat: 59.323, lon: 18.07 }, // 옮김
  },
  {
    code: "SWZ", name: "에스와티니", capital: "음바바네", population: 1_243_000, religion: null,
    capitalAt: { lat: -26.32, lon: 31.14 },
    landmark: { name: "믈릴와네 야생동물 보호구역", lat: -26.48, lon: 31.2 },
  },
  {
    code: "SYC", name: "세이셸", capital: "빅토리아", population: 130_000, religion: null,
    capitalAt: { lat: -4.62, lon: 55.45 },
    landmark: { name: "모른 세이셸루아 국립공원", lat: -4.658, lon: 55.432 }, // 옮김
  },
  {
    code: "SYR", name: "시리아", capital: "다마스쿠스", population: 24_673_000,
    religion: null, // 국교: 헌법(2025 헌법 선언 포함)은 대통령의 종교를 이슬람교로 정할 뿐 국교 조항 없음
    capitalAt: { lat: 33.51, lon: 36.29 },
    landmark: { name: "팔미라 유적", lat: 34.55, lon: 38.27 },
  },
  {
    code: "TCD", name: "차드", capital: "은자메나", population: 20_299_000, religion: null,
    capitalAt: { lat: 12.13, lon: 15.06 },
    landmark: { name: "엔네디 고원", lat: 16.9, lon: 22.5 },
  },
  {
    code: "TGO", name: "토고", capital: "로메", population: 9_515_000, religion: null,
    capitalAt: { lat: 6.13, lon: 1.22 },
    landmark: { name: "쿠타마쿠 (바타마리바 땅)", lat: 10.0, lon: 1.1 },
  },
  {
    code: "THA", name: "태국", capital: "방콕", population: 71_668_000,
    religion: null, // 국교: 헌법은 국왕이 불교도여야 하고 국가가 불교를 후원한다고 할 뿐 국교로 정하지 않음
    capitalAt: { lat: 13.76, lon: 100.5 },
    landmark: { name: "방콕 왕궁", lat: 13.75, lon: 100.491 },
  },
  {
    code: "TJK", name: "타지키스탄", capital: "두샨베", population: 10_591_000, religion: null,
    capitalAt: { lat: 38.56, lon: 68.78 },
    landmark: { name: "이스칸데르쿨 호", lat: 39.08, lon: 68.37 },
  },
  {
    code: "TKM", name: "투르크메니스탄", capital: "아시가바트", population: 7_494_000, religion: null,
    capitalAt: { lat: 37.95, lon: 58.38 },
    landmark: { name: "다르바자 가스 분화구", lat: 40.2525, lon: 58.4397 },
  },
  {
    code: "TLS", name: "동티모르", capital: "딜리", population: 1_401_000, religion: null,
    capitalAt: { lat: -8.56, lon: 125.58 },
    landmark: { name: "크리스투 헤이 상", lat: -8.53, lon: 125.614 }, // 옮김
  },
  {
    code: "TON", name: "통가", capital: "누쿠알로파", population: 104_000, religion: null,
    capitalAt: { lat: -21.14, lon: -175.2 },
    landmark: { name: "하아몽가 아 마우이", lat: -21.132, lon: -175.082 }, // 옮김
  },
  {
    code: "TTO", name: "트리니다드 토바고", capital: "포트오브스페인", population: 1_503_000, religion: null,
    capitalAt: { lat: 10.66, lon: -61.51 },
    landmark: { name: "피치 호수", lat: 10.23, lon: -61.63 },
  },
  {
    code: "TUN", name: "튀니지", capital: "튀니스", population: 12_277_000,
    religion: null, // 국교: 2022 헌법은 "이슬람 움마의 일원"이라고만 하고 2014 헌법 1조의 "종교는 이슬람" 문구를 뺌
    capitalAt: { lat: 36.81, lon: 10.18 },
    landmark: { name: "카르타고 유적", lat: 36.853, lon: 10.321 }, // 옮김
  },
  {
    code: "TUR", name: "튀르키예", capital: "앙카라", population: 87_474_000, religion: null,
    capitalAt: { lat: 39.93, lon: 32.86 },
    landmark: { name: "아야 소피아", lat: 41.017, lon: 28.964 }, // 옮김
  },
  {
    code: "TUV", name: "투발루", capital: "푸나푸티", population: 9_600,
    religion: null, // 국교: 헌법 전문이 "기독교 원칙에 기초한 나라"라 하나 국교 조항은 없음
    capitalAt: { lat: -8.52, lon: 179.2 },
    // 50m 다각형은 푸나푸티 동쪽 본섬(퐁가팔레)만 있어 랜드마크가 수도와 같은 자리다.
    // 서쪽 끝의 푸나푸티 보전 지역은 다각형 밖이라 이름을 바꾸지 않았다.
    landmark: { name: "푸나푸티 환초", lat: -8.52, lon: 179.2 },
  },
  {
    code: "TWN", name: "대만", capital: "타이베이", population: 23_213_000, religion: null,
    capitalAt: { lat: 25.03, lon: 121.56 },
    landmark: { name: "타이베이 101", lat: 25.034, lon: 121.565 },
  },
  {
    code: "TZA", name: "탄자니아", capital: "도도마", population: 68_560_000, religion: null,
    capitalAt: { lat: -6.16, lon: 35.75 },
    landmark: { name: "킬리만자로산", lat: -3.068, lon: 37.356 },
  },
  {
    code: "UGA", name: "우간다", capital: "캄팔라", population: 50_015_000, religion: null,
    capitalAt: { lat: 0.35, lon: 32.58 },
    landmark: { name: "머치슨 폭포", lat: 2.278, lon: 31.686 },
  },
  {
    code: "UKR", name: "우크라이나", capital: "키이우", population: 37_860_000, religion: null,
    capitalAt: { lat: 50.45, lon: 30.52 },
    landmark: { name: "키이우 페체르스크 대수도원", lat: 50.434, lon: 30.557 },
  },
  {
    code: "URY", name: "우루과이", capital: "몬테비데오", population: 3_387_000, religion: null,
    capitalAt: { lat: -34.9, lon: -56.16 },
    landmark: { name: "콜로니아델사크라멘토", lat: -34.464, lon: -57.848 }, // 옮김
  },
  {
    code: "USA", name: "미국", capital: "워싱턴 D.C.", population: 345_427_000, religion: null,
    capitalAt: { lat: 38.9, lon: -77.04 },
    landmark: { name: "자유의 여신상", lat: 40.718, lon: -74.078 }, // 옮김
    focus: { lat: 39, lon: -98 },
  },
  {
    code: "UZB", name: "우즈베키스탄", capital: "타슈켄트", population: 36_362_000, religion: null,
    capitalAt: { lat: 41.3, lon: 69.24 },
    landmark: { name: "사마르칸트 레기스탄", lat: 39.655, lon: 66.976 },
  },
  {
    code: "VAT", name: "바티칸", capital: "바티칸시티", population: 496,
    religion: "가톨릭", // 국교: 교황이 다스리는 가톨릭교회의 나라 (기본법)
    capitalAt: { lat: 41.903, lon: 12.439 }, // 옮김
    landmark: { name: "성 베드로 대성당", lat: 41.902, lon: 12.436 }, // 옮김
  },
  {
    code: "VCT", name: "세인트빈센트 그레나딘", capital: "킹스타운", population: 101_000, religion: null,
    capitalAt: { lat: 13.164, lon: -61.226 }, // 옮김
    landmark: { name: "라수프리에르 화산", lat: 13.33, lon: -61.18 },
  },
  {
    code: "VEN", name: "베네수엘라", capital: "카라카스", population: 28_406_000, religion: null,
    capitalAt: { lat: 10.48, lon: -66.9 },
    landmark: { name: "앙헬 폭포", lat: 5.967, lon: -62.535 },
  },
  {
    code: "VNM", name: "베트남", capital: "하노이", population: 100_988_000, religion: null,
    capitalAt: { lat: 21.03, lon: 105.85 },
    landmark: { name: "하롱베이", lat: 20.952, lon: 107.162 }, // 옮김
  },
  {
    code: "VUT", name: "바누아투", capital: "포트빌라", population: 335_000, religion: null,
    capitalAt: { lat: -17.73, lon: 168.32 },
    landmark: { name: "야수르 화산", lat: -19.53, lon: 169.44 },
  },
  {
    code: "WSM", name: "사모아", capital: "아피아", population: 218_000,
    religion: "기독교", // 국교: 2017 개정 헌법 1조 3항 "사모아는 기독교 국가" (본문 조항이라 적음)
    capitalAt: { lat: -13.834, lon: -171.772 }, // 옮김
    landmark: { name: "토 수아 해구", lat: -14.05, lon: -171.452 }, // 옮김
  },
  {
    code: "YEM", name: "예멘", capital: "사나", population: 40_583_000,
    religion: "이슬람교", // 국교: 헌법 2조 "이슬람교는 국가의 종교"
    capitalAt: { lat: 15.37, lon: 44.19 },
    landmark: { name: "시밤 구시가지", lat: 15.927, lon: 48.627 },
  },
  {
    code: "ZAF", name: "남아프리카공화국", capital: "프리토리아 (행정 수도)", population: 64_007_000, religion: null,
    capitalAt: { lat: -25.75, lon: 28.19 },
    landmark: { name: "테이블산", lat: -33.957, lon: 18.403 },
  },
  {
    code: "ZMB", name: "잠비아", capital: "루사카", population: 21_315_000,
    religion: null, // 국교: 헌법 전문이 "기독교 국가"를 선언하나 본문 4조는 다종교 국가로 규정, 국교 조항 없음
    capitalAt: { lat: -15.39, lon: 28.32 },
    landmark: { name: "빅토리아 폭포", lat: -17.92, lon: 25.85 },
  },
  {
    code: "ZWE", name: "짐바브웨", capital: "하라레", population: 16_634_000, religion: null,
    capitalAt: { lat: -17.83, lon: 31.05 },
    landmark: { name: "그레이트 짐바브웨 유적", lat: -20.27, lon: 30.93 },
  },
];

/** 국경 데이터에 있지만 197곳에 들지 않는 곳. 가리키면 이름만 뜨고 고를 수는 없다. */
export const TERRITORIES: readonly Territory[] = [
  { code: "ABW", name: "아루바", sovereign: "네덜란드" },
  { code: "AIA", name: "앵귈라", sovereign: "영국" },
  { code: "ALD", name: "올란드 제도", sovereign: "핀란드" },
  { code: "ASM", name: "아메리칸사모아", sovereign: "미국" },
  { code: "ATA", name: "남극", sovereign: null },
  { code: "ATC", name: "애시모어 카르티에 제도", sovereign: "호주" },
  { code: "ATF", name: "프랑스령 남방 및 남극 지역", sovereign: "프랑스" },
  { code: "BLM", name: "생바르텔레미", sovereign: "프랑스" },
  { code: "BMU", name: "버뮤다", sovereign: "영국" },
  { code: "COK", name: "쿡 제도", sovereign: "뉴질랜드" },
  { code: "CUW", name: "퀴라소", sovereign: "네덜란드" },
  { code: "CYM", name: "케이맨 제도", sovereign: "영국" },
  { code: "FLK", name: "포클랜드 제도", sovereign: "영국" }, // 아르헨티나가 영유권을 주장하지만 영국이 다스리므로 영국령으로 적음
  { code: "FRO", name: "페로 제도", sovereign: "덴마크" },
  { code: "GGY", name: "건지", sovereign: "영국" },
  { code: "GRL", name: "그린란드", sovereign: "덴마크" },
  { code: "GUM", name: "괌", sovereign: "미국" },
  // 홍콩·마카오는 "(중국령)"이 어색해 특별행정구라는 이름만 보여 준다.
  { code: "HKG", name: "홍콩 (중국 특별행정구)", sovereign: null },
  { code: "HMD", name: "허드 맥도널드 제도", sovereign: "호주" },
  { code: "IMN", name: "맨섬", sovereign: "영국" },
  { code: "IOA", name: "크리스마스섬·코코스 제도", sovereign: "호주" },
  // 2025년 영국·모리셔스가 주권 이양 조약에 서명해 귀속이 바뀌는 중이라 이름만 보여 준다.
  { code: "IOT", name: "차고스 제도", sovereign: null },
  { code: "JEY", name: "저지", sovereign: "영국" },
  { code: "KAS", name: "시아첸 빙하", sovereign: null }, // 인도·파키스탄 분쟁 지역
  { code: "MAC", name: "마카오 (중국 특별행정구)", sovereign: null },
  { code: "MAF", name: "생마르탱", sovereign: "프랑스" },
  { code: "MNP", name: "북마리아나 제도", sovereign: "미국" },
  { code: "MSR", name: "몬트세랫", sovereign: "영국" },
  { code: "NCL", name: "뉴칼레도니아", sovereign: "프랑스" },
  { code: "NFK", name: "노퍽섬", sovereign: "호주" },
  { code: "NIU", name: "니우에", sovereign: "뉴질랜드" },
  { code: "PCN", name: "핏케언 제도", sovereign: "영국" },
  { code: "PRI", name: "푸에르토리코", sovereign: "미국" },
  { code: "PYF", name: "프랑스령 폴리네시아", sovereign: "프랑스" },
  { code: "SAH", name: "서사하라", sovereign: null }, // 귀속 분쟁 중이라 이름만
  { code: "SGS", name: "사우스조지아 사우스샌드위치 제도", sovereign: "영국" },
  { code: "SHN", name: "세인트헬레나", sovereign: "영국" },
  { code: "SPM", name: "생피에르 미클롱", sovereign: "프랑스" },
  { code: "SXM", name: "신트마르턴", sovereign: "네덜란드" },
  { code: "TCA", name: "터크스 케이커스 제도", sovereign: "영국" },
  { code: "VGB", name: "영국령 버진아일랜드", sovereign: "영국" },
  { code: "VIR", name: "미국령 버진아일랜드", sovereign: "미국" },
  { code: "WLF", name: "왈리스 푸투나", sovereign: "프랑스" },
];

const countryAt = new Map(COUNTRIES.map((c, i) => [c.code, i]));
const territoryAt = new Map(TERRITORIES.map((t) => [t.code, t]));

export function countryByCode(code: string): Country | undefined {
  const i = countryAt.get(code);
  return i === undefined ? undefined : COUNTRIES[i];
}

/** COUNTRIES 안 위치. 없으면 −1 (DwellTracker 칸 번호로 쓴다). */
export function countryIndex(code: string): number {
  return countryAt.get(code) ?? -1;
}

export function territoryByCode(code: string): Territory | undefined {
  return territoryAt.get(code);
}

export function focusOf(c: Country): LatLon {
  return c.focus ?? c.capitalAt;
}

/** 보여 줄 언어의 이름·수도·국교·랜드마크 이름으로 바꾼 나라 (좌표·인구는 그대로). 한국어는 원본 그대로 */
export function localizeCountry(c: Country, locale: Locale): Country {
  if (locale === "ko") return c;
  const en = COUNTRIES_EN[c.code];
  if (!en) return c;
  return {
    ...c,
    name: en.name,
    capital: en.capital,
    religion: en.religion,
    landmark: { ...c.landmark, name: en.landmark },
  };
}

export function localizeTerritory(t: Territory, locale: Locale): Territory {
  if (locale === "ko") return t;
  const en = TERRITORIES_EN[t.code];
  return en ? { code: t.code, name: en.name, sovereign: en.sovereign } : t;
}
