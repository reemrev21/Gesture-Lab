import { describe, expect, it } from "vitest";
import { ARTWORKS, artworkText } from "./artworks";
import { EN } from "./artworks.en";

const HANGUL = /[가-힣]/;

describe("artworks english", () => {
  it("every artwork has an english description and no extras", () => {
    expect(Object.keys(EN).sort()).toEqual(ARTWORKS.map((a) => a.id).sort());
  });

  it("english text has no hangul", () => {
    for (const a of ARTWORKS) {
      const t = artworkText(a, "en");
      for (const [k, v] of Object.entries(t)) {
        if (v === null) continue;
        expect(v, `${a.id}.${k}`).not.toMatch(HANGUL);
      }
      expect(t.description.length, a.id).toBeGreaterThan(40);
      expect(t.description, a.id).toBe(EN[a.id].description);
      expect(t.sourceLabel).toMatch(/^The (Metropolitan|Cleveland) Museum of Art · CC0$/);
    }
  });

  it("english uses the museum's own title and artist", () => {
    const a = ARTWORKS.find((x) => x.id === "met-436535")!;
    expect(artworkText(a, "en")).toMatchObject({ title: "Wheat Field with Cypresses", original: null, artist: "Vincent van Gogh" });
    expect(artworkText(a, "ko")).toMatchObject({ title: "사이프러스가 있는 밀밭", original: "Wheat Field with Cypresses", artist: "빈센트 반 고흐" });
  });
});
