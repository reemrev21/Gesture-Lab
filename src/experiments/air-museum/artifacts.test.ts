import { expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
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
  for (const a of ARTIFACTS) expect(Object.keys(LICENSE_LABEL.ko)).toContain(a.license);
});
test("model files exist", () => {
  for (const a of ARTIFACTS) {
    expect(existsSync(join("public", a.model)), a.model).toBe(true);
    expect(existsSync(join("public", a.modelLo)), a.modelLo).toBe(true);
  }
});
/** GLB 의 JSON 덩어리 (헤더 12바이트 뒤 첫 덩어리) */
function glbJson(path: string): { textures?: { source?: number; extensions?: Record<string, { source?: number }> }[]; images?: unknown[] } {
  const b = readFileSync(path);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString("utf8"));
}
// 소스 없는 텍스처가 하나라도 있으면 three GLTFLoader 가 모델 전체를 못 읽는다 ("reading 'uri'")
test("every texture in every model points at an image", () => {
  for (const a of ARTIFACTS)
    for (const file of [a.model, a.modelLo]) {
      const j = glbJson(join("public", file));
      const images = j.images?.length ?? 0;
      (j.textures ?? []).forEach((t, i) => {
        const src = t.source ?? t.extensions?.EXT_texture_webp?.source;
        expect(src !== undefined && src < images, `${file} texture ${i}`).toBe(true);
      });
    }
});
type GlbPrimitive = { attributes: Record<string, number>; material?: number };
type GlbMaterial = { pbrMetallicRoughness?: { baseColorTexture?: unknown; metallicFactor?: number } };
function glbMeshes(path: string) {
  const j = glbJson(path) as {
    meshes: { primitives: GlbPrimitive[] }[];
    materials?: GlbMaterial[];
    accessors: { min?: number[]; max?: number[] }[];
  };
  return { prims: j.meshes.flatMap((m) => m.primitives), materials: j.materials ?? [], accessors: j.accessors };
}
// 재질 없는 primitive 는 GLTFLoader 가 metalness 1·roughness 1 의 흰 재질로 채워 어두운 방에서 칙칙한 쇠처럼 보인다
// (석고상 cast 는 ArtifactModel 이 따뜻한 흰 재질로 바꿔 끼우니 예외)
test("every non-cast primitive has its own non-metal material", () => {
  for (const a of ARTIFACTS.filter((x) => !x.cast))
    for (const file of [a.model, a.modelLo]) {
      const { prims, materials } = glbMeshes(join("public", file));
      prims.forEach((p, i) => {
        expect(p.material, `${file} primitive ${i}`).toBeDefined();
        // 국립중앙박물관 두 점은 토기·청자라 금속이 아니다
        if (a.license === "KOGL-1")
          expect(materials[p.material!].pbrMetallicRoughness?.metallicFactor ?? 1, `${file} metalness`).toBeLessThan(0.5);
      });
    }
});
// 향로는 뚜껑·몸통·받침이 한 몸이라 전체가 폭보다 높다 (실물 15.3 cm 높이, 뚜껑만이면 폭이 더 넓음)
test("celadon incense burner is the whole piece with its own colour texture", () => {
  const a = ARTIFACTS.find((x) => x.id === "celadon-incense-burner")!;
  for (const file of [a.model, a.modelLo]) {
    const { prims, materials, accessors } = glbMeshes(join("public", file));
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of prims) {
      const acc = accessors[p.attributes.POSITION];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], acc.min![k]);
        hi[k] = Math.max(hi[k], acc.max![k]);
      }
    }
    const [w, h, d] = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    expect(Math.max(w, h, d), `${file} tallest axis`).toBeGreaterThan(1.15 * Math.min(w, h, d));
    expect(prims.length, `${file} parts`).toBeGreaterThanOrEqual(2);
    for (const p of prims) expect(materials[p.material!]?.pbrMetallicRoughness?.baseColorTexture, `${file} colour`).toBeDefined();
  }
});
test("horse-rider card says which of the pair is shown", () => {
  const a = ARTIFACTS.find((x) => x.id === "horse-rider-vessel")!;
  expect(a.description).toContain("가운데 주인상");
});
test("credit lines", () => {
  const crown = ARTIFACTS.find((a) => a.id === "cheonmachong-crown")!;
  expect(creditLine(crown, "ko")).toBe("3D 모델: 국가유산청(Korea Heritage Service), CC BY 4.0");
  const pieta = ARTIFACTS.find((a) => a.id === "pieta")!;
  expect(creditLine(pieta, "ko")).toBe("3D 모델: SMK – Statens Museum for Kunst, 퍼블릭 도메인 마크 1.0");
  expect(creditLine(crown, "en")).toBe("3D model: Korea Heritage Service, CC BY 4.0");
  expect(creditLine(pieta, "en")).toBe("3D model: SMK – Statens Museum for Kunst, Public Domain Mark 1.0");
  const vessel = ARTIFACTS.find((a) => a.id === "horse-rider-vessel")!;
  expect(creditLine(vessel, "en")).toBe("3D model: National Museum of Korea, KOGL Type 1");
});
