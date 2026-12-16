import { ImageResponse } from "next/og";
import { getExperiment, KIND_LABEL, liveExperiments } from "@/lib/archive/experiments";
import { firstSentence, handGlyphAspect, handGlyphSrc, OG_COLORS, OG_CONTENT_TYPE, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";

/** 실험 링크 미리보기: 번호·분류, 제목, 요약 첫 문장, 실험의 손 뼈대 */
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "Gesture Lab 실험";

export function generateStaticParams() {
  return liveExperiments.map((e) => ({ slug: e.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const experiment = getExperiment(slug);
  const fonts = await ogFonts();

  if (!experiment) {
    return new ImageResponse(
      (
        <OgFrame eyebrow="ARCHIVE">
          <div style={{ display: "flex", alignItems: "center", fontFamily: "Hahmlet", fontSize: 120 }}>Gesture Lab</div>
        </OgFrame>
      ),
      { ...size, fonts },
    );
  }

  const glyph = experiment.glyph;
  // 두 손 그림은 가로로 길어서 조금 낮게 그린다
  const handH = glyph.pair ? 300 : 400;

  return new ImageResponse(
    (
      <OgFrame eyebrow={`NO. ${experiment.no} · ${KIND_LABEL[experiment.kind].toUpperCase()}`}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ fontFamily: "Hahmlet", fontSize: 104, lineHeight: 1.1, letterSpacing: -2 }}>{experiment.title}</div>
            <div
              style={{
                marginTop: 28,
                fontSize: 32,
                lineHeight: 1.5,
                color: OG_COLORS.muted,
                display: "block",
                lineClamp: 3,
              }}
            >
              {firstSentence(experiment.summary)}
            </div>
          </div>
          <img src={handGlyphSrc(glyph)} width={handH * handGlyphAspect(glyph)} height={handH} alt="" />
        </div>
      </OgFrame>
    ),
    { ...size, fonts },
  );
}
