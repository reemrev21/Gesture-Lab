import type { Painting } from "./paintings";

/** 영어 화면에 보일 작품 정보. paintings.ts 의 id 마다 하나씩. 제목은 영어권 미술관·도록에서 흔히 쓰는 이름 */
export const PAINTINGS_EN: Record<string, Pick<Painting, "title" | "artist" | "year">> = {
  "starry-night": { title: "The Starry Night", artist: "Vincent van Gogh", year: "1889" },
  "bedroom-in-arles": { title: "Bedroom in Arles", artist: "Vincent van Gogh", year: "1888" },
  "great-wave": { title: "The Great Wave off Kanagawa", artist: "Katsushika Hokusai", year: "c. 1831" },
  "red-fuji": { title: "Fine Wind, Clear Morning (Red Fuji)", artist: "Katsushika Hokusai", year: "c. 1831" },
  "impression-sunrise": { title: "Impression, Sunrise", artist: "Claude Monet", year: "1872" },
  "poppies-argenteuil": { title: "Poppy Field near Argenteuil", artist: "Claude Monet", year: "1873" },
  "grande-jatte": {
    title: "A Sunday Afternoon on the Island of La Grande Jatte",
    artist: "Georges Seurat",
    year: "1884–1886",
  },
  "moulin-de-la-galette": { title: "Dance at Le Moulin de la Galette", artist: "Pierre-Auguste Renoir", year: "1876" },
  "hunters-in-the-snow": { title: "The Hunters in the Snow", artist: "Pieter Bruegel the Elder", year: "1565" },
  "fighting-temeraire": { title: "The Fighting Temeraire", artist: "J. M. W. Turner", year: "1839" },
  "view-of-delft": { title: "View of Delft", artist: "Johannes Vermeer", year: "1660–1661" },
  "school-of-athens": { title: "The School of Athens", artist: "Raphael", year: "1509–1511" },
};

export const PAINTING_CREDIT_EN = "Images: Wikimedia Commons, public domain";
