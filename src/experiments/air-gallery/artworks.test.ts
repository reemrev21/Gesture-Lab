import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARTWORKS } from "./artworks";

const PUBLIC = join(process.cwd(), "public");

/** JPEG 의 SOF 마커에서 픽셀 크기를 읽는다. */
function jpegSize(path: string): { width: number; height: number } {
  const b = readFileSync(path);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error(`${path}: 마커가 아님`);
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error(`${path}: SOF 없음`);
}

describe("artworks", () => {
  it("has 20 artworks with unique ids", () => {
    expect(ARTWORKS).toHaveLength(20);
    expect(new Set(ARTWORKS.map((a) => a.id)).size).toBe(20);
  });

  it("every artwork has korean title and description", () => {
    for (const a of ARTWORKS) {
      expect(a.koTitle, a.id).toMatch(/[가-힣]/);
      expect(a.koArtist, a.id).toMatch(/[가-힣]/);
      expect(a.description.length, a.id).toBeGreaterThan(40);
      expect(a.license).toBe("CC0");
      expect(a.sourceLabel).toMatch(/^(메트로폴리탄|클리블랜드) 미술관 · CC0$/);
    }
  });

  it("every image file exists with recorded size", () => {
    for (const a of ARTWORKS) {
      expect(a.full).toBe(`/gallery/${a.id}.jpg`);
      expect(a.thumb).toBe(`/gallery/${a.id}-s.jpg`);
      const full = join(PUBLIC, a.full);
      const thumb = join(PUBLIC, a.thumb);
      expect(existsSync(full), full).toBe(true);
      expect(existsSync(thumb), thumb).toBe(true);
      expect(jpegSize(full)).toEqual({ width: a.width, height: a.height });
      expect(jpegSize(thumb)).toEqual({ width: a.thumbWidth, height: a.thumbHeight });
      // 메트로폴리탄은 고흐 「사이프러스」(437980)를 긴 변 1861px 로만 공개한다. 나머지는 약 2800px 이상
      expect(Math.max(a.width, a.height), a.id).toBeGreaterThanOrEqual(1800);
      expect(Math.max(a.thumbWidth, a.thumbHeight), a.id).toBe(640);
    }
  });

  it("no artist appears twice in a row", () => {
    for (let i = 1; i < ARTWORKS.length; i++) {
      expect(ARTWORKS[i].artist, `${i}`).not.toBe(ARTWORKS[i - 1].artist);
    }
  });
});
