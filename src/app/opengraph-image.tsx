import { ImageResponse } from "next/og";
import { experiments, liveExperiments } from "@/lib/archive/experiments";
import { handGlyphAspect, handGlyphSrc, OG_COLORS, OG_CONTENT_TYPE, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";

/** 첫 화면(Archive) 링크 미리보기: 사이트 이름과 실험 수, 편 손 뼈대 */
export const alt = "Gesture Lab — 웹캠 손짓만으로 다루는 게임·체험·연구";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const HAND = { pose: "open", rotate: -10 } as const;
const HAND_H = 400;

export default async function Image() {
  const count = (kind: string) => liveExperiments.filter((e) => e.kind === kind).length;
  const tally = `게임 ${count("game")} · 체험 ${count("experience")} · 연구 ${count("research")}`;

  return new ImageResponse(
    (
      <OgFrame eyebrow={`ARCHIVE · ${experiments.length}`}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 680 }}>
            <div style={{ fontFamily: "Hahmlet", fontSize: 120, lineHeight: 1.05, letterSpacing: -2 }}>Gesture Lab</div>
            <div style={{ marginTop: 28, fontSize: 38, lineHeight: 1.45, color: OG_COLORS.line }}>
              마우스 없이, 웹캠 앞의 손짓만으로
            </div>
            <div style={{ fontSize: 38, lineHeight: 1.45, color: OG_COLORS.muted }}>{tally}</div>
          </div>
          <img src={handGlyphSrc(HAND)} width={HAND_H * handGlyphAspect(HAND)} height={HAND_H} alt="" />
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
