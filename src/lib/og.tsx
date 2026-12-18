import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ExperimentGlyph } from "./archive/experiments";
import { FINGERTIPS, HAND_CONNECTIONS, POSES, POSE_VIEWBOX } from "./archive/poses";
import { DEFAULT_LOCALE, defineText, type Locale } from "./i18n";
import { SITE_HOST } from "./site";

/**
 * 링크 미리보기(OG) 이미지 공용 조각. src/components/site/og-images.tsx 가 쓴다.
 * 사이트와 같은 흑백 팔레트에 아카이브 손 뼈대를 크게 그린다.
 *
 * 글꼴은 assets/og/ 의 부분 폰트다 (scripts/build-og-fonts.py 가 만든다).
 * 제목·요약에 드문 한글이 새로 들어가면 그 스크립트를 다시 돌린다.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

export const OG_COLORS = {
  ink: "#000",
  line: "#fff",
  muted: "#9a9a9a",
  dim: "#555",
  rule: "rgba(255, 255, 255, 0.16)",
};

const fontPath = (name: string) => join(process.cwd(), "assets", "og", name);

// 요청과 상관없는 값이라 모듈을 처음 읽을 때 한 번만 읽는다
const fontsPromise = Promise.all([
  readFile(fontPath("Hahmlet-SemiBold.subset.ttf")),
  readFile(fontPath("GestureLabOGSans-Regular.ttf")),
]);

/** ImageResponse 의 fonts 옵션 */
export async function ogFonts() {
  const [hahmlet, plex] = await fontsPromise;
  return [
    { name: "Hahmlet", data: hahmlet, weight: 600 as const, style: "normal" as const },
    { name: "OG Sans", data: plex, weight: 400 as const, style: "normal" as const },
  ];
}

const TIPS = new Set<number>(FINGERTIPS);
const PIVOT = "50 66";

/**
 * 손 뼈대 SVG 를 data URI 로 돌려준다 (src/components/archive/HandGlyph.tsx 와 같은 그림).
 * satori 는 중첩 transform 이 있는 인라인 svg 보다 img 로 넣은 svg 를 더 정확히 그린다.
 */
export function handGlyphSrc(glyph: ExperimentGlyph, color = OG_COLORS.line, background = OG_COLORS.ink): string {
  const { width, height } = POSE_VIEWBOX;
  const pts = POSES[glyph.pose];
  const rotate = glyph.rotate ?? 0;

  const skeleton =
    `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">` +
    HAND_CONNECTIONS.map(
      ([a, b]) => `<line x1="${pts[a].x}" y1="${pts[a].y}" x2="${pts[b].x}" y2="${pts[b].y}" stroke-width="1.4"/>`,
    ).join("") +
    pts
      .map(
        (p, i) =>
          `<circle cx="${p.x}" cy="${p.y}" r="${TIPS.has(i) ? 2.4 : 1.7}" fill="${TIPS.has(i) ? color : background}" stroke-width="1.1"/>`,
      )
      .join("") +
    `</g>`;

  const body = glyph.pair
    ? `<g transform="translate(${width} 0) scale(-1 1) rotate(${12 + rotate} ${PIVOT})">${skeleton}</g>` +
      `<g transform="translate(${width} 0) rotate(${12 + rotate} ${PIVOT})">${skeleton}</g>`
    : `<g transform="rotate(${rotate} ${PIVOT})">${skeleton}</g>`;

  const w = glyph.pair ? width * 2 : width;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${height}" width="${w}" height="${height}">${body}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** 손 뼈대 그림의 가로:세로 비 */
export function handGlyphAspect(glyph: ExperimentGlyph): number {
  return ((glyph.pair ? 2 : 1) * POSE_VIEWBOX.width) / POSE_VIEWBOX.height;
}

/** 요약의 첫 문장. OG 에는 길게 쓰지 않는다 */
export function firstSentence(text: string): string {
  const m = text.match(/^.+?[.!?](?=\s|$)/);
  return (m ? m[0] : text).trim();
}

const FRAME_TEXT = defineText({
  ko: { footer: "웹캠 손짓으로 다루는 실험실" },
  en: { footer: "A lab you control with webcam hand gestures" },
});

/** 모든 OG 이미지에 깔리는 틀: 위쪽 머리말, 아래쪽 주소 */
export function OgFrame({ eyebrow, locale = DEFAULT_LOCALE, children }: { eyebrow: string; locale?: Locale; children: React.ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: OG_COLORS.ink,
        color: OG_COLORS.line,
        fontFamily: "OG Sans",
        padding: "64px 72px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 24,
          letterSpacing: 4,
          color: OG_COLORS.muted,
          paddingBottom: 20,
          borderBottom: `1px solid ${OG_COLORS.rule}`,
        }}
      >
        <span>GESTURE LAB</span>
        <span>{eyebrow}</span>
      </div>
      <div style={{ display: "flex", flex: 1 }}>{children}</div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: OG_COLORS.dim }}>
        <span>{FRAME_TEXT[locale].footer}</span>
        <span>{SITE_HOST}</span>
      </div>
    </div>
  );
}
