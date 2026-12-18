import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshStandardMaterial } from "three";
import type { Clay } from "@/lib/sculpt/clay";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { latheLayout, latheVertexCount, writeLathePositions } from "@/lib/sculpt/lathe";

// GLB 저장 보조 (011). 점토 모양을 회전체 메시로 만들어 내려받는다.

const pad2 = (n: number) => String(n).padStart(2, "0");

const FILE_PREFIX: Record<Locale, string> = { ko: "허공조각실", en: "air-sculptor" };

/** 허공조각실-YYYYMMDD-HHMMSS.glb (로컬 시각, 0 채움). 영어는 air-sculptor-… */
export function fileNameFor(date: Date, locale: Locale = DEFAULT_LOCALE): string {
  const ymd = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
  const hms = `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
  return `${FILE_PREFIX[locale]}-${ymd}-${hms}.glb`;
}

/** 화면과 같은 회전체를 1 단위 = scale 미터로 줄인 새 지오메트리. 법선·인덱스 포함 */
export function buildExportGeometry(clay: Clay, scale: number, segments = 64): BufferGeometry {
  const rings = clay.radii.length;
  const positions = new Float32Array(latheVertexCount(rings, segments) * 3);
  writeLathePositions(positions, clay.radii, clay.height, segments);
  for (let i = 0; i < positions.length; i++) positions[i] *= scale;
  const { indices, uvs } = latheLayout(rings, segments);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

/** 화면용 지오메트리: 위치는 매 프레임 다시 쓴다 (DynamicDrawUsage) */
export function createLiveGeometry(rings: number, segments: number): { geometry: BufferGeometry; positions: Float32Array } {
  const positions = new Float32Array(latheVertexCount(rings, segments) * 3);
  const { indices, uvs } = latheLayout(rings, segments);
  const geometry = new BufferGeometry();
  const attr = new BufferAttribute(positions, 3);
  attr.setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", attr);
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return { geometry, positions };
}

/** GLB(binary glTF) 바이트. 내보내기 모듈은 누를 때만 불러온다 */
export async function exportGlb(clay: Clay, scale: number): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
  const mesh = new Mesh(buildExportGeometry(clay, scale), new MeshStandardMaterial({ color: "#8a8a8a", roughness: 0.9 }));
  mesh.name = "clay";
  const out = await new GLTFExporter().parseAsync(mesh, { binary: true });
  if (!(out instanceof ArrayBuffer)) throw new Error("GLB 가 아닌 결과");
  return out;
}

/** Blob → object URL → <a download> 클릭 → URL 해제 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  // Safari 는 바로 해제하면 내려받기가 실패할 수 있다.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
