import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // scripts/setup-mediapipe.mjs 가 복사한 서드파티 런타임
    "public/mediapipe/**",
    // scripts/build-museum.py 가 three 에서 복사한 Draco 디코더
    "public/museum/draco/**",
  ]),
]);

export default eslintConfig;
