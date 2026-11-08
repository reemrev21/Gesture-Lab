import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // 기본값은 저장소 전체의 *.test.ts 를 잡아 .superpowers/ 같은 작업 디렉터리의 스냅샷까지 돌린다
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    // tsconfig 의 "@/*" → "./src/*" 와 같게
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
