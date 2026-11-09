import data from "./artworks.data.json";
import { KO } from "./artworks.ko";

/** scripts/fetch-gallery.py 가 쓴 미술관 메타데이터 한 점 */
interface ArtworkData {
  id: string;
  source: "met" | "cma";
  objectId: number;
  accession?: string;
  /** 원제 */
  title: string;
  artist: string;
  date: string;
  medium: string;
  dimensions: string;
  museum: string;
  credit: string;
  pageUrl: string;
  license: "CC0";
  /** public/gallery/<id>.jpg 픽셀 크기 */
  width: number;
  height: number;
  /** public/gallery/<id>-s.jpg 픽셀 크기 */
  thumbWidth: number;
  thumbHeight: number;
}

export interface Artwork extends ArtworkData {
  koTitle: string;
  koArtist: string;
  /** 한국어 설명 2~3문장 */
  description: string;
  /** 소장처 한국어 이름 */
  museumKo: string;
  /** 출처 표기 */
  sourceLabel: string;
  /** 격자용 작은 이미지 (긴 변 640px) */
  thumb: string;
  /** 단독 보기용 원본 */
  full: string;
}

const MUSEUM_KO: Record<ArtworkData["source"], string> = {
  met: "메트로폴리탄 미술관",
  cma: "클리블랜드 미술관",
};

/** 벽에 거는 순서. 같은 작가가 이웃하지 않고, 기둥마다 작가가 섞이도록 줄마다 순서를 돌렸다 */
const ORDER = [
  "met-436535", "cma-136510", "met-436947", "met-435868", "met-438817", "met-437430",
  "met-436965", "met-435882", "met-436155", "met-436524", "cma-135382", "met-437427",
  "met-436528", "cma-125234", "met-435875", "met-436121", "met-436944",
  "met-436532", "cma-95272", "met-437980",
] as const;

const byId = new Map((data as ArtworkData[]).map((d) => [d.id, d]));

export const ARTWORKS: readonly Artwork[] = ORDER.map((id) => {
  const d = byId.get(id);
  const ko = KO[id];
  if (!d || !ko) throw new Error(`작품 목록에 ${id} 가 없다`);
  return {
    ...d,
    koTitle: ko.title,
    koArtist: ko.artist,
    description: ko.description,
    museumKo: MUSEUM_KO[d.source],
    sourceLabel: `${MUSEUM_KO[d.source]} · CC0`,
    thumb: `/gallery/${id}-s.jpg`,
    full: `/gallery/${id}.jpg`,
  };
});
