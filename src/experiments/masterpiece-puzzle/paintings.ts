import type { Locale } from "@/lib/i18n";
import { PAINTING_CREDIT_EN, PAINTINGS_EN } from "./paintings.en";

/**
 * 명화 퍼즐에 쓰는 그림 목록. 모두 Wikimedia Commons 파일 페이지에서 퍼블릭 도메인 표시를 확인했다.
 * 파일은 public/puzzle/paintings/<id>.jpg 에 4:3, 1600×1200 으로 잘라 두었다.
 */
export interface Painting {
  id: string;
  /** /puzzle/paintings/<id>.jpg */
  src: string;
  title: string;
  originalTitle: string;
  artist: string;
  /** 표기 그대로 ("1831년경", "1884–1886") */
  year: string;
  commonsUrl: string;
  license: string;
}

export const PAINTING_CREDIT = "이미지: Wikimedia Commons, 퍼블릭 도메인";

const COMMONS = "https://commons.wikimedia.org/wiki/File:";
const PD = "Public domain";

function painting(
  id: string,
  title: string,
  originalTitle: string,
  artist: string,
  year: string,
  commonsFile: string,
): Painting {
  return { id, src: `/puzzle/paintings/${id}.jpg`, title, originalTitle, artist, year, commonsUrl: COMMONS + commonsFile, license: PD };
}

export const PAINTINGS: readonly Painting[] = [
  painting("starry-night", "별이 빛나는 밤", "De sterrennacht", "빈센트 반 고흐", "1889", "Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg"),
  painting("bedroom-in-arles", "아를의 침실", "De slaapkamer", "빈센트 반 고흐", "1888", "Vincent_van_Gogh_-_De_slaapkamer_-_Google_Art_Project.jpg"),
  painting("great-wave", "가나가와 해변의 높은 파도", "神奈川沖浪裏", "가쓰시카 호쿠사이", "1831년경", "Tsunami_by_hokusai_19th_century.jpg"),
  painting("red-fuji", "붉은 후지 (개풍쾌청)", "凱風快晴", "가쓰시카 호쿠사이", "1831년경", "Red_Fuji_southern_wind_clear_morning.jpg"),
  painting("impression-sunrise", "인상, 해돋이", "Impression, soleil levant", "클로드 모네", "1872", "Monet_-_Impression,_Sunrise.jpg"),
  painting("poppies-argenteuil", "아르장퇴유의 양귀비 들판", "Les Coquelicots", "클로드 모네", "1873", "Monet_-_Mohnfeld_bei_Argenteuil.jpg"),
  painting("grande-jatte", "그랑드 자트 섬의 일요일 오후", "Un dimanche après-midi à l'Île de la Grande Jatte", "조르주 쇠라", "1884–1886", "A_Sunday_on_La_Grande_Jatte,_Georges_Seurat,_1884.jpg"),
  painting("moulin-de-la-galette", "물랭 드 라 갈레트의 무도회", "Bal du moulin de la Galette", "피에르오귀스트 르누아르", "1876", "Pierre-Auguste_Renoir,_Le_Moulin_de_la_Galette.jpg"),
  painting("hunters-in-the-snow", "눈 속의 사냥꾼", "Jagers in de sneeuw", "피터르 브뤼헐", "1565", "Pieter_Bruegel_the_Elder_-_Hunters_in_the_Snow_(Winter)_-_Google_Art_Project.jpg"),
  painting("fighting-temeraire", "전함 테메레르", "The Fighting Temeraire", "윌리엄 터너", "1839", "The_Fighting_Temeraire,_JMW_Turner,_National_Gallery.jpg"),
  painting("view-of-delft", "델프트 풍경", "Gezicht op Delft", "요하네스 페르메이르", "1660–1661", "Vermeer-view-of-delft.jpg"),
  painting("school-of-athens", "아테네 학당", "Scuola di Atene", "라파엘로 산치오", "1509–1511", "%22The_School_of_Athens%22_by_Raffaello_Sanzio_da_Urbino.jpg"),
];

/** 그 언어로 보일 작품 정보. 영어는 paintings.en.ts 에서 제목·작가·연도를 바꿔 끼운다 */
export function localizePainting(p: Painting, locale: Locale): Painting {
  if (locale === "ko") return p;
  const en = PAINTINGS_EN[p.id];
  return en ? { ...p, ...en } : p;
}

export function paintingCredit(locale: Locale): string {
  return locale === "ko" ? PAINTING_CREDIT : PAINTING_CREDIT_EN;
}

/** 목록에서 하나를 뽑는다. 2장 이상이면 lastId 는 빼고 뽑는다. */
export function pickPainting(list: readonly Painting[], lastId: string | null, rng: () => number = Math.random): Painting {
  const pool = list.length > 1 ? list.filter((p) => p.id !== lastId) : list;
  const choices = pool.length > 0 ? pool : list;
  const i = Math.min(choices.length - 1, Math.floor(rng() * choices.length));
  return choices[i];
}

const LAST_KEY = "gesture-lab:puzzle:last-painting";

export function readLastPaintingId(): string | null {
  try {
    return globalThis.localStorage?.getItem(LAST_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeLastPaintingId(id: string): void {
  try {
    globalThis.localStorage?.setItem(LAST_KEY, id);
  } catch {
    // 저장소가 막혀 있어도 게임은 돌아간다
  }
}
