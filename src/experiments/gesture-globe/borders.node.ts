// 테스트 전용: 디스크의 public/globe/borders.json 을 읽는다.
// node:fs 를 쓰므로 클라이언트 번들에서 import 하지 않는다 (borders.ts 와 분리한 이유).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseBorders, type Borders } from "./borders";

export function loadBordersFromDisk(): Borders {
  const path = join(process.cwd(), "public", "globe", "borders.json");
  return parseBorders(JSON.parse(readFileSync(path, "utf-8")));
}
